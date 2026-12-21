/**
 * Signatures the user chose to remember, kept in this browser's IndexedDB: on this device
 * only, never uploaded. Anyone with access to this browser profile could read them, which the
 * dialog says.
 */
export interface SavedSignature {
  readonly id: string;
  readonly png: Uint8Array;
  readonly created: number;
}

const DB = 'inkstay';
const STORE = 'signatures';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB is unavailable.'));
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
    });
  } finally {
    db.close();
  }
}

export async function listSignatures(): Promise<SavedSignature[]> {
  try {
    const all = await run('readonly', (store) => store.getAll() as IDBRequest<SavedSignature[]>);
    return all.sort((a, b) => b.created - a.created);
  } catch {
    return []; // Private browsing can block IndexedDB; saving is then simply unavailable.
  }
}

export async function saveSignature(png: Uint8Array): Promise<void> {
  const id = crypto.randomUUID();
  await run('readwrite', (store) => store.put({ id, png, created: Date.now() }));
}

export async function deleteSignature(id: string): Promise<void> {
  await run('readwrite', (store) => store.delete(id));
}
