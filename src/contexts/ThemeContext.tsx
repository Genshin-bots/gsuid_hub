import {
  createContext,
  useContext,
  useState,
  useEffect,
  type ReactNode,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import { themeApi, type ThemeConfig, getAuthToken } from '@/lib/api';

/** 与 LanguageContext 共用：浏览器侧语言偏好（登录前也可持久） */
const LANGUAGE_STORAGE_KEY = 'gsuid_hub_language';

function readStoredLanguage(): Language | null {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === 'zh-CN' || saved === 'en-US' || saved === 'ja-JP') {
      return saved;
    }
    const sessionSaved = sessionStorage.getItem('theme_language');
    if (sessionSaved === 'zh-CN' || sessionSaved === 'en-US' || sessionSaved === 'ja-JP') {
      return sessionSaved;
    }
  } catch {
    // ignore storage access errors
  }
  return null;
}

// ============================================================================
// 类型定义
// ============================================================================

type ThemeMode = 'light' | 'dark';
type ThemeStyle = 'solid' | 'glassmorphism' | 'luminous' | 'liquid';

function parseThemeStyle(v: unknown): ThemeStyle | null {
  if (v === 'solid' || v === 'glassmorphism' || v === 'luminous' || v === 'liquid') return v;
  return null;
}

type ThemeColor = 'red' | 'orchid' | 'blue' | 'green' | 'orange' | 'pink';
type ThemePreset = 'default' | 'shadcn';
type IconColor = 'white' | 'black' | 'colored';
type Language = 'zh-CN' | 'en-US' | 'ja-JP';
/** 侧边栏布局：悬浮卡片 / 贴边分栏（玻璃面板）/ 仅分割线 */
type SidebarLayout = 'floating' | 'docked' | 'line';

const SIDEBAR_LAYOUTS: readonly SidebarLayout[] = ['floating', 'docked', 'line'] as const;

const BORDER_RADIUS_MIN = 0;
const BORDER_RADIUS_MAX = 32;
// 默认值需与后端 theme_api.py 的 DEFAULT_THEME_CONFIG 保持一致
const BORDER_RADIUS_DEFAULT = 8;
const UI_SCALE_MIN = 85;
const UI_SCALE_MAX = 120;
const UI_SCALE_DEFAULT = 97;
const SHADOW_INTENSITY_MIN = 0;
const SHADOW_INTENSITY_MAX = 200;
const SHADOW_INTENSITY_DEFAULT = 55;
const BACKGROUND_BLUR_MIN = 0;
const BACKGROUND_BLUR_MAX = 40;
const BACKGROUND_BLUR_DEFAULT = 0;

function clampInt(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

function readSessionBool(key: string): boolean | null {
  try {
    const v = sessionStorage.getItem(key);
    if (v === '1' || v === 'true') return true;
    if (v === '0' || v === 'false') return false;
  } catch {
    // ignore
  }
  return null;
}

/**
 * 读 session 里记住的亮/暗模式。
 *
 * 连不上后端时 `getConfig` 失败，整个主题只能回退到本地值。**必须**在这里
 * 就把 session 的偏好捡回来，否则初值（浅色）会先渲染一帧，等
 * `loadFromSessionStorage()` 跑完再跳到 session 里的深色，肉眼是一次闪变；
 * 且深色登录页配 destructive 离线横幅几乎不可读。
 */
function readStoredMode(): ThemeMode | null {
  try {
    const v = sessionStorage.getItem('theme_mode');
    if (v === 'light' || v === 'dark') return v;
  } catch {
    // ignore
  }
  return null;
}

function readStoredStyle(): ThemeStyle | null {
  try {
    return parseThemeStyle(sessionStorage.getItem('theme_style'));
  } catch {
    // ignore
  }
  return null;
}

const LIQUID_REFRACTION_STORAGE_KEY = 'gsuid_hub_liquid_refraction';

/** 液态玻璃全表面 SVG 折射开关为设备本地性能偏好，默认关闭以保证流畅度。 */
function readStoredLiquidRefraction(): boolean {
  try {
    const localVal = localStorage.getItem(LIQUID_REFRACTION_STORAGE_KEY);
    if (localVal === '1' || localVal === 'true') return true;
    if (localVal === '0' || localVal === 'false') return false;
    const sessionVal = sessionStorage.getItem('theme_liquid_refraction');
    if (sessionVal === '1' || sessionVal === 'true') return true;
  } catch {
    // ignore
  }
  return false;
}

function readSessionInt(key: string, min: number, max: number): number | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (raw == null || raw === '') return null;
    const n = parseInt(raw, 10);
    if (Number.isFinite(n)) return clampInt(n, min, max);
  } catch {
    // ignore
  }
  return null;
}

// Context类型定义 - 拆分为多个小context
interface ThemeModeContextType {
  mode: ThemeMode;
  setMode: (mode: ThemeMode, autoSave?: boolean) => void;
}

interface ThemeStyleContextType {
  style: ThemeStyle;
  setStyle: (style: ThemeStyle, autoSave?: boolean) => void;
  /** 是否开启液态玻璃全表面 SVG 边缘折射（仅 Chromium 生效，默认关闭以保障流畅度） */
  liquidRefraction: boolean;
  setLiquidRefraction: (enabled: boolean) => void;
}

interface ThemeColorContextType {
  color: ThemeColor;
  setColor: (color: ThemeColor, autoSave?: boolean) => void;
  themePreset: ThemePreset;
  setThemePreset: (preset: ThemePreset, autoSave?: boolean) => void;
  /**
   * 当前主色的 HSL 三元组（如 `220 70% 50%`），未包 `hsl()`。
   * 图表等 canvas 组件要从它推色阶，但**不能**自己去 `getComputedStyle(--primary)` 读：
   * 上面那个「批量应用到 DOM」的 effect 是 `requestAnimationFrame` 异步落地的，
   * 子组件的 effect 必然跑在它前面，读到的只会是 index.css 里的静态默认值。
   */
  primary: string;
}

