import { useMemo, useState } from 'react';
import { Compass, Loader2 } from 'lucide-react';
import { OFFICIAL_SET_COVERS } from '../data/setCovers';
import { getFallbackSetCoverUrl, prefetchSetCards } from '../services/optcgApi';
import type { CardLanguage, CardSet, CollectionMap } from '../types/tcg';

type SeaTab = 'booster' | 'special' | 'starter';

interface WorldMapProps {
  sets: CardSet[];
  setTotals: Record<string, number>;
  setCovers: Record<string, string>;
  loadingSets: boolean;
  language: CardLanguage;
  collection: CollectionMap;
  onSelectSet: (set: CardSet) => void;
}

const TABS: Array<{ id: SeaTab; label: string; subtitle: string }> = [
  { id: 'booster', label: 'Grand Line', subtitle: 'Boosters (OP)' },
  { id: 'special', label: 'Islas Especiales', subtitle: 'EB · PRB · PROMO' },
  { id: 'starter', label: 'Puertos Iniciales', subtitle: 'Starter Decks (ST)' },
];

interface MapPoint {
  set: CardSet;
  x: number; // 0..1000
  y: number; // pixels in SVG viewBox
  ownedCount: number;
  cachedTotal: number | null;
}

export function WorldMap({
  sets,
  setTotals,
  setCovers,
  loadingSets,
  language,
  collection,
  onSelectSet,
}: WorldMapProps) {
  const [activeSea, setActiveSea] = useState<SeaTab>('booster');

  // Count owned unique variants per set prefix directly from collection
  const ownedBySetId = useMemo(() => {
    const counts: Record<string, number> = {};
    const suffix = `::${language}`;
    for (const [key, qty] of Object.entries(collection)) {
      if (qty <= 0 || !key.endsWith(suffix)) continue;
      const variantId = key.slice(0, -suffix.length);
      const prefix = variantId.split('-')[0]?.toUpperCase();
      if (prefix) {
        counts[prefix] = (counts[prefix] ?? 0) + 1;
      }
    }
    return counts;
  }, [collection, language]);

  const visibleSets = useMemo(() => {
    return sets.filter((s) => {
      if (activeSea === 'booster') return s.series === 'Booster';
      if (activeSea === 'special') {
        return (
          s.series === 'Extra Booster' ||
          s.series === 'Premium Booster' ||
          s.series === 'Promo'
        );
      }
      return s.series === 'Starter Deck';
    });
  }, [sets, activeSea]);

  // Compute serpentine Grand Line island coordinates (4 per row on desktop viewBox 1000px wide)
  const { points, pathD, mapHeight } = useMemo(() => {
    const cols = 4;
    const xPositions = [130, 375, 625, 870];
    const rowSpacing = 164;
    const topPadding = 112;

    const pts: MapPoint[] = visibleSets.map((set, idx) => {
      const row = Math.floor(idx / cols);
      const colInRow = idx % cols;
      const isReversed = row % 2 === 1;
      const col = isReversed ? cols - 1 - colInRow : colInRow;

      // Subtle organic vertical wave so it feels like a real sea route, not a rigid table
      const waveOffset = colInRow % 2 === 0 ? -12 : 12;
      const x = xPositions[col];
      const y = topPadding + row * rowSpacing + waveOffset;

      return {
        set,
        x,
        y,
        ownedCount: ownedBySetId[set.id] ?? 0,
        cachedTotal: setTotals[set.id] ?? null,
      };
    });

    // Build smooth cubic bezier SVG path connecting consecutive islands
    let d = '';
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (i === 0) {
        d += `M ${p.x} ${p.y}`;
      } else {
        const prev = pts[i - 1];
        const sameRow = Math.abs(p.y - prev.y) < 60;
        if (sameRow) {
          const midX = (prev.x + p.x) / 2;
          d += ` C ${midX} ${prev.y}, ${midX} ${p.y}, ${p.x} ${p.y}`;
        } else {
          // Smooth U-turn curve to the next row
          const edgeX = prev.x > 500 ? 965 : 35;
          d += ` C ${edgeX} ${prev.y}, ${edgeX} ${p.y}, ${p.x} ${p.y}`;
        }
      }
    }

    const totalRows = Math.max(1, Math.ceil(visibleSets.length / cols));
    const height = topPadding + (totalRows - 1) * rowSpacing + 115;

    return { points: pts, pathD: d, mapHeight: height };
  }, [visibleSets, ownedBySetId, setTotals]);

  return (
    <section className="space-y-5">
      {/* Minimalist Sea Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-1">
          {TABS.map((tab) => {
            const active = activeSea === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSea(tab.id)}
                className={[
                  'rounded-full px-4 py-1.5 text-xs font-semibold transition-all',
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]',
                ].join(' ')}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          {TABS.find((t) => t.id === activeSea)?.subtitle} · {visibleSets.length} islas
        </p>
      </div>

      {/* Minimalist Nautical Map Canvas */}
      <div className="map-grid-bg relative overflow-hidden rounded-3xl border border-[var(--border-soft)]">
        {/* Subtle compass watermark */}
        <div className="pointer-events-none absolute top-5 right-6 flex items-center gap-2 text-[var(--text-muted)] opacity-45">
          <Compass className="h-5 w-5" />
          <span className="text-[10px] font-semibold tracking-[0.25em] uppercase">
            Grand Line
          </span>
        </div>

        {loadingSets ? (
          <div className="flex h-80 flex-col items-center justify-center gap-3 text-[var(--text-muted)]">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
            <p className="text-xs tracking-wide">Trazando ruta de expansiones...</p>
          </div>
        ) : (
          <>
            {/* Desktop / Tablet Interactive SVG Route Map */}
            <div className="hidden md:block">
              <div className="relative w-full" style={{ height: `${mapHeight}px` }}>
                {/* Route SVG */}
                <svg
                  viewBox={`0 0 1000 ${mapHeight}`}
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  {/* Soft glow under route */}
                  <path
                    d={pathD}
                    fill="none"
                    stroke="var(--map-route-glow)"
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                  {/* Minimalist dashed route path */}
                  <path
                    d={pathD}
                    fill="none"
                    stroke="var(--map-route)"
                    strokeWidth="1.75"
                    strokeDasharray="5 7"
                    strokeLinecap="round"
                  />
                </svg>

                {/* Island Nodes */}
                {points.map(({ set, x, y, ownedCount, cachedTotal }) => {
                  const pct =
                    cachedTotal && cachedTotal > 0
                      ? Math.min(100, Math.round((ownedCount / cachedTotal) * 100))
                      : ownedCount > 0
                      ? 12
                      : 0;
                  const radius = 32;
                  const circumference = 2 * Math.PI * radius;
                  const dashOffset = circumference - (pct / 100) * circumference;
                  const officialCover = OFFICIAL_SET_COVERS[set.id];
                  const coverUrl =
                    officialCover ?? setCovers[set.id] ?? getFallbackSetCoverUrl(set, language);

                  return (
                    <button
                      key={set.id}
                      type="button"
                      onClick={() => onSelectSet(set)}
                      onMouseEnter={() => prefetchSetCards(set, language)}
                      onFocus={() => prefetchSetCards(set, language)}
                      style={{
                        left: `${(x / 1000) * 100}%`,
                        top: `${y}px`,
                      }}
                      className="group absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center focus:outline-none"
                    >
                      {/* Hover % pill */}
                      {cachedTotal && cachedTotal > 0 && (
                        <span className="pointer-events-none absolute -top-6 rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-primary)] opacity-0 shadow-md transition-all duration-150 group-hover:-translate-y-0.5 group-hover:opacity-100">
                          {pct}%
                        </span>
                      )}
                      {/* Circular Island Node with Official Expansion Box/Pack Cover */}
                      <div className="relative flex h-[74px] w-[74px] items-center justify-center rounded-full bg-[var(--bg-surface)] shadow-sm transition-transform duration-200 group-hover:scale-110">
                        <div className="absolute inset-2 flex items-center justify-center overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          <img
                            src={coverUrl}
                            alt={set.name}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className={`h-full w-full transition duration-200 group-hover:scale-105 ${
                              officialCover
                                ? 'object-contain p-1.5 opacity-95 group-hover:opacity-100'
                                : 'object-cover object-top opacity-90 group-hover:opacity-100'
                            }`}
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                          />
                        </div>

                        <svg className="pointer-events-none absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 68 68">
                          <circle
                            cx="34"
                            cy="34"
                            r={radius}
                            fill="none"
                            stroke="var(--border-soft)"
                            strokeWidth="2.2"
                          />
                          {pct > 0 && (
                            <circle
                              cx="34"
                              cy="34"
                              r={radius}
                              fill="none"
                              stroke={set.accentColor}
                              strokeWidth="2.8"
                              strokeDasharray={circumference}
                              strokeDashoffset={dashOffset}
                              strokeLinecap="round"
                            />
                          )}
                        </svg>

                        {/* Hover halo */}
                        <span
                          className="pointer-events-none absolute inset-0 rounded-full opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                          style={{ boxShadow: `0 0 24px ${set.accentColor}44` }}
                        />
                      </div>

                      {/* Minimalist Island Label */}
                      <div className="mt-2 w-36 text-center">
                        <span
                          className="inline-block rounded-full bg-[var(--bg-surface)] px-2 py-px text-[10px] font-bold tracking-wide shadow-2xs ring-1 ring-[var(--border-soft)]"
                          style={{ color: set.accentColor }}
                        >
                          {set.code}
                        </span>
                        <p className="mt-0.5 truncate text-xs font-semibold text-[var(--text-secondary)] transition-colors group-hover:text-[var(--text-primary)]">
                          {set.name}
                        </p>
                        {ownedCount > 0 && (
                          <p className="mt-0.5 text-[10px] font-semibold text-[var(--accent)]">
                            {cachedTotal ? `${ownedCount}/${cachedTotal}` : `${ownedCount} cartas`}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mobile Vertical Route Map */}
            <div className="relative px-5 py-6 md:hidden">
              <div className="absolute top-10 bottom-10 left-[43px] border-l border-dashed border-[var(--border-strong)]" />
              <div className="space-y-3.5">
                {points.map(({ set, ownedCount, cachedTotal }) => {
                  const officialCover = OFFICIAL_SET_COVERS[set.id];
                  const coverUrl =
                    officialCover ?? setCovers[set.id] ?? getFallbackSetCoverUrl(set, language);
                  const pct =
                    cachedTotal && cachedTotal > 0
                      ? Math.min(100, Math.round((ownedCount / cachedTotal) * 100))
                      : 0;
                  return (
                    <button
                      key={set.id}
                      type="button"
                      onClick={() => onSelectSet(set)}
                      onTouchStart={() => prefetchSetCards(set, language)}
                      className="group relative flex w-full items-center gap-3.5 text-left"
                    >
                      {/* Clean centered booster/deck cover thumbnail */}
                      <div
                        className="relative z-10 h-16 w-12 shrink-0 overflow-hidden rounded-xl border bg-[var(--bg-surface)] shadow-sm transition group-active:scale-95"
                        style={{
                          borderColor: ownedCount > 0 ? set.accentColor : 'var(--border-soft)',
                        }}
                      >
                        <img
                          src={coverUrl}
                          alt={set.name}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className={`absolute inset-0 h-full w-full ${
                            officialCover
                              ? 'object-contain p-1'
                              : 'object-cover object-top'
                          }`}
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      </div>

                      <div className="min-w-0 flex-1 border-b border-[var(--border-soft)] pb-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="shrink-0 rounded-md bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-bold tracking-wide ring-1 ring-[var(--border-soft)]"
                            style={{ color: set.accentColor }}
                          >
                            {set.code}
                          </span>
                          <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                            {set.name}
                          </p>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                          <span>
                            {ownedCount > 0
                              ? cachedTotal
                                ? `${ownedCount} de ${cachedTotal} variantes`
                                : `${ownedCount} variantes`
                              : 'Explorar isla →'}
                          </span>
                          {ownedCount > 0 && cachedTotal && (
                            <span className="font-semibold text-[var(--accent)]">{pct}%</span>
                          )}
                        </div>
                        {ownedCount > 0 && cachedTotal && (
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${pct}%`, backgroundColor: set.accentColor }}
                            />
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
