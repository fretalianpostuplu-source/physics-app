import {
  bulkSaveLanguageImages,
  deleteLanguageImage,
  getAllLanguageImages,
} from './languageImages';

export type LanguageDirection = 'word-to-translation' | 'translation-to-word';
export type LanguageNavMode = 'both' | 'swipes' | 'buttons';

export interface LanguageItem {
  id: string;
  name: string;
  createdAt: number;
}

export interface LanguageTopic {
  id: string;
  languageId: string;
  name: string;
  createdAt: number;
}

export interface LanguageWord {
  id: string;
  topicId: string;
  word: string;
  translation: string;
  example: string;
  imageId?: string;
  enabled: boolean;
  createdAt: number;
}

export interface LinkedLanguageVariant {
  languageId: string;
  languageName: string;
  topicName: string;
  word: LanguageWord;
}

export interface LanguageWordStat {
  seen: number;
  lastSeen: number;
}

export interface LanguageDataState {
  languages: LanguageItem[];
  topics: LanguageTopic[];
  words: LanguageWord[];
  stats: Record<string, LanguageWordStat>;
  updatedAt: number;
}

export interface LanguageBackupSnapshot {
  savedAt: number;
  wordCount: number;
  topicCount: number;
  languageCount: number;
  state: LanguageDataState;
}

export interface ActiveLanguageSession {
  languageId: string;
  wordIds: string[];
  order: string[];
  currentIndex: number;
  completedIds: string[];
  pendingSeenIds?: string[];
  hasProgress: boolean;
  paused: boolean;
}

const DATA_KEY = 'languages-app-data-v1';
const ACTIVE_LANG_KEY = 'languages-app-active-lang-v1';
const DIRECTION_KEY = 'languages-app-direction-v1';
const NAV_MODE_KEY = 'languages-app-nav-mode-v1';
const SESSION_KEY = 'languages-app-active-session-v1';

const IDB_NAME = 'languages-trainer-backup-db';
const IDB_STORE = 'snapshots';
const IDB_LATEST_KEY = 'latest';
const IDB_HISTORY_KEY = 'history';
const MAX_AUTO_SNAPSHOTS = 5;

export function createEmptyLanguageState(): LanguageDataState {
  return {
    languages: [],
    topics: [],
    words: [],
    stats: {},
    updatedAt: Date.now(),
  };
}

export function generateLangId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeState(raw: unknown): LanguageDataState {
  if (!raw || typeof raw !== 'object') return createEmptyLanguageState();
  const obj = raw as Partial<LanguageDataState>;
  return {
    languages: Array.isArray(obj.languages) ? obj.languages : [],
    topics: Array.isArray(obj.topics) ? obj.topics : [],
    words: Array.isArray(obj.words)
      ? obj.words.map((w) => ({
          id: String(w.id),
          topicId: String(w.topicId),
          word: String(w.word ?? ''),
          translation: String(w.translation ?? ''),
          example: String(w.example ?? ''),
          ...(typeof w.imageId === 'string' && w.imageId ? { imageId: w.imageId } : {}),
          enabled: w.enabled !== false,
          createdAt: typeof w.createdAt === 'number' ? w.createdAt : Date.now(),
        }))
      : [],
    stats: obj.stats && typeof obj.stats === 'object' ? obj.stats : {},
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
  };
}

function normalizeTranslationText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTranslationTokens(raw: string): string[] {
  const cleaned = normalizeTranslationText(raw);
  if (!cleaned) return [];
  const parts = cleaned
    .split(/[,;/•|\n]+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2);
  const set = new Set<string>(parts);
  if (cleaned.length >= 2) set.add(cleaned);
  return Array.from(set);
}

