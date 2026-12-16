import React, { useState } from 'react';
import { Plus, RotateCcw, Settings2, Trash2, X } from 'lucide-react';
import type { StatusDefinition } from '../types';
import { DEFAULT_STATUSES } from '../constants';

interface StatusManagerModalProps {
  open: boolean;
  statuses: StatusDefinition[];
  onClose: () => void;
  onUpdateStatus: (id: string, patch: Partial<StatusDefinition>) => void;
  onAddStatus: (name: string, color: string) => void;
  onDeleteStatus: (id: string) => void;
  onResetDefaults: () => void;
}

const PRESET_COLORS = [
  '#9E9E9E',
  '#D97706',
  '#2563EB',
  '#EAB308',
  '#16A34A',
  '#DC2626',
  '#9333EA',
  '#0891B2',
  '#EC4899',
  '#4F46E5',
];

export const StatusManagerModal: React.FC<StatusManagerModalProps> = ({
  open,
  statuses,
  onClose,
  onUpdateStatus,
  onAddStatus,
  onDeleteStatus,
  onResetDefaults,
}) => {
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('#9333EA');

  if (!open) return null;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onAddStatus(trimmed, newColor);
    setNewName('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Settings2 className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              إدارة حالات التنفيذ والألوان
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-5 space-y-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            يمكنك تعديل اسم أو لون أي حالة تنفيذية وسيتم تحديث ألوان الخطوط على اللوحة فورًا،
            كما يمكنك إضافة حالات مخصصة جديدة أو حذف الحالات الإضافية.
          </p>

          <div className="space-y-2">
            {statuses.map((st) => (
              <div
                key={st.id}
                className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-2.5"
              >
                <input
                  type="color"
                  value={st.color}
                  onChange={(e) => onUpdateStatus(st.id, { color: e.target.value })}
                  className="h-9 w-11 cursor-pointer rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent p-0.5 shrink-0"
                  title="اختيار اللون"
                />
                <input
                  type="text"
                  value={st.name}
                  onChange={(e) => onUpdateStatus(st.id, { name: e.target.value })}
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
                <span className="hidden sm:inline font-mono text-xs text-slate-500 w-16 text-center">
                  {st.color.toUpperCase()}
                </span>
                {st.isDefaultUnstarted ? (
                  <span className="rounded-md bg-slate-200 dark:bg-slate-700 px-2 py-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                    افتراضي
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onDeleteStatus(st.id)}
                    title="حذف الحالة (ستُعاد خطوطها للحالة الافتراضية)"
                    className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50 shrink-0"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <form
            onSubmit={handleAdd}
            className="rounded-xl border border-dashed border-blue-300 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20 p-3.5 space-y-3"
          >
            <h3 className="text-xs font-bold text-blue-800 dark:text-blue-300">
              إضافة حالة تنفيذ جديدة
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="color"
                value={newColor}
                onChange={(e) => setNewColor(e.target.value)}
                className="h-9 w-11 cursor-pointer rounded-lg border border-slate-300 dark:border-slate-700 bg-white p-0.5"
              />
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="مثال: توريد، تعليق / عوائق، تسليم ابتدائي..."
                className="flex-1 min-w-[180px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700 transition"
              >
                <Plus className="h-4 w-4" />
                إضافة
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500 ml-1">ألوان مقترحة:</span>
              {PRESET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewColor(c)}
                  className={`h-5 w-5 rounded-full border-2 transition ${
                    newColor.toLowerCase() === c.toLowerCase()
                      ? 'border-slate-900 dark:border-white scale-110'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </form>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 px-5 py-3">
          <button
            type="button"
            onClick={() => {
              onResetDefaults();
              void DEFAULT_STATUSES;
            }}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            استعادة الحالات الافتراضية
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 dark:bg-slate-100 px-5 py-2 text-xs font-bold text-white dark:text-slate-900 hover:opacity-90"
          >
            تم
          </button>
        </div>
      </div>
    </div>
  );
};
