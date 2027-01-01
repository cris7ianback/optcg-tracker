import { useMemo, useState } from 'react';
import { Check, Loader2, Trophy } from 'lucide-react';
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

const TABS: Array<{ id: SeaTab; label: string; shortLabel: string; subtitle: string }> = [
  { id: 'booster', label: 'Grand Line', shortLabel: 'Grand Line', subtitle: 'Boosters (OP)' },
  { id: 'special', label: 'Islas Especiales', shortLabel: 'Especiales', subtitle: 'EB · PRB · PROMO · PRIZE' },
  { id: 'starter', label: 'Puertos Iniciales', shortLabel: 'Starters', subtitle: 'Starter Decks (ST)' },
];

interface MapPoint {
  set: CardSet;
  x: number; // 0..1000
  y: number; // pixels in SVG viewBox
  ownedCount: number;
  cachedTotal: number | null;
  pct: number;
  isComplete: boolean;
}

interface RouteSegment {
  key: string;
  d: string;
  completed: boolean;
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

  const seaCounts = useMemo(() => {
    let booster = 0;
    let special = 0;
    let starter = 0;
    for (const s of sets) {
      if (s.series === 'Booster') booster += 1;
      else if (s.series === 'Starter Deck') starter += 1;
      else special += 1;
    }
    return { booster, special, starter };
  }, [sets]);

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

  // Compute serpentine Grand Line island coordinates & individual route segments
  const { points, segments, mapHeight } = useMemo(() => {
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
      const ownedCount = ownedBySetId[set.id] ?? 0;
      const cachedTotal = setTotals[set.id] ?? null;
      const pct =
        cachedTotal && cachedTotal > 0
          ? Math.min(100, Math.round((ownedCount / cachedTotal) * 100))
          : ownedCount > 0
          ? 12
          : 0;
      const isComplete = Boolean(cachedTotal && cachedTotal > 0 && ownedCount >= cachedTotal);

      return {
        set,
        x,
        y,
        ownedCount,
        cachedTotal,
        pct,
        isComplete,
      };
    });

    // Build individual smooth cubic bezier SVG segments between consecutive islands
    // Each segment lights up green when its origin island reaches 100%!
    const segs: RouteSegment[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const prev = pts[i];
      const next = pts[i + 1];
      const sameRow = Math.abs(next.y - prev.y) < 60;
      let d = '';
      if (sameRow) {
        const midX = (prev.x + next.x) / 2;
        d = `M ${prev.x} ${prev.y} C ${midX} ${prev.y}, ${midX} ${next.y}, ${next.x} ${next.y}`;
      } else {
        const edgeX = prev.x > 500 ? 965 : 35;
        d = `M ${prev.x} ${prev.y} C ${edgeX} ${prev.y}, ${edgeX} ${next.y}, ${next.x} ${next.y}`;
      }
      segs.push({
        key: `${prev.set.id}->${next.set.id}`,
        d,
        completed: prev.isComplete,
      });
    }

    const totalRows = Math.max(1, Math.ceil(visibleSets.length / cols));
    const height = topPadding + (totalRows - 1) * rowSpacing + 115;

