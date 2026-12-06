/**
 * On-device IndexedDB storage + client-side compression for task images.
 * Keeps localStorage tiny while supporting hundreds of compressed iPhone photos offline.
 */
const DB_NAME = 'ryans-life-media-v1';
const STORE_NAME = 'images';
const MAX_DIMENSION = 1280;
const JPEG_QUALITY = 0.78;

let dbPromise = null;
const memoryCache = new Map();

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open media DB'));
  });
  return dbPromise;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unsupported image format'));
    img.src = src;
  });
}

export async function compressImageFile(file) {
  const rawUrl = await readFileAsDataUrl(file);
  try {
    const img = await loadImageElement(rawUrl);
    let { naturalWidth: width, naturalHeight: height } = img;
    if (!width || !height) return rawUrl;

    if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
      const scale = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawUrl;

    ctx.drawImage(img, 0, 0, width, height);
    const compressed = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    // Keep whichever is smaller (e.g. tiny PNGs/SVGs)
    return compressed.length < rawUrl.length ? compressed : rawUrl;
  } catch {
    return rawUrl;
  }
}

export async function saveImageData(id, dataUrl) {
  memoryCache.set(id, dataUrl);
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ id, dataUrl });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback to memory cache for the session if IndexedDB is blocked
  }
  return dataUrl;
}

export async function getImageData(id) {
  if (memoryCache.has(id)) return memoryCache.get(id);
  try {
    const db = await openDb();
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    if (record?.dataUrl) {
      memoryCache.set(id, record.dataUrl);
      return record.dataUrl;
    }
  } catch {
    // Ignore read errors
  }
  return null;
}

export async function getImagesMap(ids) {
  const uniqueIds = [...new Set(ids)].filter(Boolean);
  const result = {};
  await Promise.all(
    uniqueIds.map(async (id) => {
      const url = await getImageData(id);
      if (url) result[id] = url;
    })
  );
  return result;
}

export function getCachedImageData(id) {
  return memoryCache.get(id) || null;
}

export async function deleteImagesData(ids) {
  const uniqueIds = [...new Set(ids)].filter(Boolean);
  if (uniqueIds.length === 0) return;
  uniqueIds.forEach((id) => memoryCache.delete(id));
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      uniqueIds.forEach((id) => store.delete(id));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore cleanup errors
  }
}

export async function clearAllImagesData() {
  memoryCache.clear();
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore cleanup errors
  }
}
