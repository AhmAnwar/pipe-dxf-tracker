import React from 'react';
import { BarChart3, CheckCircle2, Ruler, Settings2 } from 'lucide-react';
import type { DashboardSummary } from '../types';

interface DashboardPanelProps {
  summary: DashboardSummary;
  unitShortLabel: string;
  onSelectByStatus: (statusId: string) => void;
  onOpenStatusModal: () => void;
}

export const DashboardPanel: React.FC<DashboardPanelProps> = ({
  summary,
  unitShortLabel,
  onSelectByStatus,
  onOpenStatusModal,
}) => {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
          <BarChart3 className="h-4 w-4 text-emerald-500" />
          Live Dashboard
        </h3>
        <button
          type="button"
          onClick={onOpenStatusModal}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50"
        >
          <Settings2 className="h-3.5 w-3.5" />
          Customize Statuses
        </button>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-2.5">
          <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            <Ruler className="h-3.5 w-3.5 text-blue-500" />
            Total Network Length
          </div>
          <div className="mt-1 text-base font-extrabold text-slate-900 dark:text-slate-100">
            {summary.totalLengthMeters.toFixed(1)}{' '}
            <span className="text-xs font-semibold text-slate-500">{unitShortLabel}</span>
          </div>
          <div className="text-[10px] text-slate-500">
            {summary.totalCount.toLocaleString('en-US')} pipe lines
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-2.5">
          <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
            Overall Progress
          </div>
          <div className="mt-1 text-base font-extrabold text-emerald-600 dark:text-emerald-400">
            {summary.startedPercent.toFixed(1)}%
          </div>
          <div className="text-[10px] text-slate-500">
            Completed (Testing): {summary.completedPercent.toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Stacked multi-status bar */}
      {summary.totalLengthMeters > 0 && (
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800 flex">
          {summary.stats.map((st) =>
            st.lengthPercent > 0 ? (
              <div
                key={st.status.id}
                style={{
                  width: `${st.lengthPercent}%`,
                  backgroundColor: st.status.color,
                }}
                title={`${st.status.name}: ${st.lengthPercent.toFixed(1)}%`}
                className="h-full transition-all duration-300"
              />
            ) : null
          )}
        </div>
      )}

      {/* Breakdown per status */}
      <div className="space-y-1.5">
        {summary.stats.map((st) => (
          <button
            key={st.status.id}
            type="button"
            onClick={() => onSelectByStatus(st.status.id)}
            title="Click to select all lines with this status on the canvas"
            className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 px-2.5 py-2 hover:border-blue-400 dark:hover:border-blue-600 transition group"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-3 w-3 rounded-full shrink-0 border border-black/10"
                  style={{ backgroundColor: st.status.color }}
                />
                <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {st.status.name}
                </span>
              </div>
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 shrink-0">
                {st.lengthPercent.toFixed(1)}%
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                {st.lengthMeters.toFixed(2)} {unitShortLabel}
              </span>
              <span>{st.count.toLocaleString('en-US')} lines</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};
