import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Search,
  Share2,
  Star,
  X,
} from 'lucide-react';
import { CardVisual } from './CardVisual';
import { findCardVariantsByIds } from '../services/optcgApi';
import {
  formatUsd,
  getTcgPlayerSearchUrl,
  lookupVariantPrice,
  type PriceMap,
} from '../services/priceService';
import {
  formatPlainTextShareList,
  type SharePayload,
} from '../services/shareService';
import type { CardItem, CardSet, FlattenedVariant } from '../types/tcg';

interface SharedListViewProps {
  payload: SharePayload;
  sets: CardSet[];
  prices: PriceMap;
  onExit: () => void;
  onOpenDetail: (card: CardItem, variantId: string) => void;
}

export function SharedListView({
  payload,
  sets,
  prices,
  onExit,
  onOpenDetail,
}: SharedListViewProps) {
  const [items, setItems] = useState<FlattenedVariant[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [copiedText, setCopiedText] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    findCardVariantsByIds(payload.ids, payload.language, sets).then((resolved) => {
      if (cancelled) return;
      setItems(resolved);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [payload, sets]);

  const title = useMemo(() => {
    const who = payload.ownerName?.trim();
    if (payload.type === 'wishlist') {
      return who ? `Cartas buscadas de ${who}` : 'Cartas buscadas (★)';
    }
    if (payload.type === 'duplicates') {
      const setLabel = payload.setCode ? ` — ${payload.setCode}` : '';
      return who
        ? `Repetidas para cambio de ${who}${setLabel}`
        : `Cartas repetidas para cambio${setLabel}`;
    }
    const setLabel = payload.setCode
      ? `${payload.setCode}${payload.setName ? ` · ${payload.setName}` : ''}`
      : 'Colección';
    return who ? `Faltantes de ${who} — ${setLabel}` : `Cartas faltantes — ${setLabel}`;
  }, [payload]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(({ card, variant }) =>
      `${card.name} ${card.cardNumber} ${variant.label} ${card.setId}`
        .toLowerCase()
        .includes(q)
    );
  }, [items, query]);

  const totalUsd = useMemo(() => {
    let sum = 0;
    for (const item of items) {
      const p = lookupVariantPrice(prices, item.variantId);
      if (p !== null) sum += p;
    }
    return sum;
  }, [items, prices]);

  const handleCopyText = async () => {
    const text = formatPlainTextShareList(title, items, prices, window.location.href);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 2000);
    } catch {
      window.prompt('Copiá la lista:', text);
    }
  };

  return (
    <div className="space-y-6">
      {/* Shared Banner Header */}
      <div className="ohara-card-shadow relative overflow-hidden rounded-3xl border-2 border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 shadow-[0_4px_0_var(--border-soft)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-[var(--accent-soft)] px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-[var(--accent)] uppercase">
              {payload.type === 'wishlist' ? (
                <Star className="h-3 w-3 fill-current" />
              ) : (
                <Share2 className="h-3 w-3" />
              )}
              {payload.type === 'duplicates' ? 'Lista de cambio / venta' : 'Lista compartida'} ·{' '}
              {payload.language}
            </span>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
              {title}
            </h1>
            <p className="text-xs text-[var(--text-muted)]">
              {items.length} {items.length === 1 ? 'carta' : 'cartas'} en esta lista
              {totalUsd > 0 ? ` · Valor estimado ${formatUsd(totalUsd)} USD en TCGPlayer` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyText}
              className="ohara-tactile inline-flex items-center gap-1.5 rounded-full border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-bold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
            >
              {copiedText ? (
                <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedText ? 'Copiada' : 'Copiar texto'}
            </button>

            <button
              type="button"
              onClick={onExit}
              className="ohara-tactile inline-flex items-center gap-1.5 rounded-full border-emerald-700/30 bg-[var(--accent)] px-4 py-2 text-xs font-bold text-[var(--accent-fg)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Ir a mi Biblioteca
            </button>
          </div>
        </div>
      </div>

      {/* Filter input */}
      {!loading && items.length > 6 && (
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar en esta lista por nombre o código..."
            className="w-full rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] py-2.5 pr-10 pl-11 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none shadow-xs transition focus:border-[var(--accent)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute top-1/2 right-3.5 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              aria-label="Limpiar filtro"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* Grid */}
      {loading ? (
        <div className="flex flex-col items-center justify-center gap-2 py-20 text-xs text-[var(--text-muted)]">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
          <span>Cargando cartas de la lista compartida...</span>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[var(--border-strong)] py-16 text-center text-xs text-[var(--text-muted)]">
          No hay cartas que coincidan con ese filtro.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filteredItems.map((item) => {
            const unitPrice = lookupVariantPrice(prices, item.variantId);
            return (
              <article key={item.variantId} className="group flex flex-col gap-2">
                <div className="relative transition-transform duration-200 group-hover:-translate-y-1">
                  <button
                    type="button"
                    onClick={() => onOpenDetail(item.card, item.variantId)}
                    className="ohara-card-shadow block w-full rounded-xl text-left focus:outline-none"
                  >
                    <CardVisual
                      card={item.card}
                      variant={item.variant}
                      owned={true}
                      compact={true}
                    />
                  </button>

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

                <div className="min-w-0 px-0.5">
                  <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {item.card.name}
                  </p>
                  <p className="truncate text-[10px] text-[var(--text-muted)]">
                    {item.card.cardNumber}
                    {item.variant.isAltArt ? ` · ${item.variant.label}` : ''}
                    {unitPrice !== null ? (
                      <span className="ml-1 font-semibold text-[var(--accent-warm)]">
                        · {formatUsd(unitPrice)}
                      </span>
                    ) : null}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
