import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Folder,
  FolderPlus,
  Globe,
  Image as ImageIcon,
  Minus,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  type LanguageDataState,
  type LanguageItem,
  type LanguageTopic,
  type LanguageWord,
  addLanguage,
  addTopic,
  addWordsToTopic,
  deleteLanguage,
  deleteTopic,
  deleteWord,
  loadActiveLanguageId,
  loadLanguageState,
  renameLanguage,
  renameTopic,
  restoreFromLatestAutoBackup,
  saveActiveLanguageId,
  setTopicWordsEnabled,
  toggleWordEnabled,
  updateWord,
} from '../utils/languageStorage';
import {
  compressImageToDataUrl,
  getLanguageImage,
  saveLanguageImage,
} from '../utils/languageImages';
import {
  downloadExcelTemplate,
  parseClipboardWords,
  parseExcelWords,
  type ParsedWordRow,
} from '../utils/languageImport';

interface LanguagesCatalogViewProps {
  onDataChange?: () => void;
}

type AddWordsTab = 'manual' | 'clipboard' | 'excel';

function CatalogCheckbox({
  checked,
  indeterminate = false,
  disabled = false,
  label,
  onToggle,
}: {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  label: string;
  onToggle: () => void;
}) {
  const skipNextClickRef = useRef(false);
  const isActive = checked || indeterminate;

  return (
    <button
      type="button"
      role="checkbox"
      disabled={disabled}
      aria-checked={checked ? true : indeterminate ? 'mixed' : false}
      aria-label={label}
      onPointerDown={(e) => {
        if (disabled) return;
        if (e.pointerType === 'mouse' && e.button === 0) {
          e.preventDefault();
          skipNextClickRef.current = true;
          onToggle();
        } else {
          skipNextClickRef.current = false;
        }
      }}
      onClick={(e) => {
        if (disabled) return;
        if (e.detail !== 0 && skipNextClickRef.current) {
          skipNextClickRef.current = false;
          return;
        }
        skipNextClickRef.current = false;
        onToggle();
      }}
      className={`p-2 -m-2 flex items-center justify-center shrink-0 select-none touch-manipulation focus:outline-none ${
        disabled ? 'cursor-default opacity-45' : 'cursor-pointer'
      }`}
    >
      <span
        className={`w-5 h-5 rounded-md border flex items-center justify-center pointer-events-none ${
          isActive && !disabled
            ? 'bg-[#0E7490] dark:bg-[#14B8A6] border-[#0E7490] dark:border-[#14B8A6] text-white dark:text-[#0B1517]'
            : 'border-[#89B0B7] dark:border-[#3A5D64] bg-transparent'
        }`}
      >
        {checked && !disabled && <Check className="w-3.5 h-3.5 stroke-[3] pointer-events-none" />}
        {indeterminate && !disabled && (
          <Minus className="w-3.5 h-3.5 stroke-[3] pointer-events-none" />
        )}
      </span>
    </button>
  );
}

