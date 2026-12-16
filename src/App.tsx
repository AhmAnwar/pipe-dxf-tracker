import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileDown,
  FileText,
  FolderOpen,
  Layers,
  List,
  Moon,
  PieChart,
  Save,
  Settings2,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_LAYER_KEYWORD_SETTINGS,
  DEFAULT_STATUSES,
  DRAWING_UNITS,
  LOCAL_STORAGE_KEY,
  THEME_STORAGE_KEY,
} from './constants';
import type {
  DrawingUnit,
  LayerKeywordSettings,
  PipeElement,
  ProjectMeta,
  ProjectState,
  StatusDefinition,
} from './types';
import { parseDxfString } from './lib/dxfParser';
import { generateSamplePipeNetworkDxf } from './lib/sampleDxf';
import { computeDashboardSummary } from './lib/dashboardStats';
import { loadProjectFromIndexedDb, saveProjectToIndexedDb } from './lib/projectStorage';
import {
  applyKeywordClassificationToLayers,
  loadKeywordSettingsFromStorage,
  saveKeywordSettingsToStorage,
  saveLayerClassificationsToStorage,
} from './lib/layerClassifier';
import type { ViewTransform } from './lib/cadGeometry';
import { CadCanvas } from './components/CadCanvas';
import { DashboardPanel } from './components/DashboardPanel';
import { SelectionInspector } from './components/SelectionInspector';
import { LayerPanel } from './components/LayerPanel';
import { PipeListPanel } from './components/PipeListPanel';
import { StatusManagerModal } from './components/StatusManagerModal';
import { ExportModal } from './components/ExportModal';

const LEGACY_STATUS_NAME_MAP: Record<string, string> = {
  'لم يبدأ / غير محدد': 'Not Started',
  'الحفر (Excavation)': 'Excavation',
  'التركيب (Installation)': 'Installation',
  'الردم (Backfilling)': 'Backfilling',
  'الاختبار (Testing)': 'Testing',
};

function normalizeRestoredProject(proj: ProjectState): ProjectState {
  const migratedStatuses = proj.statuses.map((st) => ({
    ...st,
    name: LEGACY_STATUS_NAME_MAP[st.name] ?? st.name,
  }));
  const migratedName =
    proj.meta.projectName === 'مشروع شبكة المواسير'
      ? 'Infrastructure Network Project'
      : proj.meta.projectName;
  return {
    ...proj,
    meta: { ...proj.meta, projectName: migratedName },
    statuses: migratedStatuses,
    layerKeywordSettings: proj.layerKeywordSettings ?? loadKeywordSettingsFromStorage(),
  };
}

function createEmptyProject(): ProjectState {
  return {
    version: 1,
    meta: {
      projectName: 'Infrastructure Network Project',
      projectCode: '',
      clientName: '',
      contractorName: '',
      engineerName: '',
      fileName: '',
      drawingUnit: 'm',
      unitScaleToMeters: 1,
      savedAt: new Date().toISOString(),
    },
    originOffset: { x: 0, y: 0 },
    layerKeywordSettings: loadKeywordSettingsFromStorage(),
    statuses: DEFAULT_STATUSES.map((s) => ({ ...s })),
    layers: {},
    elements: [],
    annotations: [],
    bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 },
  };
}

type SidebarTab = 'overview' | 'layers' | 'table';

