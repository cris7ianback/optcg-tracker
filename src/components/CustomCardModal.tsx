import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Plus, Trash2, X } from 'lucide-react';
import {
  compressImageFileToDataUrl,
  type CustomCardEntry,
} from '../services/customCards';
import type { CardColor, CardLanguage } from '../types/tcg';

interface CustomCardModalProps {
  open: boolean;
  language: CardLanguage;
  existingCards: CustomCardEntry[];
  onAdd: (entry: CustomCardEntry) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

const COLORS: CardColor[] = ['Red', 'Green', 'Blue', 'Purple', 'Black', 'Yellow'];

export function CustomCardModal({
  open,
  language,
  existingCards,
  onAdd,
  onDelete,
  onClose,
}: CustomCardModalProps) {
  const [name, setName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [setLabel, setSetLabel] = useState('');
  const [color, setColor] = useState<CardColor>('Yellow');
  const [priceStr, setPriceStr] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setImageDataUrl(dataUrl);
      setError(null);
    } catch {
      setError('No se pudo procesar la imagen seleccionada.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Escribí al menos el nombre de la carta.');
      return;
    }

    const parsedPrice = parseFloat(priceStr.replace(',', '.'));
    const entry: CustomCardEntry = {
      id: `CUSTOM-${Date.now()}`,
      cardNumber: cardNumber.trim().toUpperCase() || 'CUSTOM',
      name: name.trim(),
      setLabel: setLabel.trim() || 'Promo / Stamp Especial',
      color,
      priceUsd: Number.isFinite(parsedPrice) && parsedPrice > 0 ? Math.round(parsedPrice * 100) / 100 : undefined,
      imageDataUrl,
      language,
      createdAt: Date.now(),
    };

    onAdd(entry);
    setName('');
    setCardNumber('');
    setSetLabel('');
    setPriceStr('');
    setImageDataUrl(undefined);
    setError(null);
  };

  const langCards = existingCards.filter((c) => c.language === language);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border-2 border-[var(--border-soft)] bg-[var(--bg-surface)] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-soft)] px-5 py-3.5">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--text-primary)] sm:text-lg">
              Agregar carta personalizada
            </h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              Ideal para promos recién anunciadas o sellos especiales que Bandai aún no sube ({language}).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {/* Image upload preview */}
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="relative flex aspect-[5/7] w-20 shrink-0 flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-muted)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                {imageDataUrl ? (
                  <img
                    src={imageDataUrl}
                    alt="Vista previa"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <>
                    <ImagePlus className="h-5 w-5" />
                    <span className="mt-1 text-[9px] font-bold">Foto</span>
                  </>
                )}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handleFile}
                className="hidden"
              />

              <div className="flex-1 space-y-2">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nombre (ej: Nico Robin Event Stamp)"
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value.toUpperCase())}
                    placeholder="Código (OP15-109)"
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-2 text-xs uppercase text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={priceStr}
                    onChange={(e) => setPriceStr(e.target.value)}
                    placeholder="Precio USD (opc.)"
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={setLabel}
                onChange={(e) => setSetLabel(e.target.value)}
                placeholder="Origen (ej: Event Pack / Stamp)"
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <select
                value={color}
                onChange={(e) => setColor(e.target.value as CardColor)}
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              >
                {COLORS.map((c) => (
                  <option key={c} value={c}>
                    Color: {c}
                  </option>
                ))}
              </select>
            </div>

            {error && <p className="text-xs font-semibold text-red-500">{error}</p>}

            <button
              type="submit"
              className="ohara-tactile flex w-full items-center justify-center gap-1.5 rounded-full border-emerald-700/30 bg-[var(--accent)] px-4 py-2.5 text-xs font-bold text-[var(--accent-fg)]"
            >
              <Plus className="h-4 w-4" />
              Guardar carta en mi colección
            </button>
          </form>

          {/* Existing custom cards list */}
          {langCards.length > 0 && (
            <div className="mt-6 space-y-2 border-t border-[var(--border-soft)] pt-4">
              <p className="text-[11px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
                Tus cartas personalizadas ({langCards.length})
              </p>
              <div className="space-y-2">
                {langCards.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/70 px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {c.imageDataUrl && (
                        <img
                          src={c.imageDataUrl}
                          alt={c.name}
                          className="h-11 w-8 shrink-0 rounded-md object-cover"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                          {c.name}
                        </p>
                        <p className="truncate text-[10px] text-[var(--text-muted)]">
                          {c.cardNumber} · {c.setLabel}
                          {c.priceUsd ? ` · $${c.priceUsd.toFixed(2)}` : ''}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDelete(c.id)}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-red-500/10 hover:text-red-500"
                      title="Eliminar carta personalizada"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
