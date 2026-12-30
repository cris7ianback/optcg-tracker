// Daily TCGPlayer market prices (USD) fetched in background from optcgapi.com
// Cached compactly in localStorage for 12 hours (~90KB) so startup stays instant.

const PRICE_CACHE_KEY = 'ohara_tcgplayer_prices_v1';
const PRICE_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

interface PriceRow {
  card_image_id?: string | null;
  card_set_id?: string | null;
  market_price?: number | null;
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
      const [setsRes, decksRes] = await Promise.all([
        fetch('https://optcgapi.com/api/allSetCards/'),
        fetch('https://optcgapi.com/api/allSTCards/'),
      ]);

      const setRows: PriceRow[] = setsRes.ok ? await setsRes.json() : [];
      const deckRows: PriceRow[] = decksRes.ok ? await decksRes.json() : [];

      const map: PriceMap = {};

      for (const row of [...setRows, ...deckRows]) {
        const price = row.market_price;
        if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) continue;

        const imgId = row.card_image_id?.trim().toUpperCase();
        const baseId = row.card_set_id?.trim().toUpperCase();

        // Store exact variant price by card_image_id (e.g. OP05-119, OP05-119_P1, OP05-119_P2)
        // If duplicate card_image_id exists, keep the first (base) or higher if alt art
        if (imgId && !(imgId in map)) {
          map[imgId] = Math.round(price * 100) / 100;
        }
        // Fallback base card price if not yet present
        if (baseId && !(baseId in map) && imgId === baseId) {
          map[baseId] = Math.round(price * 100) / 100;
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
