import type { StoredObjectRecord } from '../types/subtitle';

const DB_NAME = 'subtitle_studio_object_store';
const DB_VERSION = 1;
const STORE_NAME = 'objects';

// Fallback in-memory map if IndexedDB is unavailable in restricted contexts
const memoryFallback = new Map<string, StoredObjectRecord>();

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function putStoredObject(record: StoredObjectRecord): Promise<void> {
  memoryFallback.set(record.key, record);
  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function getStoredObject(key: string): Promise<StoredObjectRecord | null> {
  const db = await openDb();
  if (!db) {
    return memoryFallback.get(key) ?? null;
  }

  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => {
      const result = req.result as StoredObjectRecord | undefined;
      resolve(result ?? memoryFallback.get(key) ?? null);
    };
    req.onerror = () => resolve(memoryFallback.get(key) ?? null);
  });
}

export async function listStoredObjects(): Promise<StoredObjectRecord[]> {
  const db = await openDb();
  if (!db) {
    return Array.from(memoryFallback.values());
  }

  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const results = (req.result as StoredObjectRecord[]) ?? [];
      resolve(results);
    };
    req.onerror = () => resolve(Array.from(memoryFallback.values()));
  });
}

export async function deleteStoredObject(key: string): Promise<void> {
  memoryFallback.delete(key);
  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export function triggerBrowserDownload(fileName: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
