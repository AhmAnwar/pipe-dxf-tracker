import type { BoundingBox, ProjectState } from '../types';
import { type ViewTransform, fitBoundsToView, niceGridStep, screenToWorld, worldToScreen } from './cadGeometry';

export interface DrawingRenderOptions {
  scope: 'full' | 'viewport';
  viewport?: { view: ViewTransform; width: number; height: number } | null;
  showLabels: boolean;
  width?: number;
  height?: number;
}

function computeVisibleBounds(project: ProjectState): BoundingBox {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const el of project.elements) {
    const lyr = project.layers[el.layer];
    if (lyr && !lyr.visible) continue;
    if (el.bbox.minX < minX) minX = el.bbox.minX;
    if (el.bbox.minY < minY) minY = el.bbox.minY;
    if (el.bbox.maxX > maxX) maxX = el.bbox.maxX;
    if (el.bbox.maxY > maxY) maxY = el.bbox.maxY;
  }
  for (const ann of project.annotations) {
    const lyr = project.layers[ann.layer];
    if (lyr && !lyr.visible) continue;
    const r = ann.radius ?? 0;
    if (ann.x - r < minX) minX = ann.x - r;
    if (ann.y - r < minY) minY = ann.y - r;
    if (ann.x + r > maxX) maxX = ann.x + r;
    if (ann.y + r > maxY) maxY = ann.y + r;
  }
  if (!Number.isFinite(minX)) return project.bounds;
  return { minX, minY, maxX, maxY };
}

export function renderCadDrawingToDataUrl(
  project: ProjectState,
  options: DrawingRenderOptions
): string {
  const width = options.width ?? 2200;
  const height = options.height ?? 1320;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // White engineering sheet
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Determine ViewTransform
  let view: ViewTransform;
  if (options.scope === 'viewport' && options.viewport) {
    const vp = options.viewport;
    const scaleFactor = Math.min(width / vp.width, height / vp.height);
    view = {
      cx: vp.view.cx,
      cy: vp.view.cy,
      zoom: vp.view.zoom * scaleFactor,
    };
  } else {
    const visBounds = computeVisibleBounds(project);
    view = fitBoundsToView(visBounds, width, height, 90);
  }

  // Subtle Grid
  const topLeftW = screenToWorld(0, 0, view, width, height);
  const bottomRightW = screenToWorld(width, height, view, width, height);
  const span = Math.max(
    Math.abs(bottomRightW.x - topLeftW.x),
    Math.abs(topLeftW.y - bottomRightW.y)
  );
  const step = niceGridStep(span);

  ctx.save();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  const startX = Math.floor(topLeftW.x / step) * step;
  const endX = Math.ceil(bottomRightW.x / step) * step;
  const startY = Math.floor(bottomRightW.y / step) * step;
  const endY = Math.ceil(topLeftW.y / step) * step;
  for (let gx = startX; gx <= endX; gx += step) {
    const sx = worldToScreen(gx, 0, view, width, height).x;
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, height);
  }
  for (let gy = startY; gy <= endY; gy += step) {
    const sy = worldToScreen(0, gy, view, width, height).y;
    ctx.moveTo(0, sy);
    ctx.lineTo(width, sy);
  }
  ctx.stroke();
  ctx.restore();

  const statusMap = new Map(project.statuses.map((s) => [s.id, s]));

  // 1) Reference layers
  for (const el of project.elements) {
    const lyr = project.layers[el.layer];
    if (lyr && !lyr.visible) continue;
    if (!lyr?.isReference) continue;

    ctx.save();
    ctx.strokeStyle = '#94A3B8';
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < el.points.length; i++) {
      const sp = worldToScreen(el.points[i].x, el.points[i].y, view, width, height);
      if (i === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 2) Annotations
  for (const ann of project.annotations) {
    const lyr = project.layers[ann.layer];
    if (lyr && !lyr.visible) continue;
    const sp = worldToScreen(ann.x, ann.y, view, width, height);
    if (ann.type === 'CIRCLE' && ann.radius) {
      const rPx = Math.max(3, ann.radius * view.zoom);
      ctx.save();
      ctx.strokeStyle = lyr?.color || '#475569';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if ((ann.type === 'TEXT' || ann.type === 'MTEXT') && ann.text) {
      const fontPx = Math.min(28, Math.max(14, (ann.height ?? 2.5) * view.zoom * 0.85));
      ctx.save();
      ctx.font = `600 ${fontPx.toFixed(0)}px Cairo, sans-serif`;
      ctx.fillStyle = '#475569';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(ann.text, sp.x, sp.y);
      ctx.restore();
    }
  }

  // 3) Pipe Elements
  for (const el of project.elements) {
    const lyr = project.layers[el.layer];
    if (lyr && !lyr.visible) continue;
    if (lyr?.isReference) continue;

    const color = statusMap.get(el.statusId)?.color ?? '#9E9E9E';
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 6.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < el.points.length; i++) {
      const sp = worldToScreen(el.points[i].x, el.points[i].y, view, width, height);
      if (i === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    }
    ctx.stroke();

    if (options.showLabels && (el.code || el.diameter)) {
      const mp = worldToScreen(el.midpoint.x, el.midpoint.y, view, width, height);
      const label = el.diameter ? `${el.code} (${el.diameter})` : el.code;
      ctx.font = '700 18px Cairo, sans-serif';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(mp.x - tw / 2 - 8, mp.y - 14, tw + 16, 28, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, mp.x, mp.y);
    }
    ctx.restore();
  }

  // Frame border
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, width - 24, height - 24);

  // North Arrow (Top-Left corner of CAD drawing)
  const nx = 85;
  const ny = 95;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(nx, ny, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.moveTo(nx, ny - 28);
  ctx.lineTo(nx + 13, ny + 10);
  ctx.lineTo(nx, ny + 2);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#0F172A';
  ctx.beginPath();
  ctx.moveTo(nx, ny - 28);
  ctx.lineTo(nx - 13, ny + 10);
  ctx.lineTo(nx, ny + 2);
  ctx.closePath();
  ctx.stroke();

  ctx.font = '800 18px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', nx, ny + 31);
  ctx.restore();

  // Scale Bar (Bottom-Left)
  const targetBarPx = 220;
  const rawWorldBar = targetBarPx / Math.max(1e-6, view.zoom);
  const niceBar = niceGridStep(rawWorldBar * 8);
  const barPx = niceBar * view.zoom;
  const barMeters = niceBar * project.meta.unitScaleToMeters;
  if (barPx > 30 && barPx < 500) {
    const bx = 48;
    const by = height - 48;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillRect(bx - 12, by - 36, barPx + 24, 48);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(bx, by - 10);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx + barPx, by);
    ctx.lineTo(bx + barPx, by - 10);
    ctx.stroke();
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 18px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`0 — ${barMeters.toFixed(barMeters < 10 ? 1 : 0)} م`, bx + barPx / 2, by - 14);
    ctx.restore();
  }

  return canvas.toDataURL('image/png');
}
