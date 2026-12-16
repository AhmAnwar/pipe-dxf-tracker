import * as XLSX from 'xlsx';
import type { DashboardSummary, ProjectState } from '../types';
import { DRAWING_UNITS } from '../constants';

function toFileSlug(name: string): string {
  return (name || 'project')
    .replace(/[\\/:*?"<>|]/g, '_')
    .toLowerCase()
    .replace(/\s+/g, '-');
}

export function exportProjectToExcel(
  project: ProjectState,
  summary: DashboardSummary
): void {
  const wb = XLSX.utils.book_new();
  const unitLabel = DRAWING_UNITS[project.meta.drawingUnit]?.shortLabel ?? 'm';

  // Sheet 1: Executive Summary
  const summaryRows: Array<Array<string | number>> = [
    ['Infrastructure Tracker App — Executive Network Progress Report'],
    ['Project Name', project.meta.projectName],
    ['Project Code', project.meta.projectCode || '-'],
    ['Client / Owner', project.meta.clientName || '-'],
    ['Contractor', project.meta.contractorName || '-'],
    ['Site Engineer', project.meta.engineerName || '-'],
    ['Source DXF File', project.meta.fileName || '-'],
    ['Export Date', new Date().toLocaleDateString('en-US')],
    [],
    ['Execution Status', 'Line Count', `Total Length (${unitLabel})`, 'Share (%)'],
    ...summary.stats.map((st) => [
      st.status.name,
      st.count,
      Number(st.lengthMeters.toFixed(2)),
      Number(st.lengthPercent.toFixed(2)),
    ]),
    [],
    ['Grand Total Network', summary.totalCount, Number(summary.totalLengthMeters.toFixed(2)), 100],
    [
      'Overall Started Progress',
      summary.startedCount,
      Number(summary.startedLengthMeters.toFixed(2)),
      Number(summary.startedPercent.toFixed(2)),
    ],
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 30 }, { wch: 16 }, { wch: 20 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Executive Summary');

  // Sheet 2: Pipe Schedule
  const statusMap = new Map(project.statuses.map((s) => [s.id, s.name]));
  const pipeElements = project.elements.filter((el) => !project.layers[el.layer]?.isReference);

  const scheduleRows: Array<Array<string | number>> = [
    [
      '#',
      'Line Code',
      'Element ID',
      'Geometry Type',
      'Layer',
      'Diameter',
      `Length (${unitLabel})`,
      'Execution Status',
      'Field Notes',
    ],
    ...pipeElements.map((el, idx) => [
      idx + 1,
      el.code || el.id,
      el.id,
      el.type,
      el.layer,
      el.diameter || '-',
      Number((el.lengthRaw * project.meta.unitScaleToMeters).toFixed(2)),
      statusMap.get(el.statusId) ?? 'Not Started',
      el.notes || '',
    ]),
  ];

  const wsSchedule = XLSX.utils.aoa_to_sheet(scheduleRows);
  wsSchedule['!cols'] = [
    { wch: 6 },
    { wch: 14 },
    { wch: 12 },
    { wch: 14 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 24 },
    { wch: 32 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSchedule, 'Pipe Schedule');

  const slug = toFileSlug(project.meta.projectName);
  XLSX.writeFile(wb, `infrastructure-tracker-${slug}-schedule.xlsx`);
}

export function exportProjectToCsv(project: ProjectState): void {
  const unitLabel = DRAWING_UNITS[project.meta.drawingUnit]?.shortLabel ?? 'm';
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
    '#',
    'Line Code',
    'Element ID',
    'Geometry Type',
    'Layer',
    'Diameter',
    `Length (${unitLabel})`,
    'Execution Status',
    'Field Notes',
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
      statusMap.get(el.statusId) ?? 'Not Started',
      el.notes || '',
    ]
      .map(escapeCsv)
      .join(',')
  );

  const csvContent = [headers.map(escapeCsv).join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = toFileSlug(project.meta.projectName);
  a.href = url;
  a.download = `infrastructure-tracker-${slug}-schedule.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
