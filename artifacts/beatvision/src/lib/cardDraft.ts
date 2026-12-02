/**
 * Keeps a video card someone started before signing up, photos included, in
 * this browser (IndexedDB), so it is still there when they come back from the
 * sign-up page. Drafts older than a day are ignored. Nothing leaves the device.
 */
import type { HolidayTheme, CardBackground } from "./holidayCards";
import type { GreetingGroup } from "./holidayGreetings";

export interface CardDraftFields {
  theme: HolidayTheme;
  portrait: boolean;
  background: CardBackground;
  voiceMode: "ai" | "own" | "none";
  ownMode: "script" | "free";
  headline: string;
  from: string;
  closing: string;
  message: string;
  voiceId: string;
  greetingGroup: GreetingGroup;
  pickedLineId: number | null;
  presetKey: "female" | "male";
  customVoice: boolean;
  generatedMessage: string;
  editedHeadline: boolean;
  editedClosing: boolean;
}

export interface CardDraft {
  fields: CardDraftFields;
  photos: { id: string; name: string; type: string; blob: Blob }[];
  /** They pressed Create: make the card as soon as they are signed in. */
  pendingCreate: boolean;
  savedAt: number;
}

const DB_NAME = "aibeatsync-card-draft";
const STORE = "draft";
const KEY = "current";
export const CARD_DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("No IndexedDB"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB request failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB request aborted"));
    });
  } finally {
    db.close();
  }
}

/** Saves the draft. Resolves false if the browser can't store it (private mode, full disk). */
export async function saveCardDraft(draft: Omit<CardDraft, "savedAt">): Promise<boolean> {
  try {
    await run("readwrite", (s) => s.put({ ...draft, savedAt: Date.now() }, KEY));
    return true;
  } catch {
    return false;
  }
}

export async function loadCardDraft(now = Date.now()): Promise<CardDraft | null> {
  try {
    const draft = await run<CardDraft | undefined>("readonly", (s) => s.get(KEY) as IDBRequest<CardDraft | undefined>);
    if (!draft || typeof draft.savedAt !== "number" || now - draft.savedAt > CARD_DRAFT_MAX_AGE_MS) return null;
    return draft;
  } catch {
    return null;
  }
}

export async function clearCardDraft(): Promise<void> {
  try {
    await run("readwrite", (s) => s.delete(KEY));
  } catch {
    // Nothing to clear.
  }
}
