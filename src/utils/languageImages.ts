const IMG_DB_NAME = 'languages-trainer-images-db';
const IMG_STORE = 'images';

const memoryCache = new Map<string, string>();

function openImagesDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IMG_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IMG_STORE)) {
          db.createObjectStore(IMG_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function getCachedLanguageImage(id: string | undefined): string | null {
  if (!id) return null;
  return memoryCache.get(id) ?? null;
}

export async function getLanguageImage(id: string | undefined): Promise<string | null> {
  if (!id) return null;
  const cached = memoryCache.get(id);
  if (cached) return cached;

  const db = await openImagesDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IMG_STORE, 'readonly');
      const req = tx.objectStore(IMG_STORE).get(id);
      req.onsuccess = () => {
        const val = typeof req.result === 'string' ? req.result : null;
        if (val) memoryCache.set(id, val);
        db.close();
        resolve(val);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function saveLanguageImage(dataUrl: string, existingId?: string): Promise<string> {
  const id =
    existingId ||
    `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  memoryCache.set(id, dataUrl);

  const db = await openImagesDb();
  if (!db) return id;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IMG_STORE, 'readwrite');
      tx.objectStore(IMG_STORE).put(dataUrl, id);
      tx.oncomplete = () => {
        db.close();
        resolve(id);
      };
      tx.onerror = () => {
        db.close();
        resolve(id);
      };
    } catch {
      db.close();
      resolve(id);
    }
  });
}

export async function deleteLanguageImage(id: string | undefined): Promise<void> {
  if (!id) return;
  memoryCache.delete(id);

  const db = await openImagesDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IMG_STORE, 'readwrite');
      tx.objectStore(IMG_STORE).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function getAllLanguageImages(): Promise<Record<string, string>> {
  const db = await openImagesDb();
  if (!db) return Object.fromEntries(memoryCache.entries());

  return new Promise((resolve) => {
    const result: Record<string, string> = {};
    try {
      const tx = db.transaction(IMG_STORE, 'readonly');
      const store = tx.objectStore(IMG_STORE);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          if (typeof cursor.key === 'string' && typeof cursor.value === 'string') {
            result[cursor.key] = cursor.value;
            memoryCache.set(cursor.key, cursor.value);
          }
          cursor.continue();
        } else {
          db.close();
          resolve(result);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(result);
      };
    } catch {
      db.close();
      resolve(result);
    }
  });
}

export async function bulkSaveLanguageImages(images: Record<string, string>): Promise<void> {
  const entries = Object.entries(images).filter(
    ([k, v]) => typeof k === 'string' && typeof v === 'string' && v.startsWith('data:image/')
  );
  if (entries.length === 0) return;

  for (const [k, v] of entries) {
    memoryCache.set(k, v);
  }

  const db = await openImagesDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IMG_STORE, 'readwrite');
      const store = tx.objectStore(IMG_STORE);
      for (const [k, v] of entries) {
        store.put(v, k);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export function compressImageToDataUrl(
  file: File,
  maxSide = 560,
  quality = 0.78
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать изображение'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Неподдерживаемый формат изображения'));
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Не удалось обработать изображение'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
