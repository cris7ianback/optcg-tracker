import { Layers, Sparkles } from 'lucide-react';
import { CARD_CATALOG, CARD_SETS } from '../data/catalog';
import type { CardLanguage } from '../types/tcg';

interface SetExplorerProps {
  selectedSetId: string;
  onSelectSet: (setId: string) => void;
  language: CardLanguage;
  getQuantity: (variantId: string, language: CardLanguage) => number;
}

export function SetExplorer({
  selectedSetId,
  onSelectSet,
  language,
  getQuantity,
}: SetExplorerProps) {
  const statsBySet = CARD_SETS.map((set) => {
    const cardsInSet = CARD_CATALOG.filter((c) => c.setId === set.id);
    const variants = cardsInSet.flatMap((c) => c.variants);
    const ownedVariants = variants.filter((v) => getQuantity(v.id, language) > 0).length;
    const ownedAlts = variants.filter(
      (v) => v.isAltArt && getQuantity(v.id, language) > 0
    ).length;
    const totalAlts = variants.filter((v) => v.isAltArt).length;
    const pct = variants.length > 0 ? Math.round((ownedVariants / variants.length) * 100) : 0;

    return {
      set,
      totalVariants: variants.length,
      ownedVariants,
      ownedAlts,
      totalAlts,
      pct,
    };
  });

  const totalAll = statsBySet.reduce((acc, s) => acc + s.totalVariants, 0);
  const ownedAll = statsBySet.reduce((acc, s) => acc + s.ownedVariants, 0);
  const pctAll = totalAll > 0 ? Math.round((ownedAll / totalAll) * 100) : 0;

  return (
    <section className="mb-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-bold tracking-wide text-slate-300 uppercase">
          <Layers className="h-4 w-4 text-amber-400" />
          Expansiones y progreso ({language})
        </h2>
        <span className="text-xs text-slate-400">
          {ownedAll}/{totalAll} variantes ({pctAll}%)
        </span>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:thin]">
        {/* All sets card */}
        <button
          type="button"
          onClick={() => onSelectSet('ALL')}
          className={[
            'min-w-[170px] shrink-0 rounded-2xl border p-3.5 text-left transition-all',
            selectedSetId === 'ALL'
              ? 'border-amber-400 bg-amber-400/10 shadow-[0_0_20px_rgba(251,191,36,0.12)]'
              : 'border-slate-800 bg-slate-900/80 hover:border-slate-700',
          ].join(' ')}
        >
          <div className="flex items-center justify-between">
            <span className="rounded-md bg-amber-400/15 px-2 py-0.5 text-xs font-black text-amber-300">
              TODOS
            </span>
            <span className="text-xs font-bold text-slate-300">{pctAll}%</span>
          </div>
          <p className="mt-2 text-sm font-bold text-white">Catálogo completo</p>
          <p className="text-[11px] text-slate-400">
            {ownedAll} de {totalAll} variantes
          </p>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all duration-300"
              style={{ width: `${pctAll}%` }}
            />
          </div>
        </button>

        {statsBySet.map(({ set, totalVariants, ownedVariants, ownedAlts, totalAlts, pct }) => {
          const active = selectedSetId === set.id;
          return (
            <button
              key={set.id}
              type="button"
              onClick={() => onSelectSet(set.id)}
              className={[
                'min-w-[200px] shrink-0 rounded-2xl border p-3.5 text-left transition-all',
                active
                  ? 'border-amber-400 bg-slate-900 shadow-[0_0_20px_rgba(251,191,36,0.15)]'
                  : 'border-slate-800 bg-slate-900/75 hover:border-slate-700',
              ].join(' ')}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="rounded-md px-2 py-0.5 text-xs font-black text-white"
                  style={{ backgroundColor: `${set.accentColor}33`, color: set.accentColor }}
                >
                  {set.code}
                </span>
                <span className="text-[10px] font-semibold text-slate-400">{set.series}</span>
              </div>

              <p className="mt-2 truncate text-sm font-bold text-white" title={set.name}>
                {set.name}
              </p>

              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  {ownedVariants}/{totalVariants} ({pct}%)
                </span>
                {totalAlts > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-amber-300/90">
                    <Sparkles className="h-3 w-3" />
                    {ownedAlts}/{totalAlts}
                  </span>
                )}
              </div>

              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: set.accentColor,
                  }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
