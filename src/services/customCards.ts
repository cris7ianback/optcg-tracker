import type { CardColor, CardItem, CardLanguage, FlattenedVariant } from '../types/tcg';

const CUSTOM_CARDS_KEY = 'ohara_custom_cards_v1';

export interface CustomCardEntry {
  id: string; // e.g. CUSTOM-179883...
  cardNumber: string; // e.g. OP15-109
  name: string;
  setLabel: string; // e.g. OP-15 · Event Stamp
  color: CardColor;
  priceUsd?: number;
  imageDataUrl?: string;
  language: CardLanguage;
  createdAt: number;
}

export function loadCustomCards(): CustomCardEntry[] {
  try {
    const raw = localStorage.getItem(CUSTOM_CARDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CustomCardEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomCards(cards: CustomCardEntry[]): void {
  try {
    localStorage.setItem(CUSTOM_CARDS_KEY, JSON.stringify(cards));
  } catch {
    // Ignore storage quota errors
  }
}

export function customCardToFlattened(entry: CustomCardEntry): FlattenedVariant {
  const variant = {
    id: entry.id,
    variantType: 'SP' as const,
    label: entry.setLabel || 'Personalizada',
    isAltArt: true,
    imageUrl: entry.imageDataUrl,
  };

  const card: CardItem = {
    id: entry.id,
    setId: 'CUSTOM',
    cardNumber: entry.cardNumber || 'CUSTOM',
    name: entry.name,
    cardType: 'Character',
    colors: [entry.color || 'Red'],
    rarity: 'SP',
    traits: entry.setLabel ? [entry.setLabel] : [],
    effect: 'Carta personalizada agregada manualmente.',
    variants: [variant],
  };

  return { variantId: entry.id, card, variant };
}

/**
 * Compresses an uploaded card image file into a compact JPEG data URL (~25-40KB)
 * so many custom cards fit comfortably in localStorage.
 */
export function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxW = 360;
        const scale = Math.min(1, maxW / Math.max(1, img.naturalWidth));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No canvas context'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la imagen'));
    };
    img.src = url;
  });
}
