import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import type { DashboardSummary, ProjectState } from '../types';
import { DRAWING_UNITS } from '../constants';
import { type DrawingRenderOptions, renderCadDrawingToDataUrl } from './cadExportRenderer';

export interface PdfExportConfig {
  drawingScope: 'full' | 'viewport';
  includeDetailedTable: boolean;
  showDrawingLabels: boolean;
  viewport?: DrawingRenderOptions['viewport'];
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function renderHtmlElementToCanvas(el: HTMLElement): Promise<HTMLCanvasElement> {
  return html2canvas(el, {
    scale: 2,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
  });
}

export async function generateExecutivePdf(
  project: ProjectState,
  summary: DashboardSummary,
  config: PdfExportConfig
): Promise<void> {
  const unitLabel = DRAWING_UNITS[project.meta.drawingUnit]?.shortLabel ?? 'm';
  const dateStr = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const drawingDataUrl = renderCadDrawingToDataUrl(project, {
    scope: config.drawingScope,
    viewport: config.viewport,
    showLabels: config.showDrawingLabels,
    width: 2200,
    height: 1320,
  });

  const stage = document.createElement('div');
  stage.style.position = 'fixed';
  stage.style.left = '-10000px';
  stage.style.top = '0';
  stage.style.zIndex = '-1';
  stage.style.fontFamily = '"Cairo", "Segoe UI", Tahoma, Arial, sans-serif';
  stage.setAttribute('dir', 'ltr');
  document.body.appendChild(stage);

  try {
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    let isFirstPage = true;

    const addCanvasPage = (
      canvas: HTMLCanvasElement,
      orientation: 'portrait' | 'landscape'
    ) => {
      if (!isFirstPage) {
        pdf.addPage('a4', orientation);
      }
      isFirstPage = false;
      const pageW = orientation === 'portrait' ? 210 : 297;
      const pageH = orientation === 'portrait' ? 297 : 210;
      const imgData = canvas.toDataURL('image/jpeg', 0.94);
      pdf.addImage(imgData, 'JPEG', 0, 0, pageW, pageH, undefined, 'FAST');
    };

    // --- PAGE 1: Executive Summary Report ---
    const page1 = document.createElement('div');
    page1.style.width = '794px';
    page1.style.minHeight = '1123px';
    page1.style.padding = '34px 38px';
    page1.style.backgroundColor = '#ffffff';
    page1.style.color = '#0f172a';
    page1.style.boxSizing = 'border-box';
    page1.style.display = 'flex';
    page1.style.flexDirection = 'column';
    page1.innerHTML = `
      <div style="border-bottom: 3px solid #1d4ed8; padding-bottom: 14px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px;">
        <div>
          <div style="font-size: 11px; color: #2563eb; font-weight: 800; letter-spacing: 0.4px; text-transform: uppercase;">
            Infrastructure Tracker App • Executive Progress Report
          </div>
          <h1 style="margin: 4px 0 0 0; font-size: 22px; font-weight: 800; color: #0f172a;">${escapeHtml(
            project.meta.projectName || 'Infrastructure Network Project'
          )}</h1>
          <div style="font-size: 12px; color: #475569; margin-top: 4px;">
            Source DXF: <span style="font-family: monospace;">${escapeHtml(
              project.meta.fileName || '-'
            )}</span>
          </div>
        </div>
        <div style="text-align: left; font-size: 11.5px; color: #334155; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 12px; min-width: 210px;">
          <div><strong>Date:</strong> ${escapeHtml(dateStr)}</div>
          ${
            project.meta.projectCode
              ? `<div><strong>Project Code:</strong> ${escapeHtml(project.meta.projectCode)}</div>`
              : ''
          }
          ${
            project.meta.clientName
              ? `<div><strong>Client:</strong> ${escapeHtml(project.meta.clientName)}</div>`
              : ''
          }
          ${
            project.meta.contractorName
              ? `<div><strong>Contractor:</strong> ${escapeHtml(project.meta.contractorName)}</div>`
              : ''
          }
        </div>
      </div>

      <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px;">
        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px;">
          <div style="font-size: 11px; color: #64748b;">Total Network Length</div>
          <div style="font-size: 19px; font-weight: 800; color: #0f172a; margin-top: 4px;">${summary.totalLengthMeters.toFixed(
            2
          )} ${escapeHtml(unitLabel)}</div>
        </div>
        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px;">
          <div style="font-size: 11px; color: #64748b;">Total Pipe Lines</div>
          <div style="font-size: 19px; font-weight: 800; color: #0f172a; margin-top: 4px;">${summary.totalCount.toLocaleString(
            'en-US'
          )}</div>
        </div>
        <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 10px; padding: 12px;">
          <div style="font-size: 11px; color: #1d4ed8;">Overall Progress</div>
          <div style="font-size: 19px; font-weight: 800; color: #1d4ed8; margin-top: 4px;">${summary.startedPercent.toFixed(
            1
          )}%</div>
        </div>
        <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 10px; padding: 12px;">
          <div style="font-size: 11px; color: #15803d;">Completed (Testing)</div>
          <div style="font-size: 19px; font-weight: 800; color: #15803d; margin-top: 4px;">${summary.completedPercent.toFixed(
            1
          )}%</div>
        </div>
      </div>

      <h2 style="font-size: 15px; font-weight: 800; margin: 0 0 10px 0; color: #0f172a;">
        1. Status Summary Breakdown
      </h2>
      <table style="width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 20px;">
        <thead>
          <tr style="background: #0f172a; color: #ffffff;">
            <th style="padding: 9px 10px; text-align: left; border: 1px solid #334155;">Execution Status</th>
            <th style="padding: 9px 10px; text-align: center; border: 1px solid #334155;">Line Count</th>
            <th style="padding: 9px 10px; text-align: center; border: 1px solid #334155;">Total Length (${escapeHtml(
              unitLabel
            )})</th>
            <th style="padding: 9px 10px; text-align: center; border: 1px solid #334155;">Share (%)</th>
            <th style="padding: 9px 10px; text-align: center; border: 1px solid #334155; width: 150px;">Progress Bar</th>
          </tr>
        </thead>
        <tbody>
          ${summary.stats
            .map(
              (st, idx) => `
            <tr style="background: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
              <td style="padding: 8px 10px; border: 1px solid #cbd5e1; font-weight: 700;">
                <span style="display: inline-block; width: 11px; height: 11px; border-radius: 50%; background: ${
                  st.status.color
                }; margin-right: 7px; vertical-align: middle;"></span>
                ${escapeHtml(st.status.name)}
              </td>
              <td style="padding: 8px 10px; border: 1px solid #cbd5e1; text-align: center;">${st.count.toLocaleString(
                'en-US'
              )}</td>
              <td style="padding: 8px 10px; border: 1px solid #cbd5e1; text-align: center; font-weight: 600;">${st.lengthMeters.toFixed(
                2
              )}</td>
              <td style="padding: 8px 10px; border: 1px solid #cbd5e1; text-align: center; font-weight: 700;">${st.lengthPercent.toFixed(
                1
              )}%</td>
              <td style="padding: 8px 10px; border: 1px solid #cbd5e1;">
                <div style="background: #e2e8f0; height: 9px; border-radius: 99px; overflow: hidden;">
                  <div style="background: ${st.status.color}; width: ${Math.min(
                100,
                st.lengthPercent
              ).toFixed(1)}%; height: 100%;"></div>
                </div>
              </td>
            </tr>`
            )
            .join('')}
          <tr style="background: #eff6ff; font-weight: 800;">
            <td style="padding: 9px 10px; border: 1px solid #93c5fd;">Grand Total</td>
            <td style="padding: 9px 10px; border: 1px solid #93c5fd; text-align: center;">${summary.totalCount.toLocaleString(
              'en-US'
            )}</td>
            <td style="padding: 9px 10px; border: 1px solid #93c5fd; text-align: center;">${summary.totalLengthMeters.toFixed(
              2
            )}</td>
            <td style="padding: 9px 10px; border: 1px solid #93c5fd; text-align: center;">100.0%</td>
            <td style="padding: 9px 10px; border: 1px solid #93c5fd; text-align: center; font-size: 11px;">Started: ${summary.startedPercent.toFixed(
              1
            )}%</td>
          </tr>
        </tbody>
      </table>

      <div style="margin-top: auto; padding-top: 16px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; font-size: 11px; color: #64748b;">
        <span>Site Engineer: ${escapeHtml(project.meta.engineerName || '—')}</span>
        <span>Units: ${escapeHtml(
          DRAWING_UNITS[project.meta.drawingUnit]?.label ?? unitLabel
        )} • Generated by Infrastructure Tracker App</span>
      </div>
    `;
    stage.appendChild(page1);
    const canvas1 = await renderHtmlElementToCanvas(page1);
    addCanvasPage(canvas1, 'portrait');
    stage.removeChild(page1);

    // --- OPTIONAL DETAILED PIPE SCHEDULE PAGES ---
    if (config.includeDetailedTable) {
      const statusMap = new Map(project.statuses.map((s) => [s.id, s]));
      const allPipeElements = project.elements.filter(
        (el) => !project.layers[el.layer]?.isReference
      );
      const MAX_PDF_ROWS = 240;
      const prioritized =
        allPipeElements.length > MAX_PDF_ROWS
          ? [
              ...allPipeElements.filter((el) => el.statusId !== 'unstarted' || el.notes || el.diameter),
              ...allPipeElements.filter((el) => el.statusId === 'unstarted' && !el.notes && !el.diameter),
            ].slice(0, MAX_PDF_ROWS)
          : allPipeElements;
      const isTruncated = allPipeElements.length > MAX_PDF_ROWS;
      const ROWS_PER_PAGE = 24;
      const totalChunks = Math.max(1, Math.ceil(prioritized.length / ROWS_PER_PAGE));

      for (let c = 0; c < totalChunks; c++) {
        const slice = prioritized.slice(c * ROWS_PER_PAGE, (c + 1) * ROWS_PER_PAGE);
        const tablePage = document.createElement('div');
        tablePage.style.width = '794px';
        tablePage.style.minHeight = '1123px';
        tablePage.style.padding = '30px 34px';
        tablePage.style.backgroundColor = '#ffffff';
        tablePage.style.color = '#0f172a';
        tablePage.style.boxSizing = 'border-box';
        tablePage.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #cbd5e1; padding-bottom: 8px; margin-bottom: 12px;">
            <h2 style="margin: 0; font-size: 15px; font-weight: 800;">
              2. Detailed Pipe Schedule (${c + 1} / ${totalChunks})
            </h2>
            <span style="font-size: 11px; color: #64748b;">Infrastructure Tracker App • ${escapeHtml(
              project.meta.projectName
            )} — ${escapeHtml(dateStr)}</span>
          </div>
          ${
            isTruncated && c === 0
              ? `<div style="margin-bottom: 10px; padding: 7px 10px; border-radius: 6px; background: #eff6ff; border: 1px solid #bfdbfe; font-size: 11px; color: #1e40af;">Showing the first ${MAX_PDF_ROWS} prioritized lines in the PDF schedule (total network lines: ${allPipeElements.length.toLocaleString(
                  'en-US'
                )}). Use Excel (.xlsx) export for the complete schedule.</div>`
              : ''
          }
          <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
            <thead>
              <tr style="background: #1e293b; color: #ffffff;">
                <th style="padding: 7px 6px; border: 1px solid #334155; text-align: center;">#</th>
                <th style="padding: 7px 8px; border: 1px solid #334155; text-align: left;">Line Code</th>
                <th style="padding: 7px 6px; border: 1px solid #334155; text-align: center;">Type</th>
                <th style="padding: 7px 8px; border: 1px solid #334155; text-align: left;">Layer</th>
                <th style="padding: 7px 6px; border: 1px solid #334155; text-align: center;">Dia.</th>
                <th style="padding: 7px 6px; border: 1px solid #334155; text-align: center;">Length (${escapeHtml(
                  unitLabel
                )})</th>
                <th style="padding: 7px 8px; border: 1px solid #334155; text-align: left;">Status</th>
                <th style="padding: 7px 8px; border: 1px solid #334155; text-align: left;">Notes</th>
              </tr>
            </thead>
            <tbody>
              ${slice
                .map((el, i) => {
                  const st = statusMap.get(el.statusId);
                  const rowNum = c * ROWS_PER_PAGE + i + 1;
                  return `
                  <tr style="background: ${i % 2 === 0 ? '#ffffff' : '#f8fafc'};">
                    <td style="padding: 6px; border: 1px solid #cbd5e1; text-align: center;">${rowNum}</td>
                    <td style="padding: 6px 8px; border: 1px solid #cbd5e1; font-weight: 700;">${escapeHtml(
                      el.code || el.id
                    )}</td>
                    <td style="padding: 6px; border: 1px solid #cbd5e1; text-align: center; font-family: monospace; font-size: 10px;">${
                      el.type
                    }</td>
                    <td style="padding: 6px 8px; border: 1px solid #cbd5e1;">${escapeHtml(
                      el.layer
                    )}</td>
                    <td style="padding: 6px; border: 1px solid #cbd5e1; text-align: center;">${escapeHtml(
                      el.diameter || '-'
                    )}</td>
                    <td style="padding: 6px; border: 1px solid #cbd5e1; text-align: center; font-weight: 700;">${(
                      el.lengthRaw * project.meta.unitScaleToMeters
                    ).toFixed(2)}</td>
                    <td style="padding: 6px 8px; border: 1px solid #cbd5e1; font-weight: 700;">
                      <span style="display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: ${
                        st?.color ?? '#9E9E9E'
                      }; margin-right: 5px; vertical-align: middle;"></span>
                      ${escapeHtml(st?.name ?? 'Not Started')}
                    </td>
                    <td style="padding: 6px 8px; border: 1px solid #cbd5e1; color: #475569;">${escapeHtml(
                      el.notes || ''
                    )}</td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        `;
        stage.appendChild(tablePage);
        const canvasT = await renderHtmlElementToCanvas(tablePage);
        addCanvasPage(canvasT, 'portrait');
        stage.removeChild(tablePage);
      }
    }

    // --- FINAL PAGE (A4 LANDSCAPE): Colored Engineering Drawing + Legend + Title Block ---
    const drawingPage = document.createElement('div');
    drawingPage.style.width = '1123px';
    drawingPage.style.height = '794px';
    drawingPage.style.padding = '22px 26px';
    drawingPage.style.backgroundColor = '#ffffff';
    drawingPage.style.color = '#0f172a';
    drawingPage.style.boxSizing = 'border-box';
    drawingPage.style.display = 'flex';
    drawingPage.style.flexDirection = 'column';
    drawingPage.style.justifyContent = 'space-between';

    drawingPage.innerHTML = `
      <div style="flex: 1; display: flex; align-items: center; justify-content: center; overflow: hidden; border: 1px solid #cbd5e1; border-radius: 6px; background: #ffffff;">
        <img src="${drawingDataUrl}" style="width: 100%; height: 100%; object-fit: contain;" />
      </div>

      <div style="margin-top: 12px; border: 2px solid #0f172a; border-radius: 6px; padding: 10px 14px; background: #f8fafc; display: flex; justify-content: space-between; align-items: center; gap: 16px;">
        <div style="flex: 1;">
          <div style="font-size: 11px; font-weight: 800; color: #334155; margin-bottom: 6px;">
            Execution Status Legend:
          </div>
          <div style="display: flex; flex-wrap: wrap; gap: 10px 16px;">
            ${summary.stats
              .map(
                (st) => `
              <div style="display: flex; align-items: center; gap: 6px; font-size: 11px;">
                <span style="display: inline-block; width: 18px; height: 6px; border-radius: 3px; background: ${
                  st.status.color
                };"></span>
                <span style="font-weight: 700;">${escapeHtml(st.status.name)}</span>
                <span style="color: #475569;">(${st.lengthMeters.toFixed(
                  1
                )} ${escapeHtml(unitLabel)} • ${st.lengthPercent.toFixed(1)}%)</span>
              </div>`
              )
              .join('')}
          </div>
        </div>

        <div style="border-left: 2px solid #cbd5e1; padding-left: 14px; min-width: 280px; font-size: 11px;">
          <div style="font-size: 10px; font-weight: 800; color: #2563eb; text-transform: uppercase;">
            Infrastructure Tracker App
          </div>
          <div style="font-size: 13px; font-weight: 800; color: #0f172a;">${escapeHtml(
            project.meta.projectName || 'Infrastructure Network Drawing'
          )}</div>
          <div style="color: #475569; margin-top: 2px;">
            Scope: <strong>${
              config.drawingScope === 'viewport' ? 'Current Viewport' : 'Full Network'
            }</strong> • Total: <strong>${summary.totalLengthMeters.toFixed(
      1
    )} ${escapeHtml(unitLabel)}</strong>
          </div>
          <div style="color: #64748b; margin-top: 2px;">
            Date: ${escapeHtml(dateStr)} ${
      project.meta.engineerName ? `• Eng. ${escapeHtml(project.meta.engineerName)}` : ''
    }
          </div>
        </div>
      </div>
    `;

    stage.appendChild(drawingPage);
    const canvasDraw = await renderHtmlElementToCanvas(drawingPage);
    addCanvasPage(canvasDraw, 'landscape');
    stage.removeChild(drawingPage);

    const safeName = (project.meta.projectName || 'report')
      .replace(/[\\/:*?"<>|]/g, '_')
      .toLowerCase()
      .replace(/\s+/g, '-');
    pdf.save(`infrastructure-tracker-${safeName}-report.pdf`);
  } finally {
    if (stage.parentNode) {
      stage.parentNode.removeChild(stage);
    }
  }
}
