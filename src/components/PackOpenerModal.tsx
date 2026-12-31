import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Loader2,
  PackageOpen,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { CardVisual } from './CardVisual';
import { fetchSetCards, flattenCards } from '../services/optcgApi';
import { formatUsd, lookupVariantPrice, type PriceMap } from '../services/priceService';
import type { CardItem, CardLanguage, CardSet, FlattenedVariant } from '../types/tcg';

interface PackOpenerModalProps {
  open: boolean;
  initialSet: CardSet | null;
  sets: CardSet[];
  language: CardLanguage;
  prices: PriceMap;
  getQuantity: (variantId: string, language: CardLanguage) => number;
  onAddPulledCards: (variantIds: string[], language: CardLanguage) => Promise<void>;
  onClose: () => void;
}

export function PackOpenerModal({
  open,
  initialSet,
  sets,
  language,
  prices,
  getQuantity,
  onAddPulledCards,
  onClose,
}: PackOpenerModalProps) {
  const boosterSets = useMemo(
    () =>
      sets.filter(
        (s) =>
          s.series === 'Booster' ||
          s.series === 'Extra Booster' ||
          s.series === 'Premium Booster'
      ),
    [sets]
  );

  const [activeSetId, setActiveSetId] = useState<string>('');
  const [cards, setCards] = useState<CardItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [pulled, setPulled] = useState<FlattenedVariant[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const defaultId =
      initialSet?.id ||
      boosterSets[boosterSets.length - 1]?.id ||
      sets[0]?.id ||
      '';
    setActiveSetId(defaultId);
    setPulled([]);
    setQuery('');
  }, [open, initialSet, boosterSets, sets]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const activeSet = useMemo(
    () => sets.find((s) => s.id === activeSetId) ?? null,
    [sets, activeSetId]
  );

  useEffect(() => {
    if (!open || !activeSet) return;
    let cancelled = false;
    setLoading(true);
    fetchSetCards(activeSet, language).then((loaded) => {
      if (cancelled) return;
      setCards(loaded);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [open, activeSet, language]);

  const allVariants = useMemo(() => flattenCards(cards), [cards]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allVariants.slice(0, 36);
    return allVariants
      .filter(({ card, variant }) =>
        `${card.cardNumber} ${card.name} ${variant.label} ${card.rarity}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 48);
  }, [allVariants, query]);

  const sessionStats = useMemo(() => {
    let totalUsd = 0;
    let newCount = 0;
    const seenNew = new Set<string>();
    let bestPull: { item: FlattenedVariant; price: number } | null = null;

    for (const item of pulled) {
      const price = lookupVariantPrice(prices, item.variantId) ?? 0;
      totalUsd += price;
      if (price > (bestPull?.price ?? 0)) {
        bestPull = { item, price };
      }
      if (getQuantity(item.variantId, language) === 0 && !seenNew.has(item.variantId)) {
        seenNew.add(item.variantId);
        newCount += 1;
      }
    }
    return { totalUsd, newCount, bestPull };
  }, [pulled, prices, getQuantity, language]);

  if (!open) return null;

  const handleSavePack = async () => {
    if (pulled.length === 0) return;
    setSaving(true);
    try {
      await onAddPulledCards(
        pulled.map((p) => p.variantId),
        language
      );
      setPulled([]);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border-2 border-[var(--border-soft)] bg-[var(--bg-surface)] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-soft)] px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-warm-soft)] text-[var(--accent-warm)]">
              <PackageOpen className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[var(--text-primary)] sm:text-lg">
                Modo Abrir Sobre / Caja
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Tocá las cartas que te salieron para sumarlas y calcular el valor del sobre.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Set selector + Search */}
        <div className="flex flex-col gap-2 border-b border-[var(--border-soft)] bg-[var(--bg-subtle)]/50 px-4 py-3 sm:flex-row sm:px-5">
          <select
            value={activeSetId}
            onChange={(e) => {
              setActiveSetId(e.target.value);
              setQuery('');
            }}
            className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          >
            {sets.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>

          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por número (001, 119) o personaje..."
              className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] py-2 pr-8 pl-10 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--text-muted)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Live Session Summary */}
        {pulled.length > 0 && (
          <div className="border-b border-[var(--border-soft)] bg-gradient-to-r from-[var(--accent-soft)] via-[var(--bg-surface)] to-[var(--accent-warm-soft)] px-4 py-2.5 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="tabular-nums font-bold text-[var(--text-primary)]">
                  {pulled.length} {pulled.length === 1 ? 'carta' : 'cartas'}
                </span>
                <span className="tabular-nums rounded-full bg-emerald-600/15 px-2 py-0.5 text-[11px] font-bold text-[var(--accent)]">
                  +{sessionStats.newCount} nuevas
                </span>
                <span className="tabular-nums font-extrabold text-[var(--accent-warm)]">
                  Valor: {formatUsd(sessionStats.totalUsd)} USD
                </span>
              </div>
              {sessionStats.bestPull && sessionStats.bestPull.price > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)]">
                  <Sparkles className="h-3 w-3 text-[var(--accent-warm)]" />
                  Hit: {sessionStats.bestPull.item.card.name} ({formatUsd(sessionStats.bestPull.price)})
                </span>
              )}
            </div>

            {/* Pulled chips */}
            <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
              {pulled.map((item, idx) => {
                const isNew = getQuantity(item.variantId, language) === 0;
                return (
                  <button
                    key={`${item.variantId}-${idx}`}
                    type="button"
                    onClick={() =>
                      setPulled((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-1 text-[10px] font-semibold text-[var(--text-primary)] hover:border-red-400"
                    title="Tocar para quitar del sobre"
                  >
                    <span className="font-mono text-[var(--text-muted)]">
                      {item.card.cardNumber}
                    </span>
                    <span className="max-w-[90px] truncate">{item.card.name}</span>
                    {isNew && (
                      <span className="rounded bg-emerald-500/20 px-1 text-[9px] font-bold text-[var(--accent)]">
                        NEW
                      </span>
                    )}
                    <Trash2 className="h-2.5 w-2.5 text-[var(--text-muted)]" />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Card Picker Grid */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-xs text-[var(--text-muted)]">
              <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
              <span>Cargando cartas de {activeSet?.code}...</span>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
              {filtered.map((item) => {
                const countInPack = pulled.filter((p) => p.variantId === item.variantId).length;
                const price = lookupVariantPrice(prices, item.variantId);
                const isNew = getQuantity(item.variantId, language) === 0;

                return (
                  <button
                    key={item.variantId}
                    type="button"
                    onClick={() => setPulled((prev) => [...prev, item])}
                    className="group relative flex flex-col text-left transition active:scale-95"
                  >
                    <div className="relative">
                      <CardVisual
                        card={item.card}
                        variant={item.variant}
                        owned={true}
                        compact={true}
                      />
                      {countInPack > 0 ? (
                        <span className="absolute top-1.5 right-1.5 z-10 flex h-6 min-w-6 items-center justify-center rounded-full bg-[var(--accent)] px-1.5 text-[11px] font-extrabold text-[var(--accent-fg)] shadow-md">
                          +{countInPack}
                        </span>
                      ) : (
                        <span className="absolute right-1.5 bottom-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-white opacity-85 transition group-hover:bg-[var(--accent)]">
                          <Plus className="h-3.5 w-3.5" />
                        </span>
                      )}
                      {isNew && (
                        <span className="absolute top-1.5 left-1.5 z-10 rounded-full bg-emerald-600/90 px-1.5 py-0.5 text-[9px] font-extrabold text-white shadow">
                          NUEVA
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-[10px] font-semibold text-[var(--text-primary)]">
                      {item.card.name}
                    </p>
                    <p className="truncate text-[9px] text-[var(--text-muted)]">
                      {item.card.cardNumber}
                      {price !== null ? ` · ${formatUsd(price)}` : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer CTA */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 py-3 sm:px-5">
          <button
            type="button"
            disabled={pulled.length === 0}
            onClick={() => setPulled([])}
            className="text-xs font-semibold text-[var(--text-muted)] transition hover:text-red-500 disabled:opacity-40"
          >
            Limpiar sobre
          </button>

          <button
            type="button"
            disabled={pulled.length === 0 || saving}
            onClick={handleSavePack}
            className="ohara-tactile inline-flex items-center gap-2 rounded-full border-emerald-700/30 bg-[var(--accent)] px-5 py-2.5 text-xs font-bold text-[var(--accent-fg)] disabled:opacity-40"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            Guardar en mi colección (+{pulled.length})
          </button>
        </div>
      </div>
    </div>
  );
}
