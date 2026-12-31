import { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, Shield, Swords, Flame, Crown, RotateCw } from 'lucide-react';
import type { CardColor, CardItem, CardVariant } from '../types/tcg';

const COLOR_STYLES: Record<
  CardColor,
  { ring: string; bg: string; badge: string; gradient: string }
> = {
  Red: {
    ring: 'border-red-500/60',
    bg: 'bg-red-500/15',
    badge: 'bg-red-500/20 text-red-300 border-red-500/40',
    gradient: 'from-red-950 via-rose-900/60 to-slate-950',
  },
  Green: {
    ring: 'border-emerald-500/60',
    bg: 'bg-emerald-500/15',
    badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    gradient: 'from-emerald-950 via-teal-900/60 to-slate-950',
  },
  Blue: {
    ring: 'border-sky-500/60',
    bg: 'bg-sky-500/15',
    badge: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    gradient: 'from-sky-950 via-blue-900/60 to-slate-950',
  },
  Purple: {
    ring: 'border-purple-500/60',
    bg: 'bg-purple-500/15',
    badge: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
    gradient: 'from-purple-950 via-fuchsia-900/50 to-slate-950',
  },
  Black: {
    ring: 'border-slate-500/70',
    bg: 'bg-slate-600/25',
    badge: 'bg-slate-700/60 text-slate-200 border-slate-500/50',
    gradient: 'from-slate-900 via-zinc-900 to-black',
  },
  Yellow: {
    ring: 'border-amber-400/60',
    bg: 'bg-amber-400/15',
    badge: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
    gradient: 'from-amber-950 via-yellow-900/50 to-slate-950',
  },
};

export function getColorStyle(color: CardColor) {
  return COLOR_STYLES[color];
}

interface CardVisualProps {
  card: CardItem;
  variant: CardVariant;
  owned: boolean;
  compact?: boolean;
}

