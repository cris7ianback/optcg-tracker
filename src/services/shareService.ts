import { formatUsd, lookupVariantPrice, type PriceMap } from './priceService';
import type { CardLanguage, FlattenedVariant } from '../types/tcg';

export const PUBLIC_APP_URL = 'https://cris7ianback.github.io/optcg-tracker/';
const SHARE_NAME_KEY = 'ohara_share_nickname_v1';

export type ShareListType = 'missing' | 'wishlist' | 'duplicates';

export interface SharePayload {
  type: ShareListType;
  language: CardLanguage;
  setCode?: string;
  setName?: string;
  ownerName?: string;
  ids: string[];
}

interface CompactShareData {
  v: 1;
  t: 'm' | 'w' | 'd';
  l: CardLanguage;
  s?: string;
  n?: string;
  o?: string;
  c: string;
}

export function getSavedShareNickname(): string {
  try {
    return localStorage.getItem(SHARE_NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveShareNickname(name: string): void {
  try {
    const trimmed = name.trim();
    if (trimmed) {
      localStorage.setItem(SHARE_NAME_KEY, trimmed);
    } else {
      localStorage.removeItem(SHARE_NAME_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Compactly groups IDs by prefix before the first '-' (e.g. "OP09:001,004_p1,012;ST24:004")
 * so even 150+ missing cards fit comfortably in a single WhatsApp-friendly URL.
 */
function compressIds(ids: string[]): string {
  const groups = new Map<string, string[]>();
  const standalone: string[] = [];

  for (const rawId of ids) {
    const id = rawId.trim();
    if (!id) continue;
    const dashIdx = id.indexOf('-');
    if (dashIdx > 0 && dashIdx < id.length - 1) {
      const prefix = id.slice(0, dashIdx);
      const rest = id.slice(dashIdx + 1);
      const list = groups.get(prefix);
      if (list) list.push(rest);
      else groups.set(prefix, [rest]);
    } else {
      standalone.push(id);
    }
  }

  const parts: string[] = [];
  for (const [prefix, rests] of groups.entries()) {
    parts.push(`${prefix}:${rests.join(',')}`);
  }
  if (standalone.length > 0) {
    parts.push(`:${standalone.join(',')}`);
  }
  return parts.join(';');
}

function decompressIds(compact: string): string[] {
  if (!compact) return [];
  const ids: string[] = [];
  for (const segment of compact.split(';')) {
    if (!segment) continue;
    const colonIdx = segment.indexOf(':');
    if (colonIdx === -1) {
      ids.push(segment);
      continue;
    }
    const prefix = segment.slice(0, colonIdx);
    const items = segment.slice(colonIdx + 1).split(',').filter(Boolean);
    for (const item of items) {
      ids.push(prefix ? `${prefix}-${item}` : item);
    }
  }
  return ids;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64url: string): string {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function buildShareUrl(payload: SharePayload): string {
  const compact: CompactShareData = {
    v: 1,
    t: payload.type === 'wishlist' ? 'w' : payload.type === 'duplicates' ? 'd' : 'm',
    l: payload.language,
    c: compressIds(payload.ids),
  };
  if (payload.setCode) compact.s = payload.setCode;
  if (payload.setName) compact.n = payload.setName;
  if (payload.ownerName?.trim()) compact.o = payload.ownerName.trim().slice(0, 32);

  const encoded = toBase64Url(JSON.stringify(compact));
  return `${PUBLIC_APP_URL}#share=${encoded}`;
}

export function parseShareHash(hash: string): SharePayload | null {
  if (!hash || !hash.includes('share=')) return null;
  try {
    const raw = hash.replace(/^#/, '');
    const match = raw.match(/(?:^|&)share=([^&]+)/);
    if (!match?.[1]) return null;

    const json = fromBase64Url(match[1]);
    const parsed = JSON.parse(json) as CompactShareData;
    if (!parsed || typeof parsed.c !== 'string') return null;

    const ids = decompressIds(parsed.c);
    if (ids.length === 0) return null;

    return {
      type: parsed.t === 'w' ? 'wishlist' : parsed.t === 'd' ? 'duplicates' : 'missing',
      language: parsed.l === 'JP' ? 'JP' : 'EN',
      setCode: parsed.s,
      setName: parsed.n,
      ownerName: parsed.o,
      ids,
    };
  } catch {
    return null;
  }
}

export function formatPlainTextShareList(
  title: string,
  items: FlattenedVariant[],
  prices: PriceMap,
  shareUrl?: string
): string {
  const lines: string[] = [`📚 ${title} (${items.length} cartas)`, ''];
  for (const { card, variant, variantId } of items) {
    const price = lookupVariantPrice(prices, variantId);
    const altTag = variant.isAltArt ? ` [${variant.label}]` : '';
    const priceTag = price !== null ? ` — ${formatUsd(price)}` : '';
    lines.push(`• ${card.cardNumber} ${card.name}${altTag}${priceTag}`);
  }
  if (shareUrl) {
    lines.push('', `Ver con fotos en Biblioteca Ohara:`, shareUrl);
  }
  return lines.join('\n');
}
