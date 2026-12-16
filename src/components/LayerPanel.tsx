import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Filter,
  Focus,
  Layers,
  Map as MapIcon,
  Plus,
  RotateCcw,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import type { DxfLayer, LayerKeywordSettings } from '../types';

interface LayerPanelProps {
  layers: Record<string, DxfLayer>;
  keywordSettings: LayerKeywordSettings;
  onToggleVisible: (layerName: string) => void;
  onToggleReference: (layerName: string) => void;
  onSetExcluded: (layerName: string) => void;
  onIsolateLayer: (layerName: string) => void;
  onShowAll: () => void;
  onShowPipesOnly: () => void;
  onAddKeyword: (kind: 'pipe' | 'exclude', keyword: string) => void;
  onRemoveKeyword: (kind: 'pipe' | 'exclude', keyword: string) => void;
  onResetKeywords: () => void;
  onApplyKeywordSort: () => void;
}

export const LayerPanel: React.FC<LayerPanelProps> = ({
  layers,
  keywordSettings,
  onToggleVisible,
  onToggleReference,
  onSetExcluded,
  onIsolateLayer,
  onShowAll,
  onShowPipesOnly,
  onAddKeyword,
  onRemoveKeyword,
  onResetKeywords,
  onApplyKeywordSort,
}) => {
  const [search, setSearch] = useState('');
  const [keywordsExpanded, setKeywordsExpanded] = useState(true);
  const [newPipeKw, setNewPipeKw] = useState('');
  const [newExcludeKw, setNewExcludeKw] = useState('');

  const layerList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return Object.values(layers)
      .filter((l) => !q || l.name.toLowerCase().includes(q))
      .sort((a, b) => {
        // Pipe layers first, then reference, then hidden; sorted by entityCount desc
        const score = (l: DxfLayer) => (!l.visible ? 2 : l.isReference ? 1 : 0);
        const diff = score(a) - score(b);
        if (diff !== 0) return diff;
        return b.entityCount - a.entityCount || a.name.localeCompare(b.name);
      });
  }, [layers, search]);

  const allLayers = Object.values(layers);
  const totalCount = allLayers.length;
  const pipeCount = allLayers.filter((l) => l.visible && !l.isReference).length;
  const refCount = allLayers.filter((l) => l.visible && l.isReference).length;
  const hiddenCount = allLayers.filter((l) => !l.visible).length;

  const handleSubmitPipeKw = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPipeKw.trim()) return;
    onAddKeyword('pipe', newPipeKw);
    setNewPipeKw('');
  };

  const handleSubmitExcludeKw = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExcludeKw.trim()) return;
    onAddKeyword('exclude', newExcludeKw);
    setNewExcludeKw('');
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Keyword Auto-Classification Settings */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/40 overflow-hidden">
        <button
          type="button"
          onClick={() => setKeywordsExpanded((v) => !v)}
          className="w-full flex items-center justify-between px-3 py-2 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100/70 dark:hover:bg-slate-800/50 transition"
        >
          <span className="flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            الفرز التلقائي بالكلمات المفتاحية (English)
          </span>
          {keywordsExpanded ? (
            <ChevronUp className="h-4 w-4 text-slate-500" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-500" />
          )}
        </button>

        {keywordsExpanded && (
          <div className="border-t border-slate-200 dark:border-slate-800 p-2.5 space-y-3">
            {/* Pipe Keywords */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300">
                  كلمات خطوط المواسير ({keywordSettings.pipeKeywords.length})
                </span>
              </div>
              <div className="flex flex-wrap gap-1" dir="ltr">
                {keywordSettings.pipeKeywords.map((kw) => (
                  <span
                    key={kw}
                    className="inline-flex items-center gap-1 rounded-md bg-blue-50 dark:bg-blue-950/70 border border-blue-200 dark:border-blue-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-blue-800 dark:text-blue-200"
                  >
                    {kw}
                    <button
                      type="button"
                      onClick={() => onRemoveKeyword('pipe', kw)}
                      aria-label={`حذف ${kw}`}
                      className="text-blue-500 hover:text-rose-600 dark:hover:text-rose-400"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}
              </div>
              <form onSubmit={handleSubmitPipeKw} className="flex gap-1" dir="ltr">
                <input
                  type="text"
                  value={newPipeKw}
                  onChange={(e) => setNewPipeKw(e.target.value)}
                  placeholder="Add pipe keyword (e.g. STORM)"
                  className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  title="إضافة كلمة مواسير"
                  className="rounded-lg bg-blue-600 px-2 py-1 text-white hover:bg-blue-700 transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>

            {/* Exclude / Reference Keywords */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  كلمات المرجع / الاستبعاد (ذات أولوية) ({keywordSettings.excludeKeywords.length})
                </span>
              </div>
              <div className="flex flex-wrap gap-1" dir="ltr">
                {keywordSettings.excludeKeywords.map((kw) => (
                  <span
                    key={kw}
                    className="inline-flex items-center gap-1 rounded-md bg-slate-200/80 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {kw}
                    <button
                      type="button"
                      onClick={() => onRemoveKeyword('exclude', kw)}
                      aria-label={`حذف ${kw}`}
                      className="text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}
              </div>
              <form onSubmit={handleSubmitExcludeKw} className="flex gap-1" dir="ltr">
                <input
                  type="text"
                  value={newExcludeKw}
                  onChange={(e) => setNewExcludeKw(e.target.value)}
                  placeholder="Add exclude keyword (e.g. TREE)"
                  className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  title="إضافة كلمة استبعاد"
                  className="rounded-lg bg-slate-700 px-2 py-1 text-white hover:bg-slate-800 transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>

            {/* Apply & Reset Actions */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={onApplyKeywordSort}
                disabled={totalCount === 0}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-40 transition shadow-sm"
              >
                <Filter className="h-3.5 w-3.5" />
                تطبيق الفرز الآن
              </button>
              <button
                type="button"
                onClick={onResetKeywords}
                title="استعادة الكلمات الافتراضية"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3 w-3" />
                افتراضي
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Layers Header & Quick Filters */}
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
          <Layers className="h-4 w-4 text-blue-500" />
          طبقات الرسم
          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-600 dark:text-slate-400">
            {totalCount}
          </span>
        </h3>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onShowPipesOnly}
            className="rounded px-2 py-0.5 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50"
            title="إخفاء طبقات المرجع وإظهار المواسير فقط مع ملاءمة العرض"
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

      {totalCount > 0 && (
        <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
          <span className="rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 px-1.5 py-0.5 font-semibold">
            مواسير: {pipeCount}
          </span>
          <span className="rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-1.5 py-0.5 font-semibold">
            مرجع: {refCount}
          </span>
          {hiddenCount > 0 && (
            <span className="rounded bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 px-1.5 py-0.5 font-semibold">
              مستبعد/مخفي: {hiddenCount}
            </span>
          )}
        </div>
      )}

      {totalCount > 5 && (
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
        <p className="text-xs text-slate-400 py-2">
          {totalCount === 0 ? 'لا توجد طبقات محمّلة بعد.' : 'لا توجد طبقات مطابقة للبحث.'}
        </p>
      ) : (
        <div className="max-h-[42vh] overflow-y-auto space-y-1.5 pr-0.5">
          {layerList.map((lyr) => {
            const isManual = lyr.classificationSource === 'manual';
            const sourceTitle = isManual
              ? 'تم تعديل تصنيف هذه الطبقة يدويًا'
              : lyr.matchedKeyword
                ? `تصنيف تلقائي بالكلمة المفتاحية: ${lyr.matchedKeyword}`
                : 'تصنيف تلقائي (لم يطابق كلمات المواسير)';

            return (
              <div
                key={lyr.name}
                className={`flex flex-col gap-1 rounded-lg border px-2 py-1.5 text-xs transition ${
                  lyr.visible
                    ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80'
                    : 'border-slate-100 dark:border-slate-800/40 bg-slate-50/70 dark:bg-slate-900/30 opacity-65'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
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
                        <EyeOff className="h-3.5 w-3.5 text-rose-400" />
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

                  {/* Source badge (Auto vs Manual) */}
                  <span
                    title={sourceTitle}
                    className={`rounded px-1.5 py-0.5 text-[9px] font-bold shrink-0 ${
                      isManual
                        ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {isManual
                      ? 'تعديل يدوي'
                      : lyr.matchedKeyword
                        ? `تلقائي (${lyr.matchedKeyword})`
                        : 'تلقائي'}
                  </span>
                </div>

                {/* Quick 1-click role switchers */}
                <div className="flex items-center justify-between gap-1 pt-0.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onToggleReference(lyr.name)}
                      title="تبديل سريع بنقرة واحدة بين مواسير ومرجع"
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold transition ${
                        !lyr.visible
                          ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300'
                          : lyr.isReference
                            ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 hover:bg-blue-50 hover:text-blue-700'
                            : 'bg-blue-600 text-white hover:bg-blue-700'
                      }`}
                    >
                      {!lyr.visible ? (
                        <>
                          <EyeOff className="h-2.5 w-2.5" />
                          مستبعد/مخفي
                        </>
                      ) : lyr.isReference ? (
                        <>
                          <MapIcon className="h-2.5 w-2.5" />
                          مرجع (انقر للتحويل لمواسير)
                        </>
                      ) : (
                        <>
                          <Wrench className="h-2.5 w-2.5" />
                          خطوط مواسير
                        </>
                      )}
                    </button>

                    {lyr.visible && (
                      <button
                        type="button"
                        onClick={() => onSetExcluded(lyr.name)}
                        title="استبعاد وإخفاء هذه الطبقة من المسقط والحسابات"
                        className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 transition"
                      >
                        استبعاد
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onIsolateLayer(lyr.name)}
                    title="عزل هذه الطبقة فقط وملاءمة العرض عليها"
                    className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 inline-flex items-center gap-0.5"
                  >
                    <Focus className="h-3 w-3" />
                    عزل
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
