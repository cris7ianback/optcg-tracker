import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  BarChart3,
  BookOpen,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  Download,
  History,
  Info,
  LayoutGrid,
  Loader2,
  Minus,
  Moon,
  PackageOpen,
  Plus,
  Repeat2,
  ScanLine,
  Search,
  Share2,
  SlidersHorizontal,
  Star,
  Sun,
  Trophy,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { useCollection } from './hooks/useCollection';
import { AuthModal } from './components/AuthModal';
import { CardDetailModal } from './components/CardDetailModal';
import { CardScannerModal } from './components/CardScannerModal';
import { CardVisual } from './components/CardVisual';
import { CustomCardModal } from './components/CustomCardModal';
import { PackOpenerModal } from './components/PackOpenerModal';
import { SharedListView } from './components/SharedListView';
import { ShareModal } from './components/ShareModal';
import { StatsView } from './components/StatsView';
import { TopValueView } from './components/TopValueView';
import { WorldMap } from './components/WorldMap';
import {
  customCardToFlattened,
  loadCustomCards,
  saveCustomCards,
  type CustomCardEntry,
} from './services/customCards';
import {
  fetchAllSetMeta,
  fetchAllSets,
  fetchSetCards,
  findCardVariantsByIds,
  flattenCards,
  getStoredSetCovers,
  getStoredSetTotals,
  prefetchSetCards,
  searchGlobalCards,
} from './services/optcgApi';
import { parseShareHash, type ShareListType, type SharePayload } from './services/shareService';
import {
  fetchMarketPrices,
  formatUsd,
  getStoredPrices,
  lookupVariantPrice,
  type PriceMap,
} from './services/priceService';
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

type ThemeMode = 'light' | 'dark';

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem('ohara_theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'light';
}

