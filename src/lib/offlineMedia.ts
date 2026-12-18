import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from './firebase';

const DB_NAME = 'agrocaderno-offline-media';
const STORE_NAME = 'photos';
const DB_VERSION = 1;

interface OfflinePhotoRecord {
  entryId: string;
  fileName: string;
  blob: Blob;
  createdAt: number;
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'entryId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveOfflinePhoto(entryId: string, fileName: string, blob: Blob): Promise<void> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const rec: OfflinePhotoRecord = { entryId, fileName, blob, createdAt: Date.now() };
    store.put(rec);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflinePhotoUrl(entryId: string): Promise<string | null> {
  try {
    const db = await openMediaDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(entryId);
      req.onsuccess = () => {
        const rec = req.result as OfflinePhotoRecord | undefined;
        if (rec?.blob) {
          resolve(URL.createObjectURL(rec.blob));
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function deleteOfflinePhoto(entryId: string): Promise<void> {
  try {
    const db = await openMediaDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(entryId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore cleanup failures
  }
}

export async function compressImageFile(file: File, maxDim = 1024, quality = 0.78): Promise<Blob> {
  const img = new Image();
  const objectUrl = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Falha ao carregar imagem'));
      img.src = objectUrl;
    });

    let { width, height } = img;
    if (width > maxDim || height > maxDim) {
      if (width >= height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return file;
    }
    ctx.drawImage(img, 0, 0, width, height);

    return await new Promise<Blob>((resolve) => {
      canvas.toBlob(
        (blob) => resolve(blob || file),
        'image/jpeg',
        quality
      );
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface PhotoUploadResult {
  downloadUrl: string;
  storagePath: string;
  fileName: string;
  sizeBytes: number;
  storedLocally: boolean;
}

export async function uploadEntryPhoto(
  userId: string,
  entryId: string,
  file: File
): Promise<PhotoUploadResult> {
  const compressed = await compressImageFile(file);
  const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`.slice(0, 120);
  const storagePath = `workspaces/${userId}/entries/${entryId}/${safeName}`;

  // Always cache locally first so it works instantaneously offline
  await saveOfflinePhoto(entryId, safeName, compressed);

  if (!navigator.onLine) {
    return {
      downloadUrl: `offline://${entryId}`,
      storagePath,
      fileName: safeName,
      sizeBytes: compressed.size,
      storedLocally: true,
    };
  }

  try {
    const storageRef = ref(storage, storagePath);
    const snapshot = await uploadBytes(storageRef, compressed, {
      contentType: 'image/jpeg',
    });
    const downloadUrl = await getDownloadURL(snapshot.ref);
    return {
      downloadUrl,
      storagePath,
      fileName: safeName,
      sizeBytes: compressed.size,
      storedLocally: false,
    };
  } catch {
    // Graceful fallback if Firebase Storage rules or bucket are offline/unconfigured
    return {
      downloadUrl: `offline://${entryId}`,
      storagePath,
      fileName: safeName,
      sizeBytes: compressed.size,
      storedLocally: true,
    };
  }
}
