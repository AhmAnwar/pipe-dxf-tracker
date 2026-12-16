import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Grid,
  Hand,
  Maximize2,
  MousePointer,
  Tag,
  Upload,
  ZoomIn,
  ZoomOut,
  CheckSquare,
  XSquare,
} from 'lucide-react';
import type {
  AnnotationEntity,
  BoundingBox,
  DxfLayer,
  PipeElement,
  StatusDefinition,
} from '../types';
import {
  type ViewTransform,
  boxIntersectsElement,
  fitBoundsToView,
  hitTestElement,
  niceGridStep,
  screenToWorld,
  worldToScreen,
} from '../lib/cadGeometry';

interface CadCanvasProps {
  elements: PipeElement[];
  annotations: AnnotationEntity[];
  layers: Record<string, DxfLayer>;
  statuses: StatusDefinition[];
  bounds: BoundingBox;
  selectedIds: Set<string>;
  unitScaleToMeters: number;
  unitShortLabel: string;
  darkMode: boolean;
  viewRefOut?: React.MutableRefObject<{
    view: ViewTransform;
    width: number;
    height: number;
  } | null>;
  onSelectChange: (ids: Set<string>) => void;
  onDropDxfFile: (file: File) => void;
  onLoadSample: () => void;
}

type ToolMode = 'select' | 'pan';

