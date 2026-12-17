import { AppTheme, ThemePresetId } from '@/types/media';

export const THEME_LIMITS = {
  borderRadius: { min: 0, max: 28, step: 2 },
  fontScale: { min: 0.85, max: 1.35, step: 0.05 },
} as const;

export const THEME_PRESETS: Record<Exclude<ThemePresetId, 'custom'>, AppTheme> = {
  dark: {
    id: 'dark',
    name: 'Dunkel',
    isDark: true,
    borderRadius: 14,
    fontScale: 1,
    colors: {
      background: '#0B0F17',
      surface: '#121826',
      surfaceElevated: '#1A2336',
      text: '#F3F6FC',
      textMuted: '#94A3B8',
      primary: '#3B82F6',
      primaryContrast: '#FFFFFF',
      accent: '#22D3EE',
      border: '#263248',
      success: '#22C55E',
      warning: '#F59E0B',
      danger: '#EF4444',
    },
  },
  light: {
    id: 'light',
    name: 'Hell',
    isDark: false,
    borderRadius: 14,
    fontScale: 1,
    colors: {
      background: '#F6F8FC',
      surface: '#FFFFFF',
      surfaceElevated: '#EEF2F8',
      text: '#0F172A',
      textMuted: '#475569',
      primary: '#2563EB',
      primaryContrast: '#FFFFFF',
      accent: '#0891B2',
      border: '#CBD5E1',
      success: '#16A34A',
      warning: '#D97706',
      danger: '#DC2626',
    },
  },
  amoled: {
    id: 'amoled',
    name: 'AMOLED',
    isDark: true,
    borderRadius: 12,
    fontScale: 1,
    colors: {
      background: '#000000',
      surface: '#0A0A0C',
      surfaceElevated: '#141418',
      text: '#FFFFFF',
      textMuted: '#8E8E93',
      primary: '#38BDF8',
      primaryContrast: '#000000',
      accent: '#A78BFA',
      border: '#222228',
      success: '#34D399',
      warning: '#FBBF24',
      danger: '#F87171',
    },
  },
};

export const THEME_PRESET_LIST: AppTheme[] = [
  THEME_PRESETS.dark,
  THEME_PRESETS.light,
  THEME_PRESETS.amoled,
];
