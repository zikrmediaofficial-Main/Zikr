// ZIKR app — audio that can live on the phone.
//
// Nothing is bundled: every byte is fetched from the source at the reader's
// request, because re-hosting someone else's recording inside our APK is a
// redistribution we have no written permission for. What this module owns is the
// reader's own copy on their own device: it downloads, it resumes where it
// stopped even after the app was closed, it says how far it got, and it can
// delete what it stored.
//
// Storage is IndexedDB: one record per received chunk, so a half-finished surah
// is real progress rather than a restart, and one record per finished surah.

const DB_NAME = "zikr-audio";
const DB_VERSION = 1;
const CHUNK_STORE = "chunks";
const FILE_STORE = "files";

let dbPromise = null;

function db() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(CHUNK_STORE)) {
        database.createObjectStore(CHUNK_STORE, { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains(FILE_STORE)) {
        database.createObjectStore(FILE_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

const keyOf = (reciter, surah) => `${reciter}:${surah}`;

function tx(store, mode, run) {
  return db().then(
    (database) =>
      new Promise((resolve, reject) => {
        const transaction = database.transaction(store, mode);
        const objectStore = transaction.objectStore(store);
        const request = run(objectStore);
        transaction.oncomplete = () => resolve(request?.result);
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      }),
  );
}

export async function storedSurahs() {
  const rows = await tx(FILE_STORE, "readonly", (store) => store.getAll());
  return (rows || []).map(({ blob, ...meta }) => meta);
}

export async function storedSize() {
  const rows = await storedSurahs();
  return rows.reduce((sum, row) => sum + (row.size || 0), 0);
}

export async function isStored(reciter, surah) {
  const row = await tx(FILE_STORE, "readonly", (store) => store.get(keyOf(reciter, surah)));
  return Boolean(row);
}

export async function deleteStored(reciter, surah) {
  const id = keyOf(reciter, surah);
  await tx(FILE_STORE, "readwrite", (store) => store.delete(id));
  await clearChunks(id);
}

export async function deleteAll() {
  await tx(FILE_STORE, "readwrite", (store) => store.clear());
  await tx(CHUNK_STORE, "readwrite", (store) => store.clear());
}

async function clearChunks(id) {
  const keys = await tx(CHUNK_STORE, "readonly", (store) => store.getAllKeys());
  const mine = (keys || []).filter((key) => String(key).startsWith(`${id}#`));
  for (const key of mine) {
    await tx(CHUNK_STORE, "readwrite", (store) => store.delete(key));
  }
}

async function partialState(id) {
  const keys = await tx(CHUNK_STORE, "readonly", (store) => store.getAllKeys());
  const mine = (keys || []).filter((key) => String(key).startsWith(`${id}#`));
  if (!mine.length) return { bytes: 0, count: 0 };
  const rows = await Promise.all(mine.map((key) => tx(CHUNK_STORE, "readonly", (store) => store.get(key))));
  return { bytes: rows.reduce((sum, row) => sum + (row?.size || 0), 0), count: mine.length };
}

export async function partialProgress(reciter, surah) {
  return partialState(keyOf(reciter, surah));
}

// One download at a time per key. `onProgress` is called with honest numbers:
// bytes on the device now, and the total when the server tells us.
const running = new Map();

export async function download(reciter, surah, url, onProgress, { signal } = {}) {
  const id = keyOf(reciter, surah);
  if (running.has(id)) return running.get(id);
  const job = (async () => {
    const existing = await partialState(id);
    let offset = existing.bytes;
    let total = 0;
    const headers = offset > 0 ? { Range: `bytes=${offset}-` } : {};
    const response = await fetch(url, { headers });
    if (!response.ok && response.status !== 206) {
      throw new Error(`HTTP ${response.status}`);
    }
    const range = response.headers.get("content-range");
    if (range && range.includes("/")) total = Number(range.split("/")[1]) || 0;
    if (!total) total = Number(response.headers.get("content-length") || 0) + offset;
    if (offset > 0 && response.status === 200) {
      // The server ignored the range and started over; start over with it.
      await clearChunks(id);
      offset = 0;
    }

    const reader = response.body.getReader();
    let index = existing.count;
    let received = offset;
    let pending = [];

    const flush = async (force = false) => {
      if (!pending.length) return;
      if (!force && pending.reduce((sum, part) => sum + part.byteLength, 0) < 512 * 1024) return;
      const blob = new Blob(pending);
      await tx(CHUNK_STORE, "readwrite", (store) =>
        store.put({ id: `${id}#${String(index).padStart(5, "0")}`, size: blob.size, blob }),
      );
      index += 1;
      pending = [];
    };

    for (;;) {
      if (signal?.aborted) throw new DOMException("aborted", "AbortError");
      const { done, value } = await reader.read();
      if (done) break;
      pending.push(value);
      received += value.byteLength;
      onProgress?.({ received, total, done: false });
      await flush();
    }
    await flush(true);

    const keys = await tx(CHUNK_STORE, "readonly", (store) => store.getAllKeys());
    const mine = (keys || []).filter((key) => String(key).startsWith(`${id}#`)).sort();
    const parts = [];
    for (const key of mine) {
      const row = await tx(CHUNK_STORE, "readonly", (store) => store.get(key));
      if (row?.blob) parts.push(row.blob);
    }
    const blob = new Blob(parts, { type: "audio/mpeg" });
    if (total && blob.size !== total) {
      throw new Error(`incomplete: ${blob.size} of ${total} bytes`);
    }
    await tx(FILE_STORE, "readwrite", (store) =>
      store.put({ id, reciter, surah, size: blob.size, savedAt: Date.now(), blob }),
    );
    await clearChunks(id);
    onProgress?.({ received: blob.size, total: blob.size, done: true });
    return { size: blob.size };
  })();
  running.set(id, job);
  try {
    return await job;
  } finally {
    running.delete(id);
  }
}

export async function objectUrl(reciter, surah) {
  const row = await tx(FILE_STORE, "readonly", (store) => store.get(keyOf(reciter, surah)));
  if (!row?.blob) return null;
  return URL.createObjectURL(row.blob);
}

// ---------------------------------------------------------------- the queue
// "Download all" is a queue, not a loop: it is persisted, so closing the app
// pauses it instead of losing it, and it resumes where it stopped.

const QUEUE_KEY = "zikr.audio.queue";

export function readQueue() {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) || "null") || null;
  } catch {
    return null;
  }
}

export function writeQueue(queue) {
  if (queue) localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  else localStorage.removeItem(QUEUE_KEY);
}
