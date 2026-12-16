import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { DxfLayer, PipeElement, StatusDefinition } from '../types';

interface PipeListPanelProps {
  elements: PipeElement[];
  layers: Record<string, DxfLayer>;
  statuses: StatusDefinition[];
  selectedIds: Set<string>;
  unitScaleToMeters: number;
  unitShortLabel: string;
  onSelectElement: (id: string, additive: boolean) => void;
}

export const PipeListPanel: React.FC<PipeListPanelProps> = ({
  elements,
  layers,
  statuses,
  selectedIds,
  unitScaleToMeters,
  unitShortLabel,
  onSelectElement,
}) => {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const statusMap = useMemo(
    () => new Map(statuses.map((s) => [s.id, s])),
    [statuses]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return elements.filter((el) => {
      if (layers[el.layer]?.isReference) return false;
      if (statusFilter !== 'all' && el.statusId !== statusFilter) return false;
      if (!q) return true;
      return (
        el.code.toLowerCase().includes(q) ||
        el.id.toLowerCase().includes(q) ||
        el.layer.toLowerCase().includes(q) ||
        el.diameter.toLowerCase().includes(q) ||
        el.notes.toLowerCase().includes(q)
      );
    });
  }, [elements, layers, statusFilter, query]);

  return (
    <div className="flex flex-col gap-2.5 h-full">
      <div className="relative">
        <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="بحث بالكود، الطبقة، القطر، الملاحظات..."
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pr-8 pl-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
        />
      </div>

      <select
        value={statusFilter}
        onChange={(e) => setStatusFilter(e.target.value)}
        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
      >
        <option value="all">جميع الحالات ({elements.filter((e) => !layers[e.layer]?.isReference).length})</option>
        {statuses.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>

      <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5 max-h-[54vh]">
        {filtered.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">
            لا توجد خطوط مطابقة للبحث.
          </div>
        ) : (
          filtered.map((el) => {
            const st = statusMap.get(el.statusId);
            const isSel = selectedIds.has(el.id);
            return (
              <button
                key={el.id}
                type="button"
                onClick={(e) => onSelectElement(el.id, e.shiftKey || e.ctrlKey || e.metaKey)}
                className={`w-full text-right rounded-xl border px-2.5 py-2 text-xs transition ${
                  isSel
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: st?.color ?? '#9E9E9E' }}
                    />
                    <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                      {el.code || el.id}
                    </span>
                    {el.diameter && (
                      <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-600 dark:text-slate-300">
                        {el.diameter}
                      </span>
                    )}
                  </div>
                  <span className="font-bold text-slate-700 dark:text-slate-200 shrink-0">
                    {(el.lengthRaw * unitScaleToMeters).toFixed(2)} {unitShortLabel}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                  <span>{st?.name ?? 'غير محدد'}</span>
                  <span>
                    {el.layer} • {el.type}
                  </span>
                </div>
                {el.notes && (
                  <div className="mt-1 truncate text-[10px] text-slate-500 dark:text-slate-400">
                    {el.notes}
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
