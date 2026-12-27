import fs from 'node:fs';

const file = 'src/components/CatalogView.tsx';
let content = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

const replacements = [
  [
    'pendingDelete state',
    `  const [editingFolder, setEditingFolder] = useState<FolderModel | null>(null);
  const [editFolderName, setEditFolderName] = useState('');`,
    `  const [editingFolder, setEditingFolder] = useState<FolderModel | null>(null);
  const [editFolderName, setEditFolderName] = useState('');
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: 'folder'; id: string; name: string; subFoldersCount: number; formulasCount: number }
    | { kind: 'formula'; id: string; title: string }
    | null
  >(null);
  const [isDeleting, setIsDeleting] = useState(false);`,
  ],
  [
    'delete handlers',
    `  const handleDeleteFolder = async (folderId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Удалить папку и все её подпапки и формулы?')) return;

    const recFolders = getRecursiveFolderIds(folderId);

    await db.transaction('rw', db.folders, db.formulas, async () => {
      for (const fId of recFolders) {
        await db.formulas.where('folderId').equals(fId).delete();
        await db.folders.delete(fId);
      }
    });
  };

  const handleUpdateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFolder || !editFolderName.trim()) return;
    await db.folders.update(editingFolder.id, { name: editFolderName.trim() });
    setEditingFolder(null);
    setEditFolderName('');
  };

  const handleDeleteFormula = async (formulaId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Удалить эту формулу?')) return;
    await db.formulas.delete(formulaId);
  };`,
    `  const handleDeleteFolder = (folderId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const folder = folders.find(f => f.id === folderId);
    const recFolders = getRecursiveFolderIds(folderId);
    const recFormulas = getRecursiveFormulas(folderId);
    setPendingDelete({
      kind: 'folder',
      id: folderId,
      name: folder?.name ?? 'раздел',
      subFoldersCount: Math.max(0, recFolders.length - 1),
      formulasCount: recFormulas.length,
    });
  };

  const handleUpdateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFolder || !editFolderName.trim()) return;
    await db.folders.update(editingFolder.id, { name: editFolderName.trim() });
    setEditingFolder(null);
    setEditFolderName('');
  };

  const handleDeleteFormula = (formulaId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const formula = formulas.find(f => f.id === formulaId);
    setPendingDelete({
      kind: 'formula',
      id: formulaId,
      title: formula?.title ?? '',
    });
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      if (pendingDelete.kind === 'folder') {
        const recFolders = getRecursiveFolderIds(pendingDelete.id);
        await db.transaction('rw', db.folders, db.formulas, async () => {
          for (const fId of recFolders) {
            await db.formulas.where('folderId').equals(fId).delete();
            await db.folders.delete(fId);
          }
        });
        if (selectedFolderId && recFolders.includes(selectedFolderId)) {
          onSelectFolder(null);
        }
      } else {
        await db.formulas.delete(pendingDelete.id);
      }
      setPendingDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };`,
  ],
  [
    'delete confirmation modal',
    `                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-sm bg-[#0E7490] text-white font-medium"
                >
                  Сохранить
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>`,
    `                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-sm bg-[#0E7490] text-white font-medium"
                >
                  Сохранить
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-modal-backdrop flex items-center justify-center p-4"
          onClick={() => !isDeleting && setPendingDelete(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={e => e.stopPropagation()}
            className="bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] rounded-2xl p-6 w-full max-w-sm shadow-2xl space-y-4 animate-modal-panel"
          >
            <h3 className="text-lg font-bold text-[#102A2E] dark:text-[#E6F4F5] text-center">
              {pendingDelete.kind === 'folder' ? 'Удалить раздел?' : 'Удалить формулу?'}
            </h3>
            <p className="text-sm text-[#4F6F75] dark:text-[#8FB3B8] text-center break-words">
              {pendingDelete.kind === 'folder'
                ? pendingDelete.subFoldersCount > 0 || pendingDelete.formulasCount > 0
                  ? \`Раздел «\${pendingDelete.name}» и всё его содержимое (подразделов: \${pendingDelete.subFoldersCount}, формул: \${pendingDelete.formulasCount}) будут удалены.\`
                  : \`Раздел «\${pendingDelete.name}» будет удалён.\`
                : pendingDelete.title
                  ? \`Формула «\${pendingDelete.title}» будет удалена без возможности восстановления.\`
                  : 'Формула будет удалена без возможности восстановления.'}
            </p>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setPendingDelete(null)}
                className="py-2.5 px-4 rounded-xl border border-[#D8ECEE] dark:border-[#2C484E] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium transition-colors hover:bg-[#EDF6F7] dark:hover:bg-[#1B2E32] disabled:opacity-50"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-medium transition-colors shadow-md disabled:opacity-50"
              >
                Удалить
              </button>
            </div>
          </div>
        </div>
      )}

    </div>`,
  ],
];

for (const [label, from, to] of replacements) {
  if (!content.includes(from)) {
    throw new Error(\`Не найден фрагмент "\${label}" в \${file}\`);
  }
  content = content.replace(from, to);
}

fs.writeFileSync(file, content, 'utf8');
console.log('PATCHED:', file);