export const CadCanvas: React.FC<CadCanvasProps> = ({
  elements,
  annotations,
  layers,
  statuses,
  bounds,
  selectedIds,
  unitScaleToMeters,
  unitShortLabel,
  darkMode,
  viewRefOut,
  onSelectChange,
  onDropDxfFile,
  onLoadSample,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [size, setSize] = useState({ width: 900, height: 600 });
  const [view, setView] = useState<ViewTransform>({ cx: 100, cy: 80, zoom: 3 });
  const [toolMode, setToolMode] = useState<ToolMode>('select');
  const [showGrid, setShowGrid] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number } | null>(null);
  const [isDragOverFile, setIsDragOverFile] = useState(false);

  // Interaction state for pan & box selection
  const interactionRef = useRef<{
    kind: 'none' | 'pan' | 'box';
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    startView: ViewTransform;
    additive: boolean;
  }>({
    kind: 'none',
    startX: 0,
    startY: 0,
    curX: 0,
    curY: 0,
    startView: { cx: 0, cy: 0, zoom: 1 },
    additive: false,
  });

  const [selectionBoxScreen, setSelectionBoxScreen] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  const statusMap = useMemo(() => {
    const m = new Map<string, StatusDefinition>();
    for (const s of statuses) m.set(s.id, s);
    return m;
  }, [statuses]);

  const selectableElements = useMemo(() => {
    return elements.filter((el) => {
      const lyr = layers[el.layer];
      if (!lyr) return true;
      return lyr.visible && !lyr.isReference;
    });
  }, [elements, layers]);

  const handleFit = useCallback(() => {
    if (size.width <= 0 || size.height <= 0) return;
    setView(fitBoundsToView(bounds, size.width, size.height, 56));
  }, [bounds, size.width, size.height]);

  // Observe container resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        const h = Math.floor(entry.contentRect.height);
        if (w > 20 && h > 20) {
          setSize({ width: w, height: h });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Auto-fit whenever a new drawing bounds changes
  const boundsKey = `${bounds.minX.toFixed(3)}_${bounds.minY.toFixed(3)}_${bounds.maxX.toFixed(3)}_${bounds.maxY.toFixed(3)}`;
  useEffect(() => {
    if (elements.length > 0 && size.width > 50 && size.height > 50) {
      setView(fitBoundsToView(bounds, size.width, size.height, 56));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boundsKey, elements.length > 0]);

  useEffect(() => {
    if (viewRefOut) {
      viewRefOut.current = { view, width: size.width, height: size.height };
    }
  }, [view, size, viewRefOut]);

  // Render canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    ctx.fillStyle = darkMode ? '#0B1120' : '#F8FAFC';
    ctx.fillRect(0, 0, size.width, size.height);

    // Grid
    if (showGrid && view.zoom > 0) {
      const topLeftW = screenToWorld(0, 0, view, size.width, size.height);
      const bottomRightW = screenToWorld(size.width, size.height, view, size.width, size.height);
      const span = Math.max(
        Math.abs(bottomRightW.x - topLeftW.x),
        Math.abs(topLeftW.y - bottomRightW.y)
      );
      const step = niceGridStep(span);

      const startX = Math.floor(topLeftW.x / step) * step;
      const endX = Math.ceil(bottomRightW.x / step) * step;
      const startY = Math.floor(bottomRightW.y / step) * step;
      const endY = Math.ceil(topLeftW.y / step) * step;

      ctx.lineWidth = 1;
      ctx.strokeStyle = darkMode ? 'rgba(51, 65, 85, 0.35)' : 'rgba(203, 213, 225, 0.7)';
      ctx.beginPath();
      for (let gx = startX; gx <= endX; gx += step) {
        const sx = worldToScreen(gx, 0, view, size.width, size.height).x;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, size.height);
      }
      for (let gy = startY; gy <= endY; gy += step) {
        const sy = worldToScreen(0, gy, view, size.width, size.height).y;
        ctx.moveTo(0, sy);
        ctx.lineTo(size.width, sy);
      }
      ctx.stroke();

      // Axis origin cross
      const origin = worldToScreen(0, 0, view, size.width, size.height);
      if (origin.x >= -20 && origin.x <= size.width + 20 && origin.y >= -20 && origin.y <= size.height + 20) {
        ctx.strokeStyle = darkMode ? 'rgba(148, 163, 184, 0.35)' : 'rgba(100, 116, 139, 0.35)';
        ctx.beginPath();
        ctx.moveTo(origin.x - 10, origin.y);
        ctx.lineTo(origin.x + 10, origin.y);
        ctx.moveTo(origin.x, origin.y - 10);
        ctx.lineTo(origin.x, origin.y + 10);
        ctx.stroke();
      }
    }

    // 1) Draw reference layers first (buildings, roads, etc.)
    for (const el of elements) {
      const lyr = layers[el.layer];
      if (lyr && !lyr.visible) continue;
      if (!lyr?.isReference) continue;

      ctx.save();
      ctx.strokeStyle = lyr.color || (darkMode ? '#475569' : '#94A3B8');
      ctx.globalAlpha = darkMode ? 0.42 : 0.5;
      ctx.lineWidth = 1.4;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < el.points.length; i++) {
        const sp = worldToScreen(el.points[i].x, el.points[i].y, view, size.width, size.height);
        if (i === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 2) Draw annotations (CIRCLE, TEXT, MTEXT)
    for (const ann of annotations) {
      const lyr = layers[ann.layer];
      if (lyr && !lyr.visible) continue;
      const sp = worldToScreen(ann.x, ann.y, view, size.width, size.height);
      if (ann.type === 'CIRCLE' && ann.radius) {
        const rPx = Math.max(2, ann.radius * view.zoom);
        ctx.save();
        ctx.strokeStyle = lyr?.color || ann.color || '#10B981';
        ctx.globalAlpha = 0.75;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if ((ann.type === 'TEXT' || ann.type === 'MTEXT') && ann.text) {
        const fontPx = Math.min(18, Math.max(9, (ann.height ?? 2.5) * view.zoom * 0.85));
        if (fontPx >= 7) {
          ctx.save();
          ctx.font = `500 ${fontPx.toFixed(1)}px Cairo, sans-serif`;
          ctx.fillStyle = darkMode ? 'rgba(203, 213, 225, 0.75)' : 'rgba(51, 65, 85, 0.75)';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillText(ann.text, sp.x, sp.y);
          ctx.restore();
        }
      }
    }

    // 3) Draw pipe network elements
    for (const el of elements) {
      const lyr = layers[el.layer];
      if (lyr && !lyr.visible) continue;
      if (lyr?.isReference) continue;

      const isSelected = selectedIds.has(el.id);
      const isHovered = hoveredId === el.id;
      const st = statusMap.get(el.statusId);
      const color = st?.color ?? '#9E9E9E';

      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      const buildPath = () => {
        ctx.beginPath();
        for (let i = 0; i < el.points.length; i++) {
          const sp = worldToScreen(el.points[i].x, el.points[i].y, view, size.width, size.height);
          if (i === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        }
      };

      if (isSelected) {
        buildPath();
        ctx.strokeStyle = darkMode ? '#38BDF8' : '#0284C7';
        ctx.lineWidth = 9;
        ctx.globalAlpha = 0.45;
        ctx.stroke();
      } else if (isHovered) {
        buildPath();
        ctx.strokeStyle = darkMode ? '#F8FAFC' : '#0F172A';
        ctx.lineWidth = 7;
        ctx.globalAlpha = 0.25;
        ctx.stroke();
      }

      buildPath();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = color;
      ctx.lineWidth = isSelected ? 4.5 : isHovered ? 4 : 3.2;
      ctx.stroke();

      // Draw endpoint nodes when selected
      if (isSelected && el.points.length >= 2) {
        const pStart = worldToScreen(
          el.points[0].x,
          el.points[0].y,
          view,
          size.width,
          size.height
        );
        const last = el.points[el.points.length - 1];
        const pEnd = worldToScreen(last.x, last.y, view, size.width, size.height);
        ctx.fillStyle = darkMode ? '#F8FAFC' : '#0F172A';
        for (const ep of [pStart, pEnd]) {
          ctx.beginPath();
          ctx.arc(ep.x, ep.y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Optional pipe code label
      if (showLabels && (el.code || el.diameter)) {
        const mp = worldToScreen(el.midpoint.x, el.midpoint.y, view, size.width, size.height);
        if (mp.x > -40 && mp.x < size.width + 40 && mp.y > -20 && mp.y < size.height + 20) {
          const labelText = el.diameter ? `${el.code} (${el.diameter})` : el.code;
          ctx.font = '600 10.5px Cairo, sans-serif';
          const tw = ctx.measureText(labelText).width;
          const padX = 5;
          ctx.fillStyle = darkMode ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.9)';
          ctx.strokeStyle = isSelected
            ? '#0284C7'
            : darkMode
              ? 'rgba(148,163,184,0.35)'
              : 'rgba(148,163,184,0.5)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(mp.x - tw / 2 - padX, mp.y - 9, tw + padX * 2, 17, 4);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = darkMode ? '#E2E8F0' : '#0F172A';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(labelText, mp.x, mp.y);
        }
      }

      ctx.restore();
    }

    // 4) Selection box overlay
    if (selectionBoxScreen) {
      const rx = Math.min(selectionBoxScreen.x1, selectionBoxScreen.x2);
      const ry = Math.min(selectionBoxScreen.y1, selectionBoxScreen.y2);
      const rw = Math.abs(selectionBoxScreen.x2 - selectionBoxScreen.x1);
      const rh = Math.abs(selectionBoxScreen.y2 - selectionBoxScreen.y1);
      ctx.save();
      ctx.fillStyle = 'rgba(37, 99, 235, 0.14)';
      ctx.strokeStyle = '#3B82F6';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();
    }
  }, [
    size,
    view,
    elements,
    annotations,
    layers,
    selectedIds,
    hoveredId,
    statusMap,
    darkMode,
    showGrid,
    showLabels,
    selectionBoxScreen,
  ]);

  const findHoveredAt = useCallback(
    (sx: number, sy: number): PipeElement | null => {
      const wp = screenToWorld(sx, sy, view, size.width, size.height);
      const tolWorld = 10 / Math.max(1e-6, view.zoom);
      let bestDist = Infinity;
      let bestEl: PipeElement | null = null;
      for (const el of selectableElements) {
        const d = hitTestElement(el, wp.x, wp.y, tolWorld);
        if (d < bestDist) {
          bestDist = d;
          bestEl = el;
        }
      }
      return bestEl;
    },
    [view, size.width, size.height, selectableElements]
  );

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const before = screenToWorld(sx, sy, view, size.width, size.height);
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const nextZoom = Math.max(0.01, Math.min(5000, view.zoom * factor));
    const nextCx = before.x - (sx - size.width / 2) / nextZoom;
    const nextCy = before.y + (sy - size.height / 2) / nextZoom;
    setView({ cx: nextCx, cy: nextCy, zoom: nextZoom });
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    // Middle click, right click, or pan tool -> pan
    if (e.button === 1 || e.button === 2 || (e.button === 0 && toolMode === 'pan')) {
      interactionRef.current = {
        kind: 'pan',
        startX: sx,
        startY: sy,
        curX: sx,
        curY: sy,
        startView: { ...view },
        additive: false,
      };
      return;
    }

    if (e.button === 0 && toolMode === 'select') {
      interactionRef.current = {
        kind: 'box',
        startX: sx,
        startY: sy,
        curX: sx,
        curY: sy,
        startView: { ...view },
        additive: e.shiftKey || e.ctrlKey || e.metaKey,
      };
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    setCursorWorld(screenToWorld(sx, sy, view, size.width, size.height));

    const inter = interactionRef.current;
    if (inter.kind === 'pan') {
      const dx = sx - inter.startX;
      const dy = sy - inter.startY;
      setView({
        cx: inter.startView.cx - dx / inter.startView.zoom,
        cy: inter.startView.cy + dy / inter.startView.zoom,
        zoom: inter.startView.zoom,
      });
      return;
    }

    if (inter.kind === 'box') {
      inter.curX = sx;
      inter.curY = sy;
      if (Math.hypot(sx - inter.startX, sy - inter.startY) > 5) {
        setSelectionBoxScreen({
          x1: inter.startX,
          y1: inter.startY,
          x2: sx,
          y2: sy,
        });
      }
      return;
    }

    const hit = findHoveredAt(sx, sy);
    setHoveredId(hit ? hit.id : null);
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const inter = interactionRef.current;

    if (inter.kind === 'box') {
      const dragDist = Math.hypot(sx - inter.startX, sy - inter.startY);
      if (dragDist > 6) {
        // Box selection
        const w1 = screenToWorld(inter.startX, inter.startY, view, size.width, size.height);
        const w2 = screenToWorld(sx, sy, view, size.width, size.height);
        const box: BoundingBox = {
          minX: Math.min(w1.x, w2.x),
          minY: Math.min(w1.y, w2.y),
          maxX: Math.max(w1.x, w2.x),
          maxY: Math.max(w1.y, w2.y),
        };
        const next = inter.additive ? new Set(selectedIds) : new Set<string>();
        for (const el of selectableElements) {
          if (boxIntersectsElement(el, box)) {
            next.add(el.id);
          }
        }
        onSelectChange(next);
      } else {
        // Click selection
        const hit = findHoveredAt(sx, sy);
        if (hit) {
          if (inter.additive) {
            const next = new Set(selectedIds);
            if (next.has(hit.id)) next.delete(hit.id);
            else next.add(hit.id);
            onSelectChange(next);
          } else {
            onSelectChange(new Set([hit.id]));
          }
        } else if (!inter.additive) {
          onSelectChange(new Set());
        }
      }
    }

    interactionRef.current.kind = 'none';
    setSelectionBoxScreen(null);
  };

  const hoveredElement = useMemo(
    () => (hoveredId ? elements.find((e) => e.id === hoveredId) ?? null : null),
    [hoveredId, elements]
  );

  const zoomBy = (factor: number) => {
    setView((prev) => ({
      ...prev,
      zoom: Math.max(0.01, Math.min(5000, prev.zoom * factor)),
    }));
  };

  const selectAllVisible = () => {
    onSelectChange(new Set(selectableElements.map((e) => e.id)));
  };

  return (
    <div
      ref={containerRef}
      className="relative flex-1 h-full w-full overflow-hidden select-none"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOverFile(true);
      }}
      onDragLeave={() => setIsDragOverFile(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOverFile(false);
        const file = e.dataTransfer.files?.[0];
        if (file) onDropDxfFile(file);
      }}
    >
      {/* Empty state */}
      {elements.length === 0 ? (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 p-8 text-center shadow-sm">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
              <Upload className="h-8 w-8" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-2">
              اسحب وأفلت ملف DXF هنا للبدء
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mb-6 leading-relaxed">
              يدعم التطبيق تحليل عناصر الرسم الهندسي{' '}
              <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                LINE, LWPOLYLINE, POLYLINE, ARC
              </span>{' '}
              مع حساب الأطوال تلقائيًا وإدارة الطبقات وتحديد حالات التنفيذ.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <label className="cursor-pointer inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition shadow-sm">
                <Upload className="h-4 w-4" />
                اختيار ملف DXF من جهازك
                <input
                  type="file"
                  accept=".dxf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onDropDxfFile(f);
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                onClick={onLoadSample}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
              >
                تحميل شبكة تجريبية (Sample DXF)
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <canvas
            ref={canvasRef}
            onWheel={handleWheel}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={() => {
              setHoveredId(null);
              if (interactionRef.current.kind === 'pan') {
                interactionRef.current.kind = 'none';
              }
            }}
            onContextMenu={(e) => e.preventDefault()}
            className={`block h-full w-full ${
              toolMode === 'pan'
                ? 'cursor-grab active:cursor-grabbing'
                : hoveredId
                  ? 'cursor-pointer'
                  : 'cursor-crosshair'
            }`}
          />

          {/* Floating CAD Toolbar */}
          <div className="absolute top-3 right-3 flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-1.5 shadow-lg backdrop-blur">
            <button
              type="button"
              onClick={() => setToolMode('select')}
              title="أداة التحديد (نقر أو سحب مربع)"
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                toolMode === 'select'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <MousePointer className="h-3.5 w-3.5" />
              تحديد
            </button>
            <button
              type="button"
              onClick={() => setToolMode('pan')}
              title="أداة التحريك (Pan)"
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                toolMode === 'pan'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Hand className="h-3.5 w-3.5" />
              تحريك
            </button>

            <div className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />

            <button
              type="button"
              onClick={() => zoomBy(1.25)}
              title="تكبير (Zoom In)"
              className="rounded-lg p-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => zoomBy(0.8)}
              title="تصغير (Zoom Out)"
              className="rounded-lg p-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleFit}
              title="ملاءمة الشاشة (Fit to Screen)"
              className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              ملاءمة
            </button>

            <div className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />

            <button
              type="button"
              onClick={() => setShowGrid((v) => !v)}
              title="إظهار / إخفاء الشبكة"
              className={`rounded-lg p-1.5 transition ${
                showGrid
                  ? 'bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-white'
                  : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Grid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowLabels((v) => !v)}
              title="إظهار / إخفاء أكواد الخطوط"
              className={`rounded-lg p-1.5 transition ${
                showLabels
                  ? 'bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-white'
                  : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Tag className="h-4 w-4" />
            </button>

            <div className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />

            <button
              type="button"
              onClick={selectAllVisible}
              title="تحديد كافة خطوط الشبكة الظاهرة"
              className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <CheckSquare className="h-3.5 w-3.5" />
              تحديد الكل
            </button>
            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={() => onSelectChange(new Set())}
                title="إلغاء التحديد"
                className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                <XSquare className="h-3.5 w-3.5" />
                إلغاء ({selectedIds.size})
              </button>
            )}
          </div>

          {/* Hover info pill */}
          {hoveredElement && (
            <div className="pointer-events-none absolute top-16 right-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-3 py-2 text-xs shadow-lg backdrop-blur">
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{
                    backgroundColor: statusMap.get(hoveredElement.statusId)?.color ?? '#9E9E9E',
                  }}
                />
                <span>{hoveredElement.code || hoveredElement.id}</span>
                <span className="font-mono text-[10px] text-slate-500">
                  ({hoveredElement.type})
                </span>
              </div>
              <div className="mt-1 flex items-center gap-3 text-slate-600 dark:text-slate-300">
                <span>
                  الطول:{' '}
                  <strong>
                    {(hoveredElement.lengthRaw * unitScaleToMeters).toFixed(2)} {unitShortLabel}
                  </strong>
                </span>
                <span>الطبقة: {hoveredElement.layer}</span>
                {hoveredElement.diameter && <span>القطر: {hoveredElement.diameter}</span>}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                الحالة: {statusMap.get(hoveredElement.statusId)?.name ?? 'غير محدد'}
              </div>
            </div>
          )}

          {/* Bottom status bar */}
          <div className="pointer-events-none absolute bottom-3 right-3 left-3 flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-3 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-900/90 px-3 py-1.5 text-slate-600 dark:text-slate-300 shadow-sm backdrop-blur">
              <span className="flex items-center gap-1 font-mono" dir="ltr">
                <Crosshair className="h-3.5 w-3.5 text-blue-500" />
                {cursorWorld
                  ? `X: ${cursorWorld.x.toFixed(2)}, Y: ${cursorWorld.y.toFixed(2)}`
                  : 'X: 0.00, Y: 0.00'}
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span>
                تلميح: اسحب مربعًا لتحديد عدة خطوط • اضغط{' '}
                <kbd className="rounded bg-slate-100 dark:bg-slate-800 px-1">Shift</kbd> للإضافة •
                الزر الأوسط/الأيمن للتحريك
              </span>
            </div>
          </div>
        </>
      )}

      {/* Drag-over DXF overlay */}
      {isDragOverFile && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-blue-600/20 backdrop-blur-[2px] border-4 border-dashed border-blue-500">
          <div className="rounded-2xl bg-white dark:bg-slate-900 px-6 py-4 text-base font-bold text-blue-600 dark:text-blue-400 shadow-xl">
            أفلت ملف DXF لتحميل الشبكة الهندسية
          </div>
        </div>
      )}
    </div>
  );
};
