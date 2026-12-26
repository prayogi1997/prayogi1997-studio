/** One list of things in the browser's database. Pages with pictures are too large for localStorage. */
export function indexedStore<Item>(database: string, store: string) {
  const open = () =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(database, 1)
      request.onupgradeneeded = () => request.result.createObjectStore(store, { keyPath: 'id' })
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })

  async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
    const db = await open()
    try {
      return await new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(store, mode)
        const request = action(transaction.objectStore(store))
        // Only a completed transaction is really on disk.
        transaction.oncomplete = () => resolve(request.result)
        transaction.onerror = transaction.onabort = () => reject(transaction.error)
      })
    } finally {
      db.close()
    }
  }

  return {
    list: () => run<Item[]>('readonly', (items) => items.getAll()),
    put: (item: Item) => run('readwrite', (items) => items.put(item)),
    remove: (id: string) => run('readwrite', (items) => items.delete(id)),
  }
}
