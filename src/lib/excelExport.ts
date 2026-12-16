import * as XLSX from 'xlsx';
import type { DashboardSummary, ProjectState } from '../types';
import { DRAWING_UNITS } from '../constants';

export function exportProjectToExcel(
  project: ProjectState,
  summary: DashboardSummary
): void {
  const wb = XLSX.utils.book_new();
  const unitLabel = DRAWING_UNITS[project.meta.drawingUnit]?.shortLabel ?? 'م';

  // Sheet 1: Executive Summary
  const summaryRows: Array<Array<string | number>> = [
    ['التقرير الإحصائي التنفيذي لشبكة المواسير'],
    ['اسم المشروع', project.meta.projectName],
    ['كود المشروع', project.meta.projectCode || '-'],
    ['الجهة المالكة', project.meta.clientName || '-'],
    ['المقاول', project.meta.contractorName || '-'],
    ['ملف DXF المصدر', project.meta.fileName || '-'],
    ['تاريخ التصدير', new Date().toLocaleDateString('ar-EG')],
    [],
    ['الحالة التنفيذية', 'عدد الخطوط', `إجمالي الطول (${unitLabel})`, 'النسبة المئوية (%)'],
    ...summary.stats.map((st) => [
      st.status.name,
      st.count,
      Number(st.lengthMeters.toFixed(2)),
      Number(st.lengthPercent.toFixed(2)),
    ]),
    [],
    ['الإجمالي الكلي للشبكة', summary.totalCount, Number(summary.totalLengthMeters.toFixed(2)), 100],
    [
      'نسبة الإنجاز (بدأ التنفيذ)',
      summary.startedCount,
      Number(summary.startedLengthMeters.toFixed(2)),
      Number(summary.startedPercent.toFixed(2)),
    ],
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 30 }, { wch: 16 }, { wch: 20 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'الملخص الإحصائي');

  // Sheet 2: Pipe Schedule
  const statusMap = new Map(project.statuses.map((s) => [s.id, s.name]));
  const pipeElements = project.elements.filter((el) => !project.layers[el.layer]?.isReference);

  const scheduleRows: Array<Array<string | number>> = [
    [
      'م',
      'كود الخط',
      'المعرف',
      'النوع الهندسي',
      'الطبقة',
      'القطر',
      `الطول (${unitLabel})`,
      'الحالة التنفيذية',
      'ملاحظات تنفيذية',
    ],
    ...pipeElements.map((el, idx) => [
      idx + 1,
      el.code || el.id,
      el.id,
      el.type,
      el.layer,
      el.diameter || '-',
      Number((el.lengthRaw * project.meta.unitScaleToMeters).toFixed(2)),
      statusMap.get(el.statusId) ?? 'غير محدد',
      el.notes || '',
    ]),
  ];

  const wsSchedule = XLSX.utils.aoa_to_sheet(scheduleRows);
  wsSchedule['!cols'] = [
    { wch: 6 },
    { wch: 14 },
    { wch: 12 },
    { wch: 14 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 24 },
    { wch: 32 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSchedule, 'جدول حصر الخطوط');

  const safeName = (project.meta.projectName || 'pipe-network').replace(/[\\/:*?"<>|]/g, '_');
  XLSX.writeFile(wb, `${safeName}-schedule.xlsx`);
}

export function exportProjectToCsv(project: ProjectState): void {
  const unitLabel = DRAWING_UNITS[project.meta.drawingUnit]?.shortLabel ?? 'م';
  const statusMap = new Map(project.statuses.map((s) => [s.id, s.name]));
  const pipeElements = project.elements.filter((el) => !project.layers[el.layer]?.isReference);

  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'م',
    'كود الخط',
    'المعرف',
    'النوع',
    'الطبقة',
    'القطر',
    `الطول (${unitLabel})`,
    'الحالة التنفيذية',
    'ملاحظات',
  ];

  const rows = pipeElements.map((el, idx) =>
    [
      idx + 1,
      el.code || el.id,
      el.id,
      el.type,
      el.layer,
      el.diameter || '',
      (el.lengthRaw * project.meta.unitScaleToMeters).toFixed(2),
      statusMap.get(el.statusId) ?? 'غير محدد',
      el.notes || '',
    ]
      .map(escapeCsv)
      .join(',')
  );

  const csvContent = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (project.meta.projectName || 'pipe-network').replace(/[\\/:*?"<>|]/g, '_');
  a.href = url;
  a.download = `${safeName}-schedule.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