function buildFallbackChain(primaryUrl: string | undefined, fallbackUrl?: string): string[] {
  const urls: string[] = [];
  const pushUnique = (u?: string) => {
    if (u && !urls.includes(u)) urls.push(u);
  };

  pushUnique(primaryUrl);

  if (primaryUrl && primaryUrl.includes('wsrv.nl/')) {
    try {
      const parsed = new URL(primaryUrl);
      const rawTarget = parsed.searchParams.get('url');
      const width = parsed.searchParams.get('w') || '280';

      if (rawTarget) {
        // Stage 1: Official alternate host images.weserv.nl (separate rate-limit/edge pool)
        pushUnique(
          `https://images.weserv.nl/?url=${encodeURIComponent(rawTarget)}&w=${width}&q=74&output=webp`
        );

        // Stage 2: WordPress Photon global CDN (completely independent infrastructure)
        const cleanPath = rawTarget.replace(/^https?:\/\//i, '').split('?')[0];
        pushUnique(`https://i0.wp.com/${cleanPath}?w=${width}&quality=80`);

        // Stage 3: If EN Bandai image 404s (e.g. brand-new set/promo), try JP Bandai host
        if (cleanPath.startsWith('en.onepiece-cardgame.com/')) {
          const jpPath = cleanPath.replace(/^en\.onepiece-cardgame\.com\//, 'www.onepiece-cardgame.com/');
          pushUnique(
            `https://wsrv.nl/?url=${encodeURIComponent(jpPath)}&w=${width}&q=74&output=webp`
          );
        }
      }
    } catch {
      // Ignore URL parse errors
    }
  }

  pushUnique(fallbackUrl);
  return urls;
}

export function CardVisual({ card, variant, owned, compact = false }: CardVisualProps) {
  const primaryColor = card.colors[0] ?? 'Red';
  const style = COLOR_STYLES[primaryColor];
  const isManga = variant.variantType === 'Manga';
  const isSP = variant.variantType === 'SP';
  const isFoil = variant.isAltArt;

  const resolvedUrl = useMemo(() => {
    if (!variant.imageUrl) return undefined;
    if (!compact && variant.imageUrl.includes('wsrv.nl/') && variant.imageUrl.includes('&w=280')) {
      return variant.imageUrl.replace('&w=280&q=74', '&w=600&q=85');
    }
    return variant.imageUrl;
  }, [variant.imageUrl, compact]);

  const urlChain = useMemo(
    () => buildFallbackChain(resolvedUrl, variant.fallbackImageUrl),
    [resolvedUrl, variant.fallbackImageUrl]
  );

  const [attemptIdx, setAttemptIdx] = useState(0);
  const [retryNonce, setRetryNonce] = useState(0);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const retryTimerRef = useRef<number | null>(null);

  const currentSrc = urlChain[attemptIdx]
    ? retryNonce > 0
      ? `${urlChain[attemptIdx]}${urlChain[attemptIdx].includes('?') ? '&' : '?'}r=${retryNonce}`
      : urlChain[attemptIdx]
    : undefined;

  useEffect(() => {
    setAttemptIdx(0);
    setRetryNonce(0);
    setImgLoaded(false);
    setImgFailed(false);
    return () => {
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
      }
    };
  }, [resolvedUrl]);

  // Handle already-cached images where onLoad may not re-fire after remount
  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setImgLoaded(true);
    }
  }, [currentSrc]);

  const handleImgError = () => {
    if (attemptIdx + 1 < urlChain.length) {
      // Short jittered backoff so concurrent rate-limit bursts don't collide again
      const delay = 250 + attemptIdx * 350 + Math.floor(Math.random() * 250);
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
      }
      retryTimerRef.current = window.setTimeout(() => {
        setAttemptIdx((prev) => prev + 1);
      }, delay);
      return;
    }
    setImgFailed(true);
  };

  const handleManualRetry = (e: React.MouseEvent) => {
    e.stopPropagation();
    setImgFailed(false);
    setImgLoaded(false);
    setAttemptIdx(0);
    setRetryNonce((n) => n + 1);
  };

  return (
    <div
      className={[
        'relative aspect-[5/7] w-full overflow-hidden rounded-xl border transition-all duration-200 select-none bg-[var(--bg-subtle)]',
        isManga
          ? 'border-amber-400 shadow-[0_0_18px_rgba(245,158,11,0.22)]'
          : isSP
          ? 'border-fuchsia-400/75 shadow-[0_0_16px_rgba(232,121,249,0.18)]'
          : isFoil
          ? 'border-amber-400/60'
          : 'border-[var(--border-soft)]',
        !owned ? 'opacity-65 saturate-50 group-hover:opacity-95 group-hover:saturate-100' : '',
      ].join(' ')}
    >
      {/* Background artwork layer */}
      {currentSrc && !imgFailed ? (
        <>
          {!imgLoaded && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[var(--bg-subtle)] p-3 text-center">
              <div className="skeleton-shimmer absolute inset-0" />
              <span className="relative text-[10px] font-semibold tracking-wider text-[var(--text-muted)]">
                {card.cardNumber}
              </span>
              <span className="relative mt-1 line-clamp-2 text-[11px] font-medium text-[var(--text-secondary)]">
                {card.name}
              </span>
            </div>
          )}
          <img
            ref={imgRef}
            src={currentSrc}
            alt={`${card.name} — ${variant.label}`}
            className={`h-full w-full object-cover transition-opacity duration-300 ${
              imgLoaded ? 'opacity-100' : 'opacity-0'
            }`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => setImgLoaded(true)}
            onError={handleImgError}
          />
          {isFoil && imgLoaded && (
            <div className="foil-shimmer pointer-events-none absolute inset-0 opacity-55" />
          )}
        </>
      ) : (
        <div
          className={[
            'flex h-full w-full flex-col justify-between p-2.5',
            isManga ? 'manga-bg' : `bg-gradient-to-br ${style.gradient}`,
          ].join(' ')}
        >
          {/* Foil shimmer overlay for Alt Art / Parallel / SP / Manga */}
          {isFoil && <div className="foil-shimmer pointer-events-none absolute inset-0" />}

          {/* Manual retry pill if all CDNs failed (e.g. offline/flaky mobile signal) */}
          {resolvedUrl && (
            <span
              role="button"
              tabIndex={0}
              onClick={handleManualRetry}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleManualRetry(e as unknown as React.MouseEvent);
                }
              }}
              className="absolute right-2 bottom-2 z-20 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-1 text-[10px] font-semibold text-white/90 backdrop-blur-xs transition hover:bg-black/90"
              title="Reintentar cargar imagen"
            >
              <RotateCw className="h-3 w-3" />
              Reintentar
            </span>
          )}

          {/* Top row: Cost/Life & Power */}
          <div className="relative z-10 flex items-start justify-between gap-1">
            <div className="flex items-center gap-1">
              {card.cardType === 'Leader' && card.life !== undefined ? (
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-amber-300/60 bg-slate-950/85 text-xs font-black text-amber-300 shadow">
                  {card.life}
                </span>
              ) : card.cost !== undefined ? (
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/25 bg-slate-950/85 text-xs font-black text-white shadow">
                  {card.cost}
                </span>
              ) : null}
              <span className="rounded bg-slate-950/75 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-slate-300 uppercase">
                {card.cardType}
              </span>
            </div>

            {card.power !== undefined && (
              <span className="rounded-md border border-white/15 bg-slate-950/85 px-1.5 py-0.5 text-[11px] font-extrabold text-white">
                {card.power}
              </span>
            )}
          </div>

          {/* Center Emblem */}
          <div className="relative z-10 my-auto flex flex-col items-center justify-center text-center">
            <div
              className={[
                'mb-2 flex items-center justify-center rounded-full border bg-slate-950/60 backdrop-blur-xs',
                compact ? 'h-11 w-11' : 'h-14 w-14',
                isManga
                  ? 'border-amber-300/80 text-amber-300'
                  : isSP
                  ? 'border-fuchsia-300/80 text-fuchsia-300'
                  : 'border-white/20 text-white/85',
              ].join(' ')}
            >
              {card.cardType === 'Leader' ? (
                <Crown className={compact ? 'h-5 w-5' : 'h-7 w-7'} />
              ) : isManga || isSP ? (
                <Sparkles className={compact ? 'h-5 w-5' : 'h-7 w-7'} />
              ) : card.counter ? (
                <Shield className={compact ? 'h-5 w-5' : 'h-7 w-7'} />
              ) : card.cardType === 'Event' ? (
                <Flame className={compact ? 'h-5 w-5' : 'h-7 w-7'} />
              ) : (
                <Swords className={compact ? 'h-5 w-5' : 'h-7 w-7'} />
              )}
            </div>

            {/* Variant pill */}
            {variant.isAltArt && (
              <span
                className={[
                  'mb-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold tracking-wide uppercase shadow',
                  isManga
                    ? 'bg-gradient-to-r from-amber-400 to-yellow-200 text-slate-950'
                    : isSP
                    ? 'bg-gradient-to-r from-fuchsia-500 to-pink-400 text-white'
                    : 'bg-amber-500/90 text-slate-950',
                ].join(' ')}
              >
                <Sparkles className="h-2.5 w-2.5" />
                {variant.variantType}
              </span>
            )}
          </div>

          {/* Bottom info banner */}
          <div className="relative z-10 rounded-lg border border-white/10 bg-slate-950/85 p-2 backdrop-blur-xs">
            <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-slate-400">
              <span>{card.cardNumber}</span>
              <span className="font-black text-amber-300">{card.rarity}</span>
            </div>
            <p className="mt-0.5 truncate text-xs font-extrabold text-white" title={card.name}>
              {card.name}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              {card.colors.map((c) => (
                <span
                  key={c}
                  className={`rounded border px-1 py-px text-[9px] font-bold ${COLOR_STYLES[c].badge}`}
                >
                  {c}
                </span>
              ))}
              {card.counter && (
                <span className="ml-auto text-[9px] font-bold text-cyan-300">
                  +{card.counter}
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
