import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  Crosshair,
  Grid,
  Hand,
  Maximize2,
  MousePointer,
  Tag,
  Upload,
  XSquare,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  AnnotationEntity,
  BoundingBox,
  DxfLayer,
  PipeElement,
  Point2D,
  StatusDefinition,
} from '../types';
import {
  SpatialGrid,
  type ViewTransform,
  boxIntersectsElement,
  computeVisibleFitBounds,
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
  originOffset?: Point2D;
  fitNonce?: number;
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
  originOffset = { x: 0, y: 0 },
  fitNonce = 0,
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

  // Spatial index for fast hover & box selection across 44,000+ elements
  const spatialGrid = useMemo(
    () => new SpatialGrid(selectableElements, bounds),
    [selectableElements, bounds]
  );

  const handleFit = useCallback(() => {
    if (size.width <= 0 || size.height <= 0) return;
    const fitBounds = computeVisibleFitBounds(elements, annotations, layers, bounds);
    setView(fitBoundsToView(fitBounds, size.width, size.height, 48));
  }, [elements, annotations, layers, bounds, size.width, size.height]);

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

  // Auto-fit when loading new bounds, resizing from empty, or when parent triggers fitNonce
  const boundsKey = `${bounds.minX.toFixed(3)}_${bounds.minY.toFixed(3)}_${bounds.maxX.toFixed(3)}_${bounds.maxY.toFixed(3)}`;
  const hasValidSize = size.width > 50 && size.height > 50;
  useEffect(() => {
    if (elements.length > 0 && hasValidSize) {
      const fitBounds = computeVisibleFitBounds(elements, annotations, layers, bounds);
      setView(fitBoundsToView(fitBounds, size.width, size.height, 48));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boundsKey, elements.length > 0, fitNonce, hasValidSize]);

  useEffect(() => {
    if (viewRefOut) {
      viewRefOut.current = { view, width: size.width, height: size.height };
    }
  }, [view, size, viewRefOut]);

  // High-performance batched canvas rendering with viewport culling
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

    const halfW = size.width / 2;
    const halfH = size.height / 2;
    const zoom = Math.max(1e-9, view.zoom);
    const vcx = view.cx;
    const vcy = view.cy;

    // World viewport bounds (+15px margin)
    const marginW = 15 / zoom;
    const viewMinX = vcx - halfW / zoom - marginW;
    const viewMaxX = vcx + halfW / zoom + marginW;
    const viewMinY = vcy - halfH / zoom - marginW;
    const viewMaxY = vcy + halfH / zoom + marginW;

    // 1) Grid
    if (showGrid) {
      const span = Math.max(viewMaxX - viewMinX, viewMaxY - viewMinY);
      const step = niceGridStep(span);
      const startX = Math.floor(viewMinX / step) * step;
      const endX = Math.ceil(viewMaxX / step) * step;
      const startY = Math.floor(viewMinY / step) * step;
      const endY = Math.ceil(viewMaxY / step) * step;

      ctx.lineWidth = 1;
      ctx.strokeStyle = darkMode ? 'rgba(51, 65, 85, 0.35)' : 'rgba(203, 213, 225, 0.65)';
      ctx.beginPath();
      for (let gx = startX; gx <= endX; gx += step) {
        const sx = (gx - vcx) * zoom + halfW;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, size.height);
      }
      for (let gy = startY; gy <= endY; gy += step) {
        const sy = -(gy - vcy) * zoom + halfH;
        ctx.moveTo(0, sy);
        ctx.lineTo(size.width, sy);
      }
      ctx.stroke();
    }

    // 2) Batch Reference Layers by color (thin muted background geometry)
    const refBuckets = new Map<string, PipeElement[]>();
    const pipeBuckets = new Map<string, PipeElement[]>();
    const specialPipes: PipeElement[] = [];
    let visiblePipeCount = 0;

    for (let i = 0; i < elements.length; i++) {
      const el = elements[i];
      const lyr = layers[el.layer];
      if (lyr && !lyr.visible) continue;

      // Viewport culling
      const bb = el.bbox;
      if (
        bb.maxX < viewMinX ||
        bb.minX > viewMaxX ||
        bb.maxY < viewMinY ||
        bb.minY > viewMaxY
      ) {
        continue;
      }

      if (lyr?.isReference) {
        const rColor = lyr.color || (darkMode ? '#475569' : '#94A3B8');
        let bucket = refBuckets.get(rColor);
        if (!bucket) {
          bucket = [];
          refBuckets.set(rColor, bucket);
        }
        bucket.push(el);
        continue;
      }

      visiblePipeCount += 1;
      if (selectedIds.has(el.id) || hoveredId === el.id) {
        specialPipes.push(el);
        continue;
      }

      const color = statusMap.get(el.statusId)?.color ?? '#9E9E9E';
      let bucket = pipeBuckets.get(color);
      if (!bucket) {
        bucket = [];
        pipeBuckets.set(color, bucket);
      }
      bucket.push(el);
    }

    // Render Reference Layers batched in safe GPU chunks
    if (refBuckets.size > 0) {
      ctx.save();
      ctx.globalAlpha = darkMode ? 0.32 : 0.42;
      ctx.lineWidth = 1.1;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (const [color, bucket] of refBuckets) {
        ctx.strokeStyle = color;
        ctx.beginPath();
        let segsInBatch = 0;
        for (let b = 0; b < bucket.length; b++) {
          const el = bucket[b];
          const pts = el.points;
          if (pts.length < 2) continue;
          const x0 = (pts[0].x - vcx) * zoom + halfW;
          const y0 = -(pts[0].y - vcy) * zoom + halfH;
          if (!Number.isFinite(x0) || !Number.isFinite(y0)) continue;
          ctx.moveTo(x0, y0);
          if (pts.length > 2 && (el.bbox.maxX - el.bbox.minX) * zoom < 2 && (el.bbox.maxY - el.bbox.minY) * zoom < 2) {
            const last = pts[pts.length - 1];
            ctx.lineTo((last.x - vcx) * zoom + halfW, -(last.y - vcy) * zoom + halfH);
            segsInBatch += 1;
          } else {
            for (let k = 1; k < pts.length; k++) {
              ctx.lineTo((pts[k].x - vcx) * zoom + halfW, -(pts[k].y - vcy) * zoom + halfH);
              segsInBatch += 1;
            }
          }
          if (segsInBatch >= 4000) {
            ctx.stroke();
            ctx.beginPath();
            segsInBatch = 0;
          }
        }
        if (segsInBatch > 0) ctx.stroke();
      }
      ctx.restore();
    }

    // 3) Annotations (CIRCLE, TEXT, MTEXT) culled to viewport & capped
    let drawnTexts = 0;
    for (let i = 0; i < annotations.length; i++) {
      const ann = annotations[i];
      const lyr = layers[ann.layer];
      if (lyr && !lyr.visible) continue;
      const r = ann.radius ?? 0;
      if (
        ann.x + r < viewMinX ||
        ann.x - r > viewMaxX ||
        ann.y + r < viewMinY ||
        ann.y - r > viewMaxY
      ) {
        continue;
      }

      const sx = (ann.x - vcx) * zoom + halfW;
      const sy = -(ann.y - vcy) * zoom + halfH;

      if (ann.type === 'CIRCLE' && ann.radius) {
        const rPx = ann.radius * zoom;
        if (rPx >= 0.75) {
          ctx.save();
          ctx.strokeStyle = lyr?.color || ann.color || '#10B981';
          ctx.globalAlpha = 0.7;
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(1.5, rPx), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      } else if ((ann.type === 'TEXT' || ann.type === 'MTEXT') && ann.text && drawnTexts < 120) {
        const fontPx = Math.min(16, (ann.height ?? 2.5) * zoom * 0.85);
        if (fontPx >= 8) {
          drawnTexts += 1;
          ctx.save();
          ctx.font = `500 ${fontPx.toFixed(1)}px Cairo, sans-serif`;
          ctx.fillStyle = darkMode ? 'rgba(203, 213, 225, 0.72)' : 'rgba(51, 65, 85, 0.72)';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillText(ann.text, sx, sy);
          ctx.restore();
        }
      }
    }

    // 4) Render Pipe Network Batched by Status Color in safe GPU chunks (<= 4000 segments per stroke)
    // Prevents Skia/ANGLE/Direct3D GPU path vertex buffer overflow on 100k+ entity DXFs.
    const pipeWidth =
      visiblePipeCount > 25000
        ? 1.7
        : visiblePipeCount > 8000
          ? 2.0
          : visiblePipeCount > 1500
            ? 2.4
            : visiblePipeCount > 250
              ? 2.9
              : 3.4;

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = pipeWidth;

    for (const [color, bucket] of pipeBuckets) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      let segsInBatch = 0;
      for (let b = 0; b < bucket.length; b++) {
        const el = bucket[b];
        const pts = el.points;
        if (pts.length < 2) continue;
        const x0 = (pts[0].x - vcx) * zoom + halfW;
        const y0 = -(pts[0].y - vcy) * zoom + halfH;
        if (!Number.isFinite(x0) || !Number.isFinite(y0)) continue;
        ctx.moveTo(x0, y0);
        if (pts.length > 2 && (el.bbox.maxX - el.bbox.minX) * zoom < 2 && (el.bbox.maxY - el.bbox.minY) * zoom < 2) {
          const last = pts[pts.length - 1];
          ctx.lineTo((last.x - vcx) * zoom + halfW, -(last.y - vcy) * zoom + halfH);
          segsInBatch += 1;
        } else {
          for (let k = 1; k < pts.length; k++) {
            ctx.lineTo((pts[k].x - vcx) * zoom + halfW, -(pts[k].y - vcy) * zoom + halfH);
            segsInBatch += 1;
          }
        }
        if (segsInBatch >= 4000) {
          ctx.stroke();
          ctx.beginPath();
          segsInBatch = 0;
        }
      }
      if (segsInBatch > 0) ctx.stroke();
    }
    ctx.restore();

    // 5) Render Selected & Hovered Pipe Elements on top
    for (let i = 0; i < specialPipes.length; i++) {
      const el = specialPipes[i];
      const isSelected = selectedIds.has(el.id);
      const isHovered = hoveredId === el.id;
      const color = statusMap.get(el.statusId)?.color ?? '#9E9E9E';

      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      const tracePath = () => {
        ctx.beginPath();
        for (let k = 0; k < el.points.length; k++) {
          const sx = (el.points[k].x - vcx) * zoom + halfW;
          const sy = -(el.points[k].y - vcy) * zoom + halfH;
          if (k === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
      };

      if (isSelected) {
        tracePath();
        ctx.strokeStyle = darkMode ? '#38BDF8' : '#0284C7';
        ctx.lineWidth = 9;
        ctx.globalAlpha = 0.45;
        ctx.stroke();
      } else if (isHovered) {
        tracePath();
        ctx.strokeStyle = darkMode ? '#F8FAFC' : '#0F172A';
        ctx.lineWidth = 7;
        ctx.globalAlpha = 0.25;
        ctx.stroke();
      }

      tracePath();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = color;
      ctx.lineWidth = isSelected ? 4.5 : 4;
      ctx.stroke();

      if (isSelected && el.points.length >= 2) {
        const pStart = worldToScreen(el.points[0].x, el.points[0].y, view, size.width, size.height);
        const last = el.points[el.points.length - 1];
        const pEnd = worldToScreen(last.x, last.y, view, size.width, size.height);
        ctx.fillStyle = darkMode ? '#F8FAFC' : '#0F172A';
        for (const ep of [pStart, pEnd]) {
          ctx.beginPath();
          ctx.arc(ep.x, ep.y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 6) Smart Code Labels (only when <= 80 pipes are visible in viewport so large networks aren't buried!)
    if (showLabels && visiblePipeCount <= 80) {
      ctx.save();
      ctx.font = '600 10.5px Cairo, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const bucket of pipeBuckets.values()) {
        for (let b = 0; b < bucket.length; b++) {
          const el = bucket[b];
          if (!el.code && !el.diameter) continue;
          const mpX = (el.midpoint.x - vcx) * zoom + halfW;
          const mpY = -(el.midpoint.y - vcy) * zoom + halfH;
          if (mpX < -40 || mpX > size.width + 40 || mpY < -20 || mpY > size.height + 20) continue;
          const labelText = el.diameter ? `${el.code} (${el.diameter})` : el.code;
          const tw = ctx.measureText(labelText).width;
          ctx.fillStyle = darkMode ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.9)';
          ctx.strokeStyle = darkMode ? 'rgba(148,163,184,0.35)' : 'rgba(148,163,184,0.5)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(mpX - tw / 2 - 5, mpY - 9, tw + 10, 17, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = darkMode ? '#E2E8F0' : '#0F172A';
          ctx.fillText(labelText, mpX, mpY);
        }
      }
      for (let i = 0; i < specialPipes.length; i++) {
        const el = specialPipes[i];
        if (!el.code && !el.diameter) continue;
        const mpX = (el.midpoint.x - vcx) * zoom + halfW;
        const mpY = -(el.midpoint.y - vcy) * zoom + halfH;
        const labelText = el.diameter ? `${el.code} (${el.diameter})` : el.code;
        const tw = ctx.measureText(labelText).width;
        ctx.fillStyle = darkMode ? 'rgba(15, 23, 42, 0.92)' : 'rgba(255, 255, 255, 0.95)';
        ctx.strokeStyle = '#0284C7';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(mpX - tw / 2 - 5, mpY - 9, tw + 10, 17, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = darkMode ? '#E2E8F0' : '#0F172A';
        ctx.fillText(labelText, mpX, mpY);
      }
      ctx.restore();
    }

    // 7) Selection box overlay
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
      const candidates = spatialGrid.queryBox({
        minX: wp.x - tolWorld,
        maxX: wp.x + tolWorld,
        minY: wp.y - tolWorld,
        maxY: wp.y + tolWorld,
      });
      let bestDist = Infinity;
      let bestEl: PipeElement | null = null;
      for (let i = 0; i < candidates.length; i++) {
        const el = candidates[i];
        const d = hitTestElement(el, wp.x, wp.y, tolWorld);
        if (d < bestDist) {
          bestDist = d;
          bestEl = el;
        }
      }
      return bestEl;
    },
    [view, size.width, size.height, spatialGrid]
  );

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const before = screenToWorld(sx, sy, view, size.width, size.height);
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    const nextZoom = Math.max(0.001, Math.min(10000, view.zoom * factor));
    const nextCx = before.x - (sx - size.width / 2) / nextZoom;
    const nextCy = before.y + (sy - size.height / 2) / nextZoom;
    setView({ cx: nextCx, cy: nextCy, zoom: nextZoom });
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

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
        const w1 = screenToWorld(inter.startX, inter.startY, view, size.width, size.height);
        const w2 = screenToWorld(sx, sy, view, size.width, size.height);
        const box: BoundingBox = {
          minX: Math.min(w1.x, w2.x),
          minY: Math.min(w1.y, w2.y),
          maxX: Math.max(w1.x, w2.x),
          maxY: Math.max(w1.y, w2.y),
        };
        const next = inter.additive ? new Set(selectedIds) : new Set<string>();
        const candidates = spatialGrid.queryBox(box);
        for (let i = 0; i < candidates.length; i++) {
          const el = candidates[i];
          if (boxIntersectsElement(el, box)) {
            next.add(el.id);
          }
        }
        onSelectChange(next);
      } else {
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
      zoom: Math.max(0.001, Math.min(10000, prev.zoom * factor)),
    }));
  };

  const selectAllVisible = () => {
    onSelectChange(new Set(selectableElements.map((e) => e.id)));
  };

  const displayCoordX = cursorWorld ? cursorWorld.x + originOffset.x : originOffset.x;
  const displayCoordY = cursorWorld ? cursorWorld.y + originOffset.y : originOffset.y;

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
              بما في ذلك الإحداثيات الكبيرة (UTM) وحساب الأطوال وإدارة الطبقات.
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
              onClick={() => zoomBy(1.3)}
              title="تكبير (Zoom In)"
              className="rounded-lg p-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => zoomBy(1 / 1.3)}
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
              title="إظهار / إخفاء أكواد الخطوط (تظهر تلقائيًا عند التقريب)"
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
                {`X: ${displayCoordX.toFixed(2)}, Y: ${displayCoordY.toFixed(2)}`}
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