interface ThemeBackgroundContextType {
  backgroundImage: string | null;
  setBackgroundImage: (url: string | null, autoSave?: boolean) => void;
  blurIntensity: number;
  setBlurIntensity: (value: number, autoSave?: boolean) => void;
  /** 背景图模糊（px，0 = 原图）。与毛玻璃强度 blurIntensity 无关。 */
  backgroundBlur: number;
  setBackgroundBlur: (value: number, autoSave?: boolean) => void;
  /** Card opacity percentage (0-100). Applies to both solid and glassmorphism styles. */
  cardOpacity: number;
  setCardOpacity: (value: number, autoSave?: boolean) => void;
}

interface ThemeIconColorContextType {
  iconColor: IconColor;
  setIconColor: (color: IconColor, autoSave?: boolean) => void;
}

interface ThemeLanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
}

interface ThemeMiscContextType {
  /** 侧边栏布局：floating=悬浮卡片 / docked=贴边分栏 / line=仅分割线 */
  sidebarLayout: SidebarLayout;
  setSidebarLayout: (layout: SidebarLayout, autoSave?: boolean) => void;
  /** 全局圆角强度（px → CSS --radius） */
  borderRadius: number;
  setBorderRadius: (value: number, autoSave?: boolean) => void;
  /** UI 字号缩放百分比（html font-size） */
  uiScale: number;
  setUiScale: (value: number, autoSave?: boolean) => void;
  /** 阴影强度百分比（0-200 → CSS --shadow-strength 0-2） */
  shadowIntensity: number;
  setShadowIntensity: (value: number, autoSave?: boolean) => void;
  /** 侧边栏默认是否收起 */
  sidebarDefaultCollapsed: boolean;
  setSidebarDefaultCollapsed: (value: boolean, autoSave?: boolean) => void;
}

interface ThemeActionsContextType {
  /** Snapshot the current theme as a `ThemeConfig` (for saving a preset). */
  getThemeConfig: () => ThemeConfig;
  /** Apply a full theme config to the live UI without re-persisting to the backend. */
  applyThemeConfig: (config: Partial<ThemeConfig>) => void;
  /** 从后端重新加载主题配置并应用到界面（支持登录后或更换 Host 后重拉） */
  reloadTheme: () => Promise<void>;
  /** 将主题重置为安全默认值（清空背景图、浅色、默认圆角等） */
  resetThemeToDefaults: () => void;
}

// ============================================================================
// 颜色配置系统
// ============================================================================

const BASE_COLORS = {
  light: {
    background: '0 0% 100%',
    foreground: '240 10% 4%',
    card: '0 0% 100%',
    cardForeground: '240 10% 4%',
    popover: '0 0% 100%',
    popoverForeground: '240 10% 4%',
    secondary: '240 5% 96%',
    secondaryForeground: '240 6% 10%',
    muted: '240 5% 96%',
    mutedForeground: '240 4% 35%',
    accent: '240 5% 96%',
    accentForeground: '240 6% 10%',
    destructive: '0 84% 60%',
    destructiveForeground: '0 0% 98%',
    border: '240 6% 90%',
    input: '240 6% 90%',
  },
  dark: {
    background: '240 10% 4%',
    foreground: '0 0% 98%',
    card: '240 10% 8%',
    cardForeground: '0 0% 90%',
    popover: '240 10% 6%',
    popoverForeground: '0 0% 95%',
    secondary: '240 4% 16%',
    secondaryForeground: '0 0% 98%',
    muted: '240 4% 16%',
    mutedForeground: '240 5% 80%',
    accent: '240 4% 16%',
    accentForeground: '0 0% 98%',
    destructive: '0 63% 45%',
    destructiveForeground: '0 0% 98%',
    border: '240 4% 16%',
    input: '240 4% 16%',
  },
};

const THEME_COLORS: Record<
  ThemeColor,
  Record<ThemeMode, { primary: string; primaryForeground: string; ring: string }>
> = {
  red: {
    light: { primary: '0 80% 55%', primaryForeground: '0 0% 100%', ring: '0 80% 55%' },
    dark: { primary: '0 70% 60%', primaryForeground: '0 0% 100%', ring: '0 70% 60%' },
  },
  orchid: {
    light: { primary: '270 50% 50%', primaryForeground: '0 0% 100%', ring: '270 50% 50%' },
    dark: { primary: '270 70% 70%', primaryForeground: '0 0% 100%', ring: '270 70% 70%' },
  },
  blue: {
    light: { primary: '220 70% 50%', primaryForeground: '0 0% 100%', ring: '220 70% 50%' },
    dark: { primary: '220 70% 60%', primaryForeground: '0 0% 100%', ring: '220 70% 60%' },
  },
  green: {
    light: { primary: '150 60% 35%', primaryForeground: '0 0% 100%', ring: '150 60% 35%' },
    dark: { primary: '150 60% 50%', primaryForeground: '0 0% 100%', ring: '150 60% 50%' },
  },
  orange: {
    light: { primary: '30 90% 45%', primaryForeground: '0 0% 100%', ring: '30 90% 45%' },
    dark: { primary: '30 90% 55%', primaryForeground: '0 0% 100%', ring: '30 90% 55%' },
  },
  pink: {
    light: { primary: '330 70% 50%', primaryForeground: '0 0% 100%', ring: '330 70% 50%' },
    dark: { primary: '330 70% 65%', primaryForeground: '0 0% 100%', ring: '330 70% 65%' },
  },
};

const SHADCN_COLORS: Record<
  ThemeMode,
  { primary: string; primaryForeground: string; ring: string }
> = {
  light: { primary: '222.2 47.4% 11.2%', primaryForeground: '210 40% 98%', ring: '222.2 84% 4.9%' },
  dark: {
    primary: '210 40% 98%',
    primaryForeground: '222.2 47.4% 11.2%',
    ring: '212.7 26.8% 83.9%',
  },
};

// ============================================================================
// 主题计算函数
// ============================================================================

