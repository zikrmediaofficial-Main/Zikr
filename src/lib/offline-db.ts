/**
 * IndexedDB Offline Database Manager
 * Handles caching of Quranic content, favorites, and user settings.
 */

const DB_NAME = 'ZikrOfflineDB';
// 7 adds the index the per-book hadith reader needs: the pack ships one file per book, so reading a
// book must be a lookup rather than a scan of the whole corpus. The old 'collection' index is kept
// because an index cannot be dropped without a version bump, and this is that bump.
const DB_VERSION = 7;

type OfflineRecord = Record<string, unknown>;

interface DbStore {
  name: string;
  keyPath: string;
  indexes?: Array<{ name: string; keyPath: string }>;
}

const STORES: DbStore[] = [
  { name: 'surahs', keyPath: 'id', indexes: [{ name: 'number', keyPath: 'number' }] },
  { name: 'ayahs', keyPath: 'id', indexes: [{ name: 'surahId', keyPath: 'surahId' }] },
  { name: 'hadith', keyPath: 'id', indexes: [{ name: 'collection', keyPath: 'collection' }, { name: 'bookId', keyPath: 'book_id' }] },
  { name: 'adhkar', keyPath: 'id', indexes: [{ name: 'category', keyPath: 'category' }] },
  { name: 'duas', keyPath: 'id', indexes: [{ name: 'category', keyPath: 'category' }] },
  { name: 'tafsir', keyPath: 'id', indexes: [{ name: 'surahId', keyPath: 'surah_id' }] },
  { name: 'hadithBooks', keyPath: 'id', indexes: [{ name: 'slug', keyPath: 'slug' }] },
  { name: 'prophets', keyPath: 'id', indexes: [{ name: 'slug', keyPath: 'slug' }] },
  { name: 'prophetSections', keyPath: 'id', indexes: [{ name: 'prophetId', keyPath: 'prophet_id' }] },
  { name: 'battles', keyPath: 'id', indexes: [{ name: 'slug', keyPath: 'slug' }] },
  { name: 'battleEvents', keyPath: 'id', indexes: [{ name: 'battleId', keyPath: 'battle_id' }] },
  { name: 'conquests', keyPath: 'id', indexes: [{ name: 'slug', keyPath: 'slug' }] },
  { name: 'conquestEvents', keyPath: 'id', indexes: [{ name: 'conquestId', keyPath: 'conquest_id' }] },
  { name: 'articles', keyPath: 'id', indexes: [{ name: 'slug', keyPath: 'slug' }] },
  { name: 'kids', keyPath: 'id', indexes: [{ name: 'slug', keyPath: 'slug' }] },
  { name: 'companions', keyPath: 'id', indexes: [{ name: 'slug', keyPath: 'slug' }] },
  { name: 'companionStories', keyPath: 'id', indexes: [{ name: 'companionId', keyPath: 'companion_id' }] },
  { name: 'scholars', keyPath: 'id', indexes: [{ name: 'slug', keyPath: 'slug' }] },
  { name: 'stories', keyPath: 'id', indexes: [{ name: 'slug', keyPath: 'slug' }] },
  { name: 'articleCategories', keyPath: 'id', indexes: [{ name: 'slug', keyPath: 'slug' }] },
  { name: 'tawasheeh', keyPath: 'id', indexes: [{ name: 'slug', keyPath: 'slug' }] },
  { name: 'quranReciters', keyPath: 'id', indexes: [{ name: 'name_ar', keyPath: 'name_ar' }] },
  { name: 'quranAudio', keyPath: 'id', indexes: [{ name: 'surahId', keyPath: 'surah_id' }, { name: 'reciterId', keyPath: 'reciter_id' }] },
  { name: 'kidsGames', keyPath: 'id', indexes: [{ name: 'slug', keyPath: 'slug' }] },
  { name: 'kidsGameLevels', keyPath: 'id', indexes: [{ name: 'gameId', keyPath: 'game_id' }] },
  { name: 'duaCategories', keyPath: 'id', indexes: [{ name: 'slug', keyPath: 'slug' }] },
  {
    name: 'favorites',
    keyPath: 'id',
    indexes: [
      { name: 'type', keyPath: 'type' },
      { name: 'itemId', keyPath: 'itemId' },
    ],
  },
  { name: 'settings', keyPath: 'key' },
  { name: 'cache', keyPath: 'url', indexes: [{ name: 'timestamp', keyPath: 'timestamp' }] },
  {
    name: 'gameResultsQueue',
    keyPath: 'clientSubmissionId',
    indexes: [
      { name: 'nextAttemptAt', keyPath: 'nextAttemptAt' },
      { name: 'gameId', keyPath: 'gameId' },
    ],
  },
];

