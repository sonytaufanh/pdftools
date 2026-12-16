const DB_NAME = 'pdftools-sessions';
const DB_VERSION = 1;
const STORE_NAME = 'sessions';
const SESSION_SCHEMA = 1;

export interface SessionStorageErrorDetail {
  key: string;
  quotaExceeded: boolean;
  message: string;
}

let databasePromise: Promise<IDBDatabase | null> | null = null;
const storageErrorListeners = new Set<(detail: SessionStorageErrorDetail) => void>();

// Browser-close reset: a heartbeat timestamp is written periodically. On the
// next open, if the heartbeat is stale, every tab was closed (browser closed),
// so all saved sessions are purged and the app starts fresh.
const HEARTBEAT_KEY = '__heartbeat__';
const HEARTBEAT_INTERVAL_MS = 3000;
const HEARTBEAT_STALE_MS = 10000;
const ALIVE_LOCK = 'pdftools-alive';
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let lifecycleInstalled = false;

type HeartbeatRecord = { alive: true; ts: number } | { alive: false; ts: number };

function isSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function isQuotaExceeded(error: unknown): boolean {
  const candidate = error as { name?: string; code?: number } | null | undefined;
  return (
    candidate?.name === 'QuotaExceededError' ||
    candidate?.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    candidate?.code === 22
  );
}

function notifyStorageError(error: unknown, key: string): void {
  const detail: SessionStorageErrorDetail = {
    key,
    quotaExceeded: isQuotaExceeded(error),
    message:
      (error as { message?: string } | null | undefined)?.message || 'Session could not be saved.'
  };
  storageErrorListeners.forEach(listener => {
    try {
      listener(detail);
    } catch (listenerError) {
      console.warn('[PDFTools] Session storage error listener failed.', listenerError);
    }
  });
}

export function onSessionStorageError(
  listener: (detail: SessionStorageErrorDetail) => void
): () => void {
  storageErrorListeners.add(listener);
  return () => storageErrorListeners.delete(listener);
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (!isSupported()) return Promise.resolve(null);
  if (databasePromise) return databasePromise;

  databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => {
    console.warn('[PDFTools] IndexedDB unavailable, sessions will not persist.', error);
    return null;
  });

  return databasePromise;
}

async function readHeartbeat(): Promise<HeartbeatRecord | null> {
  const db = await openDatabase();
  if (!db) return null;

  return new Promise(resolve => {
    try {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const request = transaction.objectStore(STORE_NAME).get(HEARTBEAT_KEY);
      request.onsuccess = () => {
        const record = request.result as { value?: HeartbeatRecord } | undefined;
        resolve(record?.value ?? null);
      };
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function writeHeartbeat(db: IDBDatabase, record: HeartbeatRecord): void {
  try {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    transaction
      .objectStore(STORE_NAME)
      .put({ schema: SESSION_SCHEMA, value: record }, HEARTBEAT_KEY);
  } catch {
    // Heartbeat is best-effort; failure only means sessions may persist longer.
  }
}

function anyTabHoldsAliveLock(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.locks) return Promise.resolve(false);
  return navigator.locks
    .request(ALIVE_LOCK, { ifAvailable: true }, lock => ({ held: lock !== null }))
    .then(result => (result as { held?: boolean } | undefined)?.held === true)
    .catch(() => false);
}

/**
 * Called once when the app boots. If no tab was alive recently (the browser
 * was closed), every saved session is wiped so the app starts clean.
 * Returns true when sessions were reset.
 */
export async function initSessionLifecycle(): Promise<boolean> {
  if (lifecycleInstalled) return false;
  lifecycleInstalled = true;
  const db = await openDatabase();
  if (!db) return false;

  const [lastBeat, lockHeld] = await Promise.all([readHeartbeat(), anyTabHoldsAliveLock()]);
  const now = Date.now();
  const lastAliveAt =
    lastBeat && lastBeat.alive ? lastBeat.ts : lastBeat ? lastBeat.ts + HEARTBEAT_STALE_MS : null;
  const alive = lockHeld || (lastAliveAt !== null && now - lastAliveAt <= HEARTBEAT_STALE_MS);
  // First-ever visit (no heartbeat) → nothing to reset anyway.
  const isStale = lastBeat !== null && !alive;

  let reset = false;
  if (isStale) {
    reset = await clearAllSessions();
  }

  writeHeartbeat(db, { alive: true, ts: now });
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = setInterval(
    () => writeHeartbeat(db, { alive: true, ts: Date.now() }),
    HEARTBEAT_INTERVAL_MS
  );

  // On unload, mark the heartbeat "not alive" with the current timestamp so a
  // same-browser re-open knows the last exact alive moment. The Web Lock is
  // released automatically when the tab dies.
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        writeHeartbeat(db, { alive: false, ts: Date.now() });
      }
    });
    window.addEventListener('pagehide', () => {
      writeHeartbeat(db, { alive: false, ts: Date.now() });
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    });
  }

  return reset;
}

/** Test-only: allows a fresh initSessionLifecycle run in the same module instance. */
export function __resetSessionLifecycleForTests(): void {
  lifecycleInstalled = false;
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

export async function saveSession(key: string, value: unknown): Promise<boolean> {
  const db = await openDatabase();
  if (!db) return false;

  return new Promise(resolve => {
    try {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).put({ schema: SESSION_SCHEMA, value }, key);
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => {
        notifyStorageError(transaction.error, key);
        resolve(false);
      };
      transaction.onabort = () => {
        notifyStorageError(transaction.error, key);
        resolve(false);
      };
    } catch (error) {
      notifyStorageError(error, key);
      resolve(false);
    }
  });
}

export async function loadSession<T = unknown>(key: string): Promise<T | null> {
  const db = await openDatabase();
  if (!db) return null;

  return new Promise(resolve => {
    try {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const request = transaction.objectStore(STORE_NAME).get(key);
      request.onsuccess = () => {
        const record = request.result as { schema?: number; value?: T } | undefined;
        if (!record) {
          resolve(null);
          return;
        }

        // Ignore sessions written by a newer schema instead of crashing.
        if (typeof record.schema === 'number' && record.schema > SESSION_SCHEMA) {
          resolve(null);
          return;
        }

        resolve(record.value ?? null);
      };
      request.onerror = () => resolve(null);
    } catch (error) {
      console.warn('[PDFTools] Unable to read session.', error);
      resolve(null);
    }
  });
}

export async function clearSession(key: string): Promise<boolean> {
  const db = await openDatabase();
  if (!db) return false;

  return new Promise(resolve => {
    try {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).delete(key);
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => resolve(false);
      transaction.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function clearAllSessions(): Promise<boolean> {
  const db = await openDatabase();
  if (!db) return false;

  return new Promise(resolve => {
    try {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).clear();
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => resolve(false);
      transaction.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}