function computeThemeColors(
  mode: ThemeMode,
  color: ThemeColor,
  preset: ThemePreset,
): Record<string, string> {
  const base = BASE_COLORS[mode];
  let primaryConfig: { primary: string; primaryForeground: string; ring: string };
  if (preset === 'shadcn') {
    primaryConfig = SHADCN_COLORS[mode];
  } else {
    primaryConfig = THEME_COLORS[color][mode];
  }

  const accentHsl = primaryConfig.primary.split(' ');
  const accentHue = parseInt(accentHsl[0], 10);
  const accentSaturation = mode === 'dark' ? '30%' : '40%';
  const accentLightness = mode === 'dark' ? '20%' : '96%';
  const accent = `${accentHue} ${accentSaturation} ${accentLightness}`;

  const accentForegroundHue = accentHue;
  const accentForegroundSaturation = mode === 'dark' ? '80%' : '50%';
  const accentForegroundLightness = mode === 'dark' ? '90%' : '40%';
  const accentForeground = `${accentForegroundHue} ${accentForegroundSaturation} ${accentForegroundLightness}`;

  return {
    '--background': base.background,
    '--foreground': base.foreground,
    '--card': base.card,
    '--card-foreground': base.cardForeground,
    '--popover': base.popover,
    '--popover-foreground': base.popoverForeground,
    '--secondary': base.secondary,
    '--secondary-foreground': base.secondaryForeground,
    '--muted': base.muted,
    '--muted-foreground': base.mutedForeground,
    '--destructive': base.destructive,
    '--destructive-foreground': base.destructiveForeground,
    '--border': base.border,
    '--input': base.input,
    '--primary': primaryConfig.primary,
    '--primary-foreground': primaryConfig.primaryForeground,
    '--accent': accent,
    '--accent-foreground': accentForeground,
    '--ring': primaryConfig.ring,
    '--sidebar': base.background,
    '--sidebar-background': base.background,
    '--sidebar-foreground': base.foreground,
    '--sidebar-primary': primaryConfig.primary,
    '--sidebar-primary-foreground': primaryConfig.primaryForeground,
    '--sidebar-accent': accent,
    '--sidebar-accent-foreground': accentForeground,
    '--sidebar-border': base.border,
    '--sidebar-ring': primaryConfig.ring,
  };
}

function applyThemeToDOM(colors: Record<string, string>) {
  const root = document.documentElement;
  Object.entries(colors).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });
}

// ============================================================================
// Contexts
// ============================================================================

const ThemeModeContext = createContext<ThemeModeContextType | undefined>(undefined);
const ThemeStyleContext = createContext<ThemeStyleContextType | undefined>(undefined);
const ThemeColorContext = createContext<ThemeColorContextType | undefined>(undefined);
const ThemeBackgroundContext = createContext<ThemeBackgroundContextType | undefined>(undefined);
const ThemeIconColorContext = createContext<ThemeIconColorContextType | undefined>(undefined);
const ThemeLanguageContext = createContext<ThemeLanguageContextType | undefined>(undefined);
const ThemeMiscContext = createContext<ThemeMiscContextType | undefined>(undefined);
const ThemeActionsContext = createContext<ThemeActionsContextType | undefined>(undefined);

// ============================================================================
// Provider组件
// ============================================================================