export class OfflineDatabase {
  private static instance: OfflineDatabase;
  private db: IDBDatabase | null = null;
  private ready = false;
  private initializing: Promise<void> | null = null;

  private constructor() {}

  static getInstance(): OfflineDatabase {
    if (!OfflineDatabase.instance) {
      OfflineDatabase.instance = new OfflineDatabase();
    }
    return OfflineDatabase.instance;
  }

  async initialize(): Promise<void> {
    if (this.ready && this.db) return;
    if (this.initializing) return this.initializing;

    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      throw new Error('IndexedDB is not available in this environment');
    }

    this.initializing = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = () => {
        this.ready = false;
        this.db = null;
        reject(request.error ?? new Error('Failed to open IndexedDB'));
      };

      request.onblocked = () => {
        console.warn('[OfflineDB] Database upgrade is blocked by another open tab');
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          this.ready = false;
          this.db = null;
        };
        this.db = db;
        this.ready = true;
        resolve();
      };

      request.onupgradeneeded = event => {
        const upgradeRequest = event.target as IDBOpenDBRequest;
        const db = upgradeRequest.result;
        const transaction = upgradeRequest.transaction;

        for (const store of STORES) {
          const objectStore = db.objectStoreNames.contains(store.name)
            ? transaction?.objectStore(store.name)
            : db.createObjectStore(store.name, { keyPath: store.keyPath });

          if (!objectStore || !store.indexes) continue;
          for (const index of store.indexes) {
            if (!objectStore.indexNames.contains(index.name)) {
              objectStore.createIndex(index.name, index.keyPath);
            }
          }
        }
      };
    });

    try {
      await this.initializing;
    } finally {
      this.initializing = null;
    }
  }

  private getStore(storeName: string, mode: 'readonly' | 'readwrite' = 'readonly'): IDBObjectStore {
    if (!this.db || !this.ready) throw new Error('Database not initialized');
    if (!this.db.objectStoreNames.contains(storeName)) {
      throw new Error(`Unknown offline store: ${storeName}`);
    }
    return this.db.transaction(storeName, mode).objectStore(storeName);
  }

  async set<T>(storeName: string, data: T): Promise<T> {
    await this.initialize();
    const store = this.getStore(storeName, 'readwrite');
    return new Promise((resolve, reject) => {
      const request = store.put(data);
      request.onsuccess = () => resolve(data);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB write failed'));
    });
  }

  async setMany<T>(storeName: string, rows: T[]): Promise<number> {
    if (!rows.length) return 0;
    await this.initialize();
    const store = this.getStore(storeName, 'readwrite');
    return new Promise((resolve, reject) => {
      const transaction = store.transaction;
      transaction.oncomplete = () => resolve(rows.length);
      transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed'));
      transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted'));
      for (const row of rows) {
        const request = store.put(row);
        request.onerror = () => transaction.abort();
      }
    });
  }

  /**
   * Atomically replaces the rows of ONE book inside a shared store.
   *
   * The hadith store holds nine books. Clearing the store before a download and writing books into
   * it means a download that fails on book four has already destroyed books one to three - a
   * failure that costs a reader their working corpus. This deletes only the rows whose indexed
   * value matches and inserts the new ones, in one transaction, so a failure costs the book that
   * failed and nothing else.
   */
  async replaceByIndex<T>(storeName: string, indexName: string, value: IDBValidKey, rows: T[]): Promise<number> {
    await this.initialize();
    // Two steps, in this order, because the first version of this was wrong: it walked the index
    // cursor and issued the puts into the same transaction at the same time, so a new row could
    // land inside the range the cursor had not yet reached and be deleted by it - or, worse, a row
    // reusing an existing primary key could be written and then deleted by the cursor.
    //
    // First collect the keys to remove with a read-only cursor; then, in one read-write
    // transaction, delete those explicit keys and only then put the new rows. Atomic now covers
    // exactly this: the deletes and the puts commit together or not at all, and nothing is
    // discovered by a cursor afterwards.
    const staleKeys = await this.collectKeys(storeName, indexName, value);
    const store = this.getStore(storeName, 'readwrite');
    return new Promise((resolve, reject) => {
      const transaction = store.transaction;
      transaction.oncomplete = () => resolve(rows.length);
      transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB replacement failed'));
      transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB replacement aborted'));
      for (const key of staleKeys) {
        const request = store.delete(key);
        request.onerror = () => transaction.abort();
      }
      for (const row of rows) {
        const request = store.put(row);
        request.onerror = () => transaction.abort();
      }
    });
  }

  /** Primary keys whose indexed value matches, read before anything is written. */
  private async collectKeys(storeName: string, indexName: string, value: IDBValidKey): Promise<IDBValidKey[]> {
    await this.initialize();
    const store = this.getStore(storeName, 'readonly');
    return new Promise((resolve, reject) => {
      const keys: IDBValidKey[] = [];
      const transaction = store.transaction;
      transaction.oncomplete = () => resolve(keys);
      transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB key scan failed'));
      const request = store.index(indexName).openKeyCursor(IDBKeyRange.only(value));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        keys.push(cursor.primaryKey);
        cursor.continue();
      };
      request.onerror = () => reject(request.error ?? new Error('IndexedDB key scan failed'));
    });
  }

  /** Removes rows of a shared store whose indexed value is not in the given set. */
  async deleteWhereIndexNotIn(storeName: string, indexName: string, keep: Set<IDBValidKey>): Promise<number> {
    await this.initialize();
    const store = this.getStore(storeName, 'readwrite');
    return new Promise((resolve, reject) => {
      const transaction = store.transaction;
      let removed = 0;
      transaction.oncomplete = () => resolve(removed);
      transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB sweep failed'));
      transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB sweep aborted'));
      const cursorRequest = store.index(indexName).openKeyCursor();
      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result;
        if (!cursor) return;
        if (!keep.has(cursor.key)) {
          store.delete(cursor.primaryKey);
          removed += 1;
        }
        cursor.continue();
      };
      cursorRequest.onerror = () => transaction.abort();
    });
  }

  /** Atomically replaces a complete public dataset, removing stale rows from older exports. */
  async replaceAll<T>(storeName: string, rows: T[]): Promise<number> {
    await this.initialize();
    const store = this.getStore(storeName, 'readwrite');
    return new Promise((resolve, reject) => {
      const transaction = store.transaction;
      transaction.oncomplete = () => resolve(rows.length);
      transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB replacement failed'));
      transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB replacement aborted'));
      store.clear();
      for (const row of rows) {
        const request = store.put(row);
        request.onerror = () => transaction.abort();
      }
    });
  }

  /** Atomically swaps every dataset in one IndexedDB transaction. */
  async replaceAllMany(datasets: Record<string, unknown[]>): Promise<Record<string, number>> {
    await this.initialize();
    if (!this.db || !this.ready) throw new Error('Database not initialized');
    const storeNames = Object.keys(datasets);
    if (!storeNames.length) return {};
    for (const storeName of storeNames) {
      if (!this.db.objectStoreNames.contains(storeName)) {
        throw new Error(`Unknown offline store: ${storeName}`);
      }
    }
    const counts = Object.fromEntries(storeNames.map(name => [name, datasets[name].length]));
    const transaction = this.db.transaction(storeNames, 'readwrite');
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve(counts);
      transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB pack replacement failed'));
      transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB pack replacement aborted'));
      for (const storeName of storeNames) {
        const store = transaction.objectStore(storeName);
        store.clear();
        for (const row of datasets[storeName]) {
          const request = store.put(row);
          request.onerror = () => transaction.abort();
        }
      }
    });
  }

  async get<T>(storeName: string, key: string | number): Promise<T | undefined> {
    await this.initialize();
    const store = this.getStore(storeName, 'readonly');
    return new Promise((resolve, reject) => {
      const request = store.get(key);
      request.onsuccess = () => resolve(request.result as T | undefined);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB read failed'));
    });
  }

  async getAll<T>(storeName: string): Promise<T[]> {
    await this.initialize();
    const store = this.getStore(storeName, 'readonly');
    return new Promise((resolve, reject) => {
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result as T[]);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB read failed'));
    });
  }

  async count(storeName: string): Promise<number> {
    await this.initialize();
    const store = this.getStore(storeName, 'readonly');
    return new Promise((resolve, reject) => {
      const request = store.count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB count failed'));
    });
  }

  async query<T>(storeName: string, indexName: string, value: IDBValidKey | IDBKeyRange): Promise<T[]> {
    await this.initialize();
    const store = this.getStore(storeName, 'readonly');
    const index = store.index(indexName);
    return new Promise((resolve, reject) => {
      const request = index.getAll(value);
      request.onsuccess = () => resolve(request.result as T[]);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB query failed'));
    });
  }

  async delete(storeName: string, key: string | number): Promise<void> {
    await this.initialize();
    const store = this.getStore(storeName, 'readwrite');
    return new Promise((resolve, reject) => {
      const request = store.delete(key);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error ?? new Error('IndexedDB delete failed'));
    });
  }

  async clear(storeName: string): Promise<void> {
    await this.initialize();
    const store = this.getStore(storeName, 'readwrite');
    return new Promise((resolve, reject) => {
      const request = store.clear();
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error ?? new Error('IndexedDB clear failed'));
    });
  }

  async saveSetting(key: string, value: unknown): Promise<void> {
    await this.set('settings', { key, value, timestamp: Date.now() });
  }

  async getSetting<T>(key: string): Promise<T | undefined> {
    const result = await this.get<{ value: T }>('settings', key);
    return result?.value;
  }

  async saveFavorite(type: string, itemId: string, data: OfflineRecord): Promise<void> {
    const id = `${type}-${itemId}`;
    await this.set('favorites', { id, type, itemId, data, timestamp: Date.now() });
  }

  async getFavorites(type?: string): Promise<OfflineRecord[]> {
    return type ? this.query('favorites', 'type', type) : this.getAll('favorites');
  }

  async isFavorite(type: string, itemId: string): Promise<boolean> {
    return Boolean(await this.get('favorites', `${type}-${itemId}`));
  }

  async removeFavorite(type: string, itemId: string): Promise<void> {
    await this.delete('favorites', `${type}-${itemId}`);
  }

  async cacheUrl(url: string, data: unknown): Promise<void> {
    await this.set('cache', { url, data, timestamp: Date.now() });
  }

  async getCachedUrl(url: string): Promise<unknown | undefined> {
    const result = await this.get<{ data: unknown }>('cache', url);
    return result?.data;
  }

  isReady(): boolean {
    return this.ready && this.db !== null;
  }
}

export const offlineDb = OfflineDatabase.getInstance();
