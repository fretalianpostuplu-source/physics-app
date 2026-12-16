import { db } from '../db/database';
import type { Folder, Formula, PhysicsSymbol } from '../types/models';
import { saveActiveSession } from './trainingSession';

type FolderList = Folder[];
type FormulaList = Formula[];
type SymbolList = PhysicsSymbol[];

export interface BackupData {
  version: number;
  exportedAt: string;
  folders: FolderList;
  formulas: FormulaList;
  symbols: SymbolList;
}

export async function exportDatabaseBackup(): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const [folders, formulas, symbols] = await Promise.all([
    db.folders.toArray(),
    db.formulas.toArray(),
    db.symbols.toArray(),
  ]);

  const payload: BackupData = {
    version: 1,
    exportedAt: new Date().toISOString(),
    folders,
    formulas,
    symbols,
  };

  const json = JSON.stringify(payload, null, 2);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `physics-backup-${dateStamp}.json`;

  const isMobile =
    /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/i.test(navigator.userAgent));

  if (isMobile && typeof navigator.share === 'function') {
    const file = new File([json], filename, { type: 'application/json' });
    const shareData: ShareData = {
      files: [file],
      title: 'Резервная копия «Физика. Тренажёр»',
    };
    if (!navigator.canShare || navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData);
        return 'shared';
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return 'cancelled';
        }
      }
    }
  }

  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}

export async function parseBackupFile(file: File): Promise<BackupData> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Файл повреждён или не является JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Неверный формат файла резервной копии.');
  }

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.folders) || !Array.isArray(obj.formulas)) {
    throw new Error('В файле отсутствуют разделы или формулы.');
  }

  return {
    version: typeof obj.version === 'number' ? obj.version : 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    folders: obj.folders as FolderList,
    formulas: obj.formulas as FormulaList,
    symbols: Array.isArray(obj.symbols) ? (obj.symbols as SymbolList) : [],
  };
}

export async function importDatabaseBackup(
  data: BackupData,
  mode: 'replace' | 'merge'
): Promise<void> {
  await db.transaction('rw', db.folders, db.formulas, db.symbols, async () => {
    if (mode === 'replace') {
      await db.folders.clear();
      await db.formulas.clear();
      await db.symbols.clear();
    }
    if (data.folders.length > 0) await db.folders.bulkPut(data.folders);
    if (data.formulas.length > 0) await db.formulas.bulkPut(data.formulas);
    if (data.symbols.length > 0) await db.symbols.bulkPut(data.symbols);
  });

  if (mode === 'replace') {
    saveActiveSession(null);
  }
}