export function ThemeProvider({ children }: { children: ReactNode }) {
  // 主题状�?
  // 亮/暗初值优先取 session 记住的用户选择；没有记录时才用浅色。
  // 浅色是「拿不到后端配置」时唯一站得住的底色：后端不可达意味着这个页面
  // 大概率会渲染离线警告，浅底比深底更可读，也比硬编码 dark 更符合直觉。
  const [mode, setModeState] = useState<ThemeMode>(() => readStoredMode() ?? 'light');
  const [style, setStyleState] = useState<ThemeStyle>(() => readStoredStyle() ?? 'glassmorphism');
  const [liquidRefraction, setLiquidRefractionState] = useState<boolean>(
    readStoredLiquidRefraction,
  );
  const [color, setColorState] = useState<ThemeColor>('red');
  const [backgroundImage, setBackgroundImageState] = useState<string | null>(null);
  const [blurIntensity, setBlurIntensityState] = useState<number>(12);
  const [backgroundBlur, setBackgroundBlurState] = useState<number>(
    () =>
      readSessionInt('theme_background_blur', BACKGROUND_BLUR_MIN, BACKGROUND_BLUR_MAX) ??
      BACKGROUND_BLUR_DEFAULT,
  );
  const [cardOpacity, setCardOpacityState] = useState<number>(25);
  const [iconColor, setIconColorState] = useState<IconColor>('colored');
  const [themePreset, setThemePresetState] = useState<ThemePreset>('default');
  // 优先读浏览器已保存的语言，避免未登录时被默认 zh-CN 覆盖
  const [language, setLanguageState] = useState<Language>(() => readStoredLanguage() ?? 'zh-CN');
  const [sidebarLayout, setSidebarLayoutState] = useState<SidebarLayout>('floating');
  // 杂项：优先读 session，避免首屏闪回默认值
  const [borderRadius, setBorderRadiusState] = useState<number>(
    () =>
      readSessionInt('theme_border_radius', BORDER_RADIUS_MIN, BORDER_RADIUS_MAX) ??
      BORDER_RADIUS_DEFAULT,
  );
  const [uiScale, setUiScaleState] = useState<number>(
    () => readSessionInt('theme_ui_scale', UI_SCALE_MIN, UI_SCALE_MAX) ?? UI_SCALE_DEFAULT,
  );
  const [shadowIntensity, setShadowIntensityState] = useState<number>(
    () =>
      readSessionInt('theme_shadow_intensity', SHADOW_INTENSITY_MIN, SHADOW_INTENSITY_MAX) ??
      SHADOW_INTENSITY_DEFAULT,
  );
  const [sidebarDefaultCollapsed, setSidebarDefaultCollapsedState] = useState<boolean>(
    () => readSessionBool('theme_sidebar_default_collapsed') ?? false,
  );
  const [isInitialized, setIsInitialized] = useState(false);

  // 使用ref存储配置，用于自动保存
  const configRef = useRef({
    mode,
    style,
    color,
    iconColor,
    backgroundImage,
    blurIntensity,
    backgroundBlur,
    cardOpacity,
    themePreset,
    language,
    sidebarLayout,
    borderRadius,
    uiScale,
    shadowIntensity,
    sidebarDefaultCollapsed,
  });

  // 更新ref
  useEffect(() => {
    configRef.current = {
      mode,
      style,
      color,
      iconColor,
      backgroundImage,
      blurIntensity,
      backgroundBlur,
      cardOpacity,
      themePreset,
      language,
      sidebarLayout,
      borderRadius,
      uiScale,
      shadowIntensity,
      sidebarDefaultCollapsed,
    };
  }, [
    mode,
    style,
    color,
    iconColor,
    backgroundImage,
    blurIntensity,
    backgroundBlur,
    cardOpacity,
    themePreset,
    language,
    sidebarLayout,
    borderRadius,
    uiScale,
    shadowIntensity,
    sidebarDefaultCollapsed,
  ]);

  // 计算当前主题颜色
  const themeColors = useMemo(
    () => computeThemeColors(mode, color, themePreset),
    [mode, color, themePreset],
  );

  // 将服务端完整配置应用到 state，对于服务端未提供的字段安全回退到默认值
  const applyServerConfig = useCallback((config: Partial<ThemeConfig>) => {
    if (config.mode && ['light', 'dark'].includes(config.mode)) {
      setModeState(config.mode as ThemeMode);
    } else {
      setModeState('light');
    }
    const loadedStyle = parseThemeStyle(config.style);
    setStyleState(loadedStyle ?? 'glassmorphism');
    if (
      config.color &&
      ['red', 'orchid', 'blue', 'green', 'orange', 'pink'].includes(config.color)
    ) {
      setColorState(config.color as ThemeColor);
    } else {
      setColorState('red');
    }
    setBackgroundImageState(config.background_image ?? null);
    setBlurIntensityState(typeof config.blur_intensity === 'number' ? config.blur_intensity : 12);
    setBackgroundBlurState(
      typeof config.background_blur === 'number'
        ? clampInt(config.background_blur, BACKGROUND_BLUR_MIN, BACKGROUND_BLUR_MAX)
        : BACKGROUND_BLUR_DEFAULT,
    );
    setCardOpacityState(typeof config.card_opacity === 'number' ? config.card_opacity : 25);
    setIconColorState(
      config.icon_color && ['white', 'black', 'colored'].includes(config.icon_color)
        ? (config.icon_color as IconColor)
        : 'colored',
    );
    setThemePresetState(
      config.theme_preset && ['default', 'shadcn'].includes(config.theme_preset)
        ? (config.theme_preset as ThemePreset)
        : 'default',
    );
    // 语言：浏览器本地偏好优先（登录页切换后刷新不应被服务端默认中文覆盖）
    const storedLang = readStoredLanguage();
    if (storedLang) {
      setLanguageState(storedLang);
    } else if (config.language && ['zh-CN', 'en-US', 'ja-JP'].includes(config.language)) {
      setLanguageState(config.language as Language);
    }
    setSidebarLayoutState(
      config.sidebar_layout &&
        (SIDEBAR_LAYOUTS as readonly string[]).includes(config.sidebar_layout)
        ? (config.sidebar_layout as SidebarLayout)
        : 'floating',
    );
    setBorderRadiusState(
      typeof config.border_radius === 'number'
        ? clampInt(config.border_radius, BORDER_RADIUS_MIN, BORDER_RADIUS_MAX)
        : BORDER_RADIUS_DEFAULT,
    );
    setUiScaleState(
      typeof config.ui_scale === 'number'
        ? clampInt(config.ui_scale, UI_SCALE_MIN, UI_SCALE_MAX)
        : UI_SCALE_DEFAULT,
    );
    setShadowIntensityState(
      typeof config.shadow_intensity === 'number'
        ? clampInt(config.shadow_intensity, SHADOW_INTENSITY_MIN, SHADOW_INTENSITY_MAX)
        : SHADOW_INTENSITY_DEFAULT,
    );
    setSidebarDefaultCollapsedState(
      typeof config.sidebar_default_collapsed === 'boolean'
        ? config.sidebar_default_collapsed
        : false,
    );
  }, []);

  // 重置主题为安全默认值（清空壁纸等，用于切换 API Host 时清理旧残留）
  const resetThemeToDefaults = useCallback(() => {
    setModeState('light');
    setStyleState('glassmorphism');
    setLiquidRefractionState(false);
    try {
      localStorage.removeItem(LIQUID_REFRACTION_STORAGE_KEY);
      sessionStorage.removeItem('theme_liquid_refraction');
    } catch {
      // ignore
    }
    setColorState('red');
    setBackgroundImageState(null);
    setBlurIntensityState(12);
    setBackgroundBlurState(BACKGROUND_BLUR_DEFAULT);
    setCardOpacityState(25);
    setIconColorState('colored');
    setThemePresetState('default');
    setSidebarLayoutState('floating');
    setBorderRadiusState(BORDER_RADIUS_DEFAULT);
    setUiScaleState(UI_SCALE_DEFAULT);
    setShadowIntensityState(SHADOW_INTENSITY_DEFAULT);
    setSidebarDefaultCollapsedState(false);
  }, []);

  // 从后端重新获取主题配置并应用
  const reloadTheme = useCallback(async () => {
    try {
      const response = await themeApi.getConfig();
      if (response.status === 0 && response.data) {
        applyServerConfig(response.data);
      }
    } catch (err) {
      console.warn('[ThemeContext] failed to reload theme from backend:', err);
    }
  }, [applyServerConfig]);

  // 初始化
  useEffect(() => {
    const initTheme = async () => {
      try {
        const response = await themeApi.getConfig();
        if (response.status === 0 && response.data) {
          applyServerConfig(response.data);
        } else {
          loadFromSessionStorage();
        }
      } catch {
        loadFromSessionStorage();
      }
      setIsInitialized(true);
    };

    initTheme();
  }, [applyServerConfig]);

  const loadFromSessionStorage = () => {
    try {
      const savedMode = sessionStorage.getItem('theme_mode') as ThemeMode;
      const savedStyle = parseThemeStyle(sessionStorage.getItem('theme_style'));
      const savedColor = sessionStorage.getItem('theme_color') as ThemeColor;
      const savedBg = sessionStorage.getItem('theme_bg');
      const savedBlur = sessionStorage.getItem('theme_blur');
      const savedBackgroundBlur = readSessionInt(
        'theme_background_blur',
        BACKGROUND_BLUR_MIN,
        BACKGROUND_BLUR_MAX,
      );
      const savedCardOpacity = sessionStorage.getItem('theme_card_opacity');
      const savedIconColor = sessionStorage.getItem('theme_icon_color') as IconColor;
      const savedPreset = sessionStorage.getItem('theme_preset') as ThemePreset;
      const savedLanguage = readStoredLanguage();
      const savedSidebarLayout = sessionStorage.getItem('theme_sidebar_layout') as SidebarLayout;
      const savedBorderRadius = readSessionInt(
        'theme_border_radius',
        BORDER_RADIUS_MIN,
        BORDER_RADIUS_MAX,
      );
      const savedUiScale = readSessionInt('theme_ui_scale', UI_SCALE_MIN, UI_SCALE_MAX);
      const savedShadowIntensity = readSessionInt(
        'theme_shadow_intensity',
        SHADOW_INTENSITY_MIN,
        SHADOW_INTENSITY_MAX,
      );
      const savedSidebarCollapsed = readSessionBool('theme_sidebar_default_collapsed');

      if (savedMode) setModeState(savedMode);
      if (savedStyle) setStyleState(savedStyle);
      if (savedColor) setColorState(savedColor);
      if (savedBg) setBackgroundImageState(savedBg);
      if (savedBlur) setBlurIntensityState(parseInt(savedBlur, 10));
      if (savedBackgroundBlur != null) setBackgroundBlurState(savedBackgroundBlur);
      if (savedCardOpacity) setCardOpacityState(parseInt(savedCardOpacity, 10));
      if (savedIconColor) setIconColorState(savedIconColor);
      if (savedPreset) setThemePresetState(savedPreset);
      if (savedLanguage) setLanguageState(savedLanguage);
      if (
        savedSidebarLayout &&
        (SIDEBAR_LAYOUTS as readonly string[]).includes(savedSidebarLayout)
      ) {
        setSidebarLayoutState(savedSidebarLayout);
      }
      if (savedBorderRadius != null) setBorderRadiusState(savedBorderRadius);
      if (savedUiScale != null) setUiScaleState(savedUiScale);
      if (savedShadowIntensity != null) setShadowIntensityState(savedShadowIntensity);
      if (savedSidebarCollapsed != null) setSidebarDefaultCollapsedState(savedSidebarCollapsed);
    } catch (e) {
      console.error('Failed to load theme from sessionStorage:', e);
    }
  };

  // 圆角 / 字号 / 侧栏布局：可在后端配置返回前用 session 初值先落地，减少首屏闪回
  useEffect(() => {
    document.documentElement.style.setProperty('--radius', `${borderRadius}px`);
    document.documentElement.style.fontSize = uiScale === 100 ? '' : `${uiScale}%`;
    document.documentElement.style.setProperty('--shadow-strength', String(shadowIntensity / 100));
    document.documentElement.setAttribute('data-sidebar-layout', sidebarLayout);
  }, [borderRadius, uiScale, shadowIntensity, sidebarLayout]);

  // 批量应用所有主题设置到DOM - 合并为单一effect减少重绘
  useEffect(() => {
    if (!isInitialized) return;

    // 批量DOM操作，使用requestAnimationFrame确保在同一帧内完成
    const applyTheme = () => {
      // 应用主题颜色
      applyThemeToDOM(themeColors);

      // 应用模式
      sessionStorage.setItem('theme_mode', mode);
      document.documentElement.classList.toggle('dark', mode === 'dark');

      // 应用风格
      sessionStorage.setItem('theme_style', style);
      document.documentElement.setAttribute('data-style', style);

      // 保存其他设置到sessionStorage
      sessionStorage.setItem('theme_color', color);
      sessionStorage.setItem('theme_preset', themePreset);
      document.documentElement.setAttribute('data-preset', themePreset);

      if (backgroundImage) {
        sessionStorage.setItem('theme_bg', backgroundImage);
      } else {
        sessionStorage.removeItem('theme_bg');
      }

      sessionStorage.setItem('theme_blur', blurIntensity.toString());
      document.documentElement.style.setProperty('--blur-intensity', `${blurIntensity}px`);
      sessionStorage.setItem('theme_background_blur', String(backgroundBlur));
      document.documentElement.style.setProperty('--background-blur', `${backgroundBlur}px`);

      sessionStorage.setItem('theme_card_opacity', cardOpacity.toString());
      document.documentElement.style.setProperty('--card-opacity', String(cardOpacity / 100));

      sessionStorage.setItem('theme_icon_color', iconColor);
      document.documentElement.setAttribute('data-icon-color', iconColor);

      sessionStorage.setItem('theme_sidebar_layout', sidebarLayout);
      document.documentElement.setAttribute('data-sidebar-layout', sidebarLayout);

      sessionStorage.setItem('theme_border_radius', String(borderRadius));
      document.documentElement.style.setProperty('--radius', `${borderRadius}px`);

      sessionStorage.setItem('theme_ui_scale', String(uiScale));
      // 100% = 浏览器默认；通过 html font-size 缩放全部 rem 字号与间距
      document.documentElement.style.fontSize = uiScale === 100 ? '' : `${uiScale}%`;

      sessionStorage.setItem('theme_shadow_intensity', String(shadowIntensity));
      document.documentElement.style.setProperty(
        '--shadow-strength',
        String(shadowIntensity / 100),
      );

      sessionStorage.setItem(
        'theme_sidebar_default_collapsed',
        sidebarDefaultCollapsed ? '1' : '0',
      );
    };

    // 使用requestAnimationFrame确保批量执行
    requestAnimationFrame(applyTheme);
  }, [
    themeColors,
    mode,
    style,
    color,
    themePreset,
    backgroundImage,
    blurIntensity,
    backgroundBlur,
    cardOpacity,
    iconColor,
    sidebarLayout,
    borderRadius,
    uiScale,
    shadowIntensity,
    sidebarDefaultCollapsed,
    isInitialized,
  ]);

  // 保存到后端的统一方法
  const saveToBackend = useCallback(async (overrides?: Partial<typeof configRef.current>) => {
    const config = { ...configRef.current, ...overrides };
    try {
      await themeApi.saveConfig({
        mode: config.mode,
        style: config.style,
        color: config.color,
        icon_color: config.iconColor,
        background_image: config.backgroundImage,
        blur_intensity: config.blurIntensity,
        background_blur: config.backgroundBlur,
        card_opacity: config.cardOpacity,
        theme_preset: config.themePreset,
        language: config.language,
        sidebar_layout: config.sidebarLayout,
        border_radius: config.borderRadius,
        ui_scale: config.uiScale,
        shadow_intensity: config.shadowIntensity,
        sidebar_default_collapsed: config.sidebarDefaultCollapsed,
      });
    } catch (error) {
      console.error('Failed to save theme to backend:', error);
    }
  }, []);

  // 包装的setter方法
  const setMode = useCallback(
    (newMode: ThemeMode, autoSave?: boolean) => {
      setModeState(newMode);
      if (autoSave && isInitialized) {
        saveToBackend({ mode: newMode });
      }
    },
    [isInitialized, saveToBackend],
  );

  const setStyle = useCallback(
    (newStyle: ThemeStyle, autoSave?: boolean) => {
      setStyleState(newStyle);
      if (autoSave && isInitialized) {
        saveToBackend({ style: newStyle });
      }
    },
    [isInitialized, saveToBackend],
  );

  const setLiquidRefraction = useCallback((enabled: boolean) => {
    setLiquidRefractionState(enabled);
    try {
      const val = enabled ? '1' : '0';
      localStorage.setItem(LIQUID_REFRACTION_STORAGE_KEY, val);
      sessionStorage.setItem('theme_liquid_refraction', val);
    } catch {
      // ignore storage access errors
    }
  }, []);

  const setColor = useCallback(
    (newColor: ThemeColor, autoSave?: boolean) => {
      setColorState(newColor);
      if (autoSave && isInitialized) {
        saveToBackend({ color: newColor });
      }
    },
    [isInitialized, saveToBackend],
  );

  const setThemePreset = useCallback(
    (newPreset: ThemePreset, autoSave?: boolean) => {
      setThemePresetState(newPreset);
      if (autoSave && isInitialized) {
        saveToBackend({ themePreset: newPreset });
      }
    },
    [isInitialized, saveToBackend],
  );

  const setIconColor = useCallback(
    (newIconColor: IconColor, autoSave?: boolean) => {
      setIconColorState(newIconColor);
      if (autoSave && isInitialized) {
        saveToBackend({ iconColor: newIconColor });
      }
    },
    [isInitialized, saveToBackend],
  );

  const setBackgroundImage = useCallback(
    (url: string | null, autoSave?: boolean) => {
      setBackgroundImageState(url);
      if (autoSave && isInitialized) {
        saveToBackend({ backgroundImage: url });
      }
    },
    [isInitialized, saveToBackend],
  );

  const setBlurIntensity = useCallback(
    (value: number, autoSave?: boolean) => {
      setBlurIntensityState(value);
      if (autoSave && isInitialized) {
        saveToBackend({ blurIntensity: value });
      }
    },
    [isInitialized, saveToBackend],
  );

  const setBackgroundBlur = useCallback(
    (value: number, autoSave?: boolean) => {
      const next = clampInt(value, BACKGROUND_BLUR_MIN, BACKGROUND_BLUR_MAX);
      setBackgroundBlurState(next);
      if (autoSave && isInitialized) {
        saveToBackend({ backgroundBlur: next });
      }
    },
    [isInitialized, saveToBackend],
  );

  const setCardOpacity = useCallback(
    (value: number, autoSave?: boolean) => {
      setCardOpacityState(value);
      if (autoSave && isInitialized) {
        saveToBackend({ cardOpacity: value });
      }
    },
    [isInitialized, saveToBackend],
  );

  const setLanguage = useCallback(
    (lang: Language) => {
      setLanguageState(lang);
      try {
        sessionStorage.setItem('theme_language', lang);
        localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
      } catch {
        // ignore storage access errors
      }
      // 未登录时保存主题会 401，api 层会整页跳转登录页，导致语言被重置。
      // 登录前只写本地存储；登录后再同步到后端。
      if (isInitialized && getAuthToken()) {
        saveToBackend({ language: lang });
      }
    },
    [isInitialized, saveToBackend],
  );

  const setSidebarLayout = useCallback(
    (layout: SidebarLayout, autoSave?: boolean) => {
      setSidebarLayoutState(layout);
      if (autoSave && isInitialized) {
        saveToBackend({ sidebarLayout: layout });
      }
    },
    [isInitialized, saveToBackend],
  );

  const setBorderRadius = useCallback(
    (value: number, autoSave?: boolean) => {
      const next = clampInt(value, BORDER_RADIUS_MIN, BORDER_RADIUS_MAX);
      setBorderRadiusState(next);
      if (autoSave && isInitialized) {
        saveToBackend({ borderRadius: next });
      }
    },
    [isInitialized, saveToBackend],
  );

  const setUiScale = useCallback(
    (value: number, autoSave?: boolean) => {
      const next = clampInt(value, UI_SCALE_MIN, UI_SCALE_MAX);
      setUiScaleState(next);
      if (autoSave && isInitialized) {
        saveToBackend({ uiScale: next });
      }
    },
    [isInitialized, saveToBackend],
  );

  const setShadowIntensity = useCallback(
    (value: number, autoSave?: boolean) => {
      const next = clampInt(value, SHADOW_INTENSITY_MIN, SHADOW_INTENSITY_MAX);
      setShadowIntensityState(next);
      if (autoSave && isInitialized) {
        saveToBackend({ shadowIntensity: next });
      }
    },
    [isInitialized, saveToBackend],
  );

  const setSidebarDefaultCollapsed = useCallback(
    (value: boolean, autoSave?: boolean) => {
      setSidebarDefaultCollapsedState(value);
      if (autoSave && isInitialized) {
        saveToBackend({ sidebarDefaultCollapsed: value });
      }
    },
    [isInitialized, saveToBackend],
  );

  // 把当前主题快照成后端 ThemeConfig 结构（用于保存预设）
  const getThemeConfig = useCallback((): ThemeConfig => {
    const c = configRef.current;
    return {
      mode: c.mode,
      style: c.style,
      color: c.color,
      icon_color: c.iconColor,
      background_image: c.backgroundImage,
      blur_intensity: c.blurIntensity,
      background_blur: c.backgroundBlur,
      card_opacity: c.cardOpacity,
      theme_preset: c.themePreset,
      language: c.language,
      sidebar_layout: c.sidebarLayout,
      border_radius: c.borderRadius,
      ui_scale: c.uiScale,
      shadow_intensity: c.shadowIntensity,
      sidebar_default_collapsed: c.sidebarDefaultCollapsed,
    };
  }, []);

  // 应用一份完整主题配置到 UI（不再回写后端：应用预设时后端已落盘）。
  // 字段逐项校验，非法值忽略，与 initTheme 的容错逻辑保持一致。
  const applyThemeConfig = useCallback((config: Partial<ThemeConfig>) => {
    if (config.mode && ['light', 'dark'].includes(config.mode)) {
      setModeState(config.mode as ThemeMode);
    }
    const loadedStyle = parseThemeStyle(config.style);
    if (loadedStyle) {
      setStyleState(loadedStyle);
    }
    if (
      config.color &&
      ['red', 'orchid', 'blue', 'green', 'orange', 'pink'].includes(config.color)
    ) {
      setColorState(config.color as ThemeColor);
    }
    if (config.background_image !== undefined) {
      setBackgroundImageState(config.background_image);
    }
    if (typeof config.blur_intensity === 'number') {
      setBlurIntensityState(Math.max(0, Math.min(24, config.blur_intensity)));
    }
    if (typeof config.background_blur === 'number') {
      setBackgroundBlurState(
        clampInt(config.background_blur, BACKGROUND_BLUR_MIN, BACKGROUND_BLUR_MAX),
      );
    }
    if (typeof config.card_opacity === 'number') {
      setCardOpacityState(Math.max(0, Math.min(100, config.card_opacity)));
    }
    if (config.icon_color && ['white', 'black', 'colored'].includes(config.icon_color)) {
      setIconColorState(config.icon_color as IconColor);
    }
    if (config.theme_preset && ['default', 'shadcn'].includes(config.theme_preset)) {
      setThemePresetState(config.theme_preset as ThemePreset);
    }
    if (config.language && ['zh-CN', 'en-US', 'ja-JP'].includes(config.language)) {
      setLanguageState(config.language as Language);
      try {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, config.language);
        sessionStorage.setItem('theme_language', config.language);
      } catch {
        // ignore
      }
    }
    if (
      config.sidebar_layout &&
      (SIDEBAR_LAYOUTS as readonly string[]).includes(config.sidebar_layout)
    ) {
      setSidebarLayoutState(config.sidebar_layout as SidebarLayout);
    }
    if (typeof config.border_radius === 'number') {
      setBorderRadiusState(clampInt(config.border_radius, BORDER_RADIUS_MIN, BORDER_RADIUS_MAX));
    }
    if (typeof config.ui_scale === 'number') {
      setUiScaleState(clampInt(config.ui_scale, UI_SCALE_MIN, UI_SCALE_MAX));
    }
    if (typeof config.shadow_intensity === 'number') {
      setShadowIntensityState(
        clampInt(config.shadow_intensity, SHADOW_INTENSITY_MIN, SHADOW_INTENSITY_MAX),
      );
    }
    if (typeof config.sidebar_default_collapsed === 'boolean') {
      setSidebarDefaultCollapsedState(config.sidebar_default_collapsed);
    }
  }, []);

  // Context values
  const modeContext = useMemo(() => ({ mode, setMode }), [mode, setMode]);
  const styleContext = useMemo(
    () => ({ style, setStyle, liquidRefraction, setLiquidRefraction }),
    [style, setStyle, liquidRefraction, setLiquidRefraction],
  );
  const colorContext = useMemo(
    () => ({ color, setColor, themePreset, setThemePreset, primary: themeColors['--primary'] }),
    [color, setColor, themePreset, setThemePreset, themeColors],
  );
  const backgroundContext = useMemo(
    () => ({
      backgroundImage,
      setBackgroundImage,
      blurIntensity,
      setBlurIntensity,
      backgroundBlur,
      setBackgroundBlur,
      cardOpacity,
      setCardOpacity,
    }),
    [
      backgroundImage,
      setBackgroundImage,
      blurIntensity,
      setBlurIntensity,
      backgroundBlur,
      setBackgroundBlur,
      cardOpacity,
      setCardOpacity,
    ],
  );
  const iconColorContext = useMemo(() => ({ iconColor, setIconColor }), [iconColor, setIconColor]);
  const languageContext = useMemo(() => ({ language, setLanguage }), [language, setLanguage]);
  const miscContext = useMemo(
    () => ({
      sidebarLayout,
      setSidebarLayout,
      borderRadius,
      setBorderRadius,
      uiScale,
      setUiScale,
      shadowIntensity,
      setShadowIntensity,
      sidebarDefaultCollapsed,
      setSidebarDefaultCollapsed,
    }),
    [
      sidebarLayout,
      setSidebarLayout,
      borderRadius,
      setBorderRadius,
      uiScale,
      setUiScale,
      shadowIntensity,
      setShadowIntensity,
      sidebarDefaultCollapsed,
      setSidebarDefaultCollapsed,
    ],
  );
  const actionsContext = useMemo(
    () => ({ getThemeConfig, applyThemeConfig, reloadTheme, resetThemeToDefaults }),
    [getThemeConfig, applyThemeConfig, reloadTheme, resetThemeToDefaults],
  );

  return (
    <ThemeModeContext.Provider value={modeContext}>
      <ThemeStyleContext.Provider value={styleContext}>
        <ThemeColorContext.Provider value={colorContext}>
          <ThemeBackgroundContext.Provider value={backgroundContext}>
            <ThemeIconColorContext.Provider value={iconColorContext}>
              <ThemeLanguageContext.Provider value={languageContext}>
                <ThemeMiscContext.Provider value={miscContext}>
                  <ThemeActionsContext.Provider value={actionsContext}>
                    {children}
                  </ThemeActionsContext.Provider>
                </ThemeMiscContext.Provider>
              </ThemeLanguageContext.Provider>
            </ThemeIconColorContext.Provider>
          </ThemeBackgroundContext.Provider>
        </ThemeColorContext.Provider>
      </ThemeStyleContext.Provider>
    </ThemeModeContext.Provider>
  );
}

