import { useEffect, useState } from 'react';
import { Minus, Plus, Sparkles, Star, X } from 'lucide-react';
import { SET_MAP } from '../data/catalog';
import type { CardItem, CardLanguage, CardSet } from '../types/tcg';
import { CardVisual, getColorStyle } from './CardVisual';

interface CardDetailModalProps {
  card: CardItem | null;
  set?: CardSet | null;
  initialVariantId?: string;
  language: CardLanguage;
  onClose: () => void;
  getQuantity: (variantId: string, language: CardLanguage) => number;
  adjustQuantity: (variantId: string, language: CardLanguage, delta: number) => Promise<void>;
  isWishlisted?: (variantId: string, language: CardLanguage) => boolean;
  toggleWishlist?: (variantId: string, language: CardLanguage) => void;
}

export function CardDetailModal({
  card,
  set: passedSet,
  initialVariantId,
  language,
  onClose,
  getQuantity,
  adjustQuantity,
  isWishlisted,
  toggleWishlist,
}: CardDetailModalProps) {
  const [activeVariantId, setActiveVariantId] = useState<string | undefined>(initialVariantId);

  useEffect(() => {
    setActiveVariantId(initialVariantId ?? card?.variants[0]?.id);
  }, [card?.id, initialVariantId]);

  useEffect(() => {
    if (!card) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [card, onClose]);

  if (!card) return null;

  const set = passedSet ?? SET_MAP[card.setId];
  const featuredVariant =
    card.variants.find((v) => v.id === activeVariantId) ?? card.variants[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-slate-800 bg-slate-900 p-5 shadow-2xl sm:rounded-3xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-black text-amber-300">
                {card.cardNumber}
              </span>
              {set && (
                <span className="text-xs font-medium text-slate-400">
                  {set.code} · {set.name}
                </span>
              )}
              <span className="rounded bg-amber-400/15 px-1.5 py-0.5 text-[11px] font-bold text-amber-300">
                {card.rarity}
              </span>
            </div>
            <h3 className="mt-1.5 text-xl font-black text-white">{card.name}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-800 bg-slate-800/60 p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
            aria-label="Cerrar detalle"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="mt-5 grid gap-5 sm:grid-cols-[200px_1fr]">
          <div className="mx-auto w-44 sm:w-full">
            <CardVisual
              card={card}
              variant={featuredVariant}
              owned={getQuantity(featuredVariant.id, language) > 0}
            />
          </div>

          <div className="space-y-4">
            {/* Colors & traits */}
            <div className="flex flex-wrap gap-1.5">
              {card.colors.map((c) => (
                <span
                  key={c}
                  className={`rounded-md border px-2 py-0.5 text-xs font-bold ${getColorStyle(c).badge}`}
                >
                  {c}
                </span>
              ))}
              {card.traits.map((t) => (
                <span
                  key={t}
                  className="rounded-md border border-slate-700 bg-slate-800/70 px-2 py-0.5 text-xs text-slate-300"
                >
                  {t}
                </span>
              ))}
            </div>

            {/* Stats */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2">
                <p className="text-[10px] font-semibold text-slate-400 uppercase">
                  {card.cardType === 'Leader' ? 'Vida' : 'Coste'}
                </p>
                <p className="text-sm font-black text-white">
                  {card.cardType === 'Leader' ? card.life ?? '—' : card.cost ?? '—'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2">
                <p className="text-[10px] font-semibold text-slate-400 uppercase">Poder</p>
                <p className="text-sm font-black text-white">{card.power ?? '—'}</p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2">
                <p className="text-[10px] font-semibold text-slate-400 uppercase">Counter</p>
                <p className="text-sm font-black text-cyan-300">
                  {card.counter ? `+${card.counter}` : '—'}
                </p>
              </div>
            </div>

            {/* Effect */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                Efecto
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-200">{card.effect}</p>
            </div>
          </div>
        </div>

        {/* All Variants tracker */}
        <div className="mt-6">
          <h4 className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wider text-slate-300 uppercase">
            <Sparkles className="h-4 w-4 text-amber-400" />
            Variantes de esta carta ({language})
          </h4>
          <div className="space-y-2">
            {card.variants.map((variant) => {
              const qty = getQuantity(variant.id, language);
              const isSelected = variant.id === featuredVariant.id;
              return (
                <div
                  key={variant.id}
                  onClick={() => setActiveVariantId(variant.id)}
                  className={[
                    'flex cursor-pointer items-center justify-between gap-3 rounded-2xl border px-3 py-2 transition-colors',
                    isSelected
                      ? 'border-amber-400/70 bg-amber-400/10'
                      : qty > 0
                      ? 'border-amber-400/30 bg-amber-400/5 hover:border-amber-400/50'
                      : 'border-slate-800 bg-slate-950/50 hover:border-slate-700',
                  ].join(' ')}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {variant.imageUrl && (
                      <img
                        src={variant.imageUrl}
                        alt={variant.label}
                        referrerPolicy="no-referrer"
                        className="h-12 w-9 shrink-0 rounded-md border border-white/10 object-cover"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-bold text-white">
                          {variant.label}
                        </span>
                        {variant.isAltArt && (
                          <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-extrabold text-amber-300 uppercase">
                            {variant.variantType}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-slate-400">
                        ID: {variant.id}
                        {typeof variant.marketPrice === 'number' && variant.marketPrice > 0
                          ? ` · ~$${variant.marketPrice.toFixed(2)} USD`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div
                    className="flex shrink-0 items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {toggleWishlist && (
                      <button
                        type="button"
                        onClick={() => toggleWishlist(variant.id, language)}
                        className={[
                          'flex h-8 w-8 items-center justify-center rounded-xl border transition',
                          isWishlisted?.(variant.id, language)
                            ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                            : 'border-slate-700 bg-slate-800/70 text-slate-400 hover:text-amber-300',
                        ].join(' ')}
                        aria-label={`Marcar ${variant.label} como buscada`}
                        title="Lista de deseadas"
                      >
                        <Star
                          className={`h-4 w-4 ${
                            isWishlisted?.(variant.id, language) ? 'fill-amber-300' : ''
                          }`}
                        />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => adjustQuantity(variant.id, language, -1)}
                      disabled={qty === 0}
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-200 transition hover:bg-slate-700 disabled:opacity-35"
                      aria-label={`Quitar copia de ${variant.label}`}
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-7 text-center text-sm font-black text-white">{qty}</span>
                    <button
                      type="button"
                      onClick={() => adjustQuantity(variant.id, language, 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400 text-slate-950 transition hover:bg-amber-300"
                      aria-label={`Sumar copia de ${variant.label}`}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
