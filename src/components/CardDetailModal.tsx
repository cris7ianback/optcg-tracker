import { useEffect, useState } from 'react';
import { ExternalLink, Minus, Plus, Sparkles, Star, X } from 'lucide-react';
import { SET_MAP } from '../data/catalog';
import {
  formatUsd,
  getTcgPlayerSearchUrl,
  lookupVariantPrice,
  type PriceMap,
} from '../services/priceService';
import type { CardItem, CardLanguage, CardSet } from '../types/tcg';
import { CardVisual, getColorStyle } from './CardVisual';

interface CardDetailModalProps {
  card: CardItem | null;
  set?: CardSet | null;
  prices?: PriceMap;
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
  prices = {},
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 shadow-2xl sm:rounded-3xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-xs font-black text-[var(--accent)]">
                {card.cardNumber}
              </span>
              {set && (
                <span className="text-xs font-medium text-[var(--text-muted)]">
                  {set.code} · {set.name}
                </span>
              )}
              <span className="rounded bg-[var(--accent-warm-soft)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--accent-warm)]">
                {card.rarity}
              </span>
            </div>
            <h3 className="mt-1.5 text-xl font-black text-[var(--text-primary)]">{card.name}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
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
                  className="rounded-md border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-2 py-0.5 text-xs text-[var(--text-secondary)]"
                >
                  {t}
                </span>
              ))}
            </div>

            {/* Stats */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-2">
                <p className="text-[10px] font-semibold text-[var(--text-muted)] uppercase">
                  {card.cardType === 'Leader' ? 'Vida' : 'Coste'}
                </p>
                <p className="text-sm font-black text-[var(--text-primary)]">
                  {card.cardType === 'Leader' ? card.life ?? '—' : card.cost ?? '—'}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-2">
                <p className="text-[10px] font-semibold text-[var(--text-muted)] uppercase">Poder</p>
                <p className="text-sm font-black text-[var(--text-primary)]">{card.power ?? '—'}</p>
              </div>
              <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-2">
                <p className="text-[10px] font-semibold text-[var(--text-muted)] uppercase">Counter</p>
                <p className="text-sm font-black text-[var(--accent)]">
                  {card.counter ? `+${card.counter}` : '—'}
                </p>
              </div>
            </div>

            {/* Effect */}
            <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-3">
              <p className="text-[10px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
                Efecto
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{card.effect}</p>
            </div>

            {/* Direct TCGPlayer link */}
            <a
              href={getTcgPlayerSearchUrl(card.name, card.cardNumber)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-warm)] transition hover:border-[var(--accent-warm)]"
            >
              Ver precio en TCGPlayer
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        {/* All Variants tracker */}
        <div className="mt-6">
          <h4 className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wider text-[var(--text-secondary)] uppercase">
            <Sparkles className="h-4 w-4 text-[var(--accent-warm)]" />
            Variantes de esta carta ({language})
          </h4>
          <div className="space-y-2">
            {card.variants.map((variant) => {
              const qty = getQuantity(variant.id, language);
              const isSelected = variant.id === featuredVariant.id;
              const marketPrice =
                lookupVariantPrice(prices, variant.id) ??
                (typeof variant.marketPrice === 'number' && variant.marketPrice > 0
                  ? variant.marketPrice
                  : null);
              return (
                <div
                  key={variant.id}
                  onClick={() => setActiveVariantId(variant.id)}
                  className={[
                    'flex cursor-pointer items-center justify-between gap-3 rounded-2xl border px-3 py-2 transition-colors',
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : qty > 0
                      ? 'border-[var(--accent-warm)]/40 bg-[var(--accent-warm-soft)]'
                      : 'border-[var(--border-soft)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]',
                  ].join(' ')}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {variant.imageUrl && (
                      <img
                        src={variant.imageUrl}
                        alt={variant.label}
                        referrerPolicy="no-referrer"
                        className="h-12 w-9 shrink-0 rounded-md border border-[var(--border-soft)] object-cover"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                          {variant.label}
                        </span>
                        {variant.isAltArt && (
                          <span className="rounded-full bg-[var(--accent-warm-soft)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--accent-warm)] uppercase">
                            {variant.variantType}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-[var(--text-muted)]">
                        ID: {variant.id}
                        {marketPrice !== null ? (
                          <span className="ml-1 font-semibold text-[var(--accent-warm)]">
                            · {formatUsd(marketPrice)} USD
                            {qty > 1 ? ` (×${qty} = ${formatUsd(marketPrice * qty)})` : ''}
                          </span>
                        ) : null}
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
                            ? 'border-[var(--accent-warm)] bg-[var(--accent-warm-soft)] text-[var(--accent-warm)]'
                            : 'border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--accent-warm)]',
                        ].join(' ')}
                        aria-label={`Marcar ${variant.label} como buscada`}
                        title="Lista de deseadas"
                      >
                        <Star
                          className={`h-4 w-4 ${
                            isWishlisted?.(variant.id, language) ? 'fill-current' : ''
                          }`}
                        />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => adjustQuantity(variant.id, language, -1)}
                      disabled={qty === 0}
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] disabled:opacity-35"
                      aria-label={`Quitar copia de ${variant.label}`}
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-7 text-center text-sm font-black text-[var(--text-primary)]">{qty}</span>
                    <button
                      type="button"
                      onClick={() => adjustQuantity(variant.id, language, 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] transition hover:opacity-90"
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
