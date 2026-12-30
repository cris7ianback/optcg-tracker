import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  Cloud,
  CloudOff,
  Download,
  History,
  Info,
  Loader2,
  Minus,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { useCollection } from './hooks/useCollection';
import { AuthModal } from './components/AuthModal';
import { CardDetailModal } from './components/CardDetailModal';
import { CardVisual } from './components/CardVisual';
import { WorldMap } from './components/WorldMap';
import {
  fetchAllSetMeta,
  fetchAllSets,
  fetchSetCards,
  flattenCards,
  getStoredSetCovers,
  getStoredSetTotals,
  searchGlobalCards,
} from './services/optcgApi';
import type {
  CardColor,
  CardItem,
  CardLanguage,
  CardSet,
  FlattenedVariant,
  OwnershipFilter,
  Rarity,
  VariantType,
} from './types/tcg';

const COLORS: Array<CardColor | 'ALL'> = ['ALL', 'Red', 'Green', 'Blue', 'Purple', 'Black', 'Yellow'];
const RARITIES: Array<Rarity | 'ALL'> = ['ALL', 'L', 'SEC', 'SR', 'R', 'UC', 'C', 'SP', 'TR', 'P'];
const VARIANT_TYPES: Array<VariantType | 'ALL'> = [
  'ALL',
  'Normal',
  'Parallel',
  'Alt Leader',
  'SP',
  'Manga',
  'Jolly Roger Foil',
];

