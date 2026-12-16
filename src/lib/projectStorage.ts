import type { ProjectState } from '../types';

const DB_NAME = 'pipe_dxf_tracker_db';
const STORE_NAME = 'projects';
const ACTIVE_KEY = 'active_project_v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveProjectToIndexedDb(project: ProjectState): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(project, ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore storage errors
  }
}

export async function loadProjectFromIndexedDb(): Promise<ProjectState | null> {
  try {
    const db = await openDb();
    const res = await new Promise<ProjectState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(ACTIVE_KEY);
      req.onsuccess = () => resolve((req.result as ProjectState) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (res && Array.isArray(res.elements) && Array.isArray(res.statuses)) {
      return res;
    }
    return null;
  } catch {
    return null;
  }
}
