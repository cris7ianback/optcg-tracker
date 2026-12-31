import { useCallback, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { CardLanguage, CollectionMap } from '../types/tcg';

const STORAGE_KEY = 'optcg_tracker_collection_v1';
const WISHLIST_STORAGE_KEY = 'optcg_tracker_wishlist_v1';

export function makeCollectionKey(variantId: string, language: CardLanguage): string {
  return `${variantId}::${language}`;
}

function loadLocalWishlist(): Record<string, true> {
  try {
    const raw = localStorage.getItem(WISHLIST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, true>;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function saveLocalWishlist(map: Record<string, true>): void {
  try {
    localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage write errors
  }
}

function loadLocalCollection(): CollectionMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object') {
      return parsed as CollectionMap;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function saveLocalCollection(map: CollectionMap): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage write errors
  }
}

export interface UseCollectionResult {
  collection: CollectionMap;
  wishlist: Record<string, true>;
  user: User | null;
  syncStatus: 'local' | 'syncing' | 'synced' | 'error';
  syncMessage: string | null;
  getQuantity: (variantId: string, language: CardLanguage) => number;
  setQuantity: (variantId: string, language: CardLanguage, nextQty: number) => Promise<void>;
  adjustQuantity: (variantId: string, language: CardLanguage, delta: number) => Promise<void>;
  bulkSetMinimumOne: (variantIds: string[], language: CardLanguage) => Promise<number>;
  bulkAddCopies: (variantIds: string[], language: CardLanguage) => Promise<void>;
  isWishlisted: (variantId: string, language: CardLanguage) => boolean;
  toggleWishlist: (variantId: string, language: CardLanguage) => void;
  exportJson: () => string;
  importJson: (jsonString: string) => { ok: boolean; count: number; error?: string };
  signOut: () => Promise<void>;
}

export function useCollection(): UseCollectionResult {
  const [collection, setCollection] = useState<CollectionMap>(() => loadLocalCollection());
  const [wishlist, setWishlist] = useState<Record<string, true>>(() => loadLocalWishlist());
  const [user, setUser] = useState<User | null>(null);
  const [syncStatus, setSyncStatus] = useState<'local' | 'syncing' | 'synced' | 'error'>(
    isSupabaseConfigured ? 'local' : 'local'
  );
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  // Listen to Supabase Auth session
  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const userId = user?.id ?? null;

  // Fetch & merge ALL cloud collection rows when signed-in userId changes
  // Uses pagination (.range) to bypass Supabase PostgREST's default 1,000-row cap!
  useEffect(() => {
    if (!supabase || !userId) {
      setSyncStatus('local');
      setSyncMessage(null);
      return;
    }

    let cancelled = false;
    setSyncStatus('syncing');
    setSyncMessage('Sincronizando con Supabase...');

    (async () => {
      const PAGE_SIZE = 1000;
      const allRows: Array<{ variant_id: string; quantity: number; language: string }> = [];
      let from = 0;

      while (true) {
        const { data, error } = await supabase
          .from('user_collection')
          .select('variant_id, quantity, language')
          .eq('user_id', userId)
          .order('variant_id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1);

        if (cancelled) return;

        if (error) {
          setSyncStatus('error');
          setSyncMessage(`Error de sync: ${error.message}`);
          return;
        }

        const batch = data ?? [];
        allRows.push(...batch);
        if (batch.length < PAGE_SIZE) break;
        from += PAGE_SIZE;
      }

      const cloudMap: CollectionMap = {};
      for (const row of allRows) {
        if (row.quantity > 0) {
          cloudMap[makeCollectionKey(row.variant_id, row.language as CardLanguage)] = row.quantity;
        }
      }

      // If cloud is empty but local has items, push local items up on first login
      const localMap = loadLocalCollection();
      const localEntries = Object.entries(localMap).filter(([, qty]) => qty > 0);

      if (Object.keys(cloudMap).length === 0 && localEntries.length > 0) {
        const rowsToUpsert = localEntries.map(([key, qty]) => {
          const [variantId, lang] = key.split('::');
          return {
            user_id: userId,
            variant_id: variantId,
            language: (lang as CardLanguage) || 'EN',
            quantity: qty,
          };
        });

        for (let i = 0; i < rowsToUpsert.length; i += 500) {
          const chunk = rowsToUpsert.slice(i, i + 500);
          const { error: pushError } = await supabase
            .from('user_collection')
            .upsert(chunk, { onConflict: 'user_id,variant_id,language' });

          if (pushError) {
            if (!cancelled) {
              setSyncStatus('error');
              setSyncMessage(`No se pudo subir tu colección local: ${pushError.message}`);
            }
            return;
          }
        }

        if (!cancelled) {
          setSyncStatus('synced');
          setSyncMessage(null);
        }
        return;
      }

      setCollection(cloudMap);
      saveLocalCollection(cloudMap);
      setSyncStatus('synced');
      setSyncMessage(null);
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const getQuantity = useCallback(
    (variantId: string, language: CardLanguage): number => {
      return collection[makeCollectionKey(variantId, language)] ?? 0;
    },
    [collection]
  );

  const setQuantity = useCallback(
    async (variantId: string, language: CardLanguage, nextQty: number) => {
      const clamped = Math.max(0, Math.min(99, Math.floor(nextQty)));
      const key = makeCollectionKey(variantId, language);

      setCollection((prev) => {
        const next = { ...prev };
        if (clamped === 0) {
          delete next[key];
        } else {
          next[key] = clamped;
        }
        saveLocalCollection(next);
        return next;
      });

      if (!supabase || !user) return;

      setSyncStatus('syncing');
      if (clamped === 0) {
        const { error } = await supabase
          .from('user_collection')
          .delete()
          .eq('user_id', user.id)
          .eq('variant_id', variantId)
          .eq('language', language);

        if (error) {
          setSyncStatus('error');
          setSyncMessage(error.message);
        } else {
          setSyncStatus('synced');
          setSyncMessage(null);
        }
      } else {
        const { error } = await supabase.from('user_collection').upsert(
          {
            user_id: user.id,
            variant_id: variantId,
            language,
            quantity: clamped,
          },
          { onConflict: 'user_id,variant_id,language' }
        );

        if (error) {
          setSyncStatus('error');
          setSyncMessage(error.message);
        } else {
          setSyncStatus('synced');
          setSyncMessage(null);
        }
      }
    },
    [user]
  );

  const adjustQuantity = useCallback(
    async (variantId: string, language: CardLanguage, delta: number) => {
      const current = collection[makeCollectionKey(variantId, language)] ?? 0;
      await setQuantity(variantId, language, current + delta);
    },
    [collection, setQuantity]
  );

  const bulkSetMinimumOne = useCallback(
    async (variantIds: string[], language: CardLanguage): Promise<number> => {
      const toMark = variantIds.filter(
        (id) => (collection[makeCollectionKey(id, language)] ?? 0) === 0
      );
      if (toMark.length === 0) return 0;

      setCollection((prev) => {
        const next = { ...prev };
        for (const id of toMark) {
          const key = makeCollectionKey(id, language);
          if ((next[key] ?? 0) === 0) {
            next[key] = 1;
          }
        }
        saveLocalCollection(next);
        return next;
      });

      if (supabase && user) {
        setSyncStatus('syncing');
        const rows = toMark.map((variantId) => ({
          user_id: user.id,
          variant_id: variantId,
          language,
          quantity: 1,
        }));

        for (let i = 0; i < rows.length; i += 500) {
          const chunk = rows.slice(i, i + 500);
          const { error } = await supabase
            .from('user_collection')
            .upsert(chunk, { onConflict: 'user_id,variant_id,language' });

          if (error) {
            setSyncStatus('error');
            setSyncMessage(error.message);
            return toMark.length;
          }
        }

        setSyncStatus('synced');
        setSyncMessage(null);
      }

      return toMark.length;
    },
    [collection, user]
  );

  const bulkAddCopies = useCallback(
    async (variantIds: string[], language: CardLanguage): Promise<void> => {
      if (variantIds.length === 0) return;

      // Aggregate counts in case the same card was pulled multiple times in one pack/box
      const deltas = new Map<string, number>();
      for (const id of variantIds) {
        deltas.set(id, (deltas.get(id) ?? 0) + 1);
      }

      const updatedRows: Array<{
        user_id: string;
        variant_id: string;
        language: CardLanguage;
        quantity: number;
      }> = [];

      setCollection((prev) => {
        const next = { ...prev };
        for (const [id, add] of deltas.entries()) {
          const key = makeCollectionKey(id, language);
          const nextQty = (next[key] ?? 0) + add;
          next[key] = nextQty;
          if (user) {
            updatedRows.push({
              user_id: user.id,
              variant_id: id,
              language,
              quantity: nextQty,
            });
          }
        }
        saveLocalCollection(next);
        return next;
      });

      if (supabase && user && updatedRows.length > 0) {
        setSyncStatus('syncing');
        for (let i = 0; i < updatedRows.length; i += 500) {
          const chunk = updatedRows.slice(i, i + 500);
          const { error } = await supabase
            .from('user_collection')
            .upsert(chunk, { onConflict: 'user_id,variant_id,language' });
          if (error) {
            setSyncStatus('error');
            setSyncMessage(error.message);
            return;
          }
        }
        setSyncStatus('synced');
        setSyncMessage(null);
      }
    },
    [user]
  );

  const isWishlisted = useCallback(
    (variantId: string, language: CardLanguage): boolean => {
      return Boolean(wishlist[makeCollectionKey(variantId, language)]);
    },
    [wishlist]
  );

  const toggleWishlist = useCallback((variantId: string, language: CardLanguage) => {
    const key = makeCollectionKey(variantId, language);
    setWishlist((prev) => {
      const next = { ...prev };
      if (next[key]) {
        delete next[key];
      } else {
        next[key] = true;
      }
      saveLocalWishlist(next);
      return next;
    });
  }, []);

  const exportJson = useCallback(() => {
    return JSON.stringify(
      {
        app: 'Biblioteca Ohara',
        exportedAt: new Date().toISOString(),
        collection,
        wishlist,
      },
      null,
      2
    );
  }, [collection, wishlist]);

  const importJson = useCallback((jsonString: string) => {
    try {
      const parsed = JSON.parse(jsonString) as {
        collection?: CollectionMap;
        wishlist?: Record<string, true>;
      } | CollectionMap;
      const incoming =
        parsed && typeof parsed === 'object' && 'collection' in parsed && parsed.collection
          ? parsed.collection
          : (parsed as CollectionMap);

      if (!incoming || typeof incoming !== 'object') {
        return { ok: false, count: 0, error: 'Formato JSON inválido' };
      }

      const cleaned: CollectionMap = {};
      for (const [k, v] of Object.entries(incoming)) {
        if (typeof v === 'number' && v > 0) {
          cleaned[k] = Math.min(99, Math.floor(v));
        }
      }

      setCollection(cleaned);
      saveLocalCollection(cleaned);

      if (
        parsed &&
        typeof parsed === 'object' &&
        'wishlist' in parsed &&
        parsed.wishlist &&
        typeof parsed.wishlist === 'object'
      ) {
        const nextWishlist = parsed.wishlist as Record<string, true>;
        setWishlist(nextWishlist);
        saveLocalWishlist(nextWishlist);
      }

      return { ok: true, count: Object.keys(cleaned).length };
    } catch {
      return { ok: false, count: 0, error: 'No se pudo leer el archivo JSON' };
    }
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
  }, []);

  return {
    collection,
    wishlist,
    user,
    syncStatus,
    syncMessage,
    getQuantity,
    setQuantity,
    adjustQuantity,
    bulkSetMinimumOne,
    bulkAddCopies,
    isWishlisted,
    toggleWishlist,
    exportJson,
    importJson,
    signOut,
  };
}
