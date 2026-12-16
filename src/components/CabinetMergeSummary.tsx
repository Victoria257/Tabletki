import React from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  GitMerge,
  Share2,
} from 'lucide-react';
import { CabinetSmartMergePlan } from '../utils/cabinetSync';

interface CabinetMergePreviewProps {
  plan: CabinetSmartMergePlan;
  onSmartMerge: () => void;
  onReplaceAll: () => void;
  onCancel: () => void;
}

export const CabinetMergePreview: React.FC<CabinetMergePreviewProps> = ({
  plan,
  onSmartMerge,
  onReplaceAll,
  onCancel,
}) => {
  const maxVisible = 6;
  const visibleIncoming = plan.incomingChanges.slice(0, maxVisible);
  const extraIncoming = plan.incomingChanges.length - visibleIncoming.length;
  const visibleLocal = plan.localOnlyChanges.slice(0, maxVisible);
  const extraLocal = plan.localOnlyChanges.length - visibleLocal.length;

  return (
    <div className="rounded-2xl bg-[#F6FAF9] border border-[#0D7A72]/25 p-4 space-y-3.5 text-xs">
      <div className="flex items-start gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
          <GitMerge className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-slate-900 text-sm">
            Розумне оновлення аптечки
          </p>
          <p className="text-slate-600 mt-0.5 leading-relaxed">
            У файлі препаратів: <strong>{plan.totalIncomingCount}</strong>. Витрати обох телефонів врахуються автоматично без дублів.
          </p>
        </div>
      </div>

      {/* Incoming changes summary */}
      <div className="rounded-xl bg-white border border-slate-200/80 p-3 space-y-1.5">
        <p className="font-bold text-slate-800">
          Що зміниться на цьому телефоні ({plan.incomingChanges.length}):
        </p>
        {plan.hasIncomingChanges ? (
          <ul className="space-y-1 text-slate-700 leading-snug">
            {visibleIncoming.map((ch, idx) => (
              <li key={`${ch.itemId}-${ch.kind}-${idx}`} className="flex items-start gap-1.5">
                <span className="text-[#0D7A72] font-bold shrink-0">•</span>
                <span className="break-words">{ch.summary}</span>
              </li>
            ))}
            {extraIncoming > 0 && (
              <li className="text-slate-500 font-medium pl-3">
                ...і ще {extraIncoming} змін(и)
              </li>
            )}
          </ul>
        ) : (
          <p className="text-emerald-700 font-medium">
            Усі препарати з файлу вже актуальні на цьому телефоні.
          </p>
        )}
      </div>

      {/* Local-only changes notice */}
      {plan.hasLocalOnlyChanges && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-1.5">
          <p className="font-bold text-amber-900 flex items-center gap-1.5">
            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0 text-amber-700" />
            <span>
              Знайдено ваші зміни на цьому телефоні ({plan.localOnlyChanges.length}):
            </span>
          </p>
          <ul className="space-y-1 text-amber-900/90 leading-snug">
            {visibleLocal.map((ch, idx) => (
              <li key={`${ch.itemId}-loc-${ch.kind}-${idx}`} className="flex items-start gap-1.5">
                <span className="font-bold shrink-0">•</span>
                <span className="break-words">{ch.summary}</span>
              </li>
            ))}
            {extraLocal > 0 && (
              <li className="text-amber-800 font-medium pl-3">
                ...і ще {extraLocal} змін(и)
              </li>
            )}
          </ul>
          <p className="text-[11px] text-amber-800 pt-0.5 leading-relaxed">
            Після об&apos;єднання запропонуємо надіслати оновлену аптечку назад на перший телефон, щоб там теж збереглись ці зміни.
          </p>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={onSmartMerge}
          className="min-h-[44px] flex-1 px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition inline-flex items-center justify-center gap-1.5"
        >
          <GitMerge className="w-3.5 h-3.5" />
          <span>Об&apos;єднати розумно</span>
        </button>
        <button
          type="button"
          onClick={onReplaceAll}
          className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-amber-300 text-amber-800 text-xs font-semibold hover:bg-amber-50 transition"
        >
          Замінити повністю
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
        >
          Скасувати
        </button>
      </div>
    </div>
  );
};

interface CabinetSendBackOfferProps {
  localOnlyChanges: CabinetSmartMergePlan['localOnlyChanges'];
  onSendBack: () => void;
  onDismiss: () => void;
}

export const CabinetSendBackOffer: React.FC<CabinetSendBackOfferProps> = ({
  localOnlyChanges,
  onSendBack,
  onDismiss,
}) => {
  const visible = localOnlyChanges.slice(0, 5);
  const extra = localOnlyChanges.length - visible.length;

  return (
    <div className="rounded-2xl bg-[#E6F4F2] border border-[#0D7A72]/35 p-4 space-y-3 text-xs">
      <div className="flex items-start gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-[#0D7A72] text-white flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-slate-900 text-sm">
            Надіслати зміни на перший телефон?
          </p>
          <p className="text-slate-700 mt-0.5 leading-relaxed">
            Аптечку успішно об&apos;єднано! На цьому телефоні були ваші зміни, яких немає у відправника — перешліть оновлений файл назад, щоб на обох телефонах були однакові залишки:
          </p>
        </div>
      </div>

      <ul className="rounded-xl bg-white/90 border border-[#0D7A72]/15 p-3 space-y-1 text-slate-700 leading-snug">
        {visible.map((ch, idx) => (
          <li key={`${ch.itemId}-sb-${idx}`} className="flex items-start gap-1.5">
            <span className="text-[#0D7A72] font-bold shrink-0">•</span>
            <span className="break-words">{ch.summary}</span>
          </li>
        ))}
        {extra > 0 && (
          <li className="text-slate-500 font-medium pl-3">
            ...і ще {extra} змін(и)
          </li>
        )}
      </ul>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <button
          type="button"
          onClick={onSendBack}
          className="min-h-[44px] flex-1 px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition inline-flex items-center justify-center gap-1.5"
        >
          <Share2 className="w-4 h-4" />
          <span>Надіслати оновлену аптечку назад</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
        >
          Пізніше
        </button>
      </div>
    </div>
  );
};
