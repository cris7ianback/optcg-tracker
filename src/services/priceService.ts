// Daily TCGPlayer market prices (USD) fetched in background from optcgapi.com
// Cached compactly in localStorage for 12 hours (~90KB) so startup stays instant.

const PRICE_CACHE_KEY = 'ohara_tcgplayer_prices_v4';
const PRICE_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

interface PriceRow {
  card_image_id?: string | null;
  card_set_id?: string | null;
  set_id?: string | null;
  card_name?: string | null;
  market_price?: number | null;
}

export function makeDonVariantId(cardImageId: string): string {
  const clean = (cardImageId || 'DON').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
  return `DON-${clean}`;
}

const SPECIAL_VARIANT_RE =
  /\((SP|Alternate Art|Alt Art|Parallel|Manga|Wanted Poster|TR|Treasure Rare|Gold|Silver|Anniversary|Super Alternate Art|Red Super Alternate Art|Box Topper|Jolly Roger Foil|Full Art|Textured Foil|Pirate Foil|Winner|Championship|Finalist|Judge|Serial)\b/i;

function isSpecialVariantRow(row: PriceRow): boolean {
  return SPECIAL_VARIANT_RE.test(row.card_name ?? '');
}

function isOriginSetMatch(row: PriceRow, baseId?: string): boolean {
  if (!row.set_id || !baseId) return false;
  const setPrefix = row.set_id.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const cardPrefix = baseId.split('-')[0]?.toUpperCase();
  return Boolean(setPrefix && cardPrefix && setPrefix === cardPrefix);
}

export function makePrizeVariantId(cardSetId: string, cardName: string): string {
  const base = (cardSetId || 'PROMO').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const slug = (cardName || 'CARD')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `PRIZE-${base}-${slug}`;
}

export type PriceMap = Record<string, number>;

let memoryPrices: PriceMap | null = null;
let inflightPromise: Promise<PriceMap> | null = null;

export function getStoredPrices(): PriceMap {
  if (memoryPrices) return memoryPrices;
  try {
    const raw = localStorage.getItem(PRICE_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { ts: number; data: PriceMap };
    if (Date.now() - parsed.ts > PRICE_TTL_MS) return {};
    memoryPrices = parsed.data;
    return parsed.data;
  } catch {
    return {};
  }
}

function savePrices(prices: PriceMap): void {
  memoryPrices = prices;
  try {
    localStorage.setItem(PRICE_CACHE_KEY, JSON.stringify({ ts: Date.now(), data: prices }));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchMarketPrices(): Promise<PriceMap> {
  const cached = getStoredPrices();
  if (Object.keys(cached).length > 500) return cached;

  if (inflightPromise) return inflightPromise;

  inflightPromise = (async () => {
    try {
      const [setsRes, decksRes, promosRes, donsRes] = await Promise.all([
        fetch('https://optcgapi.com/api/allSetCards/'),
        fetch('https://optcgapi.com/api/allSTCards/'),
        fetch('https://optcgapi.com/api/allPromos/'),
        fetch('https://optcgapi.com/api/allDonCards/'),
      ]);

      const setRows: PriceRow[] = setsRes.ok ? await setsRes.json() : [];
      const deckRows: PriceRow[] = decksRes.ok ? await decksRes.json() : [];
      const promoRows: PriceRow[] = promosRes.ok ? await promosRes.json() : [];
      const donRows: PriceRow[] = donsRes.ok ? await donsRes.json() : [];

      const map: PriceMap = {};
      // Track quality tier per key so base cards never get overwritten by mis-tagged SP/Alt Art prices:
      // 3 = exact origin set & non-special base card, 2 = non-special card, 1 = suffixed special variant
      const quality: Record<string, number> = {};

      for (const row of [...deckRows, ...setRows]) {
        const price = row.market_price;
        if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) continue;

        const imgId = row.card_image_id?.trim().toUpperCase();
        const baseId = row.card_set_id?.trim().toUpperCase();
        if (!imgId) continue;

        const rounded = Math.round(price * 100) / 100;
        const hasVariantSuffix = /_(P|R)\d+$/i.test(imgId);
        const specialName = isSpecialVariantRow(row);

        // Guard: optcgapi sometimes puts a base card_image_id (no _p1/_p2) on a newer SP / Alt Art / Manga
        // (e.g. "Law & Bepo (SP)" from OP-18 using imgId "ST24-004"). NEVER assign that to the base card!
        if (!hasVariantSuffix && specialName) {
          continue;
        }

        const rowQuality = !hasVariantSuffix
          ? isOriginSetMatch(row, baseId)
            ? 3
            : 2
          : 1;

        const prevQuality = quality[imgId] ?? 0;
        if (
          !(imgId in map) ||
          rowQuality > prevQuality ||
          (rowQuality === prevQuality && !hasVariantSuffix && rounded < map[imgId])
        ) {
          map[imgId] = rounded;
          quality[imgId] = rowQuality;
        }
      }

      // Also store prices for Tournament / Prize / Event Promos
      for (const row of promoRows) {
        const price = row.market_price;
        if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) continue;
        const prizeKey = makePrizeVariantId(
          row.card_set_id || row.card_image_id || 'PROMO',
          row.card_name || ''
        );
        if (!(prizeKey in map)) {
          map[prizeKey] = Math.round(price * 100) / 100;
        }
      }

      // Also store prices for DON!! cards (Gold DON!!, Character DON!!, Event DON!!, etc.)
      for (const row of donRows) {
        const price = row.market_price;
        if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) continue;
        if (!row.card_image_id) continue;
        const donKey = makeDonVariantId(row.card_image_id);
        if (!(donKey in map)) {
          map[donKey] = Math.round(price * 100) / 100;
        }
      }

      if (Object.keys(map).length > 0) {
        savePrices(map);
        return map;
      }
    } catch {
      // Ignore network errors — app still works cleanly without prices
    } finally {
      inflightPromise = null;
    }

    return cached;
  })();

  return inflightPromise;
}

export function lookupVariantPrice(prices: PriceMap, variantId: string): number | null {
  const key = variantId.trim().toUpperCase();
  if (key in prices) return prices[key];
  // Strip any reprint suffix fallback (e.g. OP03-123_R1 -> OP03-123)
  const withoutReprint = key.replace(/_R\d+$/i, '');
  if (withoutReprint !== key && withoutReprint in prices) return prices[withoutReprint];
  return null;
}

export function formatUsd(amount: number): string {
  if (amount >= 1000) {
    return `$${amount.toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })}`;
  }
  return `$${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getTcgPlayerSearchUrl(cardName: string, cardNumber: string): string {
  const q = encodeURIComponent(`${cardName} ${cardNumber}`);
  return `https://www.tcgplayer.com/search/one-piece-card-game/product?productLineName=one-piece-card-game&q=${q}&view=grid`;
}
