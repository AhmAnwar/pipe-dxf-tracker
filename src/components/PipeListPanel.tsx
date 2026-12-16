import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import type { DxfLayer, PipeElement, PipeEntityType, StatusDefinition } from '../types';

interface PipeListPanelProps {
  elements: PipeElement[];
  layers: Record<string, DxfLayer>;
  statuses: StatusDefinition[];
  selectedIds: Set<string>;
  unitScaleToMeters: number;
  unitShortLabel: string;
  onSelectElement: (id: string, additive: boolean) => void;
}

const PAGE_SIZE = 100;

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
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [page, setPage] = useState(0);

  const statusMap = useMemo(
    () => new Map(statuses.map((s) => [s.id, s])),
    [statuses]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return elements.filter((el) => {
      if (layers[el.layer]?.isReference) return false;
      if (statusFilter !== 'all' && el.statusId !== statusFilter) return false;
      if (typeFilter !== 'all' && el.type !== (typeFilter as PipeEntityType)) return false;
      if (!q) return true;
      return (
        el.code.toLowerCase().includes(q) ||
        el.id.toLowerCase().includes(q) ||
        el.layer.toLowerCase().includes(q) ||
        el.diameter.toLowerCase().includes(q) ||
        el.notes.toLowerCase().includes(q)
      );
    });
  }, [elements, layers, statusFilter, typeFilter, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = useMemo(
    () => filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE),
    [filtered, safePage]
  );

  return (
    <div className="flex flex-col gap-2.5 h-full">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
          placeholder="Search code, layer, diameter, notes..."
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
        />
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(0);
          }}
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs text-slate-800 dark:text-slate-200"
        >
          <option value="all">All Statuses</option>
          {statuses.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            setPage(0);
          }}
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs text-slate-800 dark:text-slate-200"
        >
          <option value="all">All Types</option>
          <option value="LINE">LINE</option>
          <option value="LWPOLYLINE">LWPOLYLINE</option>
          <option value="POLYLINE">POLYLINE</option>
          <option value="ARC">ARC</option>
        </select>
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
        <span>Results: {filtered.length.toLocaleString('en-US')} lines</span>
        {totalPages > 1 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="rounded p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
              title="Previous Page"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span>
              {safePage + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="rounded p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
              title="Next Page"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5 max-h-[50vh]">
        {pageItems.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">
            No matching pipe lines found.
          </div>
        ) : (
          pageItems.map((el) => {
            const st = statusMap.get(el.statusId);
            const isSel = selectedIds.has(el.id);
            return (
              <button
                key={el.id}
                type="button"
                onClick={(e) => onSelectElement(el.id, e.shiftKey || e.ctrlKey || e.metaKey)}
                className={`w-full text-left rounded-xl border px-2.5 py-2 text-xs transition ${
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
                  <span>{st?.name ?? 'Not Started'}</span>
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
