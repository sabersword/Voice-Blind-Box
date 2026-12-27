(function () {
  'use strict';

  const DB_NAME = 'SoundStampDB';
  const DB_VERSION = 1;
  const STORE_NAME = 'specimens';

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt', { unique: false });
          store.createIndex('weather', 'weather', { unique: false });
          store.createIndex('tag', 'tag', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function getAll() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = req.result || [];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function getById(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function put(specimen) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(specimen);
      req.onsuccess = () => resolve(specimen);
      req.onerror = () => reject(req.error);
    });
  }

  async function remove(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).delete(id);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async function clearDemos() {
    const all = await getAll();
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      let count = 0;
      all.forEach((item) => {
        if (item.isDemo) {
          store.delete(item.id);
          count++;
        }
      });
      tx.oncomplete = () => resolve(count);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function clearAll() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function nextSerial() {
    const all = await getAll();
    let max = 0;
    all.forEach((item) => {
      const n = Number(item.serial) || 0;
      if (n > max) max = n;
    });
    return max + 1;
  }

  async function estimateSize() {
    const all = await getAll();
    let bytes = 0;
    let demoCount = 0;
    all.forEach((s) => {
      if (s.audioBlob && s.audioBlob.size) bytes += s.audioBlob.size;
      if (s.isDemo) demoCount++;
    });
    return {
      total: all.length,
      demoCount,
      userCount: all.length - demoCount,
      bytes
    };
  }

  window.SoundDB = {
    openDB,
    getAll,
    getById,
    put,
    remove,
    clearDemos,
    clearAll,
    nextSerial,
    estimateSize
  };
})();
