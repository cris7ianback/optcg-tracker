import { CARD_CATALOG, CARD_SETS } from '../data/catalog';
import { makeDonVariantId, makePrizeVariantId } from './priceService';
import type {
  CardColor,
  CardItem,
  CardLanguage,
  CardSet,
  CardType,
  CardVariant,
  FlattenedVariant,
  Rarity,
  SetSeries,
  VariantType,
} from '../types/tcg';

// Official Bandai One Piece TCG dataset mirrored via Vegapull (buhbbl/punk-records)
// Served via jsDelivr global edge CDN for fast JSON loads
const PUNK_CDN_ROOT = 'https://cdn.jsdelivr.net/gh/buhbbl/punk-records@main';

const SETS_CACHE_PREFIX = 'punk_sets_v5_';
const SET_CARDS_CACHE_PREFIX = 'punk_cards_v4_';
const SET_TOTALS_PREFIX = 'punk_set_totals_v5_';
const SET_COVERS_PREFIX = 'punk_set_covers_v2_';
const CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

function langFolder(language: CardLanguage): 'english' | 'japanese' {
  return language === 'JP' ? 'japanese' : 'english';
}

function langBaseUrl(language: CardLanguage): string {
  return `${PUNK_CDN_ROOT}/${langFolder(language)}`;
}

interface PunkPack {
  id: string;
  raw_title: string;
  title_parts?: {
    label?: string | null;
    prefix?: string | null;
    title?: string | null;
  };
}

interface PunkCard {
  id: string; // e.g. OP17-045, OP17-045_p1, OP13-113_p2
  pack_id: string;
  name: string;
  rarity: string;
  category: string;
  img_url?: string;
  img_full_url?: string;
  colors?: string[];
  cost?: number | null;
  attributes?: string[];
  power?: number | null;
  counter?: number | null;
  types?: string[];
  effect?: string | null;
  trigger?: string | null;
}

interface PunkIndexCard {
  card_id: string;
  pack_id?: string;
  name: string;
  rarity?: string;
  category?: string;
  img_url?: string;
  colors?: string[];
  cost?: number | null;
  attributes?: string[];
  power?: number | null;
  counter?: number | null;
  types?: string[];
}

const VALID_COLORS: CardColor[] = ['Red', 'Green', 'Blue', 'Purple', 'Black', 'Yellow'];

const ACCENT_PALETTE = [
  '#f59e0b',
  '#ef4444',
  '#38bdf8',
  '#a855f7',
  '#10b981',
  '#f97316',
  '#ec4899',
  '#06b6d4',
  '#eab308',
];

function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ts: number; data: T };
    if (Date.now() - parsed.ts > CACHE_TTL_MS) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T): void {
  try {
    localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    // Ignore storage quota errors
  }
}

export function getStoredSetTotals(language: CardLanguage = 'EN'): Record<string, number> {
  return readCache<Record<string, number>>(`${SET_TOTALS_PREFIX}${language}`) ?? {};
}

export function getStoredSetCovers(language: CardLanguage = 'EN'): Record<string, string> {
  return readCache<Record<string, string>>(`${SET_COVERS_PREFIX}${language}`) ?? {};
}

export function getFallbackSetCoverUrl(set: CardSet, language: CardLanguage = 'EN'): string {
  if (set.id === 'PRIZE' || set.id === 'OTHER' || set.id === 'FAMILY') {
    return toBandaiProxyUrl(undefined, 'P-001', language, 160);
  }
  const cardId = set.id === 'P' ? 'P-001' : `${set.id}-001`;
  return toBandaiProxyUrl(undefined, cardId, language, 160);
}

export function saveSetTotal(setId: string, total: number, language: CardLanguage = 'EN'): void {
  const current = getStoredSetTotals(language);
  current[setId] = total;
  writeCache(`${SET_TOTALS_PREFIX}${language}`, current);
}

function getAccentForCode(code: string, index: number): string {
  const known = CARD_SETS.find((s) => s.code.toUpperCase() === code.toUpperCase());
  if (known) return known.accentColor;
  return ACCENT_PALETTE[index % ACCENT_PALETTE.length];
}