    return { points: pts, segments: segs, mapHeight: height };
  }, [visibleSets, ownedBySetId, setTotals]);

  return (
    <section className="space-y-5">
      {/* Minimalist Sea Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="grid w-full grid-cols-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-1 shadow-2xs sm:inline-flex sm:w-auto sm:rounded-full">
          {TABS.map((tab) => {
            const active = activeSea === tab.id;
            const count = seaCounts[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSea(tab.id)}
                className={[
                  'inline-flex items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold transition-all sm:gap-1.5 sm:rounded-full sm:px-4 sm:text-xs',
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs ring-1 ring-[var(--border-soft)]/70'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]',
                ].join(' ')}
              >
                <span className="truncate sm:hidden">{tab.shortLabel}</span>
                <span className="hidden sm:inline">{tab.label}</span>
                {count > 0 && (
                  <span
                    className={`tabular-nums shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'bg-[var(--bg-pill)] text-[var(--text-muted)]'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <p className="hidden text-xs font-medium text-[var(--text-muted)] sm:block">
          {TABS.find((t) => t.id === activeSea)?.subtitle}
        </p>
      </div>

      {/* Minimalist Nautical Map Canvas */}
      <div className="map-grid-bg ohara-card-shadow relative overflow-hidden rounded-3xl border-2 border-[var(--border-soft)] shadow-[0_4px_0_var(--border-soft)]">
        {/* Hand-drawn Nautical Compass Rose Watermark */}
        <div className="pointer-events-none absolute top-4 right-5 flex items-center gap-2.5 text-[var(--text-muted)] opacity-35">
          <div className="text-right">
            <span className="block text-[9px] font-bold tracking-[0.28em] uppercase">
              Grand Line
            </span>
            <span className="block text-[8px] font-semibold tracking-[0.2em] uppercase opacity-80">
              Carta Náutica
            </span>
          </div>
          <svg
            viewBox="0 0 64 64"
            className="h-11 w-11"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          >
            <circle cx="32" cy="32" r="24" strokeDasharray="3 3" />
            <circle cx="32" cy="32" r="18" />
            <path d="M32 4 L36 26 L58 32 L36 38 L32 60 L28 38 L6 32 L28 26 Z" fill="currentColor" fillOpacity="0.14" />
            <path d="M32 4 L36 26 L32 32 Z" fill="currentColor" fillOpacity="0.5" />
            <circle cx="32" cy="32" r="3.5" fill="currentColor" />
          </svg>
        </div>

        {/* Subtle hand-drawn wave doodles */}
        <svg
          className="pointer-events-none absolute bottom-4 left-5 h-6 w-28 text-[#20A4D8] opacity-25"
          viewBox="0 0 120 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        >
          <path d="M4 10 Q 14 2, 24 10 T 44 10 T 64 10 T 84 10" />
          <path d="M22 19 Q 32 11, 42 19 T 62 19 T 82 19 T 102 19" />
        </svg>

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
                {/* Route SVG — individual segments turn emerald green when origin island is 100% */}
                <svg
                  viewBox={`0 0 1000 ${mapHeight}`}
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  {segments.map((seg) => (
                    <g key={seg.key}>
                      <path
                        d={seg.d}
                        fill="none"
                        stroke={seg.completed ? 'rgba(34, 197, 94, 0.25)' : 'var(--map-route-glow)'}
                        strokeWidth={seg.completed ? '8' : '6'}
                        strokeLinecap="round"
                      />
                      <path
                        d={seg.d}
                        fill="none"
                        stroke={seg.completed ? 'var(--accent)' : 'var(--map-route)'}
                        strokeWidth={seg.completed ? '2.8' : '1.75'}
                        strokeDasharray={seg.completed ? undefined : '5 7'}
                        strokeLinecap="round"
                      />
                    </g>
                  ))}
                </svg>

                {/* Island Nodes */}
                {points.map(({ set, x, y, ownedCount, cachedTotal, pct, isComplete }) => {
                  const radius = 32;
                  const circumference = 2 * Math.PI * radius;
                  const dashOffset = circumference - (pct / 100) * circumference;
                  const officialCover = OFFICIAL_SET_COVERS[set.id];
                  const coverUrl =
                    officialCover ?? setCovers[set.id] ?? getFallbackSetCoverUrl(set, language);
                  const ringColor = isComplete ? 'var(--accent)' : set.accentColor;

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
                      <div className="relative flex h-[76px] w-[76px] items-center justify-center rounded-full border-2 border-[var(--border-soft)] bg-[var(--bg-surface)] shadow-[0_4px_0_var(--border-soft)] transition-all duration-200 group-hover:-translate-y-1 group-hover:scale-105 group-hover:shadow-[0_6px_0_var(--border-strong)]">
                        <div className="absolute inset-2 flex items-center justify-center overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          {set.id === 'PRIZE' ? (
                            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-amber-950">
                              <Trophy className="h-7 w-7 drop-shadow-xs" />
                            </div>
                          ) : set.id === 'DON' ? (
                            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-red-500 via-rose-600 to-amber-500 text-white">
                              <span className="font-display text-xs font-extrabold tracking-tight drop-shadow-xs">
                                DON!!
                              </span>
                            </div>
                          ) : (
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
                          )}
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
                              stroke={ringColor}
                              strokeWidth="2.8"
                              strokeDasharray={circumference}
                              strokeDashoffset={dashOffset}
                              strokeLinecap="round"
                            />
                          )}
                        </svg>

                        {/* 100% Completed emerald check badge */}
                        {isComplete && (
                          <span className="absolute -top-0.5 -right-0.5 z-20 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] shadow-md ring-2 ring-[var(--map-bg)]">
                            <Check className="h-3 w-3 stroke-[3]" />
                          </span>
                        )}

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
              <div className="space-y-0">
                {points.map(({ set, ownedCount, cachedTotal, pct, isComplete }, idx) => {
                  const officialCover = OFFICIAL_SET_COVERS[set.id];
                  const coverUrl =
                    officialCover ?? setCovers[set.id] ?? getFallbackSetCoverUrl(set, language);
                  const hasNext = idx < points.length - 1;
                  return (
                    <div key={set.id} className="relative pb-3.5 last:pb-0">
                      {/* Per-segment vertical route connector — turns solid green at 100% */}
                      {hasNext && (
                        <div
                          className={[
                            'pointer-events-none absolute top-14 bottom-0 left-[23px] w-0.5',
                            isComplete
                              ? 'bg-[var(--accent)]'
                              : 'border-l border-dashed border-[var(--border-strong)]',
                          ].join(' ')}
                        />
                      )}

                      <button
                        type="button"
                        onClick={() => onSelectSet(set)}
                        onTouchStart={() => prefetchSetCards(set, language)}
                        className="group relative flex w-full items-center gap-3.5 text-left"
                      >
                        {/* Clean centered booster/deck cover thumbnail */}
                        <div
                          className="relative z-10 h-16 w-12 shrink-0 overflow-hidden rounded-xl border-2 bg-[var(--bg-surface)] shadow-sm transition group-active:scale-95"
                          style={{
                            borderColor: isComplete
                              ? 'var(--accent)'
                              : ownedCount > 0
                              ? set.accentColor
                              : 'var(--border-soft)',
                          }}
                        >
                          {set.id === 'PRIZE' ? (
                            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-amber-950">
                              <Trophy className="h-6 w-6" />
                            </div>
                          ) : set.id === 'DON' ? (
                            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-red-500 via-rose-600 to-amber-500 text-white">
                              <span className="font-display text-[11px] font-extrabold tracking-tight">
                                DON!!
                              </span>
                            </div>
                          ) : (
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
                          )}
                          {isComplete && (
                            <span className="absolute top-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] shadow">
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                            </span>
                          )}
                        </div>

                        <div className="min-w-0 flex-1 rounded-2xl border border-[var(--border-soft)]/80 bg-[var(--bg-surface)]/85 px-3.5 py-2.5 shadow-2xs backdrop-blur-xs transition group-active:scale-[0.99]">
                          <div className="flex items-center gap-2">
                            <span
                              className="shrink-0 rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-bold tracking-wide"
                              style={{ color: isComplete ? 'var(--accent)' : set.accentColor }}
                            >
                              {set.code}
                            </span>
                            <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                              {set.name}
                            </p>
                          </div>
                          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                            <span className="tabular-nums">
                              {ownedCount > 0
                                ? cachedTotal
                                  ? `${ownedCount} de ${cachedTotal} variantes`
                                  : `${ownedCount} variantes`
                                : 'Explorar isla →'}
                            </span>
                            {ownedCount > 0 && cachedTotal && (
                              <span className="tabular-nums font-bold text-[var(--accent)]">
                                {pct}%
                              </span>
                            )}
                          </div>
                          {ownedCount > 0 && cachedTotal && (
                            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: isComplete ? 'var(--accent)' : set.accentColor,
                                }}
                              />
                            </div>
                          )}
                        </div>
                      </button>
                    </div>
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