export function LanguagesCatalogView({
  onDataChange,
}: LanguagesCatalogViewProps) {
  const [data, setData] = useState<LanguageDataState>(() => loadLanguageState());
  const [selectedLangId, setSelectedLangId] = useState<string | null>(() => {
    const saved = loadActiveLanguageId();
    const initial = loadLanguageState();
    return saved && initial.languages.some((l) => l.id === saved) ? saved : null;
  });
  const [isEditMode, setIsEditMode] = useState(false);
  const [expandedTopics, setExpandedTopics] = useState<Record<string, boolean>>({});

  // Модалка языка (добавление / переименование)
  const [langModal, setLangModal] = useState<{ mode: 'create' | 'edit'; item?: LanguageItem } | null>(null);
  const [langNameInput, setLangNameInput] = useState('');

  // Модалка тематики (добавление / переименование)
  const [topicModal, setTopicModal] = useState<{ mode: 'create' | 'edit'; item?: LanguageTopic } | null>(null);
  const [topicNameInput, setTopicNameInput] = useState('');

  // Модалка редактирования отдельного слова
  const [editingWord, setEditingWord] = useState<LanguageWord | null>(null);
  const [editWordForm, setEditWordForm] = useState({ word: '', translation: '', example: '' });
  const [editImagePreview, setEditImagePreview] = useState<string | null>(null);
  const [editImageChanged, setEditImageChanged] = useState(false);

  // Модалка добавления слов (вручную / буфер / Excel)
  const [addWordsOpen, setAddWordsOpen] = useState(false);
  const [addWordsTab, setAddWordsTab] = useState<AddWordsTab>('manual');
  const [targetTopicId, setTargetTopicId] = useState<string>('');
  const [manualForm, setManualForm] = useState({ word: '', translation: '', example: '' });
  const [manualImagePreview, setManualImagePreview] = useState<string | null>(null);
  const [clipboardText, setClipboardText] = useState('');
  const [excelRows, setExcelRows] = useState<ParsedWordRow[]>([]);
  const [excelFileName, setExcelFileName] = useState('');
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  // Подтверждение удаления
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'language'; item: LanguageItem }
    | { kind: 'topic'; item: LanguageTopic }
    | null
  >(null);

  // Автовосстановление из IndexedDB, если localStorage оказался пуст
  useEffect(() => {
    if (data.languages.length > 0) return;
    void restoreFromLatestAutoBackup().then((restored) => {
      if (restored && restored.languages.length > 0) {
        setData(restored);
        onDataChange?.();
      }
    });
  }, []);

  const commitData = (next: LanguageDataState) => {
    setData(next);
    onDataChange?.();
  };

  const selectedLanguage = useMemo(
    () => data.languages.find((l) => l.id === selectedLangId) ?? null,
    [data.languages, selectedLangId]
  );

  const topicsForSelected = useMemo(
    () =>
      selectedLangId
        ? data.topics.filter((t) => t.languageId === selectedLangId)
        : [],
    [data.topics, selectedLangId]
  );

  const wordsByTopic = useMemo(() => {
    const map = new Map<string, LanguageWord[]>();
    for (const topic of data.topics) {
      map.set(topic.id, []);
    }
    for (const word of data.words) {
      map.get(word.topicId)?.push(word);
    }
    return map;
  }, [data.topics, data.words]);

  const clipboardPreview = useMemo(
    () => parseClipboardWords(clipboardText),
    [clipboardText]
  );

  const handleSelectLanguage = (langId: string) => {
    setSelectedLangId(langId);
    saveActiveLanguageId(langId);
    setExpandedTopics({});
    onDataChange?.();
  };

  const handleBackToLanguages = () => {
    setSelectedLangId(null);
    saveActiveLanguageId(null);
    onDataChange?.();
  };

  const openCreateLang = () => {
    setLangNameInput('');
    setLangModal({ mode: 'create' });
  };

  const openEditLang = (item: LanguageItem) => {
    setLangNameInput(item.name);
    setLangModal({ mode: 'edit', item });
  };

  const handleSaveLang = () => {
    const trimmed = langNameInput.trim();
    if (!trimmed || !langModal) return;
    if (langModal.mode === 'create') {
      const { state } = addLanguage(trimmed);
      commitData(state);
    } else if (langModal.item) {
      commitData(renameLanguage(langModal.item.id, trimmed));
    }
    setLangModal(null);
  };

  const openCreateTopic = () => {
    setTopicNameInput('');
    setTopicModal({ mode: 'create' });
  };

  const openEditTopic = (item: LanguageTopic) => {
    setTopicNameInput(item.name);
    setTopicModal({ mode: 'edit', item });
  };

  const handleSaveTopic = () => {
    const trimmed = topicNameInput.trim();
    if (!trimmed || !topicModal || !selectedLangId) return;
    if (topicModal.mode === 'create') {
      const { state, created } = addTopic(selectedLangId, trimmed);
      commitData(state);
      setExpandedTopics((prev) => ({ ...prev, [created.id]: true }));
    } else if (topicModal.item) {
      commitData(renameTopic(topicModal.item.id, trimmed));
    }
    setTopicModal(null);
  };

  const openAddWordsModal = (preferredTopicId?: string) => {
    const openTopic = topicsForSelected.find((t) => expandedTopics[t.id]);
    const defaultId = preferredTopicId ?? openTopic?.id ?? topicsForSelected[0]?.id ?? '';
    setTargetTopicId(defaultId);
    setAddWordsTab('manual');
    setManualForm({ word: '', translation: '', example: '' });
    setManualImagePreview(null);
    setClipboardText('');
    setExcelRows([]);
    setExcelFileName('');
    setImportNotice(null);
    setImportError(null);
    setAddWordsOpen(true);
  };

  const handlePickImageFile = async (
    e: ChangeEvent<HTMLInputElement>,
    target: 'manual' | 'edit'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file);
      if (target === 'manual') {
        setManualImagePreview(compressed);
        setImportError(null);
      } else {
        setEditImagePreview(compressed);
        setEditImageChanged(true);
      }
    } catch {
      if (target === 'manual') {
        setImportError('Не удалось обработать картинку.');
      }
    }
  };

  const handleAddManualWord = async () => {
    if (!targetTopicId) return;
    const word = manualForm.word.trim();
    const translation = manualForm.translation.trim();
    if (!word || !translation) {
      setImportError('Заполните «Слово» и «Перевод».');
      return;
    }
    const imageId = manualImagePreview
      ? await saveLanguageImage(manualImagePreview)
      : undefined;
    const res = addWordsToTopic(targetTopicId, [
      { word, translation, example: manualForm.example.trim(), imageId },
    ]);
    commitData(res.state);
    setImportError(null);
    if (res.added > 0) {
      setManualForm({ word: '', translation: '', example: '' });
      setManualImagePreview(null);
      setImportNotice(`Добавлено слово «${word}». Можно сразу ввести следующее.`);
      setExpandedTopics((prev) => ({ ...prev, [targetTopicId]: true }));
    } else {
      setImportError('Такое слово уже есть в этой тематике.');
    }
  };

  const handleImportClipboard = () => {
    if (!targetTopicId) return;
    if (clipboardPreview.length === 0) {
      setImportError('Не удалось распознать строки. Проверьте формат «Слово — Перевод».');
      return;
    }
    const res = addWordsToTopic(targetTopicId, clipboardPreview);
    commitData(res.state);
    setClipboardText('');
    setImportError(null);
    setImportNotice(
      `Добавлено: ${res.added}${res.skipped > 0 ? `, пропущено дублей: ${res.skipped}` : ''}.`
    );
    setExpandedTopics((prev) => ({ ...prev, [targetTopicId]: true }));
  };

  const handleExcelFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    setImportNotice(null);
    try {
      const parsed = await parseExcelWords(file);
      setExcelRows(parsed);
      setExcelFileName(file.name);
      if (parsed.length === 0) {
        setImportError('В файле не найдено подходящих строк (нужны столбцы «Слово» и «Перевод»).');
      }
    } catch (err) {
      console.error('Ошибка чтения Excel:', err);
      setExcelRows([]);
      setExcelFileName('');
      setImportError('Не удалось прочитать файл. Проверьте, что это .xlsx, .xls или .csv.');
    }
  };

  const handleImportExcel = () => {
    if (!targetTopicId || excelRows.length === 0) return;
    const res = addWordsToTopic(targetTopicId, excelRows);
    commitData(res.state);
    setExcelRows([]);
    setExcelFileName('');
    setImportError(null);
    setImportNotice(
      `Импортировано: ${res.added}${res.skipped > 0 ? `, пропущено дублей: ${res.skipped}` : ''}.`
    );
    setExpandedTopics((prev) => ({ ...prev, [targetTopicId]: true }));
  };

  const openEditWord = (word: LanguageWord) => {
    setEditingWord(word);
    setEditWordForm({
      word: word.word,
      translation: word.translation,
      example: word.example,
    });
    setEditImagePreview(null);
    setEditImageChanged(false);
    if (word.imageId) {
      void getLanguageImage(word.imageId).then((url) => {
        setEditImagePreview(url);
      });
    }
  };

  const handleSaveEditedWord = async () => {
    if (!editingWord) return;
    if (!editWordForm.word.trim() || !editWordForm.translation.trim()) return;
    let nextImageId: string | null | undefined = undefined;
    if (editImageChanged) {
      nextImageId = editImagePreview
        ? await saveLanguageImage(editImagePreview)
        : null;
    }
    commitData(
      updateWord(editingWord.id, {
        ...editWordForm,
        imageId: nextImageId,
      })
    );
    setEditingWord(null);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    if (deleteTarget.kind === 'language') {
      commitData(deleteLanguage(deleteTarget.item.id));
    } else {
      commitData(deleteTopic(deleteTarget.item.id));
    }
    setDeleteTarget(null);
  };

  // Нижняя панель редактирования, подменяющая нижнее меню (как в «Физике»)
  const editBottomBar = isEditMode
    ? createPortal(
        <div
          className="fixed bottom-0 left-0 right-0 z-40 pointer-events-none"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="w-full max-w-md mx-auto pointer-events-auto bg-[#F4F7F8] dark:bg-[#0E1A1C] pt-4">
            <div className="rounded-t-3xl bg-white dark:bg-[#162629] border-t border-x border-[#D8ECEE] dark:border-[#243D42] px-4 py-3.5 shadow-[0_-8px_24px_rgba(0,0,0,0.22)]">
              {!selectedLanguage ? (
                <button
                  type="button"
                  onClick={openCreateLang}
                  className="w-full h-12 px-4 rounded-2xl bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] font-semibold text-sm flex items-center justify-center gap-2 whitespace-nowrap touch-manipulation"
                >
                  <Plus className="w-5 h-5 shrink-0" />
                  <span>Добавить язык</span>
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={openCreateTopic}
                    className="h-12 px-3 rounded-2xl border border-[#D8ECEE] dark:border-[#2C484E] bg-[#F4F7F8] dark:bg-[#0E1A1C] text-[#102A2E] dark:text-[#E6F4F5] text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap hover:border-[#0E7490] dark:hover:border-[#14B8A6] transition-colors touch-manipulation"
                  >
                    <FolderPlus className="w-5 h-5 shrink-0 text-[#0E7490] dark:text-[#14B8A6]" />
                    <span>Тематика</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddWordsModal()}
                    disabled={topicsForSelected.length === 0}
                    className="h-12 px-3 rounded-2xl bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-50 touch-manipulation"
                  >
                    <Plus className="w-5 h-5 shrink-0" />
                    <span>Слова</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  // ================= ЭКРАН 1: ПЛИТКИ ЯЗЫКОВ =================
  if (!selectedLanguage) {
    return (
      <div className="space-y-4 select-none pb-8">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[#102A2E] dark:text-[#E6F4F5]">Языки</h2>
            <p className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
              Выберите язык или нажмите на карандаш, чтобы добавить новый
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsEditMode((v) => !v)}
            aria-label={isEditMode ? 'Завершить редактирование' : 'Редактировать языки'}
            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 transition-colors touch-manipulation ${
              isEditMode
                ? 'bg-[#0E7490] dark:bg-[#14B8A6] border-[#0E7490] dark:border-[#14B8A6] text-white dark:text-[#0B1517]'
                : 'bg-white dark:bg-[#162629] border-[#D8ECEE] dark:border-[#243D42] text-[#4F6F75] dark:text-[#8FB3B8] hover:text-[#102A2E] dark:hover:text-[#E6F4F5]'
            }`}
          >
            {isEditMode ? <Check className="w-5 h-5" /> : <Pencil className="w-4 h-4" />}
          </button>
        </div>

        {data.languages.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] p-6 text-center space-y-3 shadow-sm">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#0E7490]/10 dark:bg-[#14B8A6]/15 text-[#0E7490] dark:text-[#14B8A6] flex items-center justify-center">
              <Globe className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <div className="font-bold text-base text-[#102A2E] dark:text-[#E6F4F5]">
                Пока нет ни одного языка
              </div>
              <p className="text-xs leading-relaxed text-[#4F6F75] dark:text-[#8FB3B8]">
                Создайте первую плитку языка (например, Английский или Немецкий), затем добавьте тематики и слова.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateLang}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] text-sm font-semibold hover:opacity-95 transition-opacity"
            >
              <Plus className="w-4 h-4" />
              <span>Добавить язык</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {data.languages.map((lang) => {
              const langTopics = data.topics.filter((t) => t.languageId === lang.id);
              const topicIdSet = new Set(langTopics.map((t) => t.id));
              const langWords = data.words.filter((w) => topicIdSet.has(w.topicId));

              return (
                <div
                  key={lang.id}
                  className="relative rounded-2xl bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] shadow-sm overflow-hidden transition-colors hover:border-[#0E7490]/60 dark:hover:border-[#14B8A6]/60"
                >
                  <button
                    type="button"
                    onClick={() => handleSelectLanguage(lang.id)}
                    className="w-full p-4 text-left flex flex-col gap-3 touch-manipulation"
                  >
                    <div className="w-10 h-10 rounded-xl bg-[#0E7490]/10 dark:bg-[#14B8A6]/15 text-[#0E7490] dark:text-[#14B8A6] flex items-center justify-center">
                      <Globe className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-base text-[#102A2E] dark:text-[#E6F4F5] truncate">
                        {lang.name}
                      </div>
                      <div className="mt-0.5 text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
                        Тем: {langTopics.length} · Слов: {langWords.length}
                      </div>
                    </div>
                  </button>

                  {isEditMode && (
                    <div className="absolute top-2 right-2 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditLang(lang)}
                        aria-label={`Переименовать ${lang.name}`}
                        className="w-7 h-7 rounded-lg bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42] text-[#4F6F75] dark:text-[#8FB3B8] flex items-center justify-center hover:text-[#0E7490] dark:hover:text-[#14B8A6]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ kind: 'language', item: lang })}
                        aria-label={`Удалить ${lang.name}`}
                        className="w-7 h-7 rounded-lg bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42] text-red-500 flex items-center justify-center hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {editBottomBar}

        {/* Модалка создания/редактирования языка */}
        {langModal && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-modal-backdrop flex items-center justify-center p-4">
            <div className="bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] rounded-2xl p-5 max-w-sm w-full shadow-2xl space-y-4 animate-modal-panel">
              <h3 className="text-base font-bold text-[#102A2E] dark:text-[#E6F4F5]">
                {langModal.mode === 'create' ? 'Новый язык' : 'Переименовать язык'}
              </h3>
              <input
                type="text"
                autoFocus
                value={langNameInput}
                onChange={(e) => setLangNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveLang();
                }}
                placeholder="Например: Английский"
                className="w-full rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42] px-3.5 py-2.5 text-base sm:text-sm text-[#102A2E] dark:text-[#E6F4F5] focus:outline-none focus:border-[#0E7490] dark:focus:border-[#14B8A6]"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setLangModal(null)}
                  className="py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#2C484E] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={handleSaveLang}
                  disabled={!langNameInput.trim()}
                  className="py-2.5 rounded-xl bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] text-sm font-semibold disabled:opacity-50"
                >
                  Сохранить
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Подтверждение удаления языка */}
        {deleteTarget && deleteTarget.kind === 'language' && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-modal-backdrop flex items-center justify-center p-4">
            <div className="bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] rounded-2xl p-5 max-w-sm w-full shadow-2xl space-y-4 animate-modal-panel">
              <h3 className="text-base font-bold text-[#102A2E] dark:text-[#E6F4F5] text-center">
                Удалить язык «{deleteTarget.item.name}»?
              </h3>
              <p className="text-xs text-[#4F6F75] dark:text-[#8FB3B8] text-center leading-relaxed">
                Будут удалены все его тематики и слова. Если удалили случайно, данные можно вернуть из автокопии в настройках.
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#2C484E] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  className="py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold"
                >
                  Удалить
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ================= ЭКРАН 2: ТЕМАТИКИ ВЫБРАННОГО ЯЗЫКА =================
  const totalWordsInLang = topicsForSelected.reduce(
    (sum, t) => sum + (wordsByTopic.get(t.id)?.length ?? 0),
    0
  );
  const enabledWordsInLang = topicsForSelected.reduce(
    (sum, t) => sum + (wordsByTopic.get(t.id)?.filter((w) => w.enabled).length ?? 0),
    0
  );

  return (
    <div className="space-y-3 select-none pb-8">
      {/* Шапка языка с кнопкой «Назад» и карандашиком */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={handleBackToLanguages}
            aria-label="К списку языков"
            className="w-9 h-9 rounded-xl bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] text-[#4F6F75] dark:text-[#8FB3B8] flex items-center justify-center shrink-0 hover:text-[#102A2E] dark:hover:text-[#E6F4F5] touch-manipulation"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-[#102A2E] dark:text-[#E6F4F5] truncate">
              {selectedLanguage.name}
            </h2>
            <p className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
              Выбрано {enabledWordsInLang} из {totalWordsInLang} сл.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsEditMode((v) => !v)}
          aria-label={isEditMode ? 'Завершить редактирование' : 'Редактировать тематики и слова'}
          className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 transition-colors touch-manipulation ${
            isEditMode
              ? 'bg-[#0E7490] dark:bg-[#14B8A6] border-[#0E7490] dark:border-[#14B8A6] text-white dark:text-[#0B1517]'
              : 'bg-white dark:bg-[#162629] border-[#D8ECEE] dark:border-[#243D42] text-[#4F6F75] dark:text-[#8FB3B8] hover:text-[#102A2E] dark:hover:text-[#E6F4F5]'
          }`}
        >
          {isEditMode ? <Check className="w-5 h-5" /> : <Pencil className="w-4 h-4" />}
        </button>
      </div>

      {/* Список тематик */}
      {topicsForSelected.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] p-6 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#0E7490]/10 dark:bg-[#14B8A6]/15 text-[#0E7490] dark:text-[#14B8A6] flex items-center justify-center">
            <Folder className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <div className="font-bold text-base text-[#102A2E] dark:text-[#E6F4F5]">
              Тематик пока нет
            </div>
            <p className="text-xs leading-relaxed text-[#4F6F75] dark:text-[#8FB3B8]">
              Создайте разделы (например: КИП, АСУ ТП, Механика, Электроника) и добавьте туда слова.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateTopic}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Добавить тематику</span>
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {topicsForSelected.map((topic) => {
            const words = wordsByTopic.get(topic.id) ?? [];
            const enabledCount = words.filter((w) => w.enabled).length;
            const allEnabled = words.length > 0 && enabledCount === words.length;
            const someEnabled = enabledCount > 0 && !allEnabled;
            const isOpen = Boolean(expandedTopics[topic.id]);

            return (
              <div
                key={topic.id}
                className="rounded-2xl bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] overflow-hidden shadow-sm"
              >
                <div className="px-3.5 py-3 flex items-center gap-3 hover:bg-[#F4F7F8]/60 dark:hover:bg-[#1B2E32]/60 transition-colors">
                  <CatalogCheckbox
                    checked={allEnabled}
                    indeterminate={someEnabled}
                    disabled={words.length === 0}
                    label={`Выбрать все слова в тематике ${topic.name}`}
                    onToggle={() => commitData(setTopicWordsEnabled(topic.id, !allEnabled))}
                  />

                  <button
                    type="button"
                    onClick={() =>
                      setExpandedTopics((prev) => ({ ...prev, [topic.id]: !prev[topic.id] }))
                    }
                    className="flex-1 flex items-center justify-between gap-2 min-w-0 text-left touch-manipulation"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-sm sm:text-base text-[#102A2E] dark:text-[#E6F4F5] truncate">
                        {topic.name}
                      </div>
                      <div className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
                        {words.length === 0
                          ? 'Пусто'
                          : `Выбрано ${enabledCount} из ${words.length}`}
                      </div>
                    </div>

                    <ChevronDown
                      className={`w-4 h-4 text-[#4F6F75] dark:text-[#8FB3B8] shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isOpen ? 'rotate-180' : 'rotate-0'
                      }`}
                    />
                  </button>

                  {isEditMode && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditTopic(topic)}
                        aria-label={`Переименовать тематику ${topic.name}`}
                        className="w-8 h-8 rounded-lg bg-[#F4F7F8] dark:bg-[#0E1A1C] text-[#4F6F75] dark:text-[#8FB3B8] flex items-center justify-center hover:text-[#0E7490] dark:hover:text-[#14B8A6]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ kind: 'topic', item: topic })}
                        aria-label={`Удалить тематику ${topic.name}`}
                        className="w-8 h-8 rounded-lg bg-[#F4F7F8] dark:bg-[#0E1A1C] text-red-500 flex items-center justify-center hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Список слов внутри тематики */}
                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="min-h-0 overflow-hidden">
                    {isOpen && (
                      <div className="border-t border-[#D8ECEE] dark:border-[#243D42] divide-y divide-[#D8ECEE]/60 dark:divide-[#243D42]/60 bg-[#F4F7F8]/40 dark:bg-[#0E1A1C]/35">
                        {words.length === 0 ? (
                          <div className="px-4 py-3 text-xs text-[#4F6F75] dark:text-[#8FB3B8] flex items-center justify-between gap-2">
                            <span>В этой тематике пока нет слов</span>
                            <button
                              type="button"
                              onClick={() => openAddWordsModal(topic.id)}
                              className="font-semibold text-[#0E7490] dark:text-[#14B8A6] hover:underline"
                            >
                              + Добавить
                            </button>
                          </div>
                        ) : (
                          words.map((word) => (
                            <div
                              key={word.id}
                              className="px-3.5 py-2.5 flex items-center gap-3 text-sm"
                            >
                              <CatalogCheckbox
                                checked={word.enabled}
                                label={`Включить слово ${word.word}`}
                                onToggle={() => commitData(toggleWordEnabled(word.id))}
                              />

                              <div className="flex-1 min-w-0">
                                <div className="font-medium text-[#102A2E] dark:text-[#E6F4F5] leading-snug flex items-center gap-1.5">
                                  <span className="truncate">{word.word}</span>
                                  {word.imageId && (
                                    <ImageIcon className="w-3.5 h-3.5 shrink-0 text-[#0E7490] dark:text-[#14B8A6]" />
                                  )}
                                </div>
                                <div className="text-xs text-[#4F6F75] dark:text-[#8FB3B8] leading-snug">
                                  {word.translation}
                                </div>
                                {word.example && (
                                  <div className="text-[11px] italic text-[#4F6F75]/80 dark:text-[#8FB3B8]/75 mt-0.5 line-clamp-1">
                                    {word.example}
                                  </div>
                                )}
                              </div>

                              {isEditMode && (
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => openEditWord(word)}
                                    aria-label={`Редактировать слово ${word.word}`}
                                    className="w-7 h-7 rounded-lg bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] text-[#4F6F75] dark:text-[#8FB3B8] flex items-center justify-center hover:text-[#0E7490] dark:hover:text-[#14B8A6]"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => commitData(deleteWord(word.id))}
                                    aria-label={`Удалить слово ${word.word}`}
                                    className="w-7 h-7 rounded-lg bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] text-red-500 flex items-center justify-center hover:bg-red-500/10"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editBottomBar}

      {/* Модалка тематики */}
      {topicModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-modal-backdrop flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] rounded-2xl p-5 max-w-sm w-full shadow-2xl space-y-4 animate-modal-panel">
            <h3 className="text-base font-bold text-[#102A2E] dark:text-[#E6F4F5]">
              {topicModal.mode === 'create' ? 'Новая тематика' : 'Переименовать тематику'}
            </h3>
            <input
              type="text"
              autoFocus
              value={topicNameInput}
              onChange={(e) => setTopicNameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveTopic();
              }}
              placeholder="Например: КИП, АСУ ТП, Механика"
              className="w-full rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42] px-3.5 py-2.5 text-base sm:text-sm text-[#102A2E] dark:text-[#E6F4F5] focus:outline-none focus:border-[#0E7490] dark:focus:border-[#14B8A6]"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setTopicModal(null)}
                className="py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#2C484E] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleSaveTopic}
                disabled={!topicNameInput.trim()}
                className="py-2.5 rounded-xl bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] text-sm font-semibold disabled:opacity-50"
              >
                Сохранить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Модалка добавления слов (3 вкладки: Вручную / Буфер / Excel) */}
      {addWordsOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-modal-backdrop flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] rounded-2xl p-4 sm:p-5 max-w-md w-full max-h-[88vh] overflow-y-auto shadow-2xl space-y-3.5 animate-modal-panel">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[#102A2E] dark:text-[#E6F4F5]">
                Добавить слова
              </h3>
              <button
                type="button"
                onClick={() => setAddWordsOpen(false)}
                aria-label="Закрыть"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#4F6F75] dark:text-[#8FB3B8] hover:bg-[#F4F7F8] dark:hover:bg-[#1B2E32]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Выбор тематики */}
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#4F6F75] dark:text-[#8FB3B8]">
                Тематика
              </label>
              <select
                value={targetTopicId}
                onChange={(e) => setTargetTopicId(e.target.value)}
                className="w-full rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42] px-3 py-2 text-base sm:text-sm text-[#102A2E] dark:text-[#E6F4F5] focus:outline-none focus:border-[#0E7490] dark:focus:border-[#14B8A6]"
              >
                {topicsForSelected.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Переключатель способа добавления */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42]">
              <button
                type="button"
                onClick={() => {
                  setAddWordsTab('manual');
                  setImportError(null);
                }}
                className={`py-1.5 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-colors ${
                  addWordsTab === 'manual'
                    ? 'bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517]'
                    : 'text-[#4F6F75] dark:text-[#8FB3B8]'
                }`}
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Вручную</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddWordsTab('clipboard');
                  setImportError(null);
                }}
                className={`py-1.5 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-colors ${
                  addWordsTab === 'clipboard'
                    ? 'bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517]'
                    : 'text-[#4F6F75] dark:text-[#8FB3B8]'
                }`}
              >
                <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
                <span>Буфер</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddWordsTab('excel');
                  setImportError(null);
                }}
                className={`py-1.5 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-colors ${
                  addWordsTab === 'excel'
                    ? 'bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517]'
                    : 'text-[#4F6F75] dark:text-[#8FB3B8]'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                <span>Excel</span>
              </button>
            </div>

            {importNotice && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                {importNotice}
              </div>
            )}

            {importError && (
              <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-600 dark:text-red-400">
                {importError}
              </div>
            )}

            {/* Вкладка 1: Вручную */}
            {addWordsTab === 'manual' && (
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={manualForm.word}
                  onChange={(e) => setManualForm((f) => ({ ...f, word: e.target.value }))}
                  placeholder="Слово или выражение (напр. pressure sensor)"
                  className="w-full rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42] px-3 py-2 text-base sm:text-sm text-[#102A2E] dark:text-[#E6F4F5] focus:outline-none focus:border-[#0E7490] dark:focus:border-[#14B8A6]"
                />
                <input
                  type="text"
                  value={manualForm.translation}
                  onChange={(e) => setManualForm((f) => ({ ...f, translation: e.target.value }))}
                  placeholder="Перевод (напр. датчик давления)"
                  className="w-full rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42] px-3 py-2 text-base sm:text-sm text-[#102A2E] dark:text-[#E6F4F5] focus:outline-none focus:border-[#0E7490] dark:focus:border-[#14B8A6]"
                />
                <textarea
                  rows={2}
                  value={manualForm.example}
                  onChange={(e) => setManualForm((f) => ({ ...f, example: e.target.value }))}
                  placeholder="Пример использования (необязательно)"
                  className="w-full rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42] px-3 py-2 text-base sm:text-sm text-[#102A2E] dark:text-[#E6F4F5] focus:outline-none focus:border-[#0E7490] dark:focus:border-[#14B8A6] resize-none"
                />
                {manualImagePreview ? (
                  <div className="flex items-center gap-3 p-2 rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42]">
                    <img
                      src={manualImagePreview}
                      alt=""
                      className="w-14 h-14 rounded-lg object-cover shrink-0"
                    />
                    <div className="flex-1 min-w-0 text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
                      Ассоциативная картинка прикреплена
                    </div>
                    <button
                      type="button"
                      onClick={() => setManualImagePreview(null)}
                      aria-label="Удалить картинку"
                      className="w-8 h-8 rounded-lg text-red-500 flex items-center justify-center hover:bg-red-500/10 shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="w-full py-2 px-3 rounded-xl border border-dashed border-[#89B0B7] dark:border-[#3A5D64] bg-[#F4F7F8]/60 dark:bg-[#0E1A1C]/60 flex items-center justify-center gap-2 text-xs font-semibold text-[#4F6F75] dark:text-[#8FB3B8] hover:text-[#0E7490] dark:hover:text-[#14B8A6] cursor-pointer transition-colors">
                    <ImageIcon className="w-4 h-4 shrink-0" />
                    <span>Прикрепить картинку (необязательно)</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handlePickImageFile(e, 'manual')}
                      className="hidden"
                    />
                  </label>
                )}
                <button
                  type="button"
                  onClick={() => void handleAddManualWord()}
                  disabled={!manualForm.word.trim() || !manualForm.translation.trim()}
                  className="w-full py-2.5 rounded-xl bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] text-sm font-semibold disabled:opacity-50"
                >
                  Добавить слово
                </button>
              </div>
            )}

            {/* Вкладка 2: Из буфера */}
            {addWordsTab === 'clipboard' && (
              <div className="space-y-2.5">
                <div className="rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42] p-2.5 text-[11px] leading-relaxed text-[#4F6F75] dark:text-[#8FB3B8]">
                  Скопируйте 2–3 столбца прямо из Excel или введите по строке:
                  <div className="mt-1 font-mono text-[#102A2E] dark:text-[#E6F4F5]">
                    valve ; клапан ; Close the valve
                  </div>
                </div>
                <textarea
                  rows={5}
                  value={clipboardText}
                  onChange={(e) => setClipboardText(e.target.value)}
                  placeholder="Вставьте скопированный список сюда..."
                  className="w-full rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42] px-3 py-2 text-base sm:text-xs font-mono text-[#102A2E] dark:text-[#E6F4F5] focus:outline-none focus:border-[#0E7490] dark:focus:border-[#14B8A6]"
                />
                <div className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
                  Распознано строк:{' '}
                  <strong className="text-[#102A2E] dark:text-[#E6F4F5]">
                    {clipboardPreview.length}
                  </strong>
                </div>
                <button
                  type="button"
                  onClick={handleImportClipboard}
                  disabled={clipboardPreview.length === 0}
                  className="w-full py-2.5 rounded-xl bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] text-sm font-semibold disabled:opacity-50"
                >
                  Добавить ({clipboardPreview.length})
                </button>
              </div>
            )}

            {/* Вкладка 3: Из Excel */}
            {addWordsTab === 'excel' && (
              <div className="space-y-3">
                <div className="rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42] p-3 text-xs leading-relaxed text-[#4F6F75] dark:text-[#8FB3B8] space-y-2">
                  <div>
                    Формат таблицы: 3 столбца —{' '}
                    <strong className="text-[#102A2E] dark:text-[#E6F4F5]">
                      Слово | Перевод | Пример
                    </strong>{' '}
                    (третий необязателен).
                  </div>
                  <button
                    type="button"
                    onClick={() => void downloadExcelTemplate()}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7490] dark:text-[#14B8A6] hover:underline"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>Скачать шаблон .xlsx с примерами</span>
                  </button>
                </div>

                <label className="w-full py-3 px-4 rounded-xl border border-dashed border-[#89B0B7] dark:border-[#3A5D64] bg-[#F4F7F8]/60 dark:bg-[#0E1A1C]/60 flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:border-[#0E7490] dark:hover:border-[#14B8A6] transition-colors">
                  <Upload className="w-5 h-5 text-[#0E7490] dark:text-[#14B8A6]" />
                  <span className="text-xs font-semibold text-[#102A2E] dark:text-[#E6F4F5] text-center break-all">
                    {excelFileName || 'Выбрать файл .xlsx / .xls / .csv'}
                  </span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                    onChange={(e) => void handleExcelFileChange(e)}
                    className="hidden"
                  />
                </label>

                {excelRows.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
                      Готово к импорту слов:{' '}
                      <strong className="text-[#102A2E] dark:text-[#E6F4F5]">
                        {excelRows.length}
                      </strong>
                    </div>
                    <div className="max-h-48 overflow-y-auto rounded-xl border border-[#D8ECEE] dark:border-[#243D42] divide-y divide-[#D8ECEE]/60 dark:divide-[#243D42]/60 text-xs">
                      <div className="sticky top-0 z-10 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.15fr)] gap-2 px-2.5 py-1.5 bg-[#EDF6F7] dark:bg-[#0E1A1C] text-[11px] font-semibold text-[#4F6F75] dark:text-[#8FB3B8]">
                        <span className="truncate">Слово</span>
                        <span className="truncate">Перевод</span>
                        <span className="truncate">Пример</span>
                      </div>
                      {excelRows.slice(0, 50).map((r, i) => (
                        <div
                          key={i}
                          className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.15fr)] gap-2 px-2.5 py-1.5 items-start"
                        >
                          <span className="font-medium text-[#102A2E] dark:text-[#E6F4F5] break-words">
                            {r.word}
                          </span>
                          <span className="text-[#4F6F75] dark:text-[#8FB3B8] break-words">
                            {r.translation}
                          </span>
                          <span className="text-[#4F6F75]/85 dark:text-[#8FB3B8]/80 italic break-words">
                            {r.example || '—'}
                          </span>
                        </div>
                      ))}
                      {excelRows.length > 50 && (
                        <div className="px-2.5 py-1.5 text-center text-[11px] text-[#4F6F75] dark:text-[#8FB3B8]">
                          Показаны первые 50 из {excelRows.length} строк
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleImportExcel}
                      className="w-full py-2.5 rounded-xl bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] text-sm font-semibold"
                    >
                      Импортировать ({excelRows.length})
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Модалка редактирования слова */}
      {editingWord && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-modal-backdrop flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] rounded-2xl p-5 max-w-sm w-full shadow-2xl space-y-3 animate-modal-panel">
            <h3 className="text-base font-bold text-[#102A2E] dark:text-[#E6F4F5]">
              Редактировать слово
            </h3>
            <input
              type="text"
              value={editWordForm.word}
              onChange={(e) => setEditWordForm((f) => ({ ...f, word: e.target.value }))}
              placeholder="Слово"
              className="w-full rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42] px-3 py-2 text-base sm:text-sm text-[#102A2E] dark:text-[#E6F4F5]"
            />
            <input
              type="text"
              value={editWordForm.translation}
              onChange={(e) => setEditWordForm((f) => ({ ...f, translation: e.target.value }))}
              placeholder="Перевод"
              className="w-full rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42] px-3 py-2 text-base sm:text-sm text-[#102A2E] dark:text-[#E6F4F5]"
            />
            <textarea
              rows={2}
              value={editWordForm.example}
              onChange={(e) => setEditWordForm((f) => ({ ...f, example: e.target.value }))}
              placeholder="Пример использования"
              className="w-full rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42] px-3 py-2 text-base sm:text-sm text-[#102A2E] dark:text-[#E6F4F5] resize-none"
            />
            {editImagePreview ? (
              <div className="flex items-center gap-3 p-2 rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42]">
                <img
                  src={editImagePreview}
                  alt=""
                  className="w-14 h-14 rounded-lg object-cover shrink-0"
                />
                <label className="flex-1 text-xs font-semibold text-[#0E7490] dark:text-[#14B8A6] cursor-pointer hover:underline">
                  Заменить картинку
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handlePickImageFile(e, 'edit')}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setEditImagePreview(null);
                    setEditImageChanged(true);
                  }}
                  aria-label="Удалить картинку"
                  className="w-8 h-8 rounded-lg text-red-500 flex items-center justify-center hover:bg-red-500/10 shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <label className="w-full py-2 px-3 rounded-xl border border-dashed border-[#89B0B7] dark:border-[#3A5D64] bg-[#F4F7F8]/60 dark:bg-[#0E1A1C]/60 flex items-center justify-center gap-2 text-xs font-semibold text-[#4F6F75] dark:text-[#8FB3B8] hover:text-[#0E7490] dark:hover:text-[#14B8A6] cursor-pointer transition-colors">
                <ImageIcon className="w-4 h-4 shrink-0" />
                <span>Прикрепить картинку</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handlePickImageFile(e, 'edit')}
                  className="hidden"
                />
              </label>
            )}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setEditingWord(null)}
                className="py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#2C484E] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={() => void handleSaveEditedWord()}
                disabled={!editWordForm.word.trim() || !editWordForm.translation.trim()}
                className="py-2.5 rounded-xl bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] text-sm font-semibold disabled:opacity-50"
              >
                Сохранить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Подтверждение удаления тематики */}
      {deleteTarget && deleteTarget.kind === 'topic' && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-modal-backdrop flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] rounded-2xl p-5 max-w-sm w-full shadow-2xl space-y-4 animate-modal-panel">
            <h3 className="text-base font-bold text-[#102A2E] dark:text-[#E6F4F5] text-center">
              Удалить тематику «{deleteTarget.item.name}»?
            </h3>
            <p className="text-xs text-[#4F6F75] dark:text-[#8FB3B8] text-center leading-relaxed">
              Все слова внутри неё будут удалены. При случайном удалении их можно вернуть из автокопии в настройках.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#2C484E] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold"
              >
                Удалить
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
