export type ThemeId =
  | 'crisp-light'
  | 'sunlit-sage'
  | 'warm-apricot'
  | 'coastal-teal'
  | 'midnight-slate'
  | 'monochrome-light'
  | 'monochrome-dark';

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  tone: string;
  isDark: boolean;
  swatches: [string, string, string]; // [bg, surface, accent]
}

export const THEMES: ThemeDefinition[] = [
  {
    id: 'crisp-light',
    name: 'Cloud Light',
    tone: 'Default',
    isDark: false,
    swatches: ['#FFFFFF', '#EDF2FA', '#2B5FC4'],
  },
  {
    id: 'sunlit-sage',
    name: 'Sunlit Sage',
    tone: 'Fresh',
    isDark: false,
    swatches: ['#F9FBF7', '#DCECD9', '#157347'],
  },
  {
    id: 'warm-apricot',
    name: 'Warm Apricot',
    tone: 'Cheerful',
    isDark: false,
    swatches: ['#FFFBF5', '#F9DFC1', '#C2410C'],
  },
  {
    id: 'coastal-teal',
    name: 'Coastal Teal',
    tone: 'Dusk',
    isDark: true,
    swatches: ['#0F2430', '#1A3B4E', '#2DD4BF'],
  },
  {
    id: 'midnight-slate',
    name: 'Midnight Slate',
    tone: 'Dark',
    isDark: true,
    swatches: ['#0B1120', '#1E293B', '#60A5FA'],
  },
  {
    id: 'monochrome-light',
    name: 'Monochrome',
    tone: 'Light',
    isDark: false,
    swatches: ['#FFFFFF', '#E4E4E7', '#141417'],
  },
  {
    id: 'monochrome-dark',
    name: 'Monochrome Dark',
    tone: 'Dark',
    isDark: true,
    swatches: ['#09090B', '#1C1C21', '#F5F5F7'],
  },
];

const THEME_STORAGE_KEY = 'threadmind:theme:v1';

export function loadSavedTheme(): ThemeId {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw && THEMES.some((t) => t.id === raw)) {
      return raw as ThemeId;
    }
  } catch {
    // Fallback to default
  }
  return 'crisp-light';
}

export function saveTheme(themeId: ThemeId): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, themeId);
  } catch {
    // Ignore quota errors
  }
}
