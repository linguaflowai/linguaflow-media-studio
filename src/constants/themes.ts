import { AppTheme, ThemePresetId } from '@/types/media';

export const THEME_PRESETS: Record<Exclude<ThemePresetId, 'custom'>, AppTheme> = {
  dark: {
    id: 'dark',
    name: 'LuminaLab Dark',
    isDark: true,
    borderRadius: 12,
    fontScale: 1,
    colors: {
      background: '#050914',
      surface: '#0B1426',
      surfaceElevated: '#1A2233',
      text: '#FFFFFF',
      textMuted: '#94A3B8',
      primary: '#10D9A5',
      primaryContrast: '#0D1626',
      accent: '#10D9A5',
      border: '#13314A',
      danger: '#EF4444',
      success: '#10D9A5',
      warning: '#F59E0B',
    },
  },
  light: {
    id: 'light',
    name: 'LuminaLab Light',
    isDark: false,
    borderRadius: 12,
    fontScale: 1,
    colors: {
      background: '#F2F5FA',
      surface: '#FFFFFF',
      surfaceElevated: '#E4EAF3',
      text: '#0D1626',
      textMuted: '#58697F',
      primary: '#12C294',
      primaryContrast: '#0D1626',
      accent: '#12C294',
      border: '#D5DFEC',
      danger: '#B42318',
      success: '#0A7A5C',
      warning: '#A16207',
    },
  },
  amoled: {
    id: 'amoled',
    name: 'AMOLED Pitch Black',
    isDark: true,
    borderRadius: 12,
    fontScale: 1,
    colors: {
      background: '#000000',
      surface: '#0A0D12',
      surfaceElevated: '#141922',
      text: '#FFFFFF',
      textMuted: '#94A3B8',
      primary: '#10D9A5',
      primaryContrast: '#0D1626',
      accent: '#10D9A5',
      border: '#1E293B',
      danger: '#EF4444',
      success: '#10D9A5',
      warning: '#F59E0B',
    },
  },
};

export const DEFAULT_THEME: AppTheme = THEME_PRESETS.dark;

export const THEME_PRESET_LIST: AppTheme[] = [
  THEME_PRESETS.dark,
  THEME_PRESETS.light,
  THEME_PRESETS.amoled,
];

export const THEME_LIMITS = {
  borderRadius: { min: 0, max: 28, step: 2 },
  fontScale: { min: 0.85, max: 1.35, step: 0.05 },
} as const;