export function findLinkedLanguageVariants(
  state: LanguageDataState,
  baseWord: LanguageWord,
  baseLanguageId: string
): LinkedLanguageVariant[] {
  const topicById = new Map(state.topics.map((t) => [t.id, t]));
  const langById = new Map(state.languages.map((l) => [l.id, l]));

  const baseLang = langById.get(baseLanguageId);
  const baseTopic = topicById.get(baseWord.topicId);
  if (!baseLang) return [];

  const result: LinkedLanguageVariant[] = [
    {
      languageId: baseLang.id,
      languageName: baseLang.name,
      topicName: baseTopic?.name ?? '',
      word: baseWord,
    },
  ];

  const baseFull = normalizeTranslationText(baseWord.translation);
  const baseTokens = new Set(extractTranslationTokens(baseWord.translation));
  if (baseTokens.size === 0) return result;

  // Подбираем лучшее совпадение в каждом другом языке
  const bestByLang = new Map<string, { score: number; variant: LinkedLanguageVariant }>();

  for (const w of state.words) {
    if (w.id === baseWord.id) continue;
    const topic = topicById.get(w.topicId);
    if (!topic || topic.languageId === baseLanguageId) continue;
    const lang = langById.get(topic.languageId);
    if (!lang) continue;

    const candFull = normalizeTranslationText(w.translation);
    const candTokens = extractTranslationTokens(w.translation);
    if (candTokens.length === 0) continue;

    let score = 0;
    if (baseFull && candFull === baseFull) {
      score = 100;
    } else {
      let overlap = 0;
      for (const t of candTokens) {
        if (baseTokens.has(t)) overlap += 1;
      }
      if (overlap > 0) {
        score = overlap * 10 + (w.imageId ? 1 : 0);
      }
    }

    if (score > 0) {
      const prev = bestByLang.get(lang.id);
      if (!prev || score > prev.score) {
        bestByLang.set(lang.id, {
          score,
          variant: {
            languageId: lang.id,
            languageName: lang.name,
            topicName: topic.name,
            word: w,
          },
        });
      }
    }
  }

  for (const lang of state.languages) {
    if (lang.id === baseLanguageId) continue;
    const found = bestByLang.get(lang.id);
    if (found) {
      result.push(found.variant);
    }
  }

  return result;
}

function openBackupDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbGet<T>(db: IDBDatabase, key: string): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbPut(db: IDBDatabase, key: string, value: unknown): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function writeAutoBackupSnapshot(state: LanguageDataState): Promise<void> {
  const db = await openBackupDb();
  if (!db) return;
  try {
    const snapshot: LanguageBackupSnapshot = {
      savedAt: Date.now(),
      wordCount: state.words.length,
      topicCount: state.topics.length,
      languageCount: state.languages.length,
      state,
    };
    const prevLatest = await idbGet<LanguageBackupSnapshot>(db, IDB_LATEST_KEY);
    const history = (await idbGet<LanguageBackupSnapshot[]>(db, IDB_HISTORY_KEY)) ?? [];

    const nextHistory = prevLatest ? [prevLatest, ...history] : history;
    const trimmedHistory = nextHistory.slice(0, MAX_AUTO_SNAPSHOTS);

    await idbPut(db, IDB_LATEST_KEY, snapshot);
    await idbPut(db, IDB_HISTORY_KEY, trimmedHistory);
  } finally {
    db.close();
  }
}

export async function getAutoBackupSnapshots(): Promise<LanguageBackupSnapshot[]> {
  const db = await openBackupDb();
  if (!db) return [];
  try {
    const latest = await idbGet<LanguageBackupSnapshot>(db, IDB_LATEST_KEY);
    const history = (await idbGet<LanguageBackupSnapshot[]>(db, IDB_HISTORY_KEY)) ?? [];
    return latest ? [latest, ...history] : history;
  } finally {
    db.close();
  }
}

export async function restoreFromLatestAutoBackup(): Promise<LanguageDataState | null> {
  const snapshots = await getAutoBackupSnapshots();
  const nonEmpty = snapshots.find((s) => s.state.words.length > 0 || s.state.languages.length > 0);
  const target = nonEmpty ?? snapshots[0];
  if (!target) return null;
  const restored = normalizeState(target.state);
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(restored));
  } catch (e) {
    console.error('Ошибка восстановления автокопии:', e);
  }
  return restored;
}

export function loadLanguageState(): LanguageDataState {
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (!raw) return createEmptyLanguageState();
    return normalizeState(JSON.parse(raw));
  } catch (e) {
    console.error('Ошибка загрузки базы языков:', e);
    return createEmptyLanguageState();
  }
}

export function saveLanguageState(state: LanguageDataState): LanguageDataState {
  const next: LanguageDataState = {
    ...state,
    updatedAt: Date.now(),
  };
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(next));
  } catch (e) {
    console.error('Ошибка сохранения базы языков в localStorage:', e);
  }
  void writeAutoBackupSnapshot(next);
  return next;
}

export function addLanguage(name: string): { state: LanguageDataState; created: LanguageItem } {
  const state = loadLanguageState();
  const created: LanguageItem = {
    id: generateLangId('lang'),
    name: name.trim(),
    createdAt: Date.now(),
  };
  const next = saveLanguageState({
    ...state,
    languages: [...state.languages, created],
  });
  return { state: next, created };
}

export function renameLanguage(languageId: string, name: string): LanguageDataState {
  const state = loadLanguageState();
  return saveLanguageState({
    ...state,
    languages: state.languages.map((l) =>
      l.id === languageId ? { ...l, name: name.trim() } : l
    ),
  });
}

