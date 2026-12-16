import React, { useState } from 'react';
import { Download, FileSpreadsheet, FileText, Loader2, X } from 'lucide-react';
import type { DashboardSummary, ProjectMeta, ProjectState } from '../types';
import type { ViewTransform } from '../lib/cadGeometry';
import { generateExecutivePdf } from '../lib/pdfExport';
import { exportProjectToCsv, exportProjectToExcel } from '../lib/excelExport';

interface ExportModalProps {
  open: boolean;
  project: ProjectState;
  summary: DashboardSummary;
  viewportRef: React.MutableRefObject<{
    view: ViewTransform;
    width: number;
    height: number;
  } | null>;
  onUpdateMeta: (patch: Partial<ProjectMeta>) => void;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  project,
  summary,
  viewportRef,
  onUpdateMeta,
  onClose,
}) => {
  const [drawingScope, setDrawingScope] = useState<'full' | 'viewport'>('full');
  const [includeDetailedTable, setIncludeDetailedTable] = useState(true);
  const [showDrawingLabels, setShowDrawingLabels] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleExportPdf = async () => {
    setExporting(true);
    setError(null);
    try {
      await generateExecutivePdf(project, summary, {
        drawingScope,
        includeDetailedTable,
        showDrawingLabels,
        viewport: viewportRef.current,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء توليد ملف PDF');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              تصدير التقرير التنفيذي واللوحة الملونة (PDF / Excel)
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

        <div className="max-h-[72vh] overflow-y-auto p-5 space-y-5">
          {/* Project Metadata */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
              بيانات التقرير والخرطوشة الهندسية
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">اسم المشروع</label>
                <input
                  type="text"
                  value={project.meta.projectName}
                  onChange={(e) => onUpdateMeta({ projectName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">كود المشروع</label>
                <input
                  type="text"
                  value={project.meta.projectCode}
                  onChange={(e) => onUpdateMeta({ projectCode: e.target.value })}
                  placeholder="PRJ-2026-01"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">الجهة المالكة</label>
                <input
                  type="text"
                  value={project.meta.clientName}
                  onChange={(e) => onUpdateMeta({ clientName: e.target.value })}
                  placeholder="اسم المالك / الاستشاري"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">المقاول المنفذ</label>
                <input
                  type="text"
                  value={project.meta.contractorName}
                  onChange={(e) => onUpdateMeta({ contractorName: e.target.value })}
                  placeholder="اسم شركة المقاولات"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-slate-500 mb-1">مهندس المتابعة</label>
                <input
                  type="text"
                  value={project.meta.engineerName}
                  onChange={(e) => onUpdateMeta({ engineerName: e.target.value })}
                  placeholder="اسم المهندس المسؤول"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                />
              </div>
            </div>
          </div>

          {/* Drawing & PDF options */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
              خيارات اللوحة الهندسية والتقرير
            </h3>
            <div className="flex flex-wrap gap-4 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="scope"
                  checked={drawingScope === 'full'}
                  onChange={() => setDrawingScope('full')}
                />
                <span>تصدير اللوحة كاملة (Full Network)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="scope"
                  checked={drawingScope === 'viewport'}
                  onChange={() => setDrawingScope('viewport')}
                />
                <span>نطاق العرض الحالي فقط (Current Zoom)</span>
              </label>
            </div>

            <div className="flex flex-wrap gap-5 pt-1 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeDetailedTable}
                  onChange={(e) => setIncludeDetailedTable(e.target.checked)}
                />
                <span>تضمين جدول الحصر التفصيلي للخطوط ({summary.totalCount} خط)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showDrawingLabels}
                  onChange={(e) => setShowDrawingLabels(e.target.checked)}
                />
                <span>إظهار أكواد الخطوط على اللوحة المطبوعة</span>
              </label>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportProjectToExcel(project, summary)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600/30 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 transition"
            >
              <FileSpreadsheet className="h-4 w-4" />
              تصدير Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => exportProjectToCsv(project)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
            >
              <Download className="h-4 w-4" />
              CSV
            </button>
          </div>

          <button
            type="button"
            disabled={exporting || project.elements.length === 0}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50 transition shadow-sm"
          >
            {exporting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                جاري تجهيز PDF...
              </>
            ) : (
              <>
                <FileText className="h-4 w-4" />
                تصدير التقرير واللوحة (PDF)
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
