import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { THEME_LIMITS, THEME_PRESETS } from '@/constants/themes';
import { AppTheme, AppThemeColors, ThemePresetId } from '@/types/media';
import { getContrastingTextColor, isValidHex, normalizeHex } from '@/utils/colorUtils';

const STORAGE_KEY = '@linguaflow_media_studio/theme_v1';

interface ThemeContextValue {
  theme: AppTheme;
  isLoaded: boolean;
  selectPreset: (presetId: Exclude<ThemePresetId, 'custom'>) => void;
  updateColor: (token: keyof AppThemeColors, hex: string) => void;
  updateBorderRadius: (radius: number) => void;
  updateFontScale: (scale: number) => void;
  resetTheme: () => void;
  exportThemeJson: () => string;
  importThemeJson: (rawJson: string) => { ok: boolean; error?: string };
  scaledFont: (baseSize: number) => number;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function sanitizeTheme(candidate: unknown): AppTheme | null {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const raw = candidate as Partial<AppTheme>;
  const base =
    raw.id && raw.id !== 'custom' && raw.id in THEME_PRESETS
      ? THEME_PRESETS[raw.id]
      : THEME_PRESETS.dark;

  const rawColors = (raw.colors ?? {}) as Partial<AppThemeColors>;
  const mergedColors: AppThemeColors = { ...base.colors };

  (Object.keys(base.colors) as Array<keyof AppThemeColors>).forEach((key) => {
    const val = rawColors[key];
    if (typeof val === 'string' && isValidHex(val)) {
      mergedColors[key] = normalizeHex(val, base.colors[key]);
    }
  });

  if (typeof rawColors.primary === 'string' && isValidHex(rawColors.primary)) {
    mergedColors.primaryContrast = getContrastingTextColor(mergedColors.primary);
  }

  const borderRadius =
    typeof raw.borderRadius === 'number' && Number.isFinite(raw.borderRadius)
      ? clampNumber(
          Math.round(raw.borderRadius),
          THEME_LIMITS.borderRadius.min,
          THEME_LIMITS.borderRadius.max
        )
      : base.borderRadius;

  const fontScale =
    typeof raw.fontScale === 'number' && Number.isFinite(raw.fontScale)
      ? clampNumber(
          Number(raw.fontScale.toFixed(2)),
          THEME_LIMITS.fontScale.min,
          THEME_LIMITS.fontScale.max
        )
      : base.fontScale;

  const isDark =
    typeof raw.isDark === 'boolean' ? raw.isDark : base.isDark;

  const id: ThemePresetId =
    raw.id === 'dark' || raw.id === 'light' || raw.id === 'amoled' || raw.id === 'custom'
      ? raw.id
      : 'custom';

  const name =
    typeof raw.name === 'string' && raw.name.trim().length > 0
      ? raw.name.trim().slice(0, 40)
      : base.name;

  return {
    id,
    name,
    isDark,
    borderRadius,
    fontScale,
    colors: mergedColors,
  };
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<AppTheme>(THEME_PRESETS.dark);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        if (!active || !stored) return;
        try {
          const parsed = JSON.parse(stored);
          const validated = sanitizeTheme(parsed);
          if (validated) {
            setTheme(validated);
          }
        } catch {
          // Ignore malformed persisted theme
        }
      })
      .finally(() => {
        if (active) setIsLoaded(true);
      });

    return () => {
      active = false;
    };
  }, []);

  const persist = useCallback((next: AppTheme) => {
    setTheme(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {
      // Non-critical storage error
    });
  }, []);

  const selectPreset = useCallback(
    (presetId: Exclude<ThemePresetId, 'custom'>) => {
      const preset = THEME_PRESETS[presetId];
      persist({
        ...preset,
        colors: { ...preset.colors },
      });
    },
    [persist]
  );

  const updateColor = useCallback(
    (token: keyof AppThemeColors, hex: string) => {
      if (!isValidHex(hex)) return;
      const normalized = normalizeHex(hex);
      setTheme((prev) => {
        const nextColors: AppThemeColors = {
          ...prev.colors,
          [token]: normalized,
        };
        if (token === 'primary') {
          nextColors.primaryContrast = getContrastingTextColor(normalized);
        }
        const next: AppTheme = {
          ...prev,
          id: 'custom',
          name: 'Custom',
          colors: nextColors,
        };
        AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
        return next;
      });
    },
    []
  );

  const updateBorderRadius = useCallback((radius: number) => {
    const clamped = clampNumber(
      Math.round(radius),
      THEME_LIMITS.borderRadius.min,
      THEME_LIMITS.borderRadius.max
    );
    setTheme((prev) => {
      const next: AppTheme = {
        ...prev,
        id: 'custom',
        borderRadius: clamped,
      };
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const updateFontScale = useCallback((scale: number) => {
    const clamped = clampNumber(
      Number(scale.toFixed(2)),
      THEME_LIMITS.fontScale.min,
      THEME_LIMITS.fontScale.max
    );
    setTheme((prev) => {
      const next: AppTheme = {
        ...prev,
        id: 'custom',
        fontScale: clamped,
      };
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const resetTheme = useCallback(() => {
    persist({
      ...THEME_PRESETS.dark,
      colors: { ...THEME_PRESETS.dark.colors },
    });
  }, [persist]);

  const exportThemeJson = useCallback(() => {
    return JSON.stringify(theme, null, 2);
  }, [theme]);

  const importThemeJson = useCallback(
    (rawJson: string): { ok: boolean; error?: string } => {
      try {
        const parsed = JSON.parse(rawJson);
        const validated = sanitizeTheme(parsed);
        if (!validated) {
          return { ok: false, error: 'INVALID_SCHEMA' };
        }
        persist({
          ...validated,
          id: 'custom',
        });
        return { ok: true };
      } catch {
        return { ok: false, error: 'INVALID_JSON' };
      }
    },
    [persist]
  );

  const scaledFont = useCallback(
    (baseSize: number) => Math.round(baseSize * theme.fontScale * 10) / 10,
    [theme.fontScale]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      isLoaded,
      selectPreset,
      updateColor,
      updateBorderRadius,
      updateFontScale,
      resetTheme,
      exportThemeJson,
      importThemeJson,
      scaledFont,
    }),
    [
      theme,
      isLoaded,
      selectPreset,
      updateColor,
      updateBorderRadius,
      updateFontScale,
      resetTheme,
      exportThemeJson,
      importThemeJson,
      scaledFont,
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