function toTitleCase(input: string): string {
  if (input !== input.toUpperCase()) return input;
  const minor = new Set(['of', 'the', 'in', 'on', 'a', 'an', 'and', 'to', 'for']);
  return input
    .toLowerCase()
    .split(/\s+/)
    .map((word, idx) =>
      idx > 0 && minor.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(' ');
}

function detectSeries(code: string, prefix?: string | null): SetSeries {
  const upper = code.toUpperCase();
  const pref = (prefix ?? '').toUpperCase();
  if (upper === 'PROMO' || upper === 'P' || upper === 'OTHER' || upper === 'PRIZE' || upper === 'DON' || upper === 'DON!!') return 'Promo';
  if (upper === 'FAMILY') return 'Starter Deck';
  if (upper.startsWith('EB') || pref.includes('EXTRA BOOSTER')) return 'Extra Booster';
  if (upper.startsWith('PRB') || pref.includes('PREMIUM BOOSTER')) return 'Premium Booster';
  if (upper.startsWith('ST') || pref.includes('STARTER DECK')) return 'Starter Deck';
  return 'Booster';
}

function naturalSetSortKey(code: string): number {
  const upper = code.toUpperCase();
  if (upper === 'DON!!' || upper === 'DON') return 9995;
  if (upper === 'FAMILY') return 9996;
  if (upper === 'OTHER') return 9997;
  if (upper === 'PROMO') return 9998;
  if (upper === 'PRIZE') return 9999;
  const match = code.match(/(\d+)/);
  return match ? parseInt(match[1], 10) : 999;
}

function parseColors(raw?: string[]): CardColor[] {
  if (!Array.isArray(raw) || raw.length === 0) return ['Red'];
  const found = raw
    .map((c) => VALID_COLORS.find((vc) => vc.toLowerCase() === c.toLowerCase()))
    .filter((c): c is CardColor => Boolean(c));
  return found.length > 0 ? found : ['Red'];
}

function parseRarity(raw?: string | null): Rarity {
  const cleaned = (raw ?? 'Common').trim().toLowerCase();
  if (cleaned === 'leader' || cleaned === 'l') return 'L';
  if (cleaned === 'common' || cleaned === 'c') return 'C';
  if (cleaned === 'uncommon' || cleaned === 'uc') return 'UC';
  if (cleaned === 'rare' || cleaned === 'r') return 'R';
  if (cleaned === 'superrare' || cleaned === 'sr') return 'SR';
  if (cleaned === 'secretrare' || cleaned === 'sec') return 'SEC';
  if (cleaned === 'special' || cleaned === 'sp') return 'SP';
  if (cleaned === 'treasurerare' || cleaned === 'tr') return 'TR';
  if (cleaned === 'promo' || cleaned === 'p') return 'P';
  return 'C';
}

function parseCardType(raw?: string | null): CardType {
  const cleaned = (raw ?? '').trim().toLowerCase();
  if (cleaned === 'leader') return 'Leader';
  if (cleaned === 'event') return 'Event';
  if (cleaned === 'stage') return 'Stage';
  if (cleaned.includes('don')) return 'DON!!';
  return 'Character';
}

function toBandaiProxyUrl(
  imgFullUrl?: string,
  fallbackId?: string,
  language: CardLanguage = 'EN',
  width = 280
): string {
  const host = language === 'JP' ? 'www.onepiece-cardgame.com' : 'en.onepiece-cardgame.com';
  let rawUrl =
    imgFullUrl && imgFullUrl.startsWith('http')
      ? imgFullUrl
      : `https://${host}/images/cardlist/card/${fallbackId}.png`;
  // Handle relative paths like ../images/cardlist/card/OP01-001.png
  if (imgFullUrl && imgFullUrl.startsWith('..')) {
    rawUrl = `https://${host}/${imgFullUrl.replace(/^\.\.\//, '')}`;
  }
  const withoutProtocol = rawUrl.replace(/^https?:\/\//i, '');
  return `https://wsrv.nl/?url=${encodeURIComponent(withoutProtocol)}&w=${width}&q=74&il&output=webp`;
}

function detectVariant(
  id: string,
  rarity: Rarity,
  cardType: CardType
): { variantType: VariantType; label: string; isAltArt: boolean } {
  const pMatch = id.match(/_p(\d+)$/i);
  const rMatch = id.match(/_r(\d+)$/i);

  if (rarity === 'SP') {
    return { variantType: 'SP', label: 'Special (SP)', isAltArt: true };
  }
  if (rarity === 'TR') {
    return { variantType: 'SP', label: 'Treasure Rare (TR)', isAltArt: true };
  }
  if (pMatch) {
    const num = parseInt(pMatch[1], 10);
    if (cardType === 'Leader') {
      return { variantType: 'Alt Leader', label: 'Parallel Leader', isAltArt: true };
    }
    return {
      variantType: 'Parallel',
      label: num === 1 ? 'Parallel (Alt Art)' : `Alt Art (P${num})`,
      isAltArt: true,
    };
  }
  if (rMatch) {
    return { variantType: 'Normal', label: 'Reprint', isAltArt: false };
  }
  return { variantType: 'Normal', label: 'Normal', isAltArt: false };
}

const memorySetCards = new Map<string, CardItem[]>();
const memoryGlobalIndex = new Map<CardLanguage, Record<string, PunkIndexCard>>();

export async function fetchAllSets(language: CardLanguage = 'EN'): Promise<CardSet[]> {
  const cacheKey = `${SETS_CACHE_PREFIX}${language}`;
  const cached = readCache<CardSet[]>(cacheKey);
  if (cached && cached.length > 0) return cached;

  try {
    const res = await fetch(`${langBaseUrl(language)}/packs.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const packsObj = (await res.json()) as Record<string, PunkPack>;

    const parsed: CardSet[] = [];
    let idx = 0;

    for (const pack of Object.values(packsObj)) {
      const rawTitle = pack.raw_title ?? '';
      const isPromoPack =
        rawTitle.toLowerCase().includes('promotion card') ||
        rawTitle.includes('プロモーションカード') ||
        pack.id.endsWith('901');
      const isOtherProductPack =
        rawTitle.toLowerCase().includes('other product') ||
        rawTitle.includes('限定商品収録カード') ||
        pack.id.endsWith('801');
      const isFamilyDeckPack =
        rawTitle.includes('ファミリーデッキセット') || pack.id.endsWith('701');

      // Extract label from title_parts.label OR Japanese brackets 【OP-01】 / 【ST-01】
      const bracketMatch = rawTitle.match(/【([^】]+)】/);
      const label = isPromoPack
        ? 'PROMO'
        : isOtherProductPack
        ? 'OTHER'
        : isFamilyDeckPack
        ? 'FAMILY'
        : pack.title_parts?.label?.trim() || bracketMatch?.[1]?.trim();

      const title = isPromoPack
        ? 'Promotion Cards'
        : isOtherProductPack
        ? 'Otros Productos y Colecciones'
        : isFamilyDeckPack
        ? 'Family Deck Set'
        : (pack.title_parts?.title?.trim() || rawTitle).replace(/【[^】]+】/g, '').trim();

      if (!label) continue;

      const code = label;
      const primaryCode =
        code.split('-').length >= 2 && /^OP\d+-EB\d+$/i.test(code)
          ? code.split('-')[0]
          : code;
      const id = isPromoPack
        ? 'P'
        : isOtherProductPack
        ? 'OTHER'
        : isFamilyDeckPack
        ? 'FAMILY'
        : primaryCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      const series = detectSeries(code, pack.title_parts?.prefix);

      parsed.push({
        id,
        code,
        name: toTitleCase(title),
        series,
        releaseDate: '',
        accentColor: isPromoPack
          ? '#38bdf8'
          : isOtherProductPack
          ? '#a855f7'
          : getAccentForCode(code, idx++),
        tagline: rawTitle,
        packId: pack.id,
        apiKind: series === 'Starter Deck' ? 'deck' : 'set',
      });
    }

    // Add dedicated Tournament & Prize Promos island + DON!! Cards island
    if (language === 'EN' && !parsed.some((s) => s.id === 'PRIZE')) {
      parsed.push({
        id: 'PRIZE',
        code: 'PRIZE',
        name: 'Torneos, Premios y Eventos',
        series: 'Promo',
        releaseDate: '',
        accentColor: '#f59e0b',
        tagline: 'Championship · Winner · Judge · Tournament · Event Packs · Pre-Release',
        packId: 'optcgapi_promos',
        apiKind: 'set',
      });
    }
    if (!parsed.some((s) => s.id === 'DON')) {
      parsed.push({
        id: 'DON',
        code: 'DON!!',
        name: 'Cartas DON!! (Gold & Especiales)',
        series: 'Promo',
        releaseDate: '',
        accentColor: '#ef4444',
        tagline: 'Gold DON!! · PRB Character DON!! · Boosters · Eventos',
        packId: 'optcgapi_dons',
        apiKind: 'set',
      });
    }

    parsed.sort((a, b) => naturalSetSortKey(a.code) - naturalSetSortKey(b.code));

    if (parsed.length > 0) {
      writeCache(cacheKey, parsed);
      return parsed;
    }
  } catch {
    // Fallback below
  }

  return CARD_SETS;
}

async function loadGlobalIndex(
  language: CardLanguage
): Promise<Record<string, PunkIndexCard>> {
  const mem = memoryGlobalIndex.get(language);
  if (mem) return mem;

  const res = await fetch(`${langBaseUrl(language)}/index/cards_by_id.json`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const byId = (await res.json()) as Record<string, PunkIndexCard>;
  memoryGlobalIndex.set(language, byId);
  return byId;
}

/**
 * Fetches exact card/variant counts AND representative cover artwork for every set in one request.
 */
export async function fetchAllSetMeta(
  sets: CardSet[],
  language: CardLanguage = 'EN'
): Promise<{ totals: Record<string, number>; covers: Record<string, string> }> {
  const totalsKey = `${SET_TOTALS_PREFIX}${language}`;
  const coversKey = `${SET_COVERS_PREFIX}${language}`;
  const cachedTotals = readCache<Record<string, number>>(totalsKey);
  const cachedCovers = readCache<Record<string, string>>(coversKey);

  if (
    cachedTotals &&
    cachedCovers &&
    Object.keys(cachedTotals).length >= sets.length &&
    Object.keys(cachedCovers).length >= sets.length
  ) {
    return { totals: cachedTotals, covers: cachedCovers };
  }

  try {
    const byId = await loadGlobalIndex(language);

    const packIdToSetId = new Map<string, string>();
    for (const s of sets) {
      if (s.packId) packIdToSetId.set(s.packId, s.id);
    }

    const counted: Record<string, number> = {};
    const covers: Record<string, string> = {};
    const hasLeaderCover = new Set<string>();

    for (const [fullId, card] of Object.entries(byId)) {
      if (!card.pack_id) continue;
      const setId = packIdToSetId.get(card.pack_id);
      if (!setId) continue;

      counted[setId] = (counted[setId] ?? 0) + 1;

      // Prefer the first Leader card as the island's cover artwork; otherwise first card in pack
      const isLeader = (card.category ?? '').toLowerCase() === 'leader';
      const isBaseCard = !/_(p|r)\d+$/i.test(fullId);
      if (!covers[setId] || (isLeader && isBaseCard && !hasLeaderCover.has(setId))) {
        covers[setId] = toBandaiProxyUrl(card.img_url, fullId, language, 160);
        if (isLeader && isBaseCard) hasLeaderCover.add(setId);
      }
    }

    const mergedTotals = { ...(cachedTotals ?? {}), ...counted };
    const mergedCovers = { ...(cachedCovers ?? {}), ...covers };
    writeCache(totalsKey, mergedTotals);
    writeCache(coversKey, mergedCovers);
    return { totals: mergedTotals, covers: mergedCovers };
  } catch {
    return { totals: cachedTotals ?? {}, covers: cachedCovers ?? {} };
  }
}

export async function fetchAllSetTotals(
  sets: CardSet[],
  language: CardLanguage = 'EN'
): Promise<Record<string, number>> {
  const { totals } = await fetchAllSetMeta(sets, language);
  return totals;
}

/**
 * Instant global search across all 5,000+ cards & variants from the Map view.
 */
export async function searchGlobalCards(
  query: string,
  language: CardLanguage,
  sets: CardSet[],
  limit = 60
): Promise<FlattenedVariant[]> {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];

  try {
    const byId = await loadGlobalIndex(language);
    const packIdToSetId = new Map<string, string>();
    for (const s of sets) {
      if (s.packId) packIdToSetId.set(s.packId, s.id);
    }

    const results: FlattenedVariant[] = [];

    for (const [fullId, raw] of Object.entries(byId)) {
      const haystack = [
        raw.name,
        fullId,
        ...(raw.types ?? []),
        ...(raw.colors ?? []),
      ]
        .join(' ')
        .toLowerCase();

      if (!haystack.includes(q)) continue;

      const cardNumber = fullId.replace(/_(p|r)\d+$/i, '');
      const cardType = parseCardType(raw.category);
      const rarity = parseRarity(raw.rarity);
      const { variantType, label, isAltArt } = detectVariant(fullId, rarity, cardType);
      const setId =
        (raw.pack_id && packIdToSetId.get(raw.pack_id)) ||
        cardNumber.split('-')[0]?.toUpperCase() ||
        'P';

      const variant: CardVariant = {
        id: fullId,
        variantType,
        label,
        isAltArt,
        imageUrl: toBandaiProxyUrl(raw.img_url, fullId, language),
      };

      const card: CardItem = {
        id: cardNumber,
        setId,
        cardNumber,
        name: raw.name || cardNumber,
        cardType,
        colors: parseColors(raw.colors),
        rarity,
        cost: cardType === 'Leader' ? undefined : raw.cost ?? undefined,
        life: cardType === 'Leader' ? raw.cost ?? undefined : undefined,
        power: raw.power ?? undefined,
        counter: raw.counter ?? undefined,
        attribute: raw.attributes?.[0],
        traits: Array.isArray(raw.types) ? raw.types : [],
        effect: 'Abrí la expansión para ver el texto completo y todas sus variantes.',
        variants: [variant],
      };

      results.push({ variantId: fullId, card, variant });
      if (results.length >= limit) break;
    }

    // Also search Tournament / Prize Promos (1,082) & DON!! cards (187) if space remains
    if (results.length < limit) {
      const extraSets = sets.filter(
        (s) => s.id === 'DON' || (language === 'EN' && s.id === 'PRIZE')
      );
      const extraCardLists = await Promise.all(
        extraSets.map((s) => fetchSetCards(s, language).catch(() => []))
      );
      for (const list of extraCardLists) {
        for (const fv of flattenCards(list)) {
          const hay = [
            fv.card.name,
            fv.card.cardNumber,
            fv.variant.label,
            fv.card.setId,
            ...fv.card.traits,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) continue;
          results.push(fv);
          if (results.length >= limit) break;
        }
        if (results.length >= limit) break;
      }
    }

    return results;
  } catch {
    return [];
  }
}

/**
 * Exact lookup of all variants for a scanned card code (e.g. "OP05-119", "ST01-001", "P-001").
 */
export async function findCardVariantsByCode(
  rawCode: string,
  language: CardLanguage,
  sets: CardSet[]
): Promise<FlattenedVariant[]> {
  const normalized = rawCode.trim().toUpperCase().replace(/\s+/g, '');
  if (normalized.length < 4) return [];

  try {
    const byId = await loadGlobalIndex(language);
    const packIdToSetId = new Map<string, string>();
    for (const s of sets) {
      if (s.packId) packIdToSetId.set(s.packId, s.id);
    }

    const matches: FlattenedVariant[] = [];

    for (const [fullId, raw] of Object.entries(byId)) {
      const baseId = fullId.replace(/_(p|r)\d+$/i, '').toUpperCase();
      if (baseId !== normalized) continue;

      const cardType = parseCardType(raw.category);
      const rarity = parseRarity(raw.rarity);
      const { variantType, label, isAltArt } = detectVariant(fullId, rarity, cardType);
      const setId =
        (raw.pack_id && packIdToSetId.get(raw.pack_id)) ||
        baseId.split('-')[0]?.toUpperCase() ||
        'P';

      const variant: CardVariant = {
        id: fullId,
        variantType,
        label,
        isAltArt,
        imageUrl: toBandaiProxyUrl(raw.img_url, fullId, language, 280),
      };

      const card: CardItem = {
        id: baseId,
        setId,
        cardNumber: baseId,
        name: raw.name || baseId,
        cardType,
        colors: parseColors(raw.colors),
        rarity,
        cost: cardType === 'Leader' ? undefined : raw.cost ?? undefined,
        life: cardType === 'Leader' ? raw.cost ?? undefined : undefined,
        power: raw.power ?? undefined,
        counter: raw.counter ?? undefined,
        attribute: raw.attributes?.[0],
        traits: Array.isArray(raw.types) ? raw.types : [],
        effect: 'Escaneada desde cámara.',
        variants: [variant],
      };

      matches.push({ variantId: fullId, card, variant });
    }

    const variantOrder: Record<VariantType, number> = {
      Normal: 0,
      'Jolly Roger Foil': 1,
      Parallel: 2,
      'Alt Leader': 2,
      SP: 3,
      Manga: 4,
    };
    matches.sort((a, b) => {
      const diff = variantOrder[a.variant.variantType] - variantOrder[b.variant.variantType];
      return diff !== 0 ? diff : a.variantId.localeCompare(b.variantId, undefined, { numeric: true });
    });

    return matches;
  } catch {
    return [];
  }
}

/**
 * Resolve a list of specific variant IDs (e.g. top-valued owned cards) into FlattenedVariant items
 * in a single pass over the cached global index, preserving the input order.
 */
export async function findCardVariantsByIds(
  variantIds: string[],
  language: CardLanguage,
  sets: CardSet[]
): Promise<FlattenedVariant[]> {
  if (variantIds.length === 0) return [];

  try {
    const byId = await loadGlobalIndex(language);
    const packIdToSetId = new Map<string, string>();
    for (const s of sets) {
      if (s.packId) packIdToSetId.set(s.packId, s.id);
    }

    // Build case-insensitive lookup map once
    const upperLookup = new Map<string, { fullId: string; raw: PunkIndexCard }>();
    for (const [fullId, raw] of Object.entries(byId)) {
      upperLookup.set(fullId.toUpperCase(), { fullId, raw });
    }

    const results: FlattenedVariant[] = [];
    const missingPrizeIds: string[] = [];
    const missingDonIds: string[] = [];

    for (const requestedId of variantIds) {
      const upper = requestedId.trim().toUpperCase();
      const found = upperLookup.get(upper);
      if (!found) {
        if (upper.startsWith('PRIZE-')) {
          missingPrizeIds.push(upper);
        } else if (upper.startsWith('DON-')) {
          missingDonIds.push(upper);
        }
        continue;
      }

      const { fullId, raw } = found;
      const cardNumber = fullId.replace(/_(p|r)\d+$/i, '');
      const cardType = parseCardType(raw.category);
      const rarity = parseRarity(raw.rarity);
      const { variantType, label, isAltArt } = detectVariant(fullId, rarity, cardType);
      const setId =
        (raw.pack_id && packIdToSetId.get(raw.pack_id)) ||
        cardNumber.split('-')[0]?.toUpperCase() ||
        'P';

      const variant: CardVariant = {
        id: fullId,
        variantType,
        label,
        isAltArt,
        imageUrl: toBandaiProxyUrl(raw.img_url, fullId, language, 280),
      };

      const card: CardItem = {
        id: baseIdFromFull(fullId),
        setId,
        cardNumber,
        name: raw.name || cardNumber,
        cardType,
        colors: parseColors(raw.colors),
        rarity,
        cost: cardType === 'Leader' ? undefined : raw.cost ?? undefined,
        life: cardType === 'Leader' ? raw.cost ?? undefined : undefined,
        power: raw.power ?? undefined,
        counter: raw.counter ?? undefined,
        attribute: raw.attributes?.[0],
        traits: Array.isArray(raw.types) ? raw.types : [],
        effect: 'Abrí la expansión para ver el texto completo y todas sus variantes.',
        variants: [variant],
      };

      results.push({ variantId: fullId, card, variant });
    }

    // Also resolve any Tournament / Prize or DON!! cards owned by the user (e.g. for Top Valor / Shared Lists)
    if (missingPrizeIds.length > 0 || missingDonIds.length > 0) {
      const byOrder = new Map<string, FlattenedVariant>();
      for (const r of results) byOrder.set(r.variantId.toUpperCase(), r);

      if (missingPrizeIds.length > 0 && language === 'EN') {
        const prizeSet = sets.find((s) => s.id === 'PRIZE');
        if (prizeSet) {
          const prizeCards = await fetchSetCards(prizeSet, language);
          const prizeById = new Map<string, FlattenedVariant>();
          for (const fv of flattenCards(prizeCards)) {
            prizeById.set(fv.variantId.toUpperCase(), fv);
          }
          for (const pid of missingPrizeIds) {
            const hit = prizeById.get(pid);
            if (hit) byOrder.set(pid, hit);
          }
        }
      }

      if (missingDonIds.length > 0) {
        const donSet = sets.find((s) => s.id === 'DON');
        if (donSet) {
          const donCards = await fetchSetCards(donSet, language);
          const donById = new Map<string, FlattenedVariant>();
          for (const fv of flattenCards(donCards)) {
            donById.set(fv.variantId.toUpperCase(), fv);
          }
          for (const did of missingDonIds) {
            const hit = donById.get(did);
            if (hit) byOrder.set(did, hit);
          }
        }
      }

      return variantIds
        .map((id) => byOrder.get(id.trim().toUpperCase()))
        .filter((item): item is FlattenedVariant => Boolean(item));
    }

    return results;
  } catch {
    return [];
  }
}

function baseIdFromFull(fullId: string): string {
  return fullId.replace(/_(p|r)\d+$/i, '');
}

interface OptcgApiPromoRow {
  card_name?: string | null;
  card_text?: string | null;
  rarity?: string | null;
  card_set_id?: string | null;
  card_color?: string | null;
  card_type?: string | null;
  life?: string | number | null;
  card_cost?: string | number | null;
  card_power?: string | number | null;
  sub_types?: string | null;
  counter_amount?: number | null;
  attribute?: string | null;
  card_image_id?: string | null;
  card_image?: string | null;
}

async function fetchPrizeCards(language: CardLanguage): Promise<CardItem[]> {
  const res = await fetch('https://optcgapi.com/api/allPromos/');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const rows: OptcgApiPromoRow[] = await res.json();

  const seenIds = new Set<string>();
  const cards: CardItem[] = [];

  for (const row of rows) {
    const rawName = (row.card_name ?? '').trim();
    const cardNumber = (row.card_set_id || row.card_image_id || 'PROMO').trim().toUpperCase();
    if (!rawName) continue;

    const variantId = makePrizeVariantId(cardNumber, rawName);
    if (seenIds.has(variantId)) continue;
    seenIds.add(variantId);

    // Extract event / prize source from parentheses (e.g. "Judge Pack Vol. 5", "Store Championship Winner")
    const parenMatch = rawName.match(/\(([^)]+)\)\s*$/);
    const eventLabel = parenMatch ? parenMatch[1].trim() : 'Tournament / Event Promo';
    const isSpecialPrize = /winner|champion|finalist|top|judge|serial|treasure|gold|silver|gift|anniversary/i.test(
      rawName
    );

    const rawImg = row.card_image?.trim();
    const proxiedImg = rawImg
      ? `https://wsrv.nl/?url=${encodeURIComponent(rawImg.replace(/^https?:\/\//i, ''))}&w=280&q=74&il&output=webp`
      : toBandaiProxyUrl(undefined, cardNumber, language);

    const cardType = parseCardType(row.card_type);
    const rarity: Rarity = row.rarity?.toUpperCase() === 'PR' ? 'P' : parseRarity(row.rarity);
    const rawColors = (row.card_color ?? '')
      .split(/[\s/,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const parsedCost = row.card_cost != null ? parseInt(String(row.card_cost), 10) : NaN;
    const parsedLife = row.life != null ? parseInt(String(row.life), 10) : NaN;
    const parsedPower = row.card_power != null ? parseInt(String(row.card_power), 10) : NaN;

    const variant: CardVariant = {
      id: variantId,
      variantType: isSpecialPrize ? 'SP' : 'Parallel',
      label: eventLabel,
      isAltArt: true,
      imageUrl: proxiedImg,
      fallbackImageUrl: rawImg || undefined,
    };

    cards.push({
      id: variantId,
      setId: 'PRIZE',
      cardNumber,
      name: rawName,
      cardType,
      colors: parseColors(rawColors),
      rarity,
      cost: cardType === 'Leader' || Number.isNaN(parsedCost) ? undefined : parsedCost,
      life: cardType === 'Leader' && !Number.isNaN(parsedLife) ? parsedLife : undefined,
      power: Number.isNaN(parsedPower) ? undefined : parsedPower,
      counter: typeof row.counter_amount === 'number' && row.counter_amount > 0 ? row.counter_amount : undefined,
      attribute: row.attribute ?? undefined,
      traits: row.sub_types ? row.sub_types.split(/\s+/).filter(Boolean) : [],
      effect: row.card_text?.trim() || 'Carta promocional / premio de evento.',
      variants: [variant],
    });
  }

  cards.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return cards;
}

interface OptcgApiDonRow {
  card_name?: string | null;
  optcg_don_name?: string | null;
  card_text?: string | null;
  card_image_id?: string | null;
  card_image?: string | null;
  set_name?: string | null;
  set_id?: string | null;
}

async function fetchDonCards(): Promise<CardItem[]> {
  const res = await fetch('https://optcgapi.com/api/allDonCards/');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const rows: OptcgApiDonRow[] = await res.json();

  const seenIds = new Set<string>();
  const cards: CardItem[] = [];

  for (const row of rows) {
    if (!row.card_image_id) continue;
    const variantId = makeDonVariantId(row.card_image_id);
    if (seenIds.has(variantId)) continue;
    seenIds.add(variantId);

    const displayName = (row.card_name || row.optcg_don_name || 'DON!! Card').trim();
    const originSet = row.set_id?.trim() || 'DON!!';
    const isGoldOrAlt = /gold|alt|alternate|foil|championship|winner|anniversary|super|prb/i.test(
      `${displayName} ${row.optcg_don_name ?? ''} ${row.set_name ?? ''}`
    );

    const rawImg = row.card_image?.trim();
    const proxiedImg = rawImg
      ? `https://wsrv.nl/?url=${encodeURIComponent(rawImg.replace(/^https?:\/\//i, ''))}&w=280&q=74&il&output=webp`
      : undefined;

    const variant: CardVariant = {
      id: variantId,
      variantType: isGoldOrAlt ? 'SP' : 'Normal',
      label: row.set_name ? `${originSet} · ${row.set_name}` : originSet,
      isAltArt: isGoldOrAlt,
      imageUrl: proxiedImg,
      fallbackImageUrl: rawImg || undefined,
    };

    cards.push({
      id: variantId,
      setId: 'DON',
      cardNumber: originSet,
      name: displayName,
      cardType: 'DON!!',
      colors: ['Red'],
      rarity: 'P',
      traits: row.set_name ? [row.set_name] : [],
      effect: row.card_text?.trim() || 'Your Turn +1000',
      variants: [variant],
    });
  }

  cards.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return cards;
}

export async function fetchSetCards(
  set: CardSet,
  language: CardLanguage = 'EN'
): Promise<CardItem[]> {
  const memKey = `${language}_${set.id}`;
  const mem = memorySetCards.get(memKey);
  if (mem) return mem;

  const cacheKey = `${SET_CARDS_CACHE_PREFIX}${language}_${set.id}`;
  const cached = readCache<CardItem[]>(cacheKey);
  if (cached && cached.length > 0) {
    memorySetCards.set(memKey, cached);
    const totalVariants = cached.reduce((acc, c) => acc + c.variants.length, 0);
    saveSetTotal(set.id, totalVariants, language);
    return cached;
  }

  try {
    if (set.id === 'PRIZE') {
      const prizeCards = await fetchPrizeCards(language);
      if (prizeCards.length > 0) {
        saveSetTotal(set.id, prizeCards.length, language);
        memorySetCards.set(memKey, prizeCards);
        writeCache(cacheKey, prizeCards);
        return prizeCards;
      }
    }

    if (set.id === 'DON') {
      const donCards = await fetchDonCards();
      if (donCards.length > 0) {
        saveSetTotal(set.id, donCards.length, language);
        memorySetCards.set(memKey, donCards);
        writeCache(cacheKey, donCards);
        return donCards;
      }
    }

    if (!set.packId) throw new Error('Missing packId');
    const res = await fetch(`${langBaseUrl(language)}/data/${set.packId}.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rawCards: PunkCard[] = await res.json();

    const grouped = new Map<string, CardItem>();

    for (const raw of rawCards) {
      if (!raw.id) continue;
      const fullId = raw.id.trim();
      const cardNumber = fullId.replace(/_(p|r)\d+$/i, '');
      const cardType = parseCardType(raw.category);
      const rarity = parseRarity(raw.rarity);
      const { variantType, label, isAltArt } = detectVariant(fullId, rarity, cardType);

      const imageUrl = toBandaiProxyUrl(raw.img_full_url || raw.img_url, fullId, language);

      const variant: CardVariant = {
        id: fullId,
        variantType,
        label,
        isAltArt,
        imageUrl,
      };

      const existing = grouped.get(cardNumber);
      if (existing) {
        if (!existing.variants.some((v) => v.id === variant.id)) {
          existing.variants.push(variant);
        }
      } else {
        const effectParts = [
          raw.effect && raw.effect !== '-' ? raw.effect : null,
          raw.trigger ? `[Trigger] ${raw.trigger}` : null,
        ].filter(Boolean);

        grouped.set(cardNumber, {
          id: cardNumber,
          setId: set.id,
          cardNumber,
          name: raw.name || cardNumber,
          cardType,
          colors: parseColors(raw.colors),
          rarity,
          cost: cardType === 'Leader' ? undefined : raw.cost ?? undefined,
          life: cardType === 'Leader' ? raw.cost ?? undefined : undefined,
          power: raw.power ?? undefined,
          counter: raw.counter ?? undefined,
          attribute: raw.attributes?.[0],
          traits: Array.isArray(raw.types) ? raw.types : [],
          effect: effectParts.length > 0 ? effectParts.join('\n') : 'Sin efecto adicional.',
          variants: [variant],
        });
      }
    }

    const cards = Array.from(grouped.values()).sort((a, b) =>
      a.cardNumber.localeCompare(b.cardNumber, undefined, { numeric: true })
    );

    const variantOrder: Record<VariantType, number> = {
      Normal: 0,
      'Jolly Roger Foil': 1,
      Parallel: 2,
      'Alt Leader': 2,
      SP: 3,
      Manga: 4,
    };

    for (const card of cards) {
      card.variants.sort((a, b) => {
        const orderDiff = variantOrder[a.variantType] - variantOrder[b.variantType];
        if (orderDiff !== 0) return orderDiff;
        return a.id.localeCompare(b.id, undefined, { numeric: true });
      });
    }

    if (cards.length > 0) {
      const totalVariants = cards.reduce((acc, c) => acc + c.variants.length, 0);
      saveSetTotal(set.id, totalVariants, language);
      memorySetCards.set(memKey, cards);
      writeCache(cacheKey, cards);
      return cards;
    }
  } catch {
    // Fallback to bundled catalog
  }

  const fallback = CARD_CATALOG.filter((c) => c.setId === set.id);
  memorySetCards.set(memKey, fallback);
  return fallback;
}

export function prefetchSetCards(set: CardSet, language: CardLanguage = 'EN'): void {
  const memKey = `${language}_${set.id}`;
  if (memorySetCards.has(memKey)) return;
  void fetchSetCards(set, language);
}

export function flattenCards(cards: CardItem[]): FlattenedVariant[] {
  return cards.flatMap((card) =>
    card.variants.map((variant) => ({
      variantId: variant.id,
      card,
      variant,
    }))
  );
}