export function deleteLanguage(languageId: string): LanguageDataState {
  const state = loadLanguageState();
  const removedTopicIds = new Set(
    state.topics.filter((t) => t.languageId === languageId).map((t) => t.id)
  );
  const removedWords = state.words.filter((w) => removedTopicIds.has(w.topicId));
  const removedWordIds = new Set(removedWords.map((w) => w.id));
  const nextStats = { ...state.stats };
  for (const id of removedWordIds) {
    delete nextStats[id];
  }
  for (const w of removedWords) {
    if (w.imageId) void deleteLanguageImage(w.imageId);
  }

  if (loadActiveLanguageId() === languageId) {
    saveActiveLanguageId(null);
  }

  return saveLanguageState({
    ...state,
    languages: state.languages.filter((l) => l.id !== languageId),
    topics: state.topics.filter((t) => t.languageId !== languageId),
    words: state.words.filter((w) => !removedTopicIds.has(w.topicId)),
    stats: nextStats,
  });
}

export function addTopic(
  languageId: string,
  name: string
): { state: LanguageDataState; created: LanguageTopic } {
  const state = loadLanguageState();
  const created: LanguageTopic = {
    id: generateLangId('topic'),
    languageId,
    name: name.trim(),
    createdAt: Date.now(),
  };
  const next = saveLanguageState({
    ...state,
    topics: [...state.topics, created],
  });
  return { state: next, created };
}

export function renameTopic(topicId: string, name: string): LanguageDataState {
  const state = loadLanguageState();
  return saveLanguageState({
    ...state,
    topics: state.topics.map((t) => (t.id === topicId ? { ...t, name: name.trim() } : t)),
  });
}

export function deleteTopic(topicId: string): LanguageDataState {
  const state = loadLanguageState();
  const removedWords = state.words.filter((w) => w.topicId === topicId);
  const removedWordIds = new Set(removedWords.map((w) => w.id));
  const nextStats = { ...state.stats };
  for (const id of removedWordIds) {
    delete nextStats[id];
  }
  for (const w of removedWords) {
    if (w.imageId) void deleteLanguageImage(w.imageId);
  }
  return saveLanguageState({
    ...state,
    topics: state.topics.filter((t) => t.id !== topicId),
    words: state.words.filter((w) => w.topicId !== topicId),
    stats: nextStats,
  });
}

export function addWordsToTopic(
  topicId: string,
  rows: Array<{ word: string; translation: string; example?: string; imageId?: string }>
): { state: LanguageDataState; added: number; skipped: number } {
  const state = loadLanguageState();
  const existingKeys = new Set(
    state.words
      .filter((w) => w.topicId === topicId)
      .map((w) => w.word.trim().toLowerCase())
  );

  const now = Date.now();
  const newWords: LanguageWord[] = [];
  let skipped = 0;

  for (const row of rows) {
    const word = row.word.trim();
    const translation = row.translation.trim();
    const example = (row.example ?? '').trim();
    if (!word || !translation) {
      skipped += 1;
      continue;
    }
    const key = word.toLowerCase();
    if (existingKeys.has(key)) {
      skipped += 1;
      continue;
    }
    existingKeys.add(key);
    newWords.push({
      id: generateLangId('word'),
      topicId,
      word,
      translation,
      example,
      ...(row.imageId ? { imageId: row.imageId } : {}),
      enabled: true,
      createdAt: now + newWords.length,
    });
  }

  if (newWords.length === 0) {
    return { state, added: 0, skipped };
  }

  const next = saveLanguageState({
    ...state,
    words: [...state.words, ...newWords],
  });
  return { state: next, added: newWords.length, skipped };
}

export function updateWord(
  wordId: string,
  patch: { word: string; translation: string; example: string; imageId?: string | null }
): LanguageDataState {
  const state = loadLanguageState();
  const prevWord = state.words.find((w) => w.id === wordId);
  if (
    prevWord?.imageId &&
    (patch.imageId === null || (patch.imageId && patch.imageId !== prevWord.imageId))
  ) {
    void deleteLanguageImage(prevWord.imageId);
  }

  return saveLanguageState({
    ...state,
    words: state.words.map((w) => {
      if (w.id !== wordId) return w;
      const nextImageId =
        patch.imageId === undefined
          ? w.imageId
          : patch.imageId === null
            ? undefined
            : patch.imageId;
      return {
        ...w,
        word: patch.word.trim(),
        translation: patch.translation.trim(),
        example: patch.example.trim(),
        ...(nextImageId ? { imageId: nextImageId } : { imageId: undefined }),
      };
    }),
  });
}

export function deleteWord(wordId: string): LanguageDataState {
  const state = loadLanguageState();
  const target = state.words.find((w) => w.id === wordId);
  if (target?.imageId) void deleteLanguageImage(target.imageId);
  const nextStats = { ...state.stats };
  delete nextStats[wordId];
  return saveLanguageState({
    ...state,
    words: state.words.filter((w) => w.id !== wordId),
    stats: nextStats,
  });
}