// ============================================================================
// Hooks
// ============================================================================

export function useTheme() {
  const modeContext = useContext(ThemeModeContext);
  const styleContext = useContext(ThemeStyleContext);
  const colorContext = useContext(ThemeColorContext);
  const backgroundContext = useContext(ThemeBackgroundContext);
  const iconColorContext = useContext(ThemeIconColorContext);
  const languageContext = useContext(ThemeLanguageContext);
  const miscContext = useContext(ThemeMiscContext);
  const actionsContext = useContext(ThemeActionsContext);

  if (modeContext === undefined || actionsContext === undefined || miscContext === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }

  // 合并所有context
  return {
    mode: modeContext.mode,
    style: styleContext.style,
    liquidRefraction: styleContext.liquidRefraction,
    isGlass: styleContext.style !== 'solid',
    isLuminous: styleContext.style === 'luminous',
    isLiquid: styleContext.style === 'liquid',
    color: colorContext.color,
    backgroundImage: backgroundContext.backgroundImage,
    blurIntensity: backgroundContext.blurIntensity,
    backgroundBlur: backgroundContext.backgroundBlur,
    cardOpacity: backgroundContext.cardOpacity,
    iconColor: iconColorContext.iconColor,
    themePreset: colorContext.themePreset,
    primary: colorContext.primary,
    language: languageContext.language,
    sidebarLayout: miscContext.sidebarLayout,
    borderRadius: miscContext.borderRadius,
    uiScale: miscContext.uiScale,
    shadowIntensity: miscContext.shadowIntensity,
    sidebarDefaultCollapsed: miscContext.sidebarDefaultCollapsed,
    setMode: modeContext.setMode,
    setStyle: styleContext.setStyle,
    setLiquidRefraction: styleContext.setLiquidRefraction,
    setColor: colorContext.setColor,
    setBackgroundImage: backgroundContext.setBackgroundImage,
    setBlurIntensity: backgroundContext.setBlurIntensity,
    setBackgroundBlur: backgroundContext.setBackgroundBlur,
    setCardOpacity: backgroundContext.setCardOpacity,
    setIconColor: iconColorContext.setIconColor,
    setThemePreset: colorContext.setThemePreset,
    setLanguage: languageContext.setLanguage,
    setSidebarLayout: miscContext.setSidebarLayout,
    setBorderRadius: miscContext.setBorderRadius,
    setUiScale: miscContext.setUiScale,
    setShadowIntensity: miscContext.setShadowIntensity,
    setSidebarDefaultCollapsed: miscContext.setSidebarDefaultCollapsed,
    getThemeConfig: actionsContext.getThemeConfig,
    applyThemeConfig: actionsContext.applyThemeConfig,
    reloadTheme: actionsContext.reloadTheme,
    resetThemeToDefaults: actionsContext.resetThemeToDefaults,
  };
}

