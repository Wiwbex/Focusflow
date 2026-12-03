import type {
  AppData,
  CalendarEvent,
  FocusSession,
  Phase,
  Priority,
  Settings,
  Task,
  ThemeMode,
  TimerState,
} from '../types';
import { createDefaultData, DEFAULT_SETTINGS } from '../types';
import { todayKey } from './date';

const DB_NAME = 'focusflow';
const DB_VERSION = 1;
const STORE = 'app';
const RECORD_KEY = 'data';
const CHIME_KEY = 'chime';
const LS_DATA_KEY = 'focusflow:data:v2';
const LS_SETTINGS_KEY = 'focusflow:settings:v2';
const LEGACY_LS_KEY = 'focusflow';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains(STORE)) {
            request.result.createObjectStore(STORE);
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

function readRecord(db: IDBDatabase, key: IDBValidKey = RECORD_KEY): Promise<unknown> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function writeRecord(db: IDBDatabase, data: unknown, key: IDBValidKey = RECORD_KEY): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(data, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function deleteRecord(db: IDBDatabase, key: IDBValidKey = RECORD_KEY): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

function readLocalRaw(): string | null {
  try {
    return localStorage.getItem(LS_DATA_KEY) ?? localStorage.getItem(LEGACY_LS_KEY);
  } catch {
    return null;
  }
}

function removeFallbackCopies(): void {
  try {
    localStorage.removeItem(LS_DATA_KEY);
    localStorage.removeItem(LEGACY_LS_KEY);
  } catch {
    /* localStorage can be unavailable in private or restricted contexts */
  }
}

function cacheSettings(settings: Settings): void {
  try {
    localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* the IndexedDB copy remains authoritative */
  }
}

function readCachedSettings(): Settings | null {
  try {
    const raw = localStorage.getItem(LS_SETTINGS_KEY);
    return raw ? normalizeSettings(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/** IndexedDB is authoritative. The full JSON fallback is used only when IndexedDB is unavailable. */
export async function loadData(): Promise<AppData | null> {
  const db = await openDb();
  if (db) {
    const record = await readRecord(db);
    const normalized = normalizeData(record);
    if (normalized) {
      cacheSettings(normalized.settings);
      return normalized;
    }

    const legacy = normalizeData(readLocalRaw());
    if (legacy) {
      await writeRecord(db, legacy);
      removeFallbackCopies();
      cacheSettings(legacy.settings);
      return legacy;
    }

    const cachedSettings = readCachedSettings();
    if (cachedSettings) {
      return { ...createDefaultData(), settings: cachedSettings };
    }
    return null;
  }

  return normalizeData(readLocalRaw());
}

export async function saveData(data: AppData): Promise<void> {
  cacheSettings(data.settings);
  const db = await openDb();
  if (!db) {
    try {
      localStorage.setItem(LS_DATA_KEY, JSON.stringify(data));
    } catch {
      /* no storage backend is available; the in-memory session still works */
    }
    return;
  }

  const saved = await writeRecord(db, data);
  if (saved) {
    removeFallbackCopies();
    return;
  }

  try {
    localStorage.setItem(LS_DATA_KEY, JSON.stringify(data));
  } catch {
    /* keep the already-saved settings cache even if the full fallback fails */
  }
}

export async function clearStorage(): Promise<void> {
  try {
    localStorage.removeItem(LS_DATA_KEY);
    localStorage.removeItem(LS_SETTINGS_KEY);
    localStorage.removeItem(LEGACY_LS_KEY);
  } catch {
    /* ignore */
  }
  const db = await openDb();
  if (db) {
    await deleteRecord(db);
    await deleteRecord(db, CHIME_KEY);
  }
}

export interface ChimeRecord {
  blob: Blob;
  name: string;
  savedAt: number;
}

/** 自定义提示音单独存放，避免几 MB 的音频把 localStorage 塞满。 */
export async function loadChimeRecord(): Promise<ChimeRecord | null> {
  const db = await openDb();
  if (!db) return null;
  const raw = asRecord(await readRecord(db, CHIME_KEY));
  if (!raw) return null;
  const blob = raw.blob;
  if (!(blob instanceof Blob) || blob.size === 0) return null;
  return {
    blob,
    name: str(raw.name, '自定义提示音'),
    savedAt: num(raw.savedAt, 0, 0, Number.MAX_SAFE_INTEGER),
  };
}

export async function saveChimeRecord(blob: Blob, name: string): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return writeRecord(db, { blob, name, savedAt: Date.now() }, CHIME_KEY);
}

export async function deleteChimeRecord(): Promise<void> {
  const db = await openDb();
  if (db) await deleteRecord(db, CHIME_KEY);
}

export function isAppData(value: unknown): value is AppData {
  return normalizeData(value) !== null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function priority(value: unknown): Priority {
  if (value === 'high' || value === '高') return 'high';
  if (value === 'low' || value === '低') return 'low';
  return 'medium';
}

function phase(value: unknown): Phase {
  return value === 'short' || value === 'long' || value === 'focus' ? value : 'focus';
}

function theme(value: unknown): ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
}

function time(value: unknown, fallback: string): string {
  const text = str(value, fallback);
  return /^\d{2}:\d{2}$/.test(text) ? text : fallback;
}

function dateText(value: unknown): string {
  const text = str(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
}

function normalizeTask(value: unknown): Task | null {
  const raw = asRecord(value);
  if (!raw) return null;
  const title = str(raw.title).trim();
  if (!title) return null;
  const now = Date.now();
  return {
    id: str(raw.id) || Math.random().toString(36).slice(2, 9),
    title,
    notes: str(raw.notes),
    priority: priority(raw.priority),
    estimate: Math.round(num(raw.estimate, 1, 1, 99)),
    due: dateText(raw.due),
    done: bool(raw.done, false),
    completed: Math.round(num(raw.completed, 0, 0, 9999)),
    minutes: Math.round(num(raw.minutes, 0, 0, 1_000_000)),
    createdAt: num(raw.createdAt, now, 0, Number.MAX_SAFE_INTEGER),
    updatedAt: num(raw.updatedAt, now, 0, Number.MAX_SAFE_INTEGER),
    completedAt:
      typeof raw.completedAt === 'number' && Number.isFinite(raw.completedAt)
        ? raw.completedAt
        : null,
  };
}

function normalizeEvent(value: unknown): CalendarEvent | null {
  const raw = asRecord(value);
  if (!raw) return null;
  const title = str(raw.title).trim();
  const date = dateText(raw.date);
  if (!title || !date) return null;
  const now = Date.now();
  const id = str(raw.id) || Math.random().toString(36).slice(2, 9);
  return {
    id,
    uid: str(raw.uid) || `${id}@focusflow.local`,
    title,
    notes: str(raw.notes),
    date,
    start: time(raw.start, '09:00'),
    end: time(raw.end, '10:00'),
    taskId: str(raw.taskId),
    done: bool(raw.done, false),
    createdAt: num(raw.createdAt, now, 0, Number.MAX_SAFE_INTEGER),
    updatedAt: num(raw.updatedAt, now, 0, Number.MAX_SAFE_INTEGER),
  };
}

function normalizeSession(value: unknown): FocusSession | null {
  const raw = asRecord(value);
  if (!raw) return null;
  const date = dateText(raw.date);
  if (!date) return null;
  return {
    id: str(raw.id) || Math.random().toString(36).slice(2, 9),
    taskId: str(raw.taskId),
    date,
    minutes: Math.round(num(raw.minutes, 0, 0, 24 * 60)),
    phase: 'focus',
    finishedAt: num(raw.finishedAt, 0, 0, Number.MAX_SAFE_INTEGER),
  };
}

function normalizeSettings(value: unknown): Settings {
  const raw = asRecord(value) ?? {};
  return {
    focus: Math.round(num(raw.focus, DEFAULT_SETTINGS.focus, 1, 180)),
    short: Math.round(num(raw.short, DEFAULT_SETTINGS.short, 1, 60)),
    long: Math.round(num(raw.long, DEFAULT_SETTINGS.long, 1, 120)),
    longBreakEvery: Math.round(num(raw.longBreakEvery, DEFAULT_SETTINGS.longBreakEvery, 2, 8)),
    dailyGoal: Math.round(num(raw.dailyGoal, DEFAULT_SETTINGS.dailyGoal, 1, 20)),
    sound: bool(raw.sound, DEFAULT_SETTINGS.sound),
    volume: num(raw.volume, DEFAULT_SETTINGS.volume, 0, 1),
    notifications: bool(raw.notifications, DEFAULT_SETTINGS.notifications),
    theme: theme(raw.theme),
    chime: raw.chime === 'custom' ? 'custom' : 'builtin',
    chimeName: str(raw.chimeName).slice(0, 80),
  };
}

function normalizeTimer(value: unknown, settings: Settings): TimerState {
  const raw = asRecord(value) ?? {};
  const p = phase(raw.phase);
  const fallbackMinutes = p === 'focus' ? settings.focus : p === 'short' ? settings.short : settings.long;
  const minutes = Math.round(num(raw.minutes, fallbackMinutes, 1, 180));
  const running = bool(raw.running, false);
  const endAt =
    typeof raw.endAt === 'number' && Number.isFinite(raw.endAt) && raw.endAt > 0 ? raw.endAt : null;
  return {
    phase: p,
    running: running && endAt !== null,
    endAt: running ? endAt : null,
    remaining: Math.round(num(raw.remaining, minutes * 60, 0, 24 * 60 * 60)),
    minutes,
    round: Math.round(num(raw.round, 0, 0, 8)),
    roundDate: dateText(raw.roundDate),
    activeTaskId: str(raw.activeTaskId),
    // 旧数据没有这个字段：null 表示尚未锁定，读取时回落到 activeTaskId。
    focusTaskId: typeof raw.focusTaskId === 'string' ? raw.focusTaskId : null,
  };
}

export function normalizeData(value: unknown): AppData | null {
  if (typeof value === 'string') {
    try {
      return normalizeData(JSON.parse(value));
    } catch {
      return null;
    }
  }
  const raw = asRecord(value);
  if (!raw) return null;
  const settings = normalizeSettings(raw.settings);
  const tasks = Array.isArray(raw.tasks)
    ? raw.tasks.map(normalizeTask).filter((t): t is Task => t !== null)
    : [];
  const events = Array.isArray(raw.events)
    ? raw.events.map(normalizeEvent).filter((e): e is CalendarEvent => e !== null)
    : [];
  const sessions = Array.isArray(raw.sessions)
    ? raw.sessions.map(normalizeSession).filter((s): s is FocusSession => s !== null)
    : [];
  const base = createDefaultData();
  const timer = normalizeTimer(raw.timer, settings);
  // 旧数据或备份里可能残留「已完成 / 已删除任务」作为当前专注对象，载入时清理。
  if (timer.activeTaskId && !tasks.some((task) => task.id === timer.activeTaskId && !task.done)) {
    timer.activeTaskId = '';
  }
  // 旧数据没有 roundDate：按今天的专注记录推断，避免把昨天的轮次带进今天。
  if (!timer.roundDate) {
    const today = todayKey();
    timer.round = Math.min(timer.round, sessions.filter((session) => session.date === today).length);
    timer.roundDate = today;
  }
  // 锁定的归属任务已被删除时解除锁定，避免把分钟记到一个不存在的任务上。
  if (timer.focusTaskId && !tasks.some((task) => task.id === timer.focusTaskId)) {
    timer.focusTaskId = null;
  }
  return {
    version: 2,
    tasks,
    events,
    sessions,
    timer,
    settings: settings ?? base.settings,
  };
}
