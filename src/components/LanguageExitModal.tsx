interface LanguageExitModalProps {
  onSaveAndExit: () => void;
  onDiscardAndExit: () => void;
  onCancel: () => void;
}

export function LanguageExitModal({
  onSaveAndExit,
  onDiscardAndExit,
  onCancel,
}: LanguageExitModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-modal-backdrop flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] rounded-2xl p-6 max-w-sm w-full shadow-2xl space-y-4 animate-modal-panel">
        <h3 className="text-lg font-bold text-[#102A2E] dark:text-[#E6F4F5] text-center">
          Выйти из тренировки?
        </h3>
        <p className="text-sm text-[#4F6F75] dark:text-[#8FB3B8] text-center">
          Можно сохранить прогресс и продолжить позже с того же места, либо сбросить текущую колоду.
        </p>
        <div className="flex flex-col gap-2.5 pt-1">
          <button
            type="button"
            onClick={onSaveAndExit}
            className="w-full py-2.5 px-4 rounded-xl bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] font-semibold text-sm transition-opacity hover:opacity-95"
          >
            Сохранить и выйти
          </button>
          <button
            type="button"
            onClick={onDiscardAndExit}
            className="w-full py-2.5 px-4 rounded-xl border border-red-500/35 text-red-600 dark:text-red-400 hover:bg-red-500/10 font-medium text-sm transition-colors"
          >
            Сбросить и выйти
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="w-full py-2.5 px-4 rounded-xl border border-[#D8ECEE] dark:border-[#2C484E] text-[#4F6F75] dark:text-[#8FB3B8] font-medium text-sm transition-colors hover:bg-[#EDF6F7] dark:hover:bg-[#1B2E32]"
          >
            Отмена
          </button>
        </div>
      </div>
    </div>
  );
}