// 单独导出的便捷hooks
export function useThemeMode() {
  const context = useContext(ThemeModeContext);
  if (context === undefined) {
    throw new Error('useThemeMode must be used within a ThemeProvider');
  }
  return context;
}

export function useThemeStyle() {
  const context = useContext(ThemeStyleContext);
  if (context === undefined) {
    throw new Error('useThemeStyle must be used within a ThemeProvider');
  }
  return context;
}

/** 供基础 UI 控件安全读取主题风格：脱离 ThemeProvider（如单元测试）时返回 null 而不抛错 */
export function useOptionalThemeStyle() {
  return useContext(ThemeStyleContext) ?? null;
}

export function useThemeColor() {
  const context = useContext(ThemeColorContext);
  if (context === undefined) {
    throw new Error('useThemeColor must be used within a ThemeProvider');
  }
  return context;
}

/** 供基础 UI 控件安全读取主题色：脱离 ThemeProvider 时返回 null 而不抛错 */
export function useOptionalThemeColor() {
  return useContext(ThemeColorContext) ?? null;
}

export function useThemeBackground() {
  const context = useContext(ThemeBackgroundContext);
  if (context === undefined) {
    throw new Error('useThemeBackground must be used within a ThemeProvider');
  }
  return context;
}

export function useThemeIconColor() {
  const context = useContext(ThemeIconColorContext);
  if (context === undefined) {
    throw new Error('useThemeIconColor must be used within a ThemeProvider');
  }
  return context;
}

export function useThemeLanguage() {
  const context = useContext(ThemeLanguageContext);
  if (context === undefined) {
    throw new Error('useThemeLanguage must be used within a ThemeProvider');
  }
  return context;
}

export function useThemeMisc() {
  const context = useContext(ThemeMiscContext);
  if (context === undefined) {
    throw new Error('useThemeMisc must be used within a ThemeProvider');
  }
  return context;
}

export type { ThemeMode, ThemeStyle, ThemeColor, ThemePreset, IconColor, SidebarLayout };
