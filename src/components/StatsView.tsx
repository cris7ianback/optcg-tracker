import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BarChart3,
  CheckCircle2,
  Loader2,
  Lock,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { findCardVariantsByIds } from '../services/optcgApi';
import { formatUsd } from '../services/priceService';
import type {
  CardColor,
  CardLanguage,
  CardSet,
  CollectionMap,
  FlattenedVariant,
  Rarity,
} from '../types/tcg';

interface StatsViewProps {
  collection: CollectionMap;
  language: CardLanguage;
  sets: CardSet[];
  setTotals: Record<string, number>;
  totalValueUsd: number;
  onBack: () => void;
  onSelectSet: (set: CardSet) => void;
}

const COLOR_META: Record<CardColor, { label: string; bar: string; dot: string }> = {
  Red: { label: 'Rojo', bar: 'bg-red-500', dot: 'bg-red-500' },
  Green: { label: 'Verde', bar: 'bg-emerald-500', dot: 'bg-emerald-500' },
  Blue: { label: 'Azul', bar: 'bg-sky-500', dot: 'bg-sky-500' },
  Purple: { label: 'Morado', bar: 'bg-purple-500', dot: 'bg-purple-500' },
  Black: { label: 'Negro', bar: 'bg-stone-600 dark:bg-stone-400', dot: 'bg-stone-600 dark:bg-stone-400' },
  Yellow: { label: 'Amarillo', bar: 'bg-amber-400', dot: 'bg-amber-400' },
};

const RARITY_ORDER: Rarity[] = ['L', 'SEC', 'SP', 'TR', 'SR', 'R', 'UC', 'C', 'P'];