export default function App() {
  const {
    collection,
    user,
    syncStatus,
    syncMessage,
    getQuantity,
    adjustQuantity,
    isWishlisted,
    toggleWishlist,
    exportJson,
    importJson,
    signOut,
  } = useCollection();

  const [language, setLanguage] = useState<CardLanguage>('EN');
  const [sets, setSets] = useState<CardSet[]>([]);
  const [setTotals, setSetTotals] = useState<Record<string, number>>(() => getStoredSetTotals('EN'));
  const [setCovers, setSetCovers] = useState<Record<string, string>>(() => getStoredSetCovers('EN'));
  const [loadingSets, setLoadingSets] = useState(true);

  // Global search from Map view
  const [globalQuery, setGlobalQuery] = useState('');
  const [globalResults, setGlobalResults] = useState<FlattenedVariant[]>([]);
  const [searchingGlobal, setSearchingGlobal] = useState(false);

  // Selected expansion view
  const [selectedSet, setSelectedSet] = useState<CardSet | null>(null);
  const [setCards, setSetCards] = useState<CardItem[]>([]);
  const [loadingCards, setLoadingCards] = useState(false);

  const [search, setSearch] = useState('');
  const [color, setColor] = useState<CardColor | 'ALL'>('ALL');
  const [rarity, setRarity] = useState<Rarity | 'ALL'>('ALL');
  const [variantType, setVariantType] = useState<VariantType | 'ALL'>('ALL');
  const [ownership, setOwnership] = useState<OwnershipFilter>('all');
  const [setMode, setSetMode] = useState<'master' | 'base'>('master');
  const [quickMode, setQuickMode] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const [selectedDetail, setSelectedDetail] = useState<{
    card: CardItem;
    variantId: string;
  } | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(25);
  const [justUpdatedId, setJustUpdatedId] = useState<string | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [lastSetId, setLastSetId] = useState<string | null>(() => {
    try {
      return localStorage.getItem('optcg_last_set_id');
    } catch {
      return null;
    }
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const handleAdjustWithFeedback = useCallback(
    async (variantId: string, lang: CardLanguage, delta: number) => {
      setJustUpdatedId(variantId);
      setTimeout(() => {
        setJustUpdatedId((curr) => (curr === variantId ? null : curr));
      }, 320);
      await adjustQuantity(variantId, lang, delta);
    },
    [adjustQuantity]
  );

  // Keyboard shortcut: "/" focuses search input; track scroll for back-to-top button
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        !selectedDetail &&
        !authOpen
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 480);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll);
    };
  }, [selectedDetail, authOpen]);

  // Load full list of sets for selected language (EN or JP), then hydrate exact totals & covers
  useEffect(() => {
    let active = true;
    setLoadingSets(true);
    setSetTotals(getStoredSetTotals(language));
    setSetCovers(getStoredSetCovers(language));
    setSelectedSet(null);
    setGlobalQuery('');
    setGlobalResults([]);

    fetchAllSets(language).then((loaded) => {
      if (!active) return;
      setSets(loaded);
      setLoadingSets(false);
      fetchAllSetMeta(loaded, language).then(({ totals, covers }) => {
        if (!active) return;
        if (Object.keys(totals).length > 0) setSetTotals(totals);
        if (Object.keys(covers).length > 0) setSetCovers(covers);
      });
    });

    return () => {
      active = false;
    };
  }, [language]);

  // Global search across all 5,000+ cards when typing on the Map view
  useEffect(() => {
    const trimmed = globalQuery.trim();
    if (selectedSet || trimmed.length < 2) {
      setGlobalResults([]);
      setSearchingGlobal(false);
      return;
    }

    let cancelled = false;
    setSearchingGlobal(true);
    const timer = setTimeout(() => {
      searchGlobalCards(trimmed, language, sets, 60).then((res) => {
        if (cancelled) return;
        setGlobalResults(res);
        setSearchingGlobal(false);
      });
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [globalQuery, language, sets, selectedSet]);

  // Load all cards when user selects an island/expansion on the map
  useEffect(() => {
    if (!selectedSet) {
      setSetCards([]);
      return;
    }
    let active = true;
    setLoadingCards(true);
    fetchSetCards(selectedSet, language).then((cards) => {
      if (!active) return;
      setSetCards(cards);
      setLoadingCards(false);
    });
    return () => {
      active = false;
    };
  }, [selectedSet, language]);

  const allVariantsInSet = useMemo(() => flattenCards(setCards), [setCards]);

  const filteredVariants = useMemo(() => {
    const q = search.trim().toLowerCase();

    return allVariantsInSet.filter(({ card, variant, variantId }) => {
      if (setMode === 'base' && variant.isAltArt) return false;
      if (color !== 'ALL' && !card.colors.includes(color)) return false;
      if (rarity !== 'ALL' && card.rarity !== rarity) return false;
      if (variantType !== 'ALL' && variant.variantType !== variantType) return false;

      const qty = getQuantity(variantId, language);
      if (ownership === 'owned' && qty === 0) return false;
      if (ownership === 'missing' && qty > 0) return false;
      if (ownership === 'duplicates' && qty <= 1) return false;
      if (ownership === 'wishlist' && !isWishlisted(variantId, language)) return false;

      if (q) {
        const haystack = [
          card.name,
          card.cardNumber,
          variant.label,
          variant.variantType,
          ...card.traits,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [
    allVariantsInSet,
    setMode,
    color,
    rarity,
    variantType,
    ownership,
    search,
    language,
    getQuantity,
    isWishlisted,
  ]);

  // Global minimalist summary for the Map header
  const globalStats = useMemo(() => {
    const suffix = `::${language}`;
    let unique = 0;
    let copies = 0;
    for (const [key, qty] of Object.entries(collection)) {
      if (qty > 0 && key.endsWith(suffix)) {
        unique += 1;
        copies += qty;
      }
    }
    const total = sets.reduce((acc, s) => acc + (setTotals[s.id] ?? 0), 0);
    const missing = total > 0 ? Math.max(0, total - unique) : 0;
    const pct = total > 0 ? Math.min(100, Math.round((unique / total) * 1000) / 10) : 0;
    return { unique, copies, total, missing, pct };
  }, [collection, language, sets, setTotals]);

  // Current set progress: Base Set vs Alt Arts vs Master Set
  const setProgress = useMemo(() => {
    let baseTotal = 0;
    let baseOwned = 0;
    let altTotal = 0;
    let altOwned = 0;

    for (const item of allVariantsInSet) {
      const has = getQuantity(item.variantId, language) > 0;
      if (item.variant.isAltArt) {
        altTotal += 1;
        if (has) altOwned += 1;
      } else {
        baseTotal += 1;
        if (has) baseOwned += 1;
      }
    }

    const total = setMode === 'base' ? baseTotal : baseTotal + altTotal;
    const owned = setMode === 'base' ? baseOwned : baseOwned + altOwned;
    const missing = Math.max(0, total - owned);
    const pct = total > 0 ? Math.round((owned / total) * 100) : 0;

    return {
      owned,
      missing,
      total,
      pct,
      baseOwned,
      baseTotal,
      altOwned,
      altTotal,
    };
  }, [allVariantsInSet, setMode, language, getQuantity]);

  // Reset progressive render window when set or filters change
  useEffect(() => {
    setVisibleCount(25);
  }, [selectedSet?.id, search, color, rarity, variantType, ownership, setMode]);

  // Progressive infinite scroll: load +25 cards smoothly as the user scrolls
  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || visibleCount >= filteredVariants.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((c) => Math.min(filteredVariants.length, c + 25));
        }
      },
      { rootMargin: '400px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleCount, filteredVariants.length]);

  const visibleVariants = useMemo(
    () => filteredVariants.slice(0, visibleCount),
    [filteredVariants, visibleCount]
  );

  const lastVisitedSet = useMemo(
    () => (lastSetId ? sets.find((s) => s.id === lastSetId) ?? null : null),
    [lastSetId, sets]
  );

  const activeFilterCount =
    (color !== 'ALL' ? 1 : 0) + (rarity !== 'ALL' ? 1 : 0) + (variantType !== 'ALL' ? 1 : 0);

  const handleSelectSet = (set: CardSet) => {
    setSelectedSet(set);
    setLastSetId(set.id);
    try {
      localStorage.setItem('optcg_last_set_id', set.id);
    } catch {
      // Ignore storage errors
    }
    setSearch('');
    setColor('ALL');
    setRarity('ALL');
    setVariantType('ALL');
    setOwnership('all');
    setSetMode('master');
    setShowFilters(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExport = () => {
    const data = exportJson();
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `biblioteca-ohara-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup JSON descargado');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = importJson(text);
    if (res.ok) {
      showToast(`Colección importada (${res.count} registros)`);
    } else {
      showToast(res.error ?? 'Error al importar');
    }
    e.target.value = '';
  };

  const renderCardTile = (
    { card, variant, variantId }: FlattenedVariant,
    showSetTag = false
  ) => {
    const qty = getQuantity(variantId, language);
    const wished = isWishlisted(variantId, language);
    const isFlashing = justUpdatedId === variantId;

    return (
      <article key={variantId} className="group flex flex-col">
        <div
          className={[
            'relative rounded-xl transition-all duration-200',
            isFlashing ? 'ring-2 ring-amber-400/90 scale-[1.02]' : '',
          ].join(' ')}
        >
          <button
            type="button"
            onClick={() => {
              if (quickMode && selectedSet) {
                handleAdjustWithFeedback(variantId, language, 1);
              } else {
                setSelectedDetail({ card, variantId });
              }
            }}
            className="relative w-full text-left transition-transform duration-150 focus:outline-none active:scale-[0.97]"
          >
            <CardVisual card={card} variant={variant} owned={qty > 0} compact />
            {qty > 0 && (
              <span className="absolute top-2 right-2 z-20 rounded-full bg-slate-950/90 px-2 py-0.5 text-[11px] font-bold text-amber-300 ring-1 ring-amber-400/40 backdrop-blur-xs">
                ×{qty}
              </span>
            )}
          </button>

          {/* Discreet Wishlist star (accessible on touch without hover) */}
          <button
            type="button"
            onClick={() => toggleWishlist(variantId, language)}
            className={[
              'absolute top-2 left-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-slate-950/80 backdrop-blur-xs transition sm:h-6 sm:w-6',
              wished
                ? 'opacity-100 text-amber-300 ring-1 ring-amber-400/40'
                : 'opacity-75 text-slate-300 hover:text-amber-300 sm:opacity-0 sm:group-hover:opacity-100',
            ].join(' ')}
            aria-label={`Marcar ${card.name} como buscada`}
            title={wished ? 'Quitar de buscadas' : 'Agregar a buscadas'}
          >
            <Star className={`h-3.5 w-3.5 sm:h-3 sm:w-3 ${wished ? 'fill-amber-300' : ''}`} />
          </button>

          {/* Quick-mode info button to still inspect card details */}
          {quickMode && selectedSet && (
            <button
              type="button"
              onClick={() => setSelectedDetail({ card, variantId })}
              className="absolute right-2 bottom-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-slate-950/85 text-slate-300 ring-1 ring-white/15 backdrop-blur-xs transition hover:text-white sm:h-6 sm:w-6"
              aria-label={`Ver detalle de ${card.name}`}
              title="Ver detalle"
            >
              <Info className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
            </button>
          )}
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 px-0.5">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-slate-200" title={card.name}>
              {card.name}
            </p>
            <p className="truncate text-[10px] text-slate-500">
              {showSetTag ? `${card.setId} · ` : ''}
              {card.cardNumber}
              {variant.isAltArt ? ` · ${variant.variantType}` : ''}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-1">
            <button
              type="button"
              onClick={() => handleAdjustWithFeedback(variantId, language, -1)}
              disabled={qty === 0}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-slate-300 transition hover:bg-white/10 disabled:opacity-25 sm:h-6 sm:w-6"
              aria-label={`Restar copia de ${card.name}`}
            >
              <Minus className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
            </button>
            <button
              type="button"
              onClick={() => handleAdjustWithFeedback(variantId, language, 1)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-950 transition hover:bg-white sm:h-6 sm:w-6"
              aria-label={`Sumar copia de ${card.name}`}
            >
              <Plus className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="pb-safe min-h-screen bg-[#060911] pb-24 text-slate-100">
      {/* Minimalist Top Bar (safe-area aware for Android notch/status bar) */}
      <header className="pt-safe sticky top-0 z-30 border-b border-white/[0.06] bg-[#060911]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <button
            type="button"
            onClick={() => setSelectedSet(null)}
            className="flex items-center gap-2.5 text-left transition hover:opacity-90"
          >
            <img
              src="/icon-192.png"
              alt="Biblioteca Ohara"
              className="h-8 w-8 rounded-full border border-amber-400/35 object-cover shadow-sm"
            />
            <span className="text-sm font-bold tracking-tight text-white">Biblioteca Ohara</span>
          </button>

          <div className="flex items-center gap-1.5">
            {/* Language switcher (real EN / JP Bandai catalogs) */}
            <div className="flex rounded-full border border-white/10 bg-white/[0.03] p-0.5 text-[11px] font-semibold">
              {(['EN', 'JP'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setLanguage(lang)}
                  className={`rounded-full px-2.5 py-1 transition ${
                    language === lang
                      ? 'bg-slate-100 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>

            {/* Minimal icon buttons for Backup / Import (visible on mobile & desktop) */}
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] text-slate-400 transition hover:text-white"
              title="Exportar backup JSON"
              aria-label="Exportar backup JSON"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] text-slate-400 transition hover:text-white"
              title="Importar backup JSON"
              aria-label="Importar backup JSON"
            >
              <Upload className="h-3.5 w-3.5" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleImportFile}
              className="hidden"
            />

            {/* Cloud sync pill */}
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className={[
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition',
                syncStatus === 'synced'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15'
                  : syncStatus === 'error'
                  ? 'border-red-500/30 bg-red-500/10 text-red-300'
                  : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-amber-400/40',
              ].join(' ')}
            >
              {syncStatus === 'syncing' ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : syncStatus === 'synced' ? (
                <Cloud className="h-3 w-3" />
              ) : (
                <CloudOff className="h-3 w-3 text-amber-400" />
              )}
              <span className="hidden sm:inline">{user ? 'Sincronizado' : 'Nube'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-7">
        {syncMessage && (
          <div className="mb-5 rounded-2xl border border-amber-400/20 bg-amber-400/5 px-4 py-2 text-xs text-amber-200/90">
            {syncMessage}
          </div>
        )}

        {/* VIEW 1: WORLD MAP OF EXPANSIONS + GLOBAL SEARCH */}
        {!selectedSet ? (
          <div className="space-y-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-white">
                    Mapa de Expansiones
                  </h1>
                  <p className="mt-1 text-xs text-slate-400">
                    Elegí una isla o buscá cualquier carta en todo el catálogo ({language}).
                  </p>
                </div>

                {/* Minimalist Global Summary: Tengo vs Faltan vs Total */}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-4 py-2.5 text-xs">
                  <div>
                    <p className="text-[10px] tracking-wider text-slate-500 uppercase">Tengo</p>
                    <p className="font-bold text-amber-300">
                      {globalStats.unique.toLocaleString()}
                      <span className="ml-1 font-normal text-slate-500">
                        ({globalStats.copies.toLocaleString()} copias)
                      </span>
                    </p>
                  </div>
                  <div className="h-6 w-px bg-white/[0.07]" />
                  <div>
                    <p className="text-[10px] tracking-wider text-slate-500 uppercase">Faltan</p>
                    <p className="font-bold text-slate-200">
                      {globalStats.total > 0 ? globalStats.missing.toLocaleString() : '—'}
                    </p>
                  </div>
                  <div className="h-6 w-px bg-white/[0.07]" />
                  <div>
                    <p className="text-[10px] tracking-wider text-slate-500 uppercase">Total</p>
                    <p className="font-bold text-white">
                      {globalStats.total > 0 ? globalStats.total.toLocaleString() : '—'}
                      {globalStats.total > 0 && (
                        <span className="ml-1.5 font-medium text-slate-400">
                          {globalStats.pct}%
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              </div>

              {globalStats.total > 0 && (
                <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-400 transition-all duration-500"
                    style={{ width: `${globalStats.pct}%` }}
                  />
                </div>
              )}

              {/* Global Search Bar + Quick Resume Last Island */}
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={globalQuery}
                    onChange={(e) => setGlobalQuery(e.target.value)}
                    placeholder='Buscador global (atajo "/"): personaje, código (OP05-119) o tripulación...'
                    className="w-full rounded-full border border-white/10 bg-white/[0.03] py-2.5 pr-10 pl-11 text-xs text-white placeholder:text-slate-500 outline-none transition focus:border-white/25 focus:bg-white/[0.05]"
                  />
                  {globalQuery && (
                    <button
                      type="button"
                      onClick={() => setGlobalQuery('')}
                      className="absolute top-1/2 right-3.5 -translate-y-1/2 text-slate-400 hover:text-white"
                      aria-label="Limpiar búsqueda global"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {lastVisitedSet && !globalQuery && (
                  <button
                    type="button"
                    onClick={() => handleSelectSet(lastVisitedSet)}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2.5 text-xs font-medium text-slate-300 transition hover:border-amber-400/40 hover:bg-white/[0.06] hover:text-white"
                  >
                    <History className="h-3.5 w-3.5 text-amber-300" />
                    <span>Continuar {lastVisitedSet.code}</span>
                  </button>
                )}
              </div>
            </div>

            {globalQuery.trim().length >= 2 ? (
              <section className="space-y-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>
                    {searchingGlobal
                      ? 'Buscando en todo el catálogo...'
                      : `${globalResults.length}${globalResults.length === 60 ? '+' : ''} resultados para "${globalQuery.trim()}"`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setGlobalQuery('')}
                    className="text-slate-300 underline-offset-2 hover:text-white hover:underline"
                  >
                    Volver al mapa
                  </button>
                </div>

                {searchingGlobal ? (
                  <div className="flex justify-center py-16">
                    <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
                  </div>
                ) : globalResults.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-white/10 py-14 text-center text-xs text-slate-400">
                    No se encontraron cartas con ese término.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                    {globalResults.map((item) => renderCardTile(item, true))}
                  </div>
                )}
              </section>
            ) : (
              <WorldMap
                sets={sets}
                setTotals={setTotals}
                setCovers={setCovers}
                loadingSets={loadingSets}
                language={language}
                collection={collection}
                onSelectSet={handleSelectSet}
              />
            )}
          </div>
        ) : (
          /* VIEW 2: EXPANSION CARD GALLERY */
          <div className="space-y-6">
            {/* Minimalist Island Header */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedSet(null)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Mapa
                  </button>

                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="text-xs font-bold tracking-wide"
                        style={{ color: selectedSet.accentColor }}
                      >
                        {selectedSet.code}
                      </span>
                      <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                        {selectedSet.name}
                      </h1>
                    </div>
                  </div>
                </div>

                {!loadingCards && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                    <span>
                      Base{' '}
                      <strong className="font-semibold text-white">
                        {setProgress.baseOwned}/{setProgress.baseTotal}
                      </strong>
                    </span>
                    {setProgress.altTotal > 0 && (
                      <>
                        <span className="text-slate-700">·</span>
                        <span>
                          Alt Arts{' '}
                          <strong className="font-semibold text-amber-300">
                            {setProgress.altOwned}/{setProgress.altTotal}
                          </strong>
                        </span>
                      </>
                    )}
                    <span className="text-slate-700">·</span>
                    <span>
                      Faltan{' '}
                      <strong className="font-semibold text-slate-200">
                        {setProgress.missing}
                      </strong>
                      <span className="ml-1.5 text-slate-500">({setProgress.pct}%)</span>
                    </span>
                  </div>
                )}
              </div>

              {/* Ultra-thin progress bar */}
              <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${setProgress.pct}%`,
                    backgroundColor: selectedSet.accentColor,
                  }}
                />
              </div>
            </div>

            {/* Minimalist Search, Ownership, Master/Base & Quick Mode */}
            <div className="space-y-3">
              <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder='Buscar carta o código (atajo "/")...'
                    className="w-full rounded-full border border-white/10 bg-white/[0.03] py-2 pr-4 pl-10 text-xs text-white placeholder:text-slate-500 outline-none transition focus:border-white/25 focus:bg-white/[0.05]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Master vs Base Set toggle */}
                  <div className="flex rounded-full border border-white/10 bg-white/[0.03] p-0.5 text-xs font-medium">
                    {(
                      [
                        ['master', 'Master'],
                        ['base', 'Base'],
                      ] as const
                    ).map(([m, label]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSetMode(m)}
                        className={`rounded-full px-3 py-1 transition ${
                          setMode === m
                            ? 'bg-slate-100 text-slate-950 font-semibold'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* Quick 1-tap mode toggle */}
                  <button
                    type="button"
                    onClick={() => {
                      const next = !quickMode;
                      setQuickMode(next);
                      showToast(
                        next
                          ? 'Modo rápido activo: tocá cualquier carta para sumar +1'
                          : 'Modo rápido desactivado'
                      );
                    }}
                    className={[
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition',
                      quickMode
                        ? 'border-amber-400/60 bg-amber-400/15 text-amber-300'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:text-white',
                    ].join(' ')}
                    title="Tocá la foto de una carta para sumar +1 al instante"
                  >
                    <Zap className={`h-3.5 w-3.5 ${quickMode ? 'fill-amber-300' : ''}`} />
                    Rápido
                  </button>

                  {/* Collapsible Filters */}
                  <button
                    type="button"
                    onClick={() => setShowFilters((v) => !v)}
                    className={[
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition',
                      showFilters || activeFilterCount > 0
                        ? 'border-amber-400/40 bg-amber-400/10 text-amber-200'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:text-white',
                    ].join(' ')}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    Filtros
                    {activeFilterCount > 0 && (
                      <span className="rounded-full bg-amber-400 px-1.5 text-[10px] font-bold text-slate-950">
                        {activeFilterCount}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* Ownership / Trade / Wishlist Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', 'Todas'],
                    ['owned', 'Tengo'],
                    ['missing', 'Faltan'],
                    ['duplicates', 'Repetidas (>1)'],
                    ['wishlist', '★ Buscadas'],
                  ] as Array<[OwnershipFilter, string]>
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setOwnership(val)}
                    className={[
                      'rounded-full border px-3 py-1 text-xs font-medium transition',
                      ownership === val
                        ? 'border-slate-100 bg-slate-100 text-slate-950 font-semibold'
                        : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-slate-200',
                    ].join(' ')}
                  >
                    {label}
                  </button>
                ))}

                <span className="ml-auto text-[11px] text-slate-500">
                  {filteredVariants.length} mostradas
                </span>
              </div>

              {showFilters && (
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <select
                    value={color}
                    onChange={(e) => setColor(e.target.value as CardColor | 'ALL')}
                    className="rounded-full border border-white/10 bg-[#0b101d] px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-amber-400/50"
                  >
                    {COLORS.map((c) => (
                      <option key={c} value={c}>
                        {c === 'ALL' ? 'Color: Todos' : c}
                      </option>
                    ))}
                  </select>

                  <select
                    value={rarity}
                    onChange={(e) => setRarity(e.target.value as Rarity | 'ALL')}
                    className="rounded-full border border-white/10 bg-[#0b101d] px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-amber-400/50"
                  >
                    {RARITIES.map((r) => (
                      <option key={r} value={r}>
                        {r === 'ALL' ? 'Rareza: Todas' : r}
                      </option>
                    ))}
                  </select>

                  <select
                    value={variantType}
                    onChange={(e) => setVariantType(e.target.value as VariantType | 'ALL')}
                    className="rounded-full border border-white/10 bg-[#0b101d] px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-amber-400/50"
                  >
                    {VARIANT_TYPES.map((vt) => (
                      <option key={vt} value={vt}>
                        {vt === 'ALL' ? 'Variante: Todas' : vt}
                      </option>
                    ))}
                  </select>

                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setColor('ALL');
                        setRarity('ALL');
                        setVariantType('ALL');
                      }}
                      className="ml-auto text-xs text-slate-400 underline-offset-2 hover:text-white hover:underline"
                    >
                      Limpiar
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Cards Grid */}
            {loadingCards ? (
              <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {Array.from({ length: 10 }).map((_, idx) => (
                  <div key={idx} className="space-y-2">
                    <div className="skeleton-shimmer aspect-[5/7] w-full rounded-xl border border-white/[0.06] bg-slate-900/80" />
                    <div className="h-3 w-2/3 rounded bg-slate-800/70" />
                    <div className="h-2.5 w-1/3 rounded bg-slate-900" />
                  </div>
                ))}
              </section>
            ) : filteredVariants.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-white/10 py-16 text-center">
                <p className="text-sm font-medium text-slate-300">
                  No se encontraron cartas con esos filtros
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setColor('ALL');
                    setRarity('ALL');
                    setVariantType('ALL');
                    setOwnership('all');
                    setSetMode('master');
                  }}
                  className="mt-3 rounded-full bg-slate-100 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-white"
                >
                  Mostrar todas
                </button>
              </div>
            ) : (
              <>
                <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {visibleVariants.map((item) => renderCardTile(item, false))}
                </section>
                {visibleCount < filteredVariants.length && (
                  <div
                    ref={loadMoreRef}
                    className="flex items-center justify-center py-8 text-xs text-slate-500"
                  >
                    Cargando más cartas ({visibleCount} de {filteredVariants.length})...
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </main>

      {/* Modals */}
      <CardDetailModal
        card={selectedDetail?.card ?? null}
        set={selectedSet}
        initialVariantId={selectedDetail?.variantId}
        language={language}
        onClose={() => setSelectedDetail(null)}
        getQuantity={getQuantity}
        adjustQuantity={adjustQuantity}
        isWishlisted={isWishlisted}
        toggleWishlist={toggleWishlist}
      />

      <AuthModal
        open={authOpen}
        user={user}
        onClose={() => setAuthOpen(false)}
        onSignOut={signOut}
      />

      {/* Floating Quick-Mode Bar */}
      {quickMode && selectedSet && (
        <div className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full border border-amber-400/40 bg-slate-950/95 px-4 py-2 text-xs text-amber-200 shadow-2xl backdrop-blur-md">
          <Zap className="h-3.5 w-3.5 fill-amber-300 text-amber-300" />
          <span className="whitespace-nowrap">Modo rápido · Tocá una carta para +1</span>
          <button
            type="button"
            onClick={() => setQuickMode(false)}
            className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-white/20"
          >
            Salir
          </button>
        </div>
      )}

      {/* Floating Scroll-to-Top Button */}
      {showScrollTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed right-4 bottom-5 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-slate-900/90 text-slate-200 shadow-xl backdrop-blur-md transition hover:bg-slate-800 hover:text-white"
          aria-label="Volver arriba"
          title="Volver arriba"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      )}

      {toast && (
        <div className="fixed right-4 bottom-16 z-50 rounded-full border border-white/10 bg-slate-900/95 px-4 py-2 text-xs font-medium text-slate-100 shadow-2xl backdrop-blur-md">
          {toast}
        </div>
      )}
    </div>
  );
}
