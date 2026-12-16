import React, { useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  Focus,
  Layers,
  Map as MapIcon,
  Search,
  Wrench,
} from 'lucide-react';
import type { DxfLayer } from '../types';

interface LayerPanelProps {
  layers: Record<string, DxfLayer>;
  onToggleVisible: (layerName: string) => void;
  onToggleReference: (layerName: string) => void;
  onIsolateLayer: (layerName: string) => void;
  onShowAll: () => void;
  onShowPipesOnly: () => void;
}

export const LayerPanel: React.FC<LayerPanelProps> = ({
  layers,
  onToggleVisible,
  onToggleReference,
  onIsolateLayer,
  onShowAll,
  onShowPipesOnly,
}) => {
  const [search, setSearch] = useState('');

  const layerList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return Object.values(layers)
      .filter((l) => !q || l.name.toLowerCase().includes(q))
      .sort((a, b) => b.entityCount - a.entityCount || a.name.localeCompare(b.name));
  }, [layers, search]);

  const totalCount = Object.keys(layers).length;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
          <Layers className="h-4 w-4 text-blue-500" />
          طبقات الرسم (Layers)
          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-600 dark:text-slate-400">
            {totalCount}
          </span>
        </h3>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onShowPipesOnly}
            className="rounded px-2 py-0.5 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50"
            title="إخفاء طبقات الخلفية وإظهار المواسير فقط مع ملاءمة العرض"
          >
            المواسير فقط
          </button>
          <button
            type="button"
            onClick={onShowAll}
            className="rounded px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            إظهار الكل
          </button>
        </div>
      </div>

      {totalCount > 6 && (
        <div className="relative">
          <Search className="pointer-events-none absolute right-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="تصفية الطبقات..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pr-8 pl-2.5 py-1 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
          />
        </div>
      )}

      {layerList.length === 0 ? (
        <p className="text-xs text-slate-400 py-2">لا توجد طبقات مطابقة.</p>
      ) : (
        <div className="max-h-[58vh] overflow-y-auto space-y-1 pr-0.5">
          {layerList.map((lyr) => (
            <div
              key={lyr.name}
              className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition ${
                lyr.visible
                  ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80'
                  : 'border-slate-100 dark:border-slate-800/40 bg-slate-50/70 dark:bg-slate-900/30 opacity-60'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => onToggleVisible(lyr.name)}
                  className="text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 shrink-0"
                  title={lyr.visible ? 'إخفاء الطبقة' : 'إظهار الطبقة'}
                >
                  {lyr.visible ? (
                    <Eye className="h-3.5 w-3.5" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5 text-slate-400" />
                  )}
                </button>
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0 border border-black/10"
                  style={{ backgroundColor: lyr.color }}
                />
                <span
                  className="truncate font-medium text-slate-800 dark:text-slate-200"
                  title={lyr.name}
                >
                  {lyr.name}
                </span>
                <span className="text-[10px] text-slate-400 shrink-0">
                  ({lyr.entityCount})
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onIsolateLayer(lyr.name)}
                  title="عزل هذه الطبقة فقط وملاءمة العرض عليها"
                  className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 inline-flex items-center gap-0.5"
                >
                  <Focus className="h-3 w-3" />
                  عزل
                </button>
                <button
                  type="button"
                  onClick={() => onToggleReference(lyr.name)}
                  title={
                    lyr.isReference
                      ? 'طبقة خلفية (مستبعدة من حساب أطوال المواسير) - انقر لتحويلها إلى طبقة مواسير'
                      : 'طبقة مواسير تنفيذية (تُحسب في الإحصاءات) - انقر لتحويلها إلى خلفية'
                  }
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold shrink-0 transition ${
                    lyr.isReference
                      ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                      : 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                  }`}
                >
                  {lyr.isReference ? (
                    <>
                      <MapIcon className="h-2.5 w-2.5" />
                      خلفية
                    </>
                  ) : (
                    <>
                      <Wrench className="h-2.5 w-2.5" />
                      مواسير
                    </>
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