export function toggleWordEnabled(wordId: string): LanguageDataState {
  const state = loadLanguageState();
  return saveLanguageState({
    ...state,
    words: state.words.map((w) => (w.id === wordId ? { ...w, enabled: !w.enabled } : w)),
  });
}

export function setTopicWordsEnabled(topicId: string, enabled: boolean): LanguageDataState {
  const state = loadLanguageState();
  return saveLanguageState({
    ...state,
    words: state.words.map((w) => (w.topicId === topicId ? { ...w, enabled } : w)),
  });
}

export function recordLanguageWordSeen(wordId: string): LanguageDataState {
  const state = loadLanguageState();
  const prev = state.stats[wordId] ?? { seen: 0, lastSeen: 0 };
  return saveLanguageState({
    ...state,
    stats: {
      ...state.stats,
      [wordId]: {
        seen: prev.seen + 1,
        lastSeen: Date.now(),
      },
    },
  });
}

export function resetLanguageStats(): LanguageDataState {
  const state = loadLanguageState();
  return saveLanguageState({
    ...state,
    stats: {},
  });
}

export function loadActiveLanguageId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_LANG_KEY) || null;
  } catch {
    return null;
  }
}

export function saveActiveLanguageId(languageId: string | null): void {
  try {
    if (!languageId) {
      localStorage.removeItem(ACTIVE_LANG_KEY);
    } else {
      localStorage.setItem(ACTIVE_LANG_KEY, languageId);
    }
  } catch (e) {
    console.error('Ошибка сохранения выбранного языка:', e);
  }
}

export function loadLanguageDirection(): LanguageDirection {
  try {
    const saved = localStorage.getItem(DIRECTION_KEY);
    if (saved === 'translation-to-word') return 'translation-to-word';
  } catch {}
  return 'word-to-translation';
}

export function saveLanguageDirection(direction: LanguageDirection): void {
  try {
    localStorage.setItem(DIRECTION_KEY, direction);
  } catch {}
}

export function loadLanguageNavMode(): LanguageNavMode {
  try {
    const saved = localStorage.getItem(NAV_MODE_KEY);
    if (saved === 'swipes' || saved === 'buttons' || saved === 'both') return saved;
  } catch {}
  return 'both';
}

export function saveLanguageNavMode(mode: LanguageNavMode): void {
  try {
    localStorage.setItem(NAV_MODE_KEY, mode);
  } catch {}
}

export function getEnabledWordsForLanguage(languageId: string | null): LanguageWord[] {
  if (!languageId) return [];
  const state = loadLanguageState();
  const topicIds = new Set(
    state.topics.filter((t) => t.languageId === languageId).map((t) => t.id)
  );
  return state.words.filter((w) => topicIds.has(w.topicId) && w.enabled);
}

export function loadLanguageSession(): ActiveLanguageSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveLanguageSession;
    if (!parsed || !Array.isArray(parsed.order) || !Array.isArray(parsed.wordIds)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveLanguageSession(session: ActiveLanguageSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_KEY);
    } else {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }
  } catch {}
}

export function commitLanguageSessionStatsOnly(
  session: ActiveLanguageSession
): ActiveLanguageSession {
  const pending = session.pendingSeenIds ?? [];
  if (pending.length > 0) {
    const state = loadLanguageState();
    const now = Date.now();
    const nextStats = { ...state.stats };
    for (const id of pending) {
      const prev = nextStats[id] ?? { seen: 0, lastSeen: 0 };
      nextStats[id] = {
        seen: prev.seen + 1,
        lastSeen: now,
      };
    }
    saveLanguageState({ ...state, stats: nextStats });
  }
  return { ...session, pendingSeenIds: [] };
}

export function finishLanguageSession(session: ActiveLanguageSession): void {
  commitLanguageSessionStatsOnly(session);
  saveLanguageSession(null);
}

export async function exportLanguageBackupJsonAsync(): Promise<string> {
  const state = loadLanguageState();
  const allImages = await getAllLanguageImages();
  const usedImageIds = new Set(
    state.words.map((w) => w.imageId).filter((id): id is string => Boolean(id))
  );
  const images: Record<string, string> = {};
  for (const id of usedImageIds) {
    if (allImages[id]) {
      images[id] = allImages[id];
    }
  }

  return JSON.stringify(
    {
      version: 2,
      exportedAt: new Date().toISOString(),
      data: state,
      images,
    },
    null,
    2
  );
}

export async function importLanguageBackupJsonAsync(
  jsonText: string
): Promise<LanguageDataState> {
  const parsed = JSON.parse(jsonText) as {
    data?: unknown;
    images?: Record<string, string>;
  } & Record<string, unknown>;
  if (parsed.images && typeof parsed.images === 'object') {
    await bulkSaveLanguageImages(parsed.images);
  }
  const normalized = normalizeState(parsed.data ?? parsed);
  return saveLanguageState(normalized);
}
