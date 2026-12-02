const DATABASE_NAME = 'hundesalon-booking-draft-photos';
const STORE_NAME = 'photos';
const PHOTO_LIFETIME_MS = 24 * 60 * 60 * 1000;
const PHOTO_MAX_BYTES = 15 * 1024 * 1024;
const STORAGE_TIMEOUT_MS = 5000;
const PHOTO_TYPES = ['image/jpeg', 'image/png'];
const PHOTO_KEY_PATTERN = /^[a-zA-Z0-9_-]{16,128}$/;

const isPhotoKey = key => typeof key === 'string' && PHOTO_KEY_PATTERN.test(key);
const isDraftPhoto = file => typeof globalThis.File === 'function' && file instanceof globalThis.File &&
  file.size > 0 && file.size <= PHOTO_MAX_BYTES && PHOTO_TYPES.includes(file.type);

function openPhotoDatabase() {
  return new Promise(resolve => {
    const request = globalThis.indexedDB?.open(DATABASE_NAME, 1);
    if (!request) {
      resolve(null);
      return;
    }

    let abandoned = false;
    const abandon = () => {
      abandoned = true;
      clearTimeout(timer);
      resolve(null);
    };
    const timer = setTimeout(abandon, STORAGE_TIMEOUT_MS);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME).createIndex('savedAt', 'savedAt');
    };
    request.onblocked = abandon;
    request.onerror = abandon;
    request.onsuccess = () => {
      clearTimeout(timer);
      const database = request.result;
      if (abandoned) {
        database.close();
        return;
      }

      database.onversionchange = () => database.close();
      resolve(database);
    };
  });
}

async function transactPhoto(fallback, run) {
  let database;
  try {
    database = await openPhotoDatabase();
    if (!database) return fallback;

    return await new Promise(resolve => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      let result = fallback;
      const finish = value => {
        clearTimeout(timer);
        resolve(value);
      };
      const abort = () => {
        try {
          transaction.abort();
        } catch {
          // A transaction that has already settled cannot be aborted.
        }
        finish(fallback);
      };
      const timer = setTimeout(abort, STORAGE_TIMEOUT_MS);
      transaction.onabort = () => finish(fallback);
      transaction.oncomplete = () => finish(result);
      try {
        run(transaction.objectStore(STORE_NAME), value => {
          result = value;
        });
      } catch {
        abort();
      }
    });
  } catch {
    return fallback;
  } finally {
    database?.close();
  }
}

function pruneExpiredPhotos(store, cutoff) {
  const range = globalThis.IDBKeyRange?.upperBound(cutoff, true);
  if (!range) return;

  const request = store.index('savedAt').openCursor(range);
  request.onsuccess = () => {
    const cursor = request.result;
    if (!cursor) return;

    cursor.delete();
    cursor.continue();
  };
}

export async function saveDraftPhoto(key, file) {
  if (!isPhotoKey(key) || !isDraftPhoto(file)) return false;

  let bytes;
  try {
    // Store bytes and metadata because some WebKit versions stall on IndexedDB File writes.
    bytes = await file.arrayBuffer();
  } catch {
    return false;
  }

  return transactPhoto(false, (store, setResult) => {
    const savedAt = Date.now();
    pruneExpiredPhotos(store, savedAt - PHOTO_LIFETIME_MS);
    store.put({ bytes, name: file.name, type: file.type, lastModified: file.lastModified, savedAt }, key);
    setResult(true);
  });
}

export async function readDraftPhoto(key) {
  if (!isPhotoKey(key) || typeof globalThis.File !== 'function') return null;

  return transactPhoto(null, (store, setResult) => {
    const cutoff = Date.now() - PHOTO_LIFETIME_MS;
    pruneExpiredPhotos(store, cutoff);
    const request = store.get(key);
    request.onsuccess = () => {
      const record = request.result;
      if (record?.savedAt >= cutoff && record.bytes instanceof ArrayBuffer) {
        const file = new globalThis.File([record.bytes], record.name, { type: record.type, lastModified: record.lastModified });
        if (isDraftPhoto(file)) setResult(file);
      }
    };
  });
}

export async function removeDraftPhoto(key) {
  if (!isPhotoKey(key)) return false;

  return transactPhoto(false, (store, setResult) => {
    store.delete(key);
    setResult(true);
  });
}
