export type TextModelId =
  | 'gemini-helium'
  | 'gemini-4-neon'
  | 'gemini-4-carbon'
  | 'gemini-3.5-flash-lite';

export type ThinkingEffort = 'minimal' | 'low' | 'medium' | 'high';

export interface ModelDefinition {
  id: TextModelId;
  name: string;
  tagline: string;
  requiresPaid: boolean;
  supportedEfforts: ThinkingEffort[];
  defaultEffort: ThinkingEffort;
}

export const TEXT_MODELS: ModelDefinition[] = [
  {
    id: 'gemini-helium',
    name: 'Helium',
    tagline: 'Fast, capable everyday thinking',
    requiresPaid: false,
    supportedEfforts: ['minimal', 'low', 'medium', 'high'],
    defaultEffort: 'low',
  },
  {
    id: 'gemini-4-neon',
    name: 'Neon',
    tagline: 'Advanced reasoning, coding & analysis',
    requiresPaid: true,
    supportedEfforts: ['low', 'medium', 'high'],
    defaultEffort: 'medium',
  },
  {
    id: 'gemini-4-carbon',
    name: 'Carbon',
    tagline: 'Deep multi-step architectural reasoning',
    requiresPaid: true,
    supportedEfforts: ['low', 'medium', 'high'],
    defaultEffort: 'medium',
  },
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Flash Lite',
    tagline: 'Ultra-lightweight instant responses',
    requiresPaid: false,
    supportedEfforts: ['minimal', 'low', 'medium', 'high'],
    defaultEffort: 'minimal',
  },
];

export const EFFORT_DETAILS: Record<
  ThinkingEffort,
  { label: string; shortLabel: string; description: string }
> = {
  minimal: {
    label: 'Minimal',
    shortLabel: 'Minimal',
    description: 'Near-instant replies with minimal thinking',
  },
  low: {
    label: 'Low',
    shortLabel: 'Low',
    description: 'Fast responses with light reasoning',
  },
  medium: {
    label: 'Medium',
    shortLabel: 'Medium',
    description: 'Balanced reasoning depth and speed',
  },
  high: {
    label: 'High',
    shortLabel: 'High',
    description: 'Thorough thinking for complex problems',
  },
};

const MODEL_STORAGE_KEY = 'latrl:model:v1';
const EFFORT_STORAGE_KEY = 'latrl:effort:v1';

export function getModelDefinition(modelId: string): ModelDefinition {
  return (
    TEXT_MODELS.find((m) => m.id === modelId) ?? TEXT_MODELS[0]
  );
}

export function getModelDisplayName(modelId: string): string {
  const found = TEXT_MODELS.find((m) => m.id === modelId);
  if (found) return found.name;
  if (modelId === 'gemini-3.1-flash-lite-image') return 'Nano Banana';
  if (modelId === 'gemini-nano-banana-3') return 'Nano Banana 3';
  return modelId;
}

export function clampEffortForModel(
  modelId: TextModelId,
  effort: ThinkingEffort
): ThinkingEffort {
  const def = getModelDefinition(modelId);
  if (def.supportedEfforts.includes(effort)) {
    return effort;
  }
  return def.defaultEffort;
}

export function loadSavedModel(): TextModelId {
  try {
    const raw = localStorage.getItem(MODEL_STORAGE_KEY);
    if (raw && TEXT_MODELS.some((m) => m.id === raw)) {
      return raw as TextModelId;
    }
  } catch {
    // Ignore storage errors
  }
  return 'gemini-helium';
}

export function saveModel(modelId: TextModelId): void {
  try {
    localStorage.setItem(MODEL_STORAGE_KEY, modelId);
  } catch {
    // Ignore storage errors
  }
}

export function loadSavedEffort(modelId: TextModelId): ThinkingEffort {
  try {
    const raw = localStorage.getItem(EFFORT_STORAGE_KEY);
    if (
      raw === 'minimal' ||
      raw === 'low' ||
      raw === 'medium' ||
      raw === 'high'
    ) {
      return clampEffortForModel(modelId, raw);
    }
  } catch {
    // Ignore storage errors
  }
  return getModelDefinition(modelId).defaultEffort;
}

export function saveEffort(effort: ThinkingEffort): void {
  try {
    localStorage.setItem(EFFORT_STORAGE_KEY, effort);
  } catch {
    // Ignore storage errors
  }
}
