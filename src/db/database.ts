import { Folder, Formula, PhysicsSymbol, AppSettings, MathNode } from '../types/models';
import { initialFolders, initialFormulas, initialSymbols, initialSettings } from './seed';

// Helper constructors for AST
export const sym = (id: string, base: string, opts: Partial<import('../types/models').MathSymbolNode> = {}): import('../types/models').MathSymbolNode => ({
  id,
  type: 'symbol',
  base,
  ...opts
});

export const op = (id: string, value: '+' | '-' | '±' | '·' | '='): import('../types/models').MathOperatorNode => ({
  id,
  type: 'operator',
  value
});

export const frac = (id: string, num: MathNode[], den: MathNode[]): import('../types/models').MathFractionNode => ({
  id,
  type: 'fraction',
  num,
  den
});

export const root = (id: string, content: MathNode[], index?: MathNode[]): import('../types/models').MathRootNode => ({
  id,
  type: 'root',
  content,
  ...(index ? { index } : {})
});

export const parens = (id: string, kind: 'round' | 'square' | 'abs', content: MathNode[]): import('../types/models').MathParensNode => ({
  id,
  type: 'parens',
  kind,
  content
});

export const func = (id: string, name: string, arg: MathNode[]): import('../types/models').MathFuncNode => ({
  id,
  type: 'func',
  name,
  arg
});

import Dexie, { type Table } from 'dexie';

export class PhysicsDatabase extends Dexie {
  folders!: Table<Folder, string>;
  formulas!: Table<Formula, string>;
  symbols!: Table<PhysicsSymbol, string>;
  settings!: Table<AppSettings, string>;

  constructor() {
    super('PhysicsTrainerDB');
    this.version(1).stores({
      folders: 'id, parentId, order',
      formulas: 'id, folderId, enabled, masteryCount',
      symbols: 'id, tileKey, category',
      settings: 'id'
    });
  }
}

export const db = new PhysicsDatabase();

export async function seedDatabase() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      await navigator.storage.persist();
    }
  } catch (e) {
    console.warn('Storage persist failed:', e);
  }

  const folderCount = await db.folders.count();
  if (folderCount > 0) return;

  await db.folders.bulkAdd(initialFolders);
  await db.formulas.bulkAdd(initialFormulas);
  await db.symbols.bulkAdd(initialSymbols);
  await db.settings.put(initialSettings);
}

export const initializeDatabase = seedDatabase;



