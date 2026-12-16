import React from 'react';
import { Eye, EyeOff, Layers, Map as MapIcon, Wrench } from 'lucide-react';
import type { DxfLayer } from '../types';

interface LayerPanelProps {
  layers: Record<string, DxfLayer>;
  onToggleVisible: (layerName: string) => void;
  onToggleReference: (layerName: string) => void;
  onShowAll: () => void;
  onShowPipesOnly: () => void;
}

export const LayerPanel: React.FC<LayerPanelProps> = ({
  layers,
  onToggleVisible,
  onToggleReference,
  onShowAll,
  onShowPipesOnly,
}) => {
  const layerList = Object.values(layers).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
          <Layers className="h-4 w-4 text-blue-500" />
          طبقات الرسم (Layers)
          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-600 dark:text-slate-400">
            {layerList.length}
          </span>
        </h3>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onShowPipesOnly}
            className="rounded px-2 py-0.5 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50"
            title="إخفاء طبقات الخلفية وإظهار المواسير فقط"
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

      {layerList.length === 0 ? (
        <p className="text-xs text-slate-400 py-2">لا توجد طبقات محمّلة بعد.</p>
      ) : (
        <div className="max-h-52 overflow-y-auto space-y-1 pr-0.5">
          {layerList.map((lyr) => (
            <div
              key={lyr.name}
              className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                lyr.visible
                  ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80'
                  : 'border-slate-100 dark:border-slate-800/40 bg-slate-50/70 dark:bg-slate-900/30 opacity-60'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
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
          ))}
        </div>
      )}
    </div>
  );
};