export function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const [project, setProject] = useState<ProjectState>(() => createEmptyProject());
  const [hydrated, setHydrated] = useState(false);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('overview');
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [fitNonce, setFitNonce] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const canvasViewportRef = useRef<{
    view: ViewTransform;
    width: number;
    height: number;
  } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Restore saved project from IndexedDB (fallback to legacy localStorage once)
  useEffect(() => {
    let active = true;
    (async () => {
      const idbProj = await loadProjectFromIndexedDb();
      if (!active) return;
      if (idbProj) {
        setProject(normalizeRestoredProject(idbProj));
      } else {
        try {
          const legacy = localStorage.getItem(LOCAL_STORAGE_KEY);
          if (legacy) {
            const parsed = JSON.parse(legacy) as ProjectState;
            if (parsed && Array.isArray(parsed.elements) && Array.isArray(parsed.statuses)) {
              setProject(normalizeRestoredProject(parsed));
            }
          }
        } catch {
          // ignore
        }
      }
      setHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Sync keyword settings & layer classifications to LocalStorage and auto-save project
  const activeKeywords = project.layerKeywordSettings ?? DEFAULT_LAYER_KEYWORD_SETTINGS;

  useEffect(() => {
    if (!hydrated) return;
    saveKeywordSettingsToStorage(activeKeywords);
  }, [activeKeywords, hydrated]);

  useEffect(() => {
    if (!hydrated || project.elements.length === 0) return;
    saveLayerClassificationsToStorage(project.meta.fileName, project.layers);
    const timer = setTimeout(() => {
      void saveProjectToIndexedDb(project);
      if (project.elements.length <= 5000) {
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(project));
        } catch {
          // ignore quota error
        }
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [project, hydrated]);

  const unitShortLabel = DRAWING_UNITS[project.meta.drawingUnit]?.shortLabel ?? 'm';

  const summary = useMemo(
    () =>
      computeDashboardSummary(
        project.elements,
        project.layers,
        project.statuses,
        project.meta.unitScaleToMeters
      ),
    [project.elements, project.layers, project.statuses, project.meta.unitScaleToMeters]
  );

  const selectedElements = useMemo(() => {
    if (selectedIds.size === 0) return [];
    return project.elements.filter((el) => selectedIds.has(el.id));
  }, [project.elements, selectedIds]);

  const loadDxfContent = useCallback(
    (content: string, fileName: string) => {
      const defaultStatus =
        project.statuses.find((s) => s.isDefaultUnstarted)?.id ??
        project.statuses[0]?.id ??
        'unstarted';
      const kwSettings = project.layerKeywordSettings ?? loadKeywordSettingsFromStorage();
      const parsed = parseDxfString(content, defaultStatus, kwSettings);

      if (parsed.elements.length === 0) {
        showToast('No linear geometry entities (LINE/POLYLINE/ARC) found in this DXF file.');
        return;
      }

      const unitMeta = DRAWING_UNITS[parsed.detectedUnit] ?? DRAWING_UNITS.m;
      const baseTitle = fileName.replace(/\.dxf$/i, '') || 'Infrastructure Network Project';

      setProject((prev) => ({
        ...prev,
        meta: {
          ...prev.meta,
          projectName: baseTitle,
          fileName,
          drawingUnit: parsed.detectedUnit,
          unitScaleToMeters: unitMeta.scaleToMeters,
          savedAt: new Date().toISOString(),
        },
        originOffset: parsed.originOffset,
        layers: parsed.layers,
        elements: parsed.elements,
        annotations: parsed.annotations,
        bounds: parsed.bounds,
      }));
      setSelectedIds(new Set());
      setFitNonce((n) => n + 1);
      showToast(
        `Imported ${parsed.elements.length.toLocaleString('en-US')} elements across ${Object.keys(parsed.layers).length} layers`
      );
    },
    [project.statuses, project.layerKeywordSettings, showToast]
  );

  const handleDxfFile = useCallback(
    (file: File) => {
      if (!file.name.toLowerCase().endsWith('.dxf')) {
        showToast('Please select a valid .dxf file.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          loadDxfContent(reader.result, file.name);
        }
      };
      reader.readAsText(file);
    },
    [loadDxfContent, showToast]
  );

  const handleLoadSample = useCallback(() => {
    const sample = generateSamplePipeNetworkDxf();
    loadDxfContent(sample, 'sample-pipe-network.dxf');
  }, [loadDxfContent]);

  const handleSaveProjectJson = () => {
    const updated: ProjectState = {
      ...project,
      meta: { ...project.meta, savedAt: new Date().toISOString() },
    };
    const blob = new Blob([JSON.stringify(updated)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (project.meta.projectName || 'project')
      .replace(/[\\/:*?"<>|]/g, '_')
      .toLowerCase()
      .replace(/\s+/g, '-');
    a.href = url;
    a.download = `infrastructure-tracker-${safeName}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Project file (.json) saved.');
  };

  const handleOpenProjectJson = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as ProjectState;
        if (!parsed || !Array.isArray(parsed.elements) || !Array.isArray(parsed.statuses)) {
          throw new Error('Invalid project JSON format');
        }
        const normalized = normalizeRestoredProject(parsed);
        setProject(normalized);
        if (normalized.layerKeywordSettings) {
          saveKeywordSettingsToStorage(normalized.layerKeywordSettings);
        }
        setSelectedIds(new Set());
        setFitNonce((n) => n + 1);
        showToast(`Restored project "${normalized.meta.projectName}".`);
      } catch {
        showToast('Could not read JSON project file. Please verify the file format.');
      }
    };
    reader.readAsText(file);
  };

  const handleAssignStatus = (statusId: string) => {
    if (selectedIds.size === 0) return;
    const now = new Date().toISOString();
    setProject((prev) => ({
      ...prev,
      elements: prev.elements.map((el) =>
        selectedIds.has(el.id) ? { ...el, statusId, updatedAt: now } : el
      ),
    }));
  };

  const handleUpdateSingleMeta = (
    id: string,
    patch: Partial<Pick<PipeElement, 'code' | 'diameter' | 'notes'>>
  ) => {
    setProject((prev) => ({
      ...prev,
      elements: prev.elements.map((el) => (el.id === id ? { ...el, ...patch } : el)),
    }));
  };

  const handleBatchUpdateMeta = (patch: {
    diameter?: string;
    notes?: string;
    codePrefix?: string;
  }) => {
    let seq = 1;
    setProject((prev) => ({
      ...prev,
      elements: prev.elements.map((el) => {
        if (!selectedIds.has(el.id)) return el;
        const next: PipeElement = { ...el };
        if (patch.diameter !== undefined) next.diameter = patch.diameter;
        if (patch.notes !== undefined) next.notes = patch.notes;
        if (patch.codePrefix) {
          next.code = `${patch.codePrefix}${String(seq).padStart(3, '0')}`;
          seq += 1;
        }
        return next;
      }),
    }));
    showToast('Updated properties for selected lines.');
  };

  const handleToggleLayerVisible = (layerName: string) => {
    setProject((prev) => ({
      ...prev,
      layers: {
        ...prev.layers,
        [layerName]: {
          ...prev.layers[layerName],
          visible: !prev.layers[layerName].visible,
          classificationSource: 'manual',
        },
      },
    }));
  };

  const handleToggleLayerReference = (layerName: string) => {
    setProject((prev) => {
      const cur = prev.layers[layerName];
      if (!cur) return prev;
      const nextIsRef = !cur.visible ? false : !cur.isReference;
      return {
        ...prev,
        layers: {
          ...prev.layers,
          [layerName]: {
            ...cur,
            isReference: nextIsRef,
            visible: true,
            classificationSource: 'manual',
            matchedKeyword: undefined,
          },
        },
      };
    });
  };

  const handleSetLayerExcluded = (layerName: string) => {
    setProject((prev) => {
      const cur = prev.layers[layerName];
      if (!cur) return prev;
      const makeExcluded = cur.visible;
      return {
        ...prev,
        layers: {
          ...prev.layers,
          [layerName]: {
            ...cur,
            visible: !makeExcluded,
            isReference: makeExcluded ? true : cur.isReference,
            classificationSource: 'manual',
          },
        },
      };
    });
  };

  const handleAddKeyword = (kind: 'pipe' | 'exclude', rawKw: string) => {
    const kw = rawKw.trim().toUpperCase();
    if (!kw) return;
    setProject((prev) => {
      const cur = prev.layerKeywordSettings ?? { ...DEFAULT_LAYER_KEYWORD_SETTINGS };
      const list = kind === 'pipe' ? cur.pipeKeywords : cur.excludeKeywords;
      if (list.includes(kw)) return prev;
      const updated: LayerKeywordSettings = {
        pipeKeywords: kind === 'pipe' ? [...cur.pipeKeywords, kw] : cur.pipeKeywords,
        excludeKeywords: kind === 'exclude' ? [...cur.excludeKeywords, kw] : cur.excludeKeywords,
      };
      return { ...prev, layerKeywordSettings: updated };
    });
  };

  const handleRemoveKeyword = (kind: 'pipe' | 'exclude', kw: string) => {
    setProject((prev) => {
      const cur = prev.layerKeywordSettings ?? { ...DEFAULT_LAYER_KEYWORD_SETTINGS };
      const updated: LayerKeywordSettings = {
        pipeKeywords:
          kind === 'pipe'
            ? cur.pipeKeywords.filter((k) => k !== kw)
            : cur.pipeKeywords,
        excludeKeywords:
          kind === 'exclude'
            ? cur.excludeKeywords.filter((k) => k !== kw)
            : cur.excludeKeywords,
      };
      return { ...prev, layerKeywordSettings: updated };
    });
  };

  const handleResetKeywords = () => {
    setProject((prev) => ({
      ...prev,
      layerKeywordSettings: {
        pipeKeywords: [...DEFAULT_LAYER_KEYWORD_SETTINGS.pipeKeywords],
        excludeKeywords: [...DEFAULT_LAYER_KEYWORD_SETTINGS.excludeKeywords],
      },
    }));
    showToast('Default layer keywords restored.');
  };

  const handleApplyKeywordSort = () => {
    const settings = project.layerKeywordSettings ?? DEFAULT_LAYER_KEYWORD_SETTINGS;
    const updatedLayers = applyKeywordClassificationToLayers(project.layers, settings);
    const pipeLayerCount = Object.values(updatedLayers).filter((l) => !l.isReference).length;
    const refLayerCount = Object.values(updatedLayers).filter((l) => l.isReference).length;
    setProject((prev) => ({
      ...prev,
      layers: updatedLayers,
    }));
    setSelectedIds(new Set());
    setFitNonce((n) => n + 1);
    showToast(`Sorting applied: ${pipeLayerCount} pipe layers • ${refLayerCount} reference layers`);
  };

  const handleIsolateLayer = (layerName: string) => {
    setProject((prev) => {
      const next = { ...prev.layers };
      for (const k of Object.keys(next)) {
        next[k] = {
          ...next[k],
          visible: k === layerName,
          isReference: k === layerName ? false : next[k].isReference,
          classificationSource: k === layerName ? 'manual' : next[k].classificationSource,
        };
      }
      return { ...prev, layers: next };
    });
    setFitNonce((n) => n + 1);
    showToast(`Isolated layer "${layerName}" and fitted to screen.`);
  };

  const handleShowAllLayers = () => {
    setProject((prev) => {
      const next = { ...prev.layers };
      for (const k of Object.keys(next)) {
        next[k] = { ...next[k], visible: true };
      }
      return { ...prev, layers: next };
    });
    setFitNonce((n) => n + 1);
  };

  const handleShowPipesOnly = () => {
    setProject((prev) => {
      const next = { ...prev.layers };
      for (const k of Object.keys(next)) {
        next[k] = { ...next[k], visible: !next[k].isReference };
      }
      return { ...prev, layers: next };
    });
    setFitNonce((n) => n + 1);
  };

  const handleUpdateStatus = (id: string, patch: Partial<StatusDefinition>) => {
    setProject((prev) => ({
      ...prev,
      statuses: prev.statuses.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const handleAddStatus = (name: string, color: string) => {
    const id = `custom_${Date.now()}`;
    setProject((prev) => ({
      ...prev,
      statuses: [...prev.statuses, { id, name, color }],
    }));
  };

  const handleDeleteStatus = (id: string) => {
    const fallbackId =
      project.statuses.find((s) => s.isDefaultUnstarted)?.id ??
      project.statuses[0]?.id ??
      'unstarted';
    if (id === fallbackId) return;
    setProject((prev) => ({
      ...prev,
      statuses: prev.statuses.filter((s) => s.id !== id),
      elements: prev.elements.map((el) =>
        el.statusId === id ? { ...el, statusId: fallbackId } : el
      ),
    }));
  };

  const handleResetStatuses = () => {
    const validIds = new Set(DEFAULT_STATUSES.map((s) => s.id));
    setProject((prev) => ({
      ...prev,
      statuses: DEFAULT_STATUSES.map((s) => ({ ...s })),
      elements: prev.elements.map((el) =>
        validIds.has(el.statusId) ? el : { ...el, statusId: 'unstarted' }
      ),
    }));
  };

  const handleSelectByStatus = (statusId: string) => {
    const ids = new Set(
      project.elements
        .filter((el) => !project.layers[el.layer]?.isReference && el.statusId === statusId)
        .map((el) => el.id)
    );
    setSelectedIds(ids);
  };

  const handleUnitChange = (unit: DrawingUnit) => {
    const info = DRAWING_UNITS[unit] ?? DRAWING_UNITS.m;
    setProject((prev) => ({
      ...prev,
      meta: {
        ...prev.meta,
        drawingUnit: unit,
        unitScaleToMeters: info.scaleToMeters,
      },
    }));
  };

  const handleUpdateProjectMeta = (patch: Partial<ProjectMeta>) => {
    setProject((prev) => ({
      ...prev,
      meta: { ...prev.meta, ...patch },
    }));
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Navbar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 shadow-sm z-20">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white font-extrabold text-xs tracking-tight shadow-sm shrink-0">
            ITA
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-slate-100 whitespace-nowrap">
                Infrastructure Tracker App
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">|</span>
              <input
                type="text"
                value={project.meta.projectName}
                onChange={(e) => handleUpdateProjectMeta({ projectName: e.target.value })}
                aria-label="Project Name"
                className="bg-transparent font-semibold text-xs sm:text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 rounded px-1.5 py-0.5 truncate max-w-[180px] sm:max-w-[260px]"
              />
              {project.meta.fileName && (
                <span className="hidden lg:inline-block rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                  {project.meta.fileName}
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Pipe Network Execution Status Tracker for DXF Drawings • Auto-saved locally
            </div>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 px-3 py-1.5 text-xs font-bold text-white dark:text-slate-900 hover:opacity-90 transition">
            <Upload className="h-3.5 w-3.5" />
            Import DXF
            <input
              type="file"
              accept=".dxf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleDxfFile(f);
                e.target.value = '';
              }}
            />
          </label>

          <button
            type="button"
            onClick={handleLoadSample}
            title="Load a sample pipe network DXF for testing"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
            <span className="hidden sm:inline">Sample DXF</span>
          </button>

          <select
            value={project.meta.drawingUnit}
            onChange={(e) => handleUnitChange(e.target.value as DrawingUnit)}
            title="DXF Drawing Units"
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            {Object.entries(DRAWING_UNITS).map(([key, val]) => (
              <option key={key} value={key}>
                {val.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleSaveProjectJson}
            disabled={project.elements.length === 0}
            title="Save Project as JSON"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 transition"
          >
            <Save className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Save JSON</span>
          </button>

          <label
            title="Open Saved JSON Project"
            className="cursor-pointer inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Open JSON</span>
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleOpenProjectJson(f);
                e.target.value = '';
              }}
            />
          </label>

          <button
            type="button"
            onClick={() => setStatusModalOpen(true)}
            title="Status & Color Settings"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Statuses</span>
          </button>

          <button
            type="button"
            disabled={project.elements.length === 0}
            onClick={() => setExportModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-40 transition shadow-sm"
          >
            <FileDown className="h-4 w-4" />
            Export PDF & Report
          </button>

          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
          >
            {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Content (LTR: Sidebar Left, Canvas Right) */}
      <div className="flex flex-1 overflow-hidden">
        <aside className="w-80 lg:w-96 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col overflow-hidden">
          <div className="grid grid-cols-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 p-1 gap-1">
            <button
              type="button"
              onClick={() => setSidebarTab('overview')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                sidebarTab === 'overview'
                  ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              <PieChart className="h-3.5 w-3.5" />
              Overview
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab('layers')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                sidebarTab === 'layers'
                  ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Layers
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab('table')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                sidebarTab === 'table'
                  ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Pipe Schedule
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
            {sidebarTab === 'overview' && (
              <>
                <SelectionInspector
                  selectedElements={selectedElements}
                  statuses={project.statuses}
                  unitScaleToMeters={project.meta.unitScaleToMeters}
                  unitShortLabel={unitShortLabel}
                  onAssignStatus={handleAssignStatus}
                  onUpdateSingleMeta={handleUpdateSingleMeta}
                  onBatchUpdateMeta={handleBatchUpdateMeta}
                />
                <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
                  <DashboardPanel
                    summary={summary}
                    unitShortLabel={unitShortLabel}
                    onSelectByStatus={handleSelectByStatus}
                    onOpenStatusModal={() => setStatusModalOpen(true)}
                  />
                </div>
              </>
            )}

            {sidebarTab === 'layers' && (
              <LayerPanel
                layers={project.layers}
                keywordSettings={activeKeywords}
                onToggleVisible={handleToggleLayerVisible}
                onToggleReference={handleToggleLayerReference}
                onSetExcluded={handleSetLayerExcluded}
                onIsolateLayer={handleIsolateLayer}
                onShowAll={handleShowAllLayers}
                onShowPipesOnly={handleShowPipesOnly}
                onAddKeyword={handleAddKeyword}
                onRemoveKeyword={handleRemoveKeyword}
                onResetKeywords={handleResetKeywords}
                onApplyKeywordSort={handleApplyKeywordSort}
              />
            )}

            {sidebarTab === 'table' && (
              <PipeListPanel
                elements={project.elements}
                layers={project.layers}
                statuses={project.statuses}
                selectedIds={selectedIds}
                unitScaleToMeters={project.meta.unitScaleToMeters}
                unitShortLabel={unitShortLabel}
                onSelectElement={(id, additive) => {
                  if (additive) {
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(id)) next.delete(id);
                      else next.add(id);
                      return next;
                    });
                  } else {
                    setSelectedIds(new Set([id]));
                  }
                }}
              />
            )}
          </div>
        </aside>

        {/* CAD Canvas Workspace */}
        <main className="relative flex-1 flex flex-col overflow-hidden">
          <CadCanvas
            elements={project.elements}
            annotations={project.annotations}
            layers={project.layers}
            statuses={project.statuses}
            bounds={project.bounds}
            originOffset={project.originOffset}
            fitNonce={fitNonce}
            selectedIds={selectedIds}
            unitScaleToMeters={project.meta.unitScaleToMeters}
            unitShortLabel={unitShortLabel}
            darkMode={darkMode}
            viewRefOut={canvasViewportRef}
            onSelectChange={setSelectedIds}
            onDropDxfFile={handleDxfFile}
            onLoadSample={handleLoadSample}
          />

          {/* Quick Floating Legend */}
          {project.elements.length > 0 && (
            <div className="pointer-events-auto absolute top-3 right-3 hidden xl:flex flex-col gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-2.5 shadow-lg backdrop-blur max-w-[230px]">
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                <span className="flex items-center gap-1">
                  <FileText className="h-3.5 w-3.5 text-blue-500" />
                  Status Legend
                </span>
                <button
                  type="button"
                  onClick={() => setStatusModalOpen(true)}
                  className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Edit
                </button>
              </div>
              <div className="space-y-1">
                {project.statuses.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      if (selectedIds.size > 0) handleAssignStatus(st.id);
                      else handleSelectByStatus(st.id);
                    }}
                    title={
                      selectedIds.size > 0
                        ? `Assign "${st.name}" to selected lines`
                        : `Select all "${st.name}" lines`
                    }
                    className="w-full flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800 transition text-left"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: st.color }}
                      />
                      <span className="truncate text-slate-700 dark:text-slate-200">
                        {st.name}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>

      <StatusManagerModal
        open={statusModalOpen}
        statuses={project.statuses}
        onClose={() => setStatusModalOpen(false)}
        onUpdateStatus={handleUpdateStatus}
        onAddStatus={handleAddStatus}
        onDeleteStatus={handleDeleteStatus}
        onResetDefaults={handleResetStatuses}
      />

      <ExportModal
        open={exportModalOpen}
        project={project}
        summary={summary}
        viewportRef={canvasViewportRef}
        onUpdateMeta={handleUpdateProjectMeta}
        onClose={() => setExportModalOpen(false)}
      />

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-slate-900 dark:bg-slate-100 px-4 py-2.5 text-xs font-bold text-white dark:text-slate-900 shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
