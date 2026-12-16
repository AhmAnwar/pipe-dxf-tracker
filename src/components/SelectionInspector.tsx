import React, { useState } from 'react';
import { Check, Edit3, Hash } from 'lucide-react';
import type { PipeElement, StatusDefinition } from '../types';

interface SelectionInspectorProps {
  selectedElements: PipeElement[];
  statuses: StatusDefinition[];
  unitScaleToMeters: number;
  unitShortLabel: string;
  onAssignStatus: (statusId: string) => void;
  onUpdateSingleMeta: (
    id: string,
    patch: Partial<Pick<PipeElement, 'code' | 'diameter' | 'notes'>>
  ) => void;
  onBatchUpdateMeta: (patch: { diameter?: string; notes?: string; codePrefix?: string }) => void;
}

export const SelectionInspector: React.FC<SelectionInspectorProps> = ({
  selectedElements,
  statuses,
  unitScaleToMeters,
  unitShortLabel,
  onAssignStatus,
  onUpdateSingleMeta,
  onBatchUpdateMeta,
}) => {
  const [batchDiameter, setBatchDiameter] = useState('');
  const [batchNotes, setBatchNotes] = useState('');
  const [batchPrefix, setBatchPrefix] = useState('');

  if (selectedElements.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 p-3.5 text-center text-xs text-slate-500 dark:text-slate-400">
        Click any pipe line on the canvas or drag a selection box to update its execution status,
        diameter, and field notes.
      </div>
    );
  }

  const totalSelectedLen = selectedElements.reduce(
    (sum, el) => sum + el.lengthRaw * unitScaleToMeters,
    0
  );
  const single = selectedElements.length === 1 ? selectedElements[0] : null;
  const activeStatusSet = new Set(selectedElements.map((e) => e.statusId));

  return (
    <div className="space-y-3 rounded-xl border border-blue-200 dark:border-blue-900/70 bg-blue-50/40 dark:bg-blue-950/20 p-3">
      <div className="flex items-center justify-between">
        <div className="text-xs font-bold text-blue-900 dark:text-blue-200">
          {single
            ? `Selected Line: ${single.code || single.id}`
            : `${selectedElements.length.toLocaleString('en-US')} Lines Selected`}
        </div>
        <div className="rounded-lg bg-white dark:bg-slate-900 px-2 py-0.5 text-xs font-bold text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700">
          {totalSelectedLen.toFixed(2)} {unitShortLabel}
        </div>
      </div>

      {single && (
        <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
          <span>Type: {single.type}</span>
          <span>Layer: {single.layer}</span>
        </div>
      )}

      {/* Status selector buttons */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          Assign Execution Status:
        </div>
        <div className="grid grid-cols-1 gap-1.5">
          {statuses.map((st) => {
            const isCurrent = activeStatusSet.size === 1 && activeStatusSet.has(st.id);
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => onAssignStatus(st.id)}
                className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  isCurrent
                    ? 'border-slate-900 dark:border-white bg-white dark:bg-slate-900 shadow-sm'
                    : 'border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 hover:border-blue-400'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <span
                    className="h-3 w-3 rounded-full shrink-0"
                    style={{ backgroundColor: st.color }}
                  />
                  <span className="truncate text-slate-800 dark:text-slate-100">{st.name}</span>
                </span>
                {isCurrent && (
                  <Check className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Metadata Editor */}
      {single ? (
        <div className="space-y-2 pt-1 border-t border-blue-200/70 dark:border-blue-900/50">
          <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            <Edit3 className="h-3.5 w-3.5" />
            Line Properties
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">Line Code</label>
              <input
                type="text"
                value={single.code}
                onChange={(e) => onUpdateSingleMeta(single.id, { code: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">
                Diameter (e.g. DN300)
              </label>
              <input
                type="text"
                value={single.diameter}
                onChange={(e) => onUpdateSingleMeta(single.id, { diameter: e.target.value })}
                placeholder="DN200 / 160mm"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
          <div>
            <label className="block text-[10px] text-slate-500 mb-0.5">Field Notes</label>
            <textarea
              rows={2}
              value={single.notes}
              onChange={(e) => onUpdateSingleMeta(single.id, { notes: e.target.value })}
              placeholder="Site remarks, obstructions, test date..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-900 dark:text-slate-100 resize-none"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-2 pt-1 border-t border-blue-200/70 dark:border-blue-900/50">
          <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            <Hash className="h-3.5 w-3.5" />
            Batch Edit Selected Lines
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={batchDiameter}
              onChange={(e) => setBatchDiameter(e.target.value)}
              placeholder="Set diameter (DN200)"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
            />
            <input
              type="text"
              value={batchPrefix}
              onChange={(e) => setBatchPrefix(e.target.value)}
              placeholder="Auto-number prefix (M-)"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
            />
          </div>
          <input
            type="text"
            value={batchNotes}
            onChange={(e) => setBatchNotes(e.target.value)}
            placeholder="Shared notes for selected lines..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
          />
          <button
            type="button"
            onClick={() => {
              onBatchUpdateMeta({
                diameter: batchDiameter.trim() || undefined,
                notes: batchNotes.trim() || undefined,
                codePrefix: batchPrefix.trim() || undefined,
              });
              setBatchDiameter('');
              setBatchNotes('');
              setBatchPrefix('');
            }}
            className="w-full rounded-lg bg-blue-600 py-1.5 text-xs font-bold text-white hover:bg-blue-700 transition"
          >
            Apply to {selectedElements.length.toLocaleString('en-US')} Lines
          </button>
        </div>
      )}
    </div>
  );
};