export default function App() {
  const {
    collection,
    wishlist,
    user,
    syncStatus,
    syncMessage,
    getQuantity,
    adjustQuantity,
    bulkSetMinimumOne,
    bulkAddCopies,
    isWishlisted,
    toggleWishlist,
    exportJson,
    importJson,
    signOut,
  } = useCollection();

  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [language, setLanguage] = useState<CardLanguage>('EN');
  const [sets, setSets] = useState<CardSet[]>([]);
  const [setTotals, setSetTotals] = useState<Record<string, number>>(() => getStoredSetTotals('EN'));
  const [setCovers, setSetCovers] = useState<Record<string, string>>(() => getStoredSetCovers('EN'));
  const [prices, setPrices] = useState<PriceMap>(() => getStoredPrices());
  const [loadingSets, setLoadingSets] = useState(true);

  // Global search from Map view
  const [globalQuery, setGlobalQuery] = useState('');
  const [globalResults, setGlobalResults] = useState<FlattenedVariant[]>([]);
  const [searchingGlobal, setSearchingGlobal] = useState(false);

  // Selected expansion view
  const [selectedSet, setSelectedSet] = useState<CardSet | null>(null);
  const [showTopValue, setShowTopValue] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [packOpenerOpen, setPackOpenerOpen] = useState(false);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customCards, setCustomCards] = useState<CustomCardEntry[]>(() => loadCustomCards());
  const [viewMode, setViewMode] = useState<'grid' | 'binder'>('grid');
  const [binderPage, setBinderPage] = useState(0);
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
  const [scannerOpen, setScannerOpen] = useState(false);
  const [sharedList, setSharedList] = useState<SharePayload | null>(() =>
    parseShareHash(window.location.hash)
  );
  const [shareModalData, setShareModalData] = useState<{
    type: ShareListType;
    setCode?: string;
    setName?: string;
    items: FlattenedVariant[];
  } | null>(null);
  const [loadingShareWishlist, setLoadingShareWishlist] = useState(false);
  const [loadingShareTrade, setLoadingShareTrade] = useState(false);
  const [confirmMarkIds, setConfirmMarkIds] = useState<string[] | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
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

  // Apply light/dark class on <html> and update mobile/iOS status bar & theme-color
  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = theme;
    try {
      localStorage.setItem('ohara_theme', theme);
    } catch {
      // Ignore storage errors
    }
    const bgHex = isDark ? '#121110' : '#faf6ee';
    // Re-create meta[name="theme-color"] so iOS Safari / PWA immediately repaints the top status bar
    document.querySelectorAll('meta[name="theme-color"]').forEach((el) => el.remove());
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = bgHex;
    document.head.appendChild(meta);
  }, [theme]);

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
    const onHashChange = () => {
      setSharedList(parseShareHash(window.location.hash));
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [selectedDetail, authOpen]);

  // Fetch TCGPlayer market prices in background once on startup (cached 12h)
  useEffect(() => {
    let active = true;
    fetchMarketPrices().then((loaded) => {
      if (active && Object.keys(loaded).length > 0) {
        setPrices(loaded);
      }
    });
    return () => {
      active = false;
    };
  }, []);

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
      const qLower = trimmed.toLowerCase();
      const customMatches = customCards
        .filter(
          (c) =>
            c.language === language &&
            `${c.name} ${c.cardNumber} ${c.setLabel}`.toLowerCase().includes(qLower)
        )
        .map(customCardToFlattened);

      searchGlobalCards(trimmed, language, sets, 60).then((res) => {
        if (cancelled) return;
        setGlobalResults([...customMatches, ...res].slice(0, 60));
        setSearchingGlobal(false);
      });
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [globalQuery, language, sets, selectedSet, customCards]);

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

  // Merge custom card prices into price lookup so custom cards show their USD value too
  const effectivePrices = useMemo(() => {
    if (customCards.length === 0) return prices;
    const merged: PriceMap = { ...prices };
    for (const c of customCards) {
      if (typeof c.priceUsd === 'number' && c.priceUsd > 0) {
        merged[c.id.toUpperCase()] = c.priceUsd;
      }
    }
    return merged;
  }, [prices, customCards]);

  // Global summary for the Map header (including estimated TCGPlayer portfolio value)
  const globalStats = useMemo(() => {
    const suffix = `::${language}`;
    let unique = 0;
    let copies = 0;
    let totalValueUsd = 0;
    for (const [key, qty] of Object.entries(collection)) {
      if (qty > 0 && key.endsWith(suffix)) {
        unique += 1;
        copies += qty;
        const variantId = key.slice(0, -suffix.length);
        const unitPrice = lookupVariantPrice(effectivePrices, variantId);
        if (unitPrice !== null) {
          totalValueUsd += unitPrice * qty;
        }
      }
    }
    const total = sets.reduce((acc, s) => acc + (setTotals[s.id] ?? 0), 0);
    const missing = total > 0 ? Math.max(0, total - unique) : 0;
    const pct = total > 0 ? Math.min(100, Math.round((unique / total) * 1000) / 10) : 0;
    return { unique, copies, total, missing, pct, totalValueUsd };
  }, [collection, language, sets, setTotals, effectivePrices]);

  // Current set progress: Base Set vs Alt Arts vs Master Set + set value
  const setProgress = useMemo(() => {
    let baseTotal = 0;
    let baseOwned = 0;
    let altTotal = 0;
    let altOwned = 0;
    let setValueUsd = 0;

    for (const item of allVariantsInSet) {
      const qty = getQuantity(item.variantId, language);
      const has = qty > 0;
      if (has) {
        const unitPrice = lookupVariantPrice(prices, item.variantId);
        if (unitPrice !== null) setValueUsd += unitPrice * qty;
      }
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
      setValueUsd,
    };
  }, [allVariantsInSet, setMode, language, getQuantity, prices]);

  useEffect(() => {
    setVisibleCount(25);
  }, [selectedSet?.id, search, color, rarity, variantType, ownership, setMode]);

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

  // Previous / Next expansion in the same sea category so users can jump straight to the next set
  const { prevSet, nextSet } = useMemo(() => {
    if (!selectedSet) return { prevSet: null, nextSet: null };
    const getSeaGroup = (s: CardSet) => {
      if (s.series === 'Booster') return 'booster';
      if (s.series === 'Starter Deck') return 'starter';
      return 'special';
    };
    const group = getSeaGroup(selectedSet);
    const siblings = sets.filter((s) => getSeaGroup(s) === group);
    const idx = siblings.findIndex((s) => s.id === selectedSet.id);
    return {
      prevSet: idx > 0 ? siblings[idx - 1] : null,
      nextSet: idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1] : null,
    };
  }, [selectedSet, sets]);

  const wishlistIdsForLang = useMemo(() => {
    const suffix = `::${language}`;
    return Object.keys(wishlist)
      .filter((key) => wishlist[key] && key.endsWith(suffix))
      .map((key) => key.slice(0, -suffix.length));
  }, [wishlist, language]);

  const duplicateIdsForLang = useMemo(() => {
    const suffix = `::${language}`;
    return Object.entries(collection)
      .filter(([key, qty]) => qty > 1 && key.endsWith(suffix))
      .map(([key]) => key.slice(0, -suffix.length));
  }, [collection, language]);

  const handleOpenShareTrade = async () => {
    if (duplicateIdsForLang.length === 0) return;
    setLoadingShareTrade(true);
    try {
      const resolved = await findCardVariantsByIds(
        duplicateIdsForLang.slice(0, 150),
        language,
        sets
      );
      if (resolved.length === 0) {
        showToast('No se pudieron cargar las cartas repetidas');
        return;
      }
      setShareModalData({
        type: 'duplicates',
        items: resolved,
      });
    } finally {
      setLoadingShareTrade(false);
    }
  };

  const handleOpenShareWishlist = async () => {
    if (wishlistIdsForLang.length === 0) return;
    setLoadingShareWishlist(true);
    try {
      const resolved = await findCardVariantsByIds(wishlistIdsForLang, language, sets);
      if (resolved.length === 0) {
        showToast('No se pudieron cargar las cartas buscadas');
        return;
      }
      setShareModalData({
        type: 'wishlist',
        items: resolved,
      });
    } finally {
      setLoadingShareWishlist(false);
    }
  };

  const handleExitSharedList = () => {
    setSharedList(null);
    if (window.location.hash.includes('share=')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };

  // Reset binder page when filters change
  useEffect(() => {
    setBinderPage(0);
  }, [search, color, rarity, variantType, ownership, setMode, selectedSet]);

  const binderTotalPages = Math.max(1, Math.ceil(filteredVariants.length / 9));
  const binderSlots = useMemo(() => {
    const start = binderPage * 9;
    const slice = filteredVariants.slice(start, start + 9);
    const slots: Array<FlattenedVariant | null> = [...slice];
    while (slots.length < 9) slots.push(null);
    return slots;
  }, [filteredVariants, binderPage]);

  const activeFilterCount =
    (color !== 'ALL' ? 1 : 0) + (rarity !== 'ALL' ? 1 : 0) + (variantType !== 'ALL' ? 1 : 0);

  const handleSelectSet = (set: CardSet) => {
    setShowTopValue(false);
    setShowStats(false);
    setBinderPage(0);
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
    const unitPrice = lookupVariantPrice(effectivePrices, variantId);

    return (
      <article key={variantId} className="group flex flex-col">
        <div
          className={[
            'relative rounded-xl transition-all duration-200 group-hover:-translate-y-1',
            isFlashing ? 'ring-2 ring-[var(--accent)] scale-[1.02]' : '',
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
            className="ohara-card-shadow relative w-full rounded-xl text-left transition-transform duration-150 focus:outline-none active:scale-[0.97]"
          >
            <CardVisual card={card} variant={variant} owned={qty > 0} compact />
            {qty > 0 && (
              <span className="absolute top-2 right-2 z-20 rounded-full bg-[var(--accent)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent-fg)] shadow-md">
                ×{qty}
              </span>
            )}
          </button>

          {/* Discreet Wishlist star */}
          <button
            type="button"
            onClick={() => toggleWishlist(variantId, language)}
            className={[
              'absolute top-2 left-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-stone-950/75 backdrop-blur-xs transition sm:h-6 sm:w-6',
              wished
                ? 'opacity-100 text-amber-300 ring-1 ring-amber-400/50'
                : 'opacity-80 text-stone-200 hover:text-amber-300 sm:opacity-0 sm:group-hover:opacity-100',
            ].join(' ')}
            aria-label={`Marcar ${card.name} como buscada`}
            title={wished ? 'Quitar de buscadas' : 'Agregar a buscadas'}
          >
            <Star className={`h-3.5 w-3.5 sm:h-3 sm:w-3 ${wished ? 'fill-amber-300' : ''}`} />
          </button>

          {/* Quick-mode info button */}
          {quickMode && selectedSet && (
            <button
              type="button"
              onClick={() => setSelectedDetail({ card, variantId })}
              className="absolute right-2 bottom-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-stone-950/80 text-stone-200 ring-1 ring-white/20 backdrop-blur-xs transition hover:text-white sm:h-6 sm:w-6"
              aria-label={`Ver detalle de ${card.name}`}
              title="Ver detalle"
            >
              <Info className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
            </button>
          )}
        </div>

        <div className="mt-2 flex items-start justify-between gap-2 px-0.5">
          <div className="min-w-0 flex-1">
            <p
              className="truncate text-xs font-semibold text-[var(--text-primary)]"
              title={card.name}
            >
              {card.name}
            </p>
            <p className="truncate text-[10px] text-[var(--text-muted)]">
              {showSetTag ? `${card.setId} · ` : ''}
              {card.cardNumber}
              {variant.isAltArt ? ` · ${variant.variantType}` : ''}
            </p>
            {unitPrice !== null && (
              <p className="tabular-nums mt-0.5 text-[11px] font-bold text-[var(--accent-warm)]">
                {formatUsd(unitPrice)}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => handleAdjustWithFeedback(variantId, language, -1)}
              disabled={qty === 0}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] disabled:opacity-30 sm:h-6 sm:w-6"
              aria-label={`Restar copia de ${card.name}`}
            >
              <Minus className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
            </button>
            <button
              type="button"
              onClick={() => handleAdjustWithFeedback(variantId, language, 1)}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] shadow-2xs transition hover:opacity-90 sm:h-6 sm:w-6"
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
    <div className="ohara-ambient-bg pb-safe px-safe min-h-[100dvh] pb-24 text-[var(--text-primary)]">
      {/* Minimalist Top Bar */}
      <header className="pt-safe sticky top-0 z-30 border-b border-[var(--border-soft)]/80 bg-[var(--bg-header)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-4 sm:py-3">
          <button
            type="button"
            onClick={() => {
              handleExitSharedList();
              setSelectedSet(null);
              setShowTopValue(false);
              setShowStats(false);
            }}
            className="flex min-w-0 items-center gap-2 text-left transition hover:opacity-85 sm:gap-2.5"
          >
            <img
              src="./icon-192.png"
              alt="Biblioteca Ohara"
              className="h-8 w-8 shrink-0 rounded-xl border border-[var(--border-soft)] object-cover shadow-xs sm:h-9 sm:w-9"
            />
            <div className="min-w-0 leading-tight">
              <span className="font-display block truncate text-[14px] font-bold tracking-tight text-[var(--text-primary)] sm:text-base">
                Biblioteca Ohara
              </span>
              <span className="hidden text-[10px] font-medium tracking-wide text-[var(--text-muted)] sm:block">
                Archivo One Piece TCG
              </span>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            {/* Card Scanner button */}
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="ohara-tactile inline-flex h-8 w-8 items-center justify-center gap-1.5 rounded-full border-[var(--border-soft)] bg-[var(--bg-surface)] text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] sm:w-auto sm:px-2.5"
              title="Escanear carta con cámara"
              aria-label="Escanear carta con cámara"
            >
              <ScanLine className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Escanear</span>
            </button>

            {/* Light / Dark Theme Toggle */}
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            {/* Language switcher */}
            <div className="flex rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-0.5 text-[11px] font-semibold">
              {(['EN', 'JP'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setLanguage(lang)}
                  className={`rounded-full px-2 py-1 transition sm:px-2.5 ${
                    language === lang
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>

            {/* Backup / Import (desktop header; mobile has quick actions at bottom of map) */}
            <button
              type="button"
              onClick={handleExport}
              className="hidden h-8 w-8 items-center justify-center rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] sm:inline-flex"
              title="Exportar backup JSON"
              aria-label="Exportar backup JSON"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="hidden h-8 w-8 items-center justify-center rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] sm:inline-flex"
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
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-semibold transition sm:px-3',
                syncStatus === 'synced'
                  ? 'border-emerald-600/30 bg-[var(--accent-soft)] text-[var(--accent)]'
                  : syncStatus === 'error'
                  ? 'border-red-500/40 bg-red-500/10 text-red-500'
                  : 'border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]',
              ].join(' ')}
            >
              {syncStatus === 'syncing' ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : syncStatus === 'synced' ? (
                <Cloud className="h-3 w-3" />
              ) : (
                <CloudOff className="h-3 w-3 text-[var(--accent-warm)]" />
              )}
              <span className="hidden sm:inline">{user ? 'Sincronizado' : 'Nube'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6">
        {syncMessage && (
          <div className="mb-5 rounded-2xl border border-[var(--accent-warm)]/30 bg-[var(--accent-warm-soft)] px-4 py-2 text-xs font-medium text-[var(--text-primary)]">
            {syncMessage}
          </div>
        )}

        {/* VIEW -1: SHARED LIST OPENED FROM FRIEND LINK */}
        {sharedList ? (
          <SharedListView
            payload={sharedList}
            sets={sets}
            prices={prices}
            onExit={handleExitSharedList}
            onOpenDetail={(card, variantId) => setSelectedDetail({ card, variantId })}
          />
        ) : !selectedSet && showStats ? (
          /* VIEW 0B: COLLECTOR STATS & ACHIEVEMENTS */
          <StatsView
            collection={collection}
            language={language}
            sets={sets}
            setTotals={setTotals}
            totalValueUsd={globalStats.totalValueUsd}
            onBack={() => setShowStats(false)}
            onSelectSet={handleSelectSet}
          />
        ) : !selectedSet && showTopValue ? (
          /* VIEW 0: TOP VALUE / MOST EXPENSIVE CARDS */
          <TopValueView
            collection={collection}
            language={language}
            sets={sets}
            prices={prices}
            totalValueUsd={globalStats.totalValueUsd}
            onBack={() => setShowTopValue(false)}
            onSelectSet={handleSelectSet}
            onOpenDetail={(card, variantId) => setSelectedDetail({ card, variantId })}
            onAdjustQuantity={handleAdjustWithFeedback}
          />
        ) : !selectedSet ? (
          /* VIEW 1: WORLD MAP OF EXPANSIONS + GLOBAL SEARCH */
          <div className="space-y-6">
            <div className="space-y-4">
              {/* Illustrated Biblioteca Ohara Hero Banner */}
              <div className="ohara-card-shadow relative overflow-hidden rounded-3xl border-2 border-[var(--border-soft)] bg-[var(--bg-surface)] shadow-[0_4px_0_var(--border-soft)]">
                <img
                  src="./ohara-banner.jpg"
                  alt="Isla de Biblioteca Ohara"
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[78%_52%] transition duration-300 sm:object-[72%_50%] dark:brightness-[0.68] dark:contrast-[1.08] dark:saturate-[0.92]"
                />
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(90deg, var(--banner-scrim-start) 0%, var(--banner-scrim-mid) 52%, var(--banner-scrim-end) 100%)',
                  }}
                />

                <div className="relative z-10 flex min-h-[144px] flex-col justify-center px-5 py-5 sm:min-h-[168px] sm:max-w-[58%] sm:px-7 sm:py-6">
                  <span className="mb-2 inline-flex w-fit items-center gap-1.5 rounded-full border border-emerald-600/25 bg-[var(--bg-surface)]/90 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-[var(--accent)] uppercase shadow-2xs backdrop-blur-xs">
                    Catálogo {language} · Oficial + Premios
                  </span>
                  <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
                    Mapa de Expansiones
                  </h1>
                  <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
                    Explora cada isla del Grand Line, registra tus cartas y sigue el valor de tu colección.
                  </p>
                </div>
              </div>

              {/* 4-Tile Tactile Bento Stats Strip */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
                <div className="ohara-tactile rounded-2xl border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-3">
                  <p className="text-[10px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
                    Tengo
                  </p>
                  <p className="tabular-nums mt-1 text-lg font-extrabold tracking-tight text-[var(--accent)]">
                    {globalStats.unique.toLocaleString()}
                  </p>
                  <p className="tabular-nums text-[10px] text-[var(--text-muted)]">
                    {globalStats.copies.toLocaleString()} copias totales
                  </p>
                </div>

                <div className="ohara-tactile rounded-2xl border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-3">
                  <p className="text-[10px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
                    Faltan
                  </p>
                  <p className="tabular-nums mt-1 text-lg font-extrabold tracking-tight text-[var(--text-primary)]">
                    {globalStats.total > 0 ? globalStats.missing.toLocaleString() : '—'}
                  </p>
                  <p className="tabular-nums text-[10px] text-[var(--text-muted)]">
                    de {globalStats.total > 0 ? globalStats.total.toLocaleString() : '—'} cartas
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setShowStats(true);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="ohara-tactile group rounded-2xl border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-3 text-left"
                  title="Ver estadísticas por color, rareza y logros"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] font-bold tracking-wider text-[var(--text-muted)] uppercase group-hover:text-[var(--accent)]">
                      Progreso
                    </p>
                    <span className="tabular-nums text-[10px] font-bold text-[var(--accent)]">
                      Logros ↗
                    </span>
                  </div>
                  <p className="tabular-nums mt-1 text-lg font-extrabold tracking-tight text-[var(--text-primary)]">
                    {globalStats.total > 0 ? `${globalStats.pct}%` : '—'}
                  </p>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#20A4D8] via-emerald-500 to-amber-500 transition-all duration-500"
                      style={{ width: `${globalStats.pct}%` }}
                    />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowTopValue(true);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="ohara-tactile-warm group rounded-2xl border-amber-500/40 bg-gradient-to-br from-[var(--bg-surface)] to-[var(--accent-warm-soft)] px-3.5 py-3 text-left"
                  title="Ver ranking de tus cartas más valiosas"
                >
                  <p className="flex items-center justify-between text-[10px] font-bold tracking-wider text-[var(--accent-warm)] uppercase">
                    <span className="inline-flex items-center gap-1">
                      <Trophy className="h-3 w-3" />
                      Valor TCGPlayer
                    </span>
                    <span className="text-[10px] transition-transform group-hover:translate-x-0.5">
                      ↗
                    </span>
                  </p>
                  <p className="tabular-nums mt-1 text-lg font-extrabold tracking-tight text-[var(--accent-warm)]">
                    {globalStats.totalValueUsd > 0 ? formatUsd(globalStats.totalValueUsd) : '$0.00'}
                  </p>
                  <p className="text-[10px] font-medium text-[var(--text-muted)]">
                    Ver top cartas valiosas
                  </p>
                </button>
              </div>

              {/* Global Search Bar + Quick Resume Last Island */}
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={globalQuery}
                    onChange={(e) => setGlobalQuery(e.target.value)}
                    placeholder='Buscador global (atajo "/"): personaje, código (OP05-119) o tripulación...'
                    className="w-full rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] py-2.5 pr-10 pl-11 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none shadow-xs transition focus:border-[var(--accent)]"
                  />
                  {globalQuery && (
                    <button
                      type="button"
                      onClick={() => setGlobalQuery('')}
                      className="absolute top-1/2 right-3.5 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      aria-label="Limpiar búsqueda global"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {!globalQuery && (
                  <div className="flex flex-wrap shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowTopValue(true);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="ohara-tactile-warm inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border-amber-500/40 bg-[var(--accent-warm-soft)] px-3.5 py-2 text-xs font-bold text-[var(--accent-warm)]"
                    >
                      <Trophy className="h-3.5 w-3.5" />
                      <span>Top Valor</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPackOpenerOpen(true)}
                      className="ohara-tactile inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-bold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      title="Abrir sobre o caja y sumar las cartas con su valor"
                    >
                      <PackageOpen className="h-3.5 w-3.5 text-[var(--accent-warm)]" />
                      <span>Abrir sobre</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowStats(true);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="ohara-tactile inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-bold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      title="Ver estadísticas por color, rareza y logros"
                    >
                      <BarChart3 className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Logros</span>
                    </button>

                    {duplicateIdsForLang.length > 0 && (
                      <button
                        type="button"
                        disabled={loadingShareTrade}
                        onClick={handleOpenShareTrade}
                        className="ohara-tactile inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-bold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                        title="Generar link para compartir tus cartas repetidas (>1) para cambio o venta"
                      >
                        {loadingShareTrade ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Repeat2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                        )}
                        <span>Trade ({duplicateIdsForLang.length})</span>
                      </button>
                    )}

                    {wishlistIdsForLang.length > 0 && (
                      <button
                        type="button"
                        disabled={loadingShareWishlist}
                        onClick={handleOpenShareWishlist}
                        className="ohara-tactile inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-bold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                        title="Generar link para compartir tus cartas buscadas (★)"
                      >
                        {loadingShareWishlist ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Share2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                        )}
                        <span>Buscadas ({wishlistIdsForLang.length})</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setCustomModalOpen(true)}
                      className="ohara-tactile inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-bold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      title="Agregar una carta personalizada o promo recién anunciada"
                    >
                      <Plus className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>
                        + Carta{customCards.filter((c) => c.language === language).length > 0
                          ? ` (${customCards.filter((c) => c.language === language).length})`
                          : ''}
                      </span>
                    </button>

                    {lastVisitedSet && (
                      <button
                        type="button"
                        onClick={() => handleSelectSet(lastVisitedSet)}
                        className="ohara-tactile inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-bold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                      >
                        <History className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span>{lastVisitedSet.code}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {globalQuery.trim().length >= 2 ? (
              <section className="space-y-4">
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>
                    {searchingGlobal
                      ? 'Buscando en todo el catálogo...'
                      : `${globalResults.length}${globalResults.length === 60 ? '+' : ''} resultados para "${globalQuery.trim()}"`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setGlobalQuery('')}
                    className="font-medium text-[var(--accent)] underline-offset-2 hover:underline"
                  >
                    Volver al mapa
                  </button>
                </div>

                {searchingGlobal ? (
                  <div className="flex justify-center py-16">
                    <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
                  </div>
                ) : globalResults.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-[var(--border-strong)] py-14 text-center text-xs text-[var(--text-muted)]">
                    No se encontraron cartas con ese término.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                    {globalResults.map((item) => renderCardTile(item, true))}
                  </div>
                )}
              </section>
            ) : (
              <>
                <WorldMap
                  sets={sets}
                  setTotals={setTotals}
                  setCovers={setCovers}
                  loadingSets={loadingSets}
                  language={language}
                  collection={collection}
                  onSelectSet={handleSelectSet}
                />

                {/* Compact Backup / Import actions on mobile so top header stays roomy on iPhone */}
                <div className="flex items-center justify-center gap-2 pt-2 sm:hidden">
                  <button
                    type="button"
                    onClick={handleExport}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-2 text-[11px] font-semibold text-[var(--text-secondary)] shadow-2xs"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Exportar backup
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-2 text-[11px] font-semibold text-[var(--text-secondary)] shadow-2xs"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Importar backup
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          /* VIEW 2: EXPANSION CARD GALLERY */
          <div className="space-y-6">
            {/* Minimalist Island Header */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedSet(null)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] shadow-xs transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Mapa
                  </button>

                  {/* Direct Prev / Next expansion switcher */}
                  {(prevSet || nextSet) && (
                    <div className="inline-flex items-center rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] p-0.5 text-xs shadow-xs">
                      <button
                        type="button"
                        disabled={!prevSet}
                        onClick={() => prevSet && handleSelectSet(prevSet)}
                        onMouseEnter={() => prevSet && prefetchSetCards(prevSet, language)}
                        className="inline-flex items-center gap-0.5 rounded-full px-2 py-1 font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-30"
                        title={prevSet ? `Ir a ${prevSet.code} · ${prevSet.name}` : 'Primera edición'}
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{prevSet?.code ?? ''}</span>
                      </button>
                      <div className="h-3.5 w-px bg-[var(--border-soft)]" />
                      <button
                        type="button"
                        disabled={!nextSet}
                        onClick={() => nextSet && handleSelectSet(nextSet)}
                        onMouseEnter={() => nextSet && prefetchSetCards(nextSet, language)}
                        className="inline-flex items-center gap-0.5 rounded-full px-2 py-1 font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-30"
                        title={nextSet ? `Ir a ${nextSet.code} · ${nextSet.name}` : 'Última edición'}
                      >
                        <span className="hidden sm:inline">{nextSet?.code ?? ''}</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="ml-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-bold tracking-wide"
                        style={{ color: selectedSet.accentColor }}
                      >
                        {selectedSet.code}
                      </span>
                      <h1 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
                        {selectedSet.name}
                      </h1>
                    </div>
                  </div>
                </div>

                {!loadingCards && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
                    <span>
                      Base{' '}
                      <strong className="font-semibold text-[var(--text-primary)]">
                        {setProgress.baseOwned}/{setProgress.baseTotal}
                      </strong>
                    </span>
                    {setProgress.altTotal > 0 && (
                      <>
                        <span className="opacity-40">·</span>
                        <span>
                          Alt Arts{' '}
                          <strong className="font-semibold text-[var(--accent-warm)]">
                            {setProgress.altOwned}/{setProgress.altTotal}
                          </strong>
                        </span>
                      </>
                    )}
                    <span className="opacity-40">·</span>
                    <span>
                      Faltan{' '}
                      <strong className="font-semibold text-[var(--text-secondary)]">
                        {setProgress.missing}
                      </strong>
                      <span className="ml-1.5">({setProgress.pct}%)</span>
                    </span>
                    {setProgress.setValueUsd > 0 && (
                      <>
                        <span className="opacity-40">·</span>
                        <span>
                          Valor{' '}
                          <strong className="font-semibold text-[var(--accent-warm)]">
                            {formatUsd(setProgress.setValueUsd)}
                          </strong>
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Progress bar */}
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${setProgress.pct}%`,
                    backgroundColor: selectedSet.accentColor,
                  }}
                />
              </div>
            </div>

            {/* Search, Ownership, Master/Base & Quick Mode */}
            <div className="space-y-3">
              <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder='Buscar carta o código (atajo "/")...'
                    className="w-full rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] py-2 pr-4 pl-10 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none shadow-xs transition focus:border-[var(--accent)]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Master vs Base Set toggle */}
                  <div className="flex rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-0.5 text-xs font-medium">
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
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-xs'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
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
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                      quickMode
                        ? 'border-[var(--accent-warm)] bg-[var(--accent-warm-soft)] text-[var(--accent-warm)]'
                        : 'border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]',
                    ].join(' ')}
                    title="Tocá la foto de una carta para sumar +1 al instante"
                  >
                    <Zap className={`h-3.5 w-3.5 ${quickMode ? 'fill-current' : ''}`} />
                    Rápido
                  </button>

                  {/* View Mode: Grid vs 3x3 Binder */}
                  <div className="flex rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-0.5 text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition ${
                        viewMode === 'grid'
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-xs'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                      title="Vista de grilla"
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Grilla</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('binder');
                        setBinderPage(0);
                      }}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition ${
                        viewMode === 'binder'
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-xs'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                      title="Vista carpeta 3×3 (9 cartas por hoja)"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Carpeta 3×3</span>
                    </button>
                  </div>

                  {/* Open Pack for this expansion */}
                  <button
                    type="button"
                    onClick={() => setPackOpenerOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-[var(--accent-warm-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-warm)] transition hover:border-amber-500/60"
                    title="Registrar cartas de un sobre o caja de esta edición"
                  >
                    <PackageOpen className="h-3.5 w-3.5" />
                    Abrir sobre
                  </button>

                  {/* Share missing OR duplicates (when viewing Repetidas) */}
                  <button
                    type="button"
                    onClick={() => {
                      if (ownership === 'duplicates') {
                        const dupItems = allVariantsInSet.filter((item) => {
                          if (setMode === 'base' && item.variant.isAltArt) return false;
                          return getQuantity(item.variantId, language) > 1;
                        });
                        if (dupItems.length === 0) {
                          showToast('No tenés repetidas en esta edición');
                          return;
                        }
                        setShareModalData({
                          type: 'duplicates',
                          setCode: selectedSet.code,
                          setName: selectedSet.name,
                          items: dupItems,
                        });
                        return;
                      }
                      const missingItems = allVariantsInSet.filter((item) => {
                        if (setMode === 'base' && item.variant.isAltArt) return false;
                        return getQuantity(item.variantId, language) === 0;
                      });
                      if (missingItems.length === 0) {
                        showToast('¡Ya completaste esta edición! No te falta ninguna carta');
                        return;
                      }
                      setShareModalData({
                        type: 'missing',
                        setCode: selectedSet.code,
                        setName: selectedSet.name,
                        items: missingItems,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    title={
                      ownership === 'duplicates'
                        ? 'Compartir tus repetidas (>1) de esta edición para cambio'
                        : 'Generar link para compartir las cartas que te faltan de esta edición'
                    }
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    {ownership === 'duplicates' ? 'Compartir repetidas' : 'Compartir faltantes'}
                  </button>

                  {/* Mark all visible missing cards as owned (qty=1) */}
                  <button
                    type="button"
                    onClick={() => {
                      const missingIds = filteredVariants
                        .filter((item) => getQuantity(item.variantId, language) === 0)
                        .map((item) => item.variantId);
                      if (missingIds.length === 0) {
                        showToast('Ya tenés marcadas todas estas cartas');
                        return;
                      }
                      setConfirmMarkIds(missingIds);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    title="Marcar todas las cartas faltantes mostradas con 1 copia"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Marcar todo
                  </button>

                  {/* Collapsible Filters */}
                  <button
                    type="button"
                    onClick={() => setShowFilters((v) => !v)}
                    className={[
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                      showFilters || activeFilterCount > 0
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]',
                    ].join(' ')}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    Filtros
                    {activeFilterCount > 0 && (
                      <span className="rounded-full bg-[var(--accent)] px-1.5 text-[10px] font-bold text-[var(--accent-fg)]">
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
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                        : 'border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]',
                    ].join(' ')}
                  >
                    {label}
                  </button>
                ))}

                <span className="ml-auto text-[11px] text-[var(--text-muted)]">
                  {filteredVariants.length} mostradas
                </span>
              </div>

              {showFilters && (
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-3 shadow-xs">
                  <select
                    value={color}
                    onChange={(e) => setColor(e.target.value as CardColor | 'ALL')}
                    className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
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
                    className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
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
                    className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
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
                      className="ml-auto text-xs font-medium text-[var(--accent)] underline-offset-2 hover:underline"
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
                    <div className="skeleton-shimmer aspect-[5/7] w-full rounded-xl border border-[var(--border-soft)]" />
                    <div className="h-3 w-2/3 rounded bg-[var(--bg-subtle)]" />
                    <div className="h-2.5 w-1/3 rounded bg-[var(--bg-subtle)]" />
                  </div>
                ))}
              </section>
            ) : filteredVariants.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-[var(--border-strong)] py-16 text-center">
                <p className="text-sm font-medium text-[var(--text-secondary)]">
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
                  className="mt-3 rounded-full bg-[var(--accent)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:opacity-90"
                >
                  Mostrar todas
                </button>
              </div>
            ) : (
              <>
                {viewMode === 'binder' ? (
                  /* 3×3 Physical Binder Page View */
                  <section className="space-y-4">
                    <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-2.5 shadow-2xs">
                      <button
                        type="button"
                        disabled={binderPage === 0}
                        onClick={() => setBinderPage((p) => Math.max(0, p - 1))}
                        className="ohara-tactile inline-flex items-center gap-1 rounded-full border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)] disabled:opacity-35"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        Anterior
                      </button>

                      <div className="text-center">
                        <p className="font-display text-xs font-bold text-[var(--text-primary)] sm:text-sm">
                          Hoja {binderPage + 1} de {binderTotalPages}
                        </p>
                        <p className="tabular-nums text-[10px] text-[var(--text-muted)]">
                          Espacios {binderPage * 9 + 1}–
                          {Math.min((binderPage + 1) * 9, filteredVariants.length)} de{' '}
                          {filteredVariants.length}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={binderPage >= binderTotalPages - 1}
                        onClick={() =>
                          setBinderPage((p) => Math.min(binderTotalPages - 1, p + 1))
                        }
                        className="ohara-tactile inline-flex items-center gap-1 rounded-full border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)] disabled:opacity-35"
                      >
                        Siguiente
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Binder Sleeve Sheet (always 3×3) */}
                    <div className="mx-auto max-w-2xl rounded-3xl border-2 border-[var(--border-strong)] bg-[var(--bg-subtle)]/90 p-3 shadow-[0_6px_0_var(--border-soft)] sm:p-5">
                      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
                        {binderSlots.map((slot, idx) =>
                          slot ? (
                            <div
                              key={slot.variantId}
                              className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/70 p-1.5 sm:p-2"
                            >
                              {renderCardTile(slot, false)}
                            </div>
                          ) : (
                            <div
                              key={`empty-${idx}`}
                              className="flex aspect-[5/7] items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)]/60 bg-[var(--bg-app)]/40 text-[10px] font-semibold text-[var(--text-muted)] opacity-50"
                            >
                              Vacío
                            </div>
                          )
                        )}
                      </div>
                    </div>
                  </section>
                ) : (
                  <>
                    <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                      {visibleVariants.map((item) => renderCardTile(item, false))}
                    </section>
                    {visibleCount < filteredVariants.length && (
                      <div
                        ref={loadMoreRef}
                        className="flex items-center justify-center py-8 text-xs text-[var(--text-muted)]"
                      >
                        Cargando más cartas ({visibleCount} de {filteredVariants.length})...
                      </div>
                    )}
                  </>
                )}

                {/* Bottom Prev / Next expansion bar so after finishing a set you jump straight to the next */}
                {(prevSet || nextSet) && (
                  <div className="mt-8 flex items-center justify-between gap-3 border-t border-[var(--border-soft)] pt-5">
                    {prevSet ? (
                      <button
                        type="button"
                        onClick={() => handleSelectSet(prevSet)}
                        onMouseEnter={() => prefetchSetCards(prevSet, language)}
                        className="inline-flex items-center gap-2 rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] shadow-xs transition hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                      >
                        <ChevronLeft className="h-4 w-4" />
                        <span>{prevSet.code}</span>
                      </button>
                    ) : (
                      <div />
                    )}

                    {nextSet && (
                      <button
                        type="button"
                        onClick={() => handleSelectSet(nextSet)}
                        onMouseEnter={() => prefetchSetCards(nextSet, language)}
                        className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-bold text-[var(--accent-fg)] shadow-sm transition hover:opacity-90"
                      >
                        <span>Siguiente: {nextSet.code}</span>
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    )}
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
        prices={prices}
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

      <CardScannerModal
        open={scannerOpen}
        language={language}
        sets={sets}
        onClose={() => setScannerOpen(false)}
        getQuantity={getQuantity}
        adjustQuantity={adjustQuantity}
        isWishlisted={isWishlisted}
        toggleWishlist={toggleWishlist}
      />

      {/* Custom minimalist confirmation modal for "Marcar todo" */}
      {confirmMarkIds && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => !markingAll && setConfirmMarkIds(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <CheckCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-[var(--text-primary)]">
                  Marcar {confirmMarkIds.length}{' '}
                  {confirmMarkIds.length === 1 ? 'carta' : 'cartas'}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                  Se agregará <strong>1 copia</strong> a cada carta faltante visible en{' '}
                  <strong>{selectedSet?.code}</strong>. Tus cartas repetidas no se modifican.
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={markingAll}
                onClick={() => setConfirmMarkIds(null)}
                className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={markingAll}
                onClick={async () => {
                  setMarkingAll(true);
                  try {
                    const count = await bulkSetMinimumOne(confirmMarkIds, language);
                    setConfirmMarkIds(null);
                    showToast(`¡Listo! ${count} cartas marcadas`);
                  } finally {
                    setMarkingAll(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-bold text-[var(--accent-fg)] shadow-xs transition hover:opacity-90 disabled:opacity-60"
              >
                {markingAll && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Card Modal */}
      <CustomCardModal
        open={customModalOpen}
        language={language}
        existingCards={customCards}
        onAdd={(entry) => {
          const next = [entry, ...customCards];
          setCustomCards(next);
          saveCustomCards(next);
          void adjustQuantity(entry.id, entry.language, 1);
          showToast(`Carta "${entry.name}" agregada`);
        }}
        onDelete={(id) => {
          const target = customCards.find((c) => c.id === id);
          const next = customCards.filter((c) => c.id !== id);
          setCustomCards(next);
          saveCustomCards(next);
          if (target) {
            const curr = getQuantity(target.id, target.language);
            if (curr > 0) void adjustQuantity(target.id, target.language, -curr);
          }
          showToast('Carta personalizada eliminada');
        }}
        onClose={() => setCustomModalOpen(false)}
      />

      {/* Pack / Box Opener Modal */}
      <PackOpenerModal
        open={packOpenerOpen}
        initialSet={selectedSet}
        sets={sets}
        language={language}
        prices={prices}
        getQuantity={getQuantity}
        onAddPulledCards={async (ids, lang) => {
          await bulkAddCopies(ids, lang);
          showToast(`¡Sobre guardado! +${ids.length} cartas sumadas`);
        }}
        onClose={() => setPackOpenerOpen(false)}
      />

      {/* Share Missing / Wishlist / Trade Modal */}
      {shareModalData && (
        <ShareModal
          open={Boolean(shareModalData)}
          type={shareModalData.type}
          language={language}
          setCode={shareModalData.setCode}
          setName={shareModalData.setName}
          items={shareModalData.items}
          prices={prices}
          onClose={() => setShareModalData(null)}
          onPreview={(urlHash) => {
            setShareModalData(null);
            window.location.hash = urlHash;
            setSharedList(parseShareHash(urlHash));
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      {/* Floating Quick-Mode Bar */}
      {quickMode && selectedSet && (
        <div className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full border border-[var(--accent-warm)]/40 bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] shadow-xl backdrop-blur-md">
          <Zap className="h-3.5 w-3.5 fill-current text-[var(--accent-warm)]" />
          <span className="whitespace-nowrap">Modo rápido · Tocá una carta para +1</span>
          <button
            type="button"
            onClick={() => setQuickMode(false)}
            className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-primary)] hover:opacity-80"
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
          className="fixed right-4 bottom-5 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shadow-lg backdrop-blur-md transition hover:text-[var(--text-primary)]"
          aria-label="Volver arriba"
          title="Volver arriba"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      )}

      {toast && (
        <div className="fixed right-4 bottom-16 z-50 rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-xl backdrop-blur-md">
          {toast}
        </div>
      )}
    </div>
  );
}
