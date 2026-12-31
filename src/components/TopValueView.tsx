import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ExternalLink, Loader2, Minus, Plus, Sparkles, Trophy } from 'lucide-react';
import { CardVisual } from './CardVisual';
import { findCardVariantsByIds } from '../services/optcgApi';
import {
  formatUsd,
  getTcgPlayerSearchUrl,
  lookupVariantPrice,
  type PriceMap,
} from '../services/priceService';
import type {
  CardItem,
  CardLanguage,
  CardSet,
  CollectionMap,
  FlattenedVariant,
} from '../types/tcg';

interface TopValueViewProps {
  collection: CollectionMap;
  language: CardLanguage;
  sets: CardSet[];
  prices: PriceMap;
  totalValueUsd: number;
  onBack: () => void;
  onSelectSet: (set: CardSet) => void;
  onOpenDetail: (card: CardItem, variantId: string) => void;
  onAdjustQuantity: (variantId: string, language: CardLanguage, delta: number) => void;
}

type SortBy = 'unit' | 'total';

interface RankedEntry {
  variantId: string;
  qty: number;
  unitPrice: number;
  totalPrice: number;
}

const INITIAL_LIMIT = 30;
const MAX_FETCH_LIMIT = 120;

export function TopValueView({
  collection,
  language,
  sets,
  prices,
  totalValueUsd,
  onBack,
  onSelectSet,
  onOpenDetail,
  onAdjustQuantity,
}: TopValueViewProps) {
  const [sortBy, setSortBy] = useState<SortBy>('unit');
  const [onlyAltArt, setOnlyAltArt] = useState(false);
  const [visibleCount, setVisibleCount] = useState(INITIAL_LIMIT);
  const [resolvedVariants, setResolvedVariants] = useState<FlattenedVariant[]>([]);
  const [loading, setLoading] = useState(false);

  const setById = useMemo(() => {
    const map = new Map<string, CardSet>();
    for (const s of sets) {
      map.set(s.id.toUpperCase(), s);
    }
    return map;
  }, [sets]);

  // Compute all owned cards that have a TCGPlayer market price
  const rankedOwned = useMemo(() => {
    const suffix = `::${language}`;
    const list: RankedEntry[] = [];

    for (const [key, qty] of Object.entries(collection)) {
      if (qty <= 0 || !key.endsWith(suffix)) continue;
      const variantId = key.slice(0, -suffix.length);
      const unitPrice = lookupVariantPrice(prices, variantId);
      if (unitPrice === null || unitPrice <= 0) continue;
      list.push({
        variantId,
        qty,
        unitPrice,
        totalPrice: Math.round(unitPrice * qty * 100) / 100,
      });
    }

    list.sort((a, b) => {
      const diff = sortBy === 'unit' ? b.unitPrice - a.unitPrice : b.totalPrice - a.totalPrice;
      return diff !== 0 ? diff : b.unitPrice - a.unitPrice;
    });

    return list;
  }, [collection, language, prices, sortBy]);

  const entryByVariantId = useMemo(() => {
    const map = new Map<string, RankedEntry>();
    for (const entry of rankedOwned) {
      map.set(entry.variantId.toUpperCase(), entry);
    }
    return map;
  }, [rankedOwned]);

  // Only resolve metadata for top N cards so the view stays instant
  const topIdsKey = useMemo(
    () =>
      rankedOwned
        .slice(0, MAX_FETCH_LIMIT)
        .map((e) => e.variantId)
        .join('|'),
    [rankedOwned]
  );

  useEffect(() => {
    if (!topIdsKey) {
      setResolvedVariants([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const ids = topIdsKey.split('|');

    findCardVariantsByIds(ids, language, sets).then((items) => {
      if (cancelled) return;
      setResolvedVariants(items);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [topIdsKey, language, sets]);

  useEffect(() => {
    setVisibleCount(INITIAL_LIMIT);
  }, [sortBy, onlyAltArt, language]);

  const displayedItems = useMemo(() => {
    const filtered = onlyAltArt
      ? resolvedVariants.filter((item) => item.variant.isAltArt)
      : resolvedVariants;
    return filtered;
  }, [resolvedVariants, onlyAltArt]);

  const pricesLoaded = Object.keys(prices).length > 0;
  const top10Total = useMemo(
    () => rankedOwned.slice(0, 10).reduce((acc, e) => acc + e.totalPrice, 0),
    [rankedOwned]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] shadow-xs transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Mapa
            </button>
            <div>
              <h1 className="font-display flex items-center gap-2 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
                <Trophy className="h-5 w-5 text-[var(--accent-warm)]" />
                Cartas más valiosas
              </h1>
              <p className="text-xs text-[var(--text-muted)]">
                Precios de mercado TCGPlayer (USD) de tu colección {language}.
              </p>
            </div>
          </div>

          {/* Summary pill */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs shadow-xs">
            <div>
              <p className="text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Valor total
              </p>
              <p className="font-bold text-[var(--accent-warm)]">
                {formatUsd(totalValueUsd)} USD
              </p>
            </div>
            <div className="h-6 w-px bg-[var(--border-soft)]" />
            <div>
              <p className="text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Top 10
              </p>
              <p className="font-bold text-[var(--accent)]">
                {formatUsd(top10Total)} USD
              </p>
            </div>
            <div className="h-6 w-px bg-[var(--border-soft)]" />
            <div>
              <p className="text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Con precio
              </p>
              <p className="font-bold text-[var(--text-primary)]">
                {rankedOwned.length.toLocaleString()}
              </p>
            </div>
          </div>
        </div>

        {/* Sort & filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setSortBy('unit')}
              className={`rounded-full px-3 py-1.5 transition ${
                sortBy === 'unit'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Precio por carta
            </button>
            <button
              type="button"
              onClick={() => setSortBy('total')}
              className={`rounded-full px-3 py-1.5 transition ${
                sortBy === 'total'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Valor total (× copias)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setOnlyAltArt((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
              onlyAltArt
                ? 'border-amber-500/40 bg-[var(--accent-warm-soft)] text-[var(--accent-warm)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Solo Alt Arts / SP
          </button>
        </div>
      </div>

      {/* Content */}
      {!pricesLoaded || loading ? (
        <div className="flex flex-col items-center justify-center gap-2 py-20 text-xs text-[var(--text-muted)]">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
          <span>Cargando precios de mercado TCGPlayer...</span>
        </div>
      ) : displayedItems.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[var(--border-strong)] py-16 text-center">
          <Trophy className="mx-auto mb-3 h-8 w-8 text-[var(--text-muted)] opacity-50" />
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            {onlyAltArt
              ? 'No tenés Alt Arts / SP con precio registrado todavía'
              : 'Todavía no tenés cartas con precio en esta colección'}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {onlyAltArt
              ? 'Desactivá el filtro para ver todas tus cartas ordenadas por valor.'
              : 'Marcá tus cartas en las expansiones del mapa y acá aparecerá tu ranking.'}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {displayedItems.slice(0, visibleCount).map((item, idx) => {
              const rank = idx + 1;
              const entry = entryByVariantId.get(item.variantId.toUpperCase());
              if (!entry) return null;

              const setObj = setById.get(item.card.setId.toUpperCase());
              const rankBadgeClass =
                rank === 1
                  ? 'bg-amber-400 text-amber-950 ring-2 ring-amber-300/60'
                  : rank === 2
                  ? 'bg-slate-300 text-slate-900 ring-2 ring-slate-200/60'
                  : rank === 3
                  ? 'bg-orange-400 text-orange-950 ring-2 ring-orange-300/60'
                  : 'bg-black/75 text-white';

              return (
                <article
                  key={item.variantId}
                  className="group flex flex-col gap-2"
                >
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => onOpenDetail(item.card, item.variantId)}
                      className="block w-full text-left focus:outline-none"
                    >
                      <CardVisual
                        card={item.card}
                        variant={item.variant}
                        owned={true}
                        compact={true}
                      />
                    </button>

                    {/* Rank badge */}
                    <span
                      className={`pointer-events-none absolute top-2 left-2 z-10 inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[11px] font-extrabold shadow-md ${rankBadgeClass}`}
                    >
                      #{rank}
                    </span>

                    {/* Owned quantity badge */}
                    <span className="pointer-events-none absolute top-2 right-2 z-10 rounded-full bg-emerald-600/95 px-2 py-0.5 text-[11px] font-bold text-white shadow-md">
                      ×{entry.qty}
                    </span>

                    {/* Direct TCGPlayer link */}
                    <a
                      href={getTcgPlayerSearchUrl(item.card.name, item.card.cardNumber)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="absolute right-2 bottom-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-white/90 backdrop-blur-xs transition hover:bg-black/85 hover:text-amber-300"
                      title="Ver en TCGPlayer"
                      aria-label={`Ver ${item.card.name} en TCGPlayer`}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>

                  {/* Metadata + price summary */}
                  <div className="flex items-start justify-between gap-2 px-0.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {item.card.name}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-[var(--text-muted)]">
                        <span className="font-mono">{item.card.cardNumber}</span>
                        {setObj && (
                          <button
                            type="button"
                            onClick={() => onSelectSet(setObj)}
                            className="rounded bg-[var(--bg-subtle)] px-1 py-0.5 font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                            title={`Ir a ${setObj.code}`}
                          >
                            {setObj.code}
                          </button>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] font-bold text-[var(--accent-warm)]">
                        {sortBy === 'total' && entry.qty > 1
                          ? `${formatUsd(entry.totalPrice)} (${formatUsd(entry.unitPrice)} × ${entry.qty})`
                          : entry.qty > 1
                          ? `${formatUsd(entry.unitPrice)} · Total ${formatUsd(entry.totalPrice)}`
                          : formatUsd(entry.unitPrice)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onAdjustQuantity(item.variantId, language, -1)}
                        className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] sm:h-6 sm:w-6"
                        aria-label={`Restar copia de ${item.card.name}`}
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onAdjustQuantity(item.variantId, language, 1)}
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs transition hover:opacity-90 sm:h-6 sm:w-6"
                        aria-label={`Sumar copia de ${item.card.name}`}
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {visibleCount < displayedItems.length && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 30)}
                className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-5 py-2 text-xs font-semibold text-[var(--text-secondary)] shadow-xs transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                Mostrar más ({displayedItems.length - visibleCount} restantes)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
