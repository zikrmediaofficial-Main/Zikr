// ZIKR app — audio that can live on the phone.
//
// Nothing is bundled: every byte is fetched from the source at the reader's
// request, because re-hosting someone else's recording inside our APK is a
// redistribution we have no written permission for. What this module owns is the
// reader's own copy on their own device: it downloads, it resumes from the bytes
// already on disk even after the app was closed, it says how far it got, and it
// can delete what it stored.
//
// Storage is IndexedDB: one record per received chunk (so a half-finished surah
// is real progress rather than a restart) and one record per finished surah.

const DB_NAME = "zikr-audio";
const DB_VERSION = 1;
const CHUNK_STORE = "chunks";
const FILE_STORE = "files";
const FLUSH_BYTES = 512 * 1024;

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
const chunkKey = (id, index) => `${id}#${String(index).padStart(5, "0")}`;

function tx(store, mode, run) {
  return db().then(
    (database) =>
      new Promise((resolve, reject) => {
        const transaction = database.transaction(store, mode);
        const request = run(transaction.objectStore(store));
        transaction.oncomplete = () => resolve(request?.result);
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      }),
  );
}

// --------------------------------------------------------------- reading

export async function storedSurahs() {
  const rows = await tx(FILE_STORE, "readonly", (store) => store.getAll());
  return (rows || []).map(({ blob: _blob, ...meta }) => meta);
}

export async function storedSize() {
  const rows = await storedSurahs();
  return rows.reduce((sum, row) => sum + (row.size || 0), 0);
}

export async function isStored(reciter, surah) {
  const row = await tx(FILE_STORE, "readonly", (store) => store.get(keyOf(reciter, surah)));
  return Boolean(row);
}

export async function objectUrl(reciter, surah) {
  const row = await tx(FILE_STORE, "readonly", (store) => store.get(keyOf(reciter, surah)));
  if (!row?.blob) return null;
  return URL.createObjectURL(row.blob);
}

// -------------------------------------------------------------- deleting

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
  const rows = await tx(CHUNK_STORE, "readonly", (store) => store.getAllKeys());
  const mine = (rows || []).filter((key) => String(key).startsWith(`${id}#`));
  for (const key of mine) {
    await tx(CHUNK_STORE, "readwrite", (store) => store.delete(key));
  }
}

async function chunkRows(id) {
  const rows = await tx(CHUNK_STORE, "readonly", (store) => store.getAll());
  return (rows || [])
    .filter((row) => String(row.id).startsWith(`${id}#`))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

export async function partialProgress(reciter, surah) {
  const rows = await chunkRows(keyOf(reciter, surah));
  return { bytes: rows.reduce((sum, row) => sum + (row?.size || 0), 0), count: rows.length };
}

// ------------------------------------------------------------- downloading

const running = new Map();

export async function download(reciter, surah, url, onProgress, { signal } = {}) {
  const id = keyOf(reciter, surah);
  if (running.has(id)) return running.get(id);
  const job = (async () => {
    let { bytes: offset, count } = await partialProgress(reciter, surah);

    let response = await fetch(url, offset > 0 ? { headers: { Range: `bytes=${offset}-` } } : {});
    if (response.status === 416 && offset > 0) {
      // The stored byte count is past the end of the file, so what is on disk is
      // not a usable prefix. Start this surah over instead of resuming into a
      // file that would never play.
      await clearChunks(id);
      offset = 0;
      count = 0;
      response = await fetch(url);
    }
    if (!response.ok && response.status !== 206) throw new Error(`HTTP ${response.status}`);
    if (offset > 0 && response.status === 200) {
      // The server ignored the range and sent the whole file: keep the whole file.
      await clearChunks(id);
      offset = 0;
      count = 0;
    }

    const range = response.headers.get("content-range");
    const total = range?.includes("/")
      ? Number(range.split("/")[1]) || 0
      : Number(response.headers.get("content-length") || 0) + offset;

    const reader = response.body.getReader();
    let index = count;
    let received = offset;
    let pending = [];

    const flush = async (force = false) => {
      if (!pending.length) return;
      const size = pending.reduce((sum, part) => sum + part.byteLength, 0);
      if (!force && size < FLUSH_BYTES) return;
      const blob = new Blob(pending);
      await tx(CHUNK_STORE, "readwrite", (store) =>
        store.put({ id: chunkKey(id, index), size: blob.size, blob }),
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

    const rows = await chunkRows(id);
    const blob = new Blob(rows.map((row) => row.blob).filter(Boolean), { type: "audio/mpeg" });
    if (total && blob.size !== total) {
      throw new Error(`${blob.size} of ${total} bytes arrived`);
    }
    try {
      await tx(FILE_STORE, "readwrite", (store) =>
        store.put({ id, reciter, surah, size: blob.size, savedAt: Date.now(), blob }),
      );
    } catch (error) {
      await clearChunks(id);
      throw new Error(
        error?.name === "QuotaExceededError"
          ? "not enough space on this device"
          : String(error?.message || error),
      );
    }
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
