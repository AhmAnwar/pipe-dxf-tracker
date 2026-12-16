import {
  DEFAULT_EXCLUDE_KEYWORDS,
  DEFAULT_LAYER_KEYWORD_SETTINGS,
  DEFAULT_PIPE_KEYWORDS,
  KEYWORDS_STORAGE_KEY,
  LAYER_CLASSIFICATIONS_STORAGE_KEY,
} from '../constants';
import type { DxfLayer, LayerKeywordSettings } from '../types';

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Case-insensitive keyword matching for English CAD layer names.
 * Short 1-2 character codes (e.g. DI, FF, MH) require letter boundaries so they
 * match `DI-200`, `FF_LINE`, `MH-01` without falsely matching `MODIFIED` or `OFFSET`.
 */
export function matchesLayerKeyword(layerName: string, keyword: string): boolean {
  const kw = keyword.trim().toUpperCase();
  if (!kw) return false;
  const upper = layerName.toUpperCase();
  if (kw.length <= 2 && /^[A-Z0-9]+$/.test(kw)) {
    const re = new RegExp(`(?:^|[^A-Z])${escapeRegExp(kw)}(?:[^A-Z]|$)`);
    return re.test(upper);
  }
  return upper.includes(kw);
}

export function classifyLayerByKeywords(
  layerName: string,
  settings: LayerKeywordSettings
): {
  isReference: boolean;
  classificationSource: 'auto';
  matchedKeyword?: string;
} {
  // Exclusion keywords take priority
  for (const kw of settings.excludeKeywords) {
    if (matchesLayerKeyword(layerName, kw)) {
      return {
        isReference: true,
        classificationSource: 'auto',
        matchedKeyword: kw,
      };
    }
  }

  // Pipe keywords
  for (const kw of settings.pipeKeywords) {
    if (matchesLayerKeyword(layerName, kw)) {
      return {
        isReference: false,
        classificationSource: 'auto',
        matchedKeyword: kw,
      };
    }
  }

  // Unmatched layers default to Reference
  return {
    isReference: true,
    classificationSource: 'auto',
    matchedKeyword: undefined,
  };
}

export function applyKeywordClassificationToLayers(
  layers: Record<string, DxfLayer>,
  settings: LayerKeywordSettings
): Record<string, DxfLayer> {
  const next: Record<string, DxfLayer> = {};
  for (const key of Object.keys(layers)) {
    const lyr = layers[key];
    const result = classifyLayerByKeywords(lyr.name, settings);
    next[key] = {
      ...lyr,
      isReference: result.isReference,
      visible: true,
      classificationSource: 'auto',
      matchedKeyword: result.matchedKeyword,
    };
  }
  return next;
}

export function loadKeywordSettingsFromStorage(): LayerKeywordSettings {
  try {
    const raw = localStorage.getItem(KEYWORDS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LAYER_KEYWORD_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<LayerKeywordSettings>;
    return {
      pipeKeywords: Array.isArray(parsed.pipeKeywords)
        ? parsed.pipeKeywords.map((k) => String(k).trim().toUpperCase()).filter(Boolean)
        : [...DEFAULT_PIPE_KEYWORDS],
      excludeKeywords: Array.isArray(parsed.excludeKeywords)
        ? parsed.excludeKeywords.map((k) => String(k).trim().toUpperCase()).filter(Boolean)
        : [...DEFAULT_EXCLUDE_KEYWORDS],
    };
  } catch {
    return { ...DEFAULT_LAYER_KEYWORD_SETTINGS };
  }
}

export function saveKeywordSettingsToStorage(settings: LayerKeywordSettings): void {
  try {
    localStorage.setItem(KEYWORDS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function saveLayerClassificationsToStorage(
  fileName: string,
  layers: Record<string, DxfLayer>
): void {
  try {
    const snapshot: Record<
      string,
      Pick<DxfLayer, 'isReference' | 'visible' | 'classificationSource' | 'matchedKeyword'>
    > = {};
    for (const [k, v] of Object.entries(layers)) {
      snapshot[k] = {
        isReference: v.isReference,
        visible: v.visible,
        classificationSource: v.classificationSource ?? 'auto',
        matchedKeyword: v.matchedKeyword,
      };
    }
    localStorage.setItem(
      LAYER_CLASSIFICATIONS_STORAGE_KEY,
      JSON.stringify({ fileName, savedAt: new Date().toISOString(), layers: snapshot })
    );
  } catch {
    // ignore
  }
}