export function StatsView({
  collection,
  language,
  sets,
  setTotals,
  totalValueUsd,
  onBack,
  onSelectSet,
}: StatsViewProps) {
  const [resolved, setResolved] = useState<FlattenedVariant[]>([]);
  const [loading, setLoading] = useState(true);

  const ownedEntries = useMemo(() => {
    const suffix = `::${language}`;
    const list: Array<{ variantId: string; qty: number }> = [];
    for (const [key, qty] of Object.entries(collection)) {
      if (qty > 0 && key.endsWith(suffix)) {
        list.push({ variantId: key.slice(0, -suffix.length), qty });
      }
    }
    return list;
  }, [collection, language]);

  const ownedIdsKey = useMemo(
    () => ownedEntries.map((e) => e.variantId).join('|'),
    [ownedEntries]
  );

  useEffect(() => {
    if (!ownedIdsKey) {
      setResolved([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    findCardVariantsByIds(ownedIdsKey.split('|'), language, sets).then((items) => {
      if (cancelled) return;
      setResolved(items);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [ownedIdsKey, language, sets]);

  const stats = useMemo(() => {
    const colorCounts: Record<CardColor, number> = {
      Red: 0,
      Green: 0,
      Blue: 0,
      Purple: 0,
      Black: 0,
      Yellow: 0,
    };
    const rarityCounts: Partial<Record<Rarity, number>> = {};
    let altArtCount = 0;

    for (const item of resolved) {
      for (const c of item.card.colors) {
        colorCounts[c] = (colorCounts[c] ?? 0) + 1;
      }
      rarityCounts[item.card.rarity] = (rarityCounts[item.card.rarity] ?? 0) + 1;
      if (item.variant.isAltArt) altArtCount += 1;
    }

    const totalUnique = ownedEntries.length;
    const totalCopies = ownedEntries.reduce((acc, e) => acc + e.qty, 0);
    const duplicateUnique = ownedEntries.filter((e) => e.qty > 1).length;

    // Set progress & 100% completed sets
    const ownedBySet: Record<string, number> = {};
    for (const e of ownedEntries) {
      const prefix = e.variantId.split('-')[0]?.toUpperCase();
      if (prefix) ownedBySet[prefix] = (ownedBySet[prefix] ?? 0) + 1;
    }

    const setProgress = sets
      .map((s) => {
        const owned = ownedBySet[s.id] ?? 0;
        const total = setTotals[s.id] ?? 0;
        const pct = total > 0 ? Math.min(100, Math.round((owned / total) * 100)) : 0;
        return { set: s, owned, total, pct };
      })
      .filter((x) => x.owned > 0)
      .sort((a, b) => b.pct - a.pct || b.owned - a.owned);

    const completedSetsCount = setProgress.filter((x) => x.total > 0 && x.owned >= x.total).length;

    const badges = [
      {
        id: 'first',
        emoji: '🌱',
        title: 'Primer Paso',
        desc: 'Registra tu primera carta',
        unlocked: totalUnique >= 1,
        progress: `${Math.min(totalUnique, 1)}/1`,
      },
      {
        id: '100',
        emoji: '📚',
        title: 'Aprendiz de Ohara',
        desc: '100 cartas únicas',
        unlocked: totalUnique >= 100,
        progress: `${Math.min(totalUnique, 100)}/100`,
      },
      {
        id: '500',
        emoji: '🧭',
        title: 'Navegante',
        desc: '500 cartas únicas',
        unlocked: totalUnique >= 500,
        progress: `${Math.min(totalUnique, 500)}/500`,
      },
      {
        id: '1000',
        emoji: '👑',
        title: 'Erudito de Ohara',
        desc: '1.000 cartas únicas',
        unlocked: totalUnique >= 1000,
        progress: `${Math.min(totalUnique, 1000)}/1.000`,
      },
      {
        id: 'island100',
        emoji: '🏝️',
        title: 'Isla Conquistada',
        desc: 'Completa 1 edición al 100%',
        unlocked: completedSetsCount >= 1,
        progress: `${completedSetsCount} completadas`,
      },
      {
        id: 'alt25',
        emoji: '✨',
        title: 'Cazador de Alt Arts',
        desc: '25 variantes Alt Art / SP',
        unlocked: altArtCount >= 25,
        progress: `${Math.min(altArtCount, 25)}/25`,
      },
      {
        id: 'value500',
        emoji: '💰',
        title: 'Tesoro Pirata',
        desc: 'Colección sobre $500 USD',
        unlocked: totalValueUsd >= 500,
        progress: formatUsd(totalValueUsd),
      },
      {
        id: 'trade50',
        emoji: '🤝',
        title: 'Mercader del Mar',
        desc: '50 cartas repetidas para cambio',
        unlocked: duplicateUnique >= 50,
        progress: `${Math.min(duplicateUnique, 50)}/50`,
      },
    ];

    const maxColorCount = Math.max(1, ...Object.values(colorCounts));

    return {
      colorCounts,
      maxColorCount,
      rarityCounts,
      altArtCount,
      totalUnique,
      totalCopies,
      duplicateUnique,
      completedSetsCount,
      topSets: setProgress.slice(0, 6),
      badges,
      unlockedBadges: badges.filter((b) => b.unlocked).length,
    };
  }, [resolved, ownedEntries, sets, setTotals, totalValueUsd]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="ohara-tactile inline-flex items-center gap-1.5 rounded-full border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Mapa
          </button>
          <div>
            <h1 className="font-display flex items-center gap-2 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
              <BarChart3 className="h-6 w-6 text-[var(--accent)]" />
              Estadísticas y Logros
            </h1>
            <p className="text-xs text-[var(--text-muted)]">
              Resumen de tu colección {language} · {stats.unlockedBadges}/{stats.badges.length} medallas desbloqueadas
            </p>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        <div className="ohara-tactile rounded-2xl border-[var(--border-soft)] bg-[var(--bg-surface)] p-3.5">
          <p className="text-[10px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
            Cartas únicas
          </p>
          <p className="tabular-nums mt-1 text-xl font-extrabold text-[var(--accent)]">
            {stats.totalUnique.toLocaleString()}
          </p>
          <p className="tabular-nums text-[10px] text-[var(--text-muted)]">
            {stats.totalCopies.toLocaleString()} copias totales
          </p>
        </div>

        <div className="ohara-tactile rounded-2xl border-[var(--border-soft)] bg-[var(--bg-surface)] p-3.5">
          <p className="text-[10px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
            Alt Arts / SP
          </p>
          <p className="tabular-nums mt-1 flex items-center gap-1 text-xl font-extrabold text-[var(--accent-warm)]">
            <Sparkles className="h-4 w-4" />
            {stats.altArtCount.toLocaleString()}
          </p>
          <p className="text-[10px] text-[var(--text-muted)]">Variantes especiales</p>
        </div>

        <div className="ohara-tactile rounded-2xl border-[var(--border-soft)] bg-[var(--bg-surface)] p-3.5">
          <p className="text-[10px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
            Islas al 100%
          </p>
          <p className="tabular-nums mt-1 text-xl font-extrabold text-[var(--text-primary)]">
            {stats.completedSetsCount}
          </p>
          <p className="text-[10px] text-[var(--text-muted)]">Ediciones completas</p>
        </div>

        <div className="ohara-tactile rounded-2xl border-[var(--border-soft)] bg-[var(--bg-surface)] p-3.5">
          <p className="text-[10px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
            Repetidas
          </p>
          <p className="tabular-nums mt-1 text-xl font-extrabold text-[var(--text-primary)]">
            {stats.duplicateUnique.toLocaleString()}
          </p>
          <p className="text-[10px] text-[var(--text-muted)]">Listas para cambio</p>
        </div>
      </div>

      {/* Achievements / Medals */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]">
            <Award className="h-5 w-5 text-[var(--accent-warm)]" />
            Medallas de Coleccionista
          </h2>
          <span className="tabular-nums rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent)]">
            {stats.unlockedBadges} / {stats.badges.length}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {stats.badges.map((badge) => (
            <div
              key={badge.id}
              className={[
                'relative rounded-2xl border-2 p-3.5 transition',
                badge.unlocked
                  ? 'border-emerald-500/35 bg-[var(--bg-surface)] shadow-[0_3px_0_var(--border-soft)]'
                  : 'border-[var(--border-soft)]/70 bg-[var(--bg-subtle)]/60 opacity-65',
              ].join(' ')}
            >
              <div className="flex items-start justify-between">
                <span className="text-2xl leading-none">{badge.emoji}</span>
                {badge.unlocked ? (
                  <CheckCircle2 className="h-4 w-4 text-[var(--accent)]" />
                ) : (
                  <Lock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                )}
              </div>
              <p className="mt-2 text-xs font-bold text-[var(--text-primary)]">{badge.title}</p>
              <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">{badge.desc}</p>
              <p className="tabular-nums mt-2 text-[10px] font-semibold text-[var(--accent)]">
                {badge.progress}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Distributions */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-xs text-[var(--text-muted)]">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
          <span>Calculando distribución por color y rareza...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* By Color */}
          <section className="ohara-card-shadow rounded-3xl border-2 border-[var(--border-soft)] bg-[var(--bg-surface)] p-5">
            <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
              Distribución por Color
            </h3>
            <div className="mt-4 space-y-3">
              {(Object.keys(COLOR_META) as CardColor[]).map((c) => {
                const count = stats.colorCounts[c];
                const pct = Math.round((count / stats.maxColorCount) * 100);
                return (
                  <div key={c} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 font-semibold text-[var(--text-secondary)]">
                        <span className={`h-2.5 w-2.5 rounded-full ${COLOR_META[c].dot}`} />
                        {COLOR_META[c].label}
                      </span>
                      <span className="tabular-nums font-bold text-[var(--text-primary)]">
                        {count.toLocaleString()}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${COLOR_META[c].bar}`}
                        style={{ width: `${count > 0 ? Math.max(4, pct) : 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* By Rarity + Top Sets */}
          <section className="ohara-card-shadow flex flex-col justify-between gap-5 rounded-3xl border-2 border-[var(--border-soft)] bg-[var(--bg-surface)] p-5">
            <div>
              <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                Cartas por Rareza
              </h3>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {RARITY_ORDER.map((r) => {
                  const count = stats.rarityCounts[r] ?? 0;
                  return (
                    <div
                      key={r}
                      className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/70 px-3 py-2 text-center"
                    >
                      <p className="text-[10px] font-extrabold tracking-wider text-[var(--text-muted)]">
                        {r}
                      </p>
                      <p className="tabular-nums mt-0.5 text-sm font-extrabold text-[var(--text-primary)]">
                        {count.toLocaleString()}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {stats.topSets.length > 0 && (
              <div>
                <h3 className="font-display flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
                  <Trophy className="h-4 w-4 text-[var(--accent-warm)]" />
                  Tus expansiones más avanzadas
                </h3>
                <div className="mt-2.5 space-y-2">
                  {stats.topSets.map(({ set, owned, total, pct }) => (
                    <button
                      key={set.id}
                      type="button"
                      onClick={() => onSelectSet(set)}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/50 px-3 py-2 text-left text-xs transition hover:border-[var(--accent)]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="shrink-0 font-bold"
                          style={{ color: set.accentColor }}
                        >
                          {set.code}
                        </span>
                        <span className="truncate font-medium text-[var(--text-primary)]">
                          {set.name}
                        </span>
                      </div>
                      <span className="tabular-nums shrink-0 font-bold text-[var(--accent)]">
                        {total > 0 ? `${pct}% (${owned}/${total})` : `${owned}`}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
