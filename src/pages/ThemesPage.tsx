import { useRef, useState, useCallback, useEffect, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  TabButtonGroup,
  tabToolbarControlClass,
  tabToolbarIconButtonClass,
} from '@/components/ui/TabButtonGroup';
import { KeptPane } from '@/components/ui/KeptPane';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useTheme } from '@/contexts/ThemeContext';
import { LiquidSegmentThumb } from '@/components/ui/LiquidSegmentThumb';
import { LabelWithHelp } from '@/components/ui/label-with-help';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/lib/utils';
import { themeApi, type ThemePresetItem, type ThemeConfig, getApiErrorMessage } from '@/lib/api';
import { animeWallpaperPresets, type WallpaperPreset } from '@/lib/wallpaperPresets';
import { isVideoBackgroundUrl } from '@/lib/backgroundMedia';
import { BgMedia } from '@/components/ui/BgMedia';
import {
  Sun,
  Moon,
  Palette,
  Image,
  Sparkles,
  Upload,
  Link,
  Blend,
  Paintbrush,
  Layers,
  Droplet,
  Bookmark,
  Save,
  Trash2,
  Loader2,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  FolderOpen,
  SlidersHorizontal,
  PanelLeft,
  SquareStack,
  CornerDownRight,
  Type,
  PanelLeftClose,
  PanelLeftOpen,
  SeparatorVertical,
  CloudFog,
  Plus,
  Settings,
  ImageOff,
  Film,
} from 'lucide-react';
import { toast } from 'sonner';
import { pageGapClass, pageStackClass, PinnedPage } from '@/components/layout/PinnedPage';

// ============================================================================
// 静态预设数据
// ============================================================================

const themeColors = [
  { id: 'red', name: 'themes.red', color: 'hsl(0 80% 55%)' },
  { id: 'orchid', name: 'themes.orchid', color: 'hsl(270 60% 60%)' },
  { id: 'blue', name: 'themes.blue', color: 'hsl(220 70% 50%)' },
  { id: 'green', name: 'themes.green', color: 'hsl(150 60% 40%)' },
  { id: 'orange', name: 'themes.orange', color: 'hsl(30 90% 50%)' },
  { id: 'pink', name: 'themes.pink', color: 'hsl(330 70% 60%)' },
] as const;

// 图片预设背景
const imagePresets: WallpaperPreset[] = [
  {
    id: 'starry',
    name: 'themes.black',
    value: 'https://images.unsplash.com/photo-1578662996442-48f60103fc96?w=1920&q=80',
  },
  {
    id: 'mountain',
    name: 'themes.mountain',
    value: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=1920&q=80',
  },
  {
    id: 'ocean',
    name: 'themes.ocean',
    value: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1920&q=80',
  },
  {
    id: 'forest',
    name: 'themes.forest',
    value: 'https://images.unsplash.com/photo-1448375240586-882707db888b?w=1920&q=80',
  },
  {
    id: 'city',
    name: 'themes.city',
    value: 'https://images.unsplash.com/photo-1519501025264-65ba15a82390?w=1920&q=80',
  },
  {
    id: 'aurora',
    name: 'themes.aurora',
    value: 'https://images.unsplash.com/photo-1518837695005-2083093ee35b?w=1920&q=80',
  },
];

// 渐变预设背景
const gradientPresets: WallpaperPreset[] = [
  {
    id: 'crimsonGrid',
    name: 'themes.gradientCrimsonGrid',
    // iOS 暗黑光影风格：大面积纯正曜石黑基底 + 局部克制的立体绯红光团（亮心→饱和正红→迅速融黑）+ 冷静精密双层光学网格，极致衬托液态玻璃折射与高光
    value:
      'linear-gradient(180deg, rgba(0, 0, 0, 0.14) 0%, transparent 26%, transparent 74%, rgba(0, 0, 0, 0.32) 100%), radial-gradient(ellipse 30% 34% at 74% 28%, rgba(255, 130, 118, 0.48) 0%, rgba(242, 22, 54, 0.38) 24%, rgba(140, 8, 28, 0.14) 52%, transparent 74%), radial-gradient(ellipse 26% 30% at 24% 78%, rgba(235, 24, 58, 0.42) 0%, rgba(125, 8, 28, 0.15) 45%, transparent 70%), radial-gradient(ellipse 16% 18% at 12% 16%, rgba(255, 48, 78, 0.22) 0%, transparent 68%), radial-gradient(circle 1.2px at 0 0, rgba(255, 255, 255, 0.22) 0%, transparent 100%) 0 0 / 48px 48px, linear-gradient(to right, rgba(255, 255, 255, 0.085) 1px, transparent 1px) 0 0 / 192px 192px, linear-gradient(to bottom, rgba(255, 255, 255, 0.085) 1px, transparent 1px) 0 0 / 192px 192px, linear-gradient(to right, rgba(255, 255, 255, 0.048) 1px, transparent 1px) 0 0 / 48px 48px, linear-gradient(to bottom, rgba(255, 255, 255, 0.048) 1px, transparent 1px) 0 0 / 48px 48px, linear-gradient(160deg, #040406 0%, #08080b 52%, #030305 100%)',
  },
  {
    id: 'gradient1',
    name: 'themes.auroraPurple',
    value: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
  },
  {
    id: 'gradient2',
    name: 'themes.gradientBlue',
    value: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
  },
  {
    id: 'gradient3',
    name: 'themes.gradientOrange',
    value: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
  },
  {
    id: 'gradient4',
    name: 'themes.gradientGreen',
    value: 'linear-gradient(135deg, #11998e 0%, #38ef7d 100%)',
  },
  {
    id: 'gradient5',
    name: 'themes.gradientBlack',
    value: 'linear-gradient(135deg, #0c0c0c 0%, #1a1a2e 50%, #16213e 100%)',
  },
];

const iconColorOptions = [
  { id: 'colored', name: 'themes.coloredIcon', icon: '🎨' },
  { id: 'white', name: 'themes.whiteIcon', icon: '⚪' },
  { id: 'black', name: 'themes.blackIcon', icon: '⚫' },
] as const;

// ============================================================================
// 工具函数
// ============================================================================

function formatMtime(sec: number): string {
  if (!sec) return '';
  const d = new Date(sec * 1000);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

// 主题色 id → 展示用 HSL（与 themeColors 的色板一致）
const COLOR_HSL: Record<string, string> = Object.fromEntries(
  themeColors.map((c) => [c.id, c.color]),
);

function colorHslOf(color?: string): string {
  return (color && COLOR_HSL[color]) || 'hsl(240 5% 55%)';
}

/** 主题预设每页条数（服务端分页；卡片网格，12 = 4/6/12 行） */
const PRESET_PAGE_SIZE = 12;

// 预设背景预览：优先真实背景图/渐变，否则用「主题色 → 模式底色」的渐变占位
function PresetPreview({ config }: { config?: ThemeConfig }) {
  const colorHsl = colorHslOf(config?.color);
  const modeBg = config?.mode === 'light' ? 'hsl(0 0% 100%)' : 'hsl(240 10% 8%)';
  const themedGradient = `linear-gradient(135deg, ${colorHsl} 0%, ${modeBg} 100%)`;
  const bg = config?.background_image ?? null;
  const isGradient = !!bg && bg.startsWith('linear-gradient');
  const isMedia = !!bg && !isGradient;
  // 已知预设优先用降档动图/官方缩略图当预览，密集卡片下不挂 <video>
  const presetMatch = isMedia ? animeWallpaperPresets.find((p) => p.value === bg) : undefined;
  const previewImg = presetMatch
    ? (presetMatch.anim ?? presetMatch.thumb ?? presetMatch.value)
    : null;
  const hideOnError = (e: React.SyntheticEvent<HTMLElement>) => {
    e.currentTarget.style.display = 'none';
  };

  return (
    <div
      className="absolute inset-0"
      style={{ background: isGradient ? (bg as string) : themedGradient }}
    >
      {isMedia &&
        (previewImg ? (
          <img
            src={previewImg}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
            onError={hideOnError}
          />
        ) : (
          <BgMedia
            url={bg as string}
            playTrigger="hover"
            className="h-full w-full"
            onError={hideOnError}
          />
        ))}
    </div>
  );
}

// ============================================================================
// 复用：可选项瓷砖（颜色模式 / 风格 / 预设 / 图标色）
// 使用原生 <button>：图标会通过 CSS `inherit` 跟随文字色，避免被 icon-color 主题覆盖。
// ============================================================================

interface SelectTileProps {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}

function SelectTile({ active, onClick, icon, label }: SelectTileProps) {
  return (
    <button
      type="button"
      data-active={active ? 'true' : undefined}
      onClick={onClick}
      className={cn(
        'select-tile group flex flex-1 min-w-0 flex-col items-center justify-center gap-2 rounded-xl border p-4 min-h-[88px] transition-all',
        active
          ? 'border-primary bg-primary/15 text-primary font-medium shadow-sm ring-1 ring-primary/40'
          : 'border-border/60 text-muted-foreground hover:border-primary/40 hover:text-foreground hover:bg-primary/5',
      )}
    >
      <span className="flex items-center justify-center [&_svg]:w-6 [&_svg]:h-6">{icon}</span>
      <span className="text-sm font-medium truncate max-w-full">{label}</span>
    </button>
  );
}

function SelectTileRow({ className, children }: { className?: string; children: React.ReactNode }) {
  const rowRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={rowRef} className={cn('select-tile-row relative flex flex-wrap gap-3', className)}>
      <LiquidSegmentThumb containerRef={rowRef} activeSelector="[data-active='true']" />
      {children}
    </div>
  );
}

// 背景缩略图选择按钮
interface BgThumbProps {
  active: boolean;
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}

function BgThumb({ active, onClick, label, children }: BgThumbProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group relative aspect-video w-full rounded-lg overflow-hidden transition-all duration-150 hover:scale-[1.02] hover:z-10 focus-visible:outline-none cursor-pointer [content-visibility:auto]',
        active
          ? 'z-10 ring-2 ring-primary ring-offset-2 ring-offset-background shadow-md'
          : 'ring-1 ring-border/70 hover:ring-primary/40',
      )}
    >
      {children}
      <span className="absolute top-1.5 right-1.5 max-w-[85%] truncate rounded-full bg-background/90 text-foreground border border-border/40 px-2 py-0.5 text-[10px] font-medium leading-tight shadow-xs pointer-events-none">
        {label}
      </span>
    </button>
  );
}

function thumbSrc(url: string): string {
  if (!url.includes('images.unsplash.com')) return url;
  return url.replace(/([?&])w=\d+/, '$1w=480').replace(/([?&])q=\d+/, '$1q=60');
}

interface PresetOption {
  v: number;
  l: string;
}

interface SliderPresetsProps {
  min: number;
  max: number;
  value: number;
  onChange: (v: number) => void;
  presets: PresetOption[];
}

function SliderPresets({ min, max, value, onChange, presets }: SliderPresetsProps) {
  const { t } = useLanguage();
  return (
    <div className="relative h-6 w-full text-xs select-none">
      {presets.map((p) => {
        const pct = Math.max(0, Math.min(100, ((p.v - min) / (max - min)) * 100));
        const transform = pct <= 3 ? 'none' : pct >= 97 ? 'translateX(-100%)' : 'translateX(-50%)';
        const active = value === p.v;
        return (
          <button
            key={p.v}
            type="button"
            onClick={() => onChange(p.v)}
            style={{ left: `${pct}%`, transform }}
            className={cn(
              'absolute top-0 transition-colors hover:text-primary cursor-pointer py-0.5 whitespace-nowrap',
              active
                ? 'font-semibold text-primary underline underline-offset-4 decoration-primary/60'
                : 'text-muted-foreground',
            )}
          >
            {t(p.l)}
          </button>
        );
      })}
    </div>
  );
}

interface ThemeSliderControlProps {
  label: React.ReactNode;
  value: number;
  unit?: string;
  min: number;
  max: number;
  step?: number;
  onLiveChange?: (value: number) => void;
  onCommit: (value: number) => void;
  presets: PresetOption[];
}

function ThemeSliderControl({
  label,
  value,
  unit = '%',
  min,
  max,
  step = 1,
  onLiveChange,
  onCommit,
  presets,
}: ThemeSliderControlProps) {
  const [localVal, setLocalVal] = useState<number | null>(null);
  const [isAnimating, setIsAnimating] = useState(false);
  const animTimerRef = useRef<number | null>(null);

  const displayVal = localVal ?? value;

  useEffect(() => {
    return () => {
      if (animTimerRef.current != null) {
        window.clearTimeout(animTimerRef.current);
      }
    };
  }, []);

  const handleValueChange = (val: number[]) => {
    if (isAnimating) {
      setIsAnimating(false);
      if (animTimerRef.current != null) {
        window.clearTimeout(animTimerRef.current);
        animTimerRef.current = null;
      }
    }
    const next = val[0];
    setLocalVal(next);
    onLiveChange?.(next);
  };

  const handleValueCommit = (val: number[]) => {
    const next = val[0];
    setLocalVal(null);
    onCommit(next);
  };

  const handlePresetChange = (v: number) => {
    setIsAnimating(true);
    if (animTimerRef.current != null) {
      window.clearTimeout(animTimerRef.current);
    }
    animTimerRef.current = window.setTimeout(() => {
      setIsAnimating(false);
      animTimerRef.current = null;
    }, 400);

    setLocalVal(null);
    onLiveChange?.(v);
    onCommit(v);
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center">
        {typeof label === 'string' ? (
          <span className="text-sm text-muted-foreground">{label}</span>
        ) : (
          label
        )}
        <span className="text-sm font-medium bg-primary/10 text-primary px-2 py-0.5 rounded">
          {displayVal}
          {unit}
        </span>
      </div>
      <Slider
        animate={isAnimating}
        value={[displayVal]}
        onValueChange={handleValueChange}
        onValueCommit={handleValueCommit}
        min={min}
        max={max}
        step={step}
      />
      <SliderPresets
        min={min}
        max={max}
        value={displayVal}
        onChange={handlePresetChange}
        presets={presets}
      />
    </div>
  );
}

// ============================================================================
// 页面组件
// ============================================================================

type ThemeTab = 'appearance' | 'background' | 'presets' | 'misc';

export default function ThemesPage() {
  const { t } = useLanguage();
  const {
    mode,
    style,
    liquidRefraction,
    color,
    backgroundImage,
    blurIntensity,
    backgroundBlur,
    cardOpacity,
    iconColor,
    themePreset,
    sidebarLayout,
    borderRadius,
    uiScale,
    shadowIntensity,
    sidebarDefaultCollapsed,
    setMode,
    setStyle,
    setLiquidRefraction,
    setColor,
    setBackgroundImage,
    setBlurIntensity,
    setBackgroundBlur,
    setCardOpacity,
    setIconColor,
    setThemePreset,
    setSidebarLayout,
    setBorderRadius,
    setUiScale,
    setShadowIntensity,
    setSidebarDefaultCollapsed,
    getThemeConfig,
    applyThemeConfig,
  } = useTheme();

  const [tab, setTab] = useState<ThemeTab>('presets');
  const [customUrl, setCustomUrl] = useState('');
  const [customDialogOpen, setCustomDialogOpen] = useState(false);
  const [lastCustomBg, setLastCustomBg] = useState<string | null>(() => {
    const allPresets = [
      ...imagePresets.map((p) => p.value),
      ...gradientPresets.map((p) => p.value),
      ...animeWallpaperPresets.map((p) => p.value),
    ];
    return backgroundImage && !allPresets.includes(backgroundImage) ? backgroundImage : null;
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ---- 预设状态 ----
  const [presets, setPresets] = useState<ThemePresetItem[]>([]);
  const [presetNames, setPresetNames] = useState<string[]>([]);
  const [presetTotal, setPresetTotal] = useState(0);
  const [presetPage, setPresetPage] = useState(1);
  const [presetsLoading, setPresetsLoading] = useState(true);
  const [presetsError, setPresetsError] = useState<string | null>(null);
  const [applyingName, setApplyingName] = useState<string | null>(null);

  const [saveOpen, setSaveOpen] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ThemePresetItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const trimmedName = presetName.trim();
  const presetTotalPages = Math.max(1, Math.ceil(presetTotal / PRESET_PAGE_SIZE));
  // 同名判定用后端给的**全部**预设名——分页后当前页只是其中一部分
  const nameExists = useMemo(
    () =>
      presetNames.length > 0
        ? presetNames.includes(trimmedName)
        : presets.some((p) => p.name === trimmedName),
    [presetNames, presets, trimmedName],
  );

  const loadPresets = useCallback(async () => {
    setPresetsLoading(true);
    setPresetsError(null);
    try {
      const res = await themeApi.getPresets({
        limit: PRESET_PAGE_SIZE,
        offset: (presetPage - 1) * PRESET_PAGE_SIZE,
      });
      if (res.status === 0 && res.data) {
        setPresets(res.data.presets || []);
        setPresetNames(res.data.names || []);
        setPresetTotal(res.data.count ?? res.data.total ?? (res.data.presets || []).length);
      } else {
        setPresetsError(getApiErrorMessage(res, t('themes.loadPresetsFailed')));
      }
    } catch (e) {
      setPresetsError(getApiErrorMessage(e, t('themes.loadPresetsFailed')));
    } finally {
      setPresetsLoading(false);
    }
  }, [presetPage, t]);

  useEffect(() => {
    loadPresets();
  }, [loadPresets]);

  // ---- 背景处理 ----
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error(t('themes.selectImageFile'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error(t('themes.imageSizeLimit'));
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      handleSelectBackground(dataUrl);
      setLastCustomBg(dataUrl);
      toast.success(t('themes.bgUploaded'));
    };
    reader.readAsDataURL(file);
  };

  const handleCustomUrl = () => {
    const url = customUrl.trim();
    if (!url) {
      toast.error(t('themes.enterImageLink'));
      return;
    }
    handleSelectBackground(url);
    setLastCustomBg(url);
    setCustomUrl('');
    toast.success(t('themes.bgApplied'));
  };

  const clearBackground = () => {
    setBackgroundImage(null, true);
    setLastCustomBg(null);
    toast.success(t('themes.bgCleared'));
  };

  // 选择背景时：若为纯色风格则自动切换到毛玻璃风格；若已经是毛玻璃或光感玻璃则保留
  const handleSelectBackground = (value: string | null) => {
    setBackgroundImage(value, true);
    if (value && style === 'solid') {
      setStyle('glassmorphism', true);
      toast.success(t('themes.autoSwitchGlass'));
    }
  };

  // 黑红光影网格置顶便于一键展示液态玻璃，其后为实景/渐变/动漫预设
  const allBgPresets = useMemo(
    () => [
      gradientPresets[0],
      ...imagePresets,
      ...gradientPresets.slice(1),
      ...animeWallpaperPresets,
    ],
    [],
  );
  const allPresetValues = useMemo(() => allBgPresets.map((p) => p.value), [allBgPresets]);
  const isCustomImage = backgroundImage && !allPresetValues.includes(backgroundImage);

  // ---- 预设操作 ----
  const handleSavePreset = async () => {
    if (!trimmedName) {
      toast.error(t('themes.presetNameRequired'));
      return;
    }
    setSaving(true);
    try {
      const res = await themeApi.savePreset({
        name: trimmedName,
        overwrite: nameExists,
        config: getThemeConfig(),
      });
      if (res.status === 0) {
        toast.success(t('themes.savePresetSuccess'));
        setSaveOpen(false);
        setPresetName('');
        loadPresets();
      } else {
        // 回显后端消息（封套 msg 或 FastAPI detail），而非笼统的兜底文案
        toast.error(getApiErrorMessage(res, t('themes.savePresetFailed')));
      }
    } catch (e) {
      toast.error(getApiErrorMessage(e, t('themes.savePresetFailed')));
    } finally {
      setSaving(false);
    }
  };

  const handleApplyPreset = async (preset: ThemePresetItem) => {
    setApplyingName(preset.name);
    try {
      const res = await themeApi.applyPreset(preset.name);
      applyThemeConfig(res.config);
      toast.success(t('themes.applyPresetSuccess'));
      loadPresets();
    } catch (e) {
      toast.error(getApiErrorMessage(e, t('themes.applyPresetFailed')));
    } finally {
      setApplyingName(null);
    }
  };

  const confirmDeletePreset = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await themeApi.deletePreset(deleteTarget.name);
      toast.success(t('themes.deletePresetSuccess'));
      setDeleteTarget(null);
      // 本页删空后回到上一页，由页码变化触发重新加载
      if (presets.length <= 1 && presetPage > 1) {
        setPresetPage((p) => Math.max(1, p - 1));
      } else {
        loadPresets();
      }
    } catch (e) {
      toast.error(getApiErrorMessage(e, t('themes.deletePresetFailed')));
    } finally {
      setDeleting(false);
    }
  };

  const openSaveDialog = () => {
    setPresetName('');
    setSaveOpen(true);
  };

  const currentColorName = themeColors.find((c) => c.id === color)?.name;

  const tabOptions = [
    { value: 'presets', label: t('themes.tabPresets'), icon: <Bookmark className="w-4 h-4" /> },
    {
      value: 'appearance',
      label: t('themes.tabAppearance'),
      icon: <Palette className="w-4 h-4" />,
    },
    { value: 'background', label: t('themes.tabBackground'), icon: <Image className="w-4 h-4" /> },
    { value: 'misc', label: t('themes.tabMisc'), icon: <SlidersHorizontal className="w-4 h-4" /> },
  ];

  return (
    <PinnedPage
      header={
        /* 标题区 */
        <div className="min-w-0">
          <h1 className="text-3xl font-bold flex items-center gap-3">
            <Palette className="w-8 h-8 shrink-0" />
            {t('themes.title')}
          </h1>
          <p className="text-muted-foreground mt-1">{t('themes.description')}</p>
        </div>
      }
      toolbar={
        /* 二级切换 + 页面级操作：按钮与 button group 同行平齐（垂直居中） */
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <TabButtonGroup
            options={tabOptions}
            value={tab}
            onValueChange={(v) => setTab(v as ThemeTab)}
          />
          <div className="flex items-center gap-2 w-full sm:w-auto sm:shrink-0">
            {tab === 'presets' && (
              <Button
                variant="outline"
                size="icon"
                onClick={loadPresets}
                disabled={presetsLoading}
                aria-label={t('themes.refresh')}
                className={tabToolbarIconButtonClass}
              >
                <RefreshCw className={cn('w-4 h-4', presetsLoading && 'animate-spin')} />
              </Button>
            )}
            <Button
              onClick={openSaveDialog}
              className={cn(tabToolbarControlClass, 'flex-1 sm:flex-initial gap-2')}
            >
              <Save className="w-4 h-4" />
              {t('themes.saveAsPreset')}
            </Button>
          </div>
        </div>
      }
    >
      {/* ============================ 外观 Tab ============================ */}
      <KeptPane
        active={tab === 'appearance'}
        live
        preload
        render={() => (
          <div className={cn('glass-card-grid grid lg:grid-cols-2', pageGapClass)}>
            {/* ==================== 左列：显示与质感 ==================== */}
            <div className={pageStackClass}>
              <div className="flex items-center gap-2 px-1 text-sm font-semibold text-muted-foreground">
                <Sparkles className="w-4 h-4 text-primary" />
                <span>{t('themes.groupStyle')}</span>
              </div>

              {/* 颜色模式 */}
              <Card className="glass-card p-4 sm:p-5 space-y-3.5">
                <LabelWithHelp
                  icon={
                    mode === 'dark' ? (
                      <Moon className="w-4 h-4 text-primary" />
                    ) : (
                      <Sun className="w-4 h-4 text-primary" />
                    )
                  }
                  label={t('themes.colorMode')}
                  description={t('themes.colorModeDesc')}
                  className="text-sm font-semibold text-foreground cursor-default"
                />
                <SelectTileRow className="grid grid-cols-2 gap-2.5">
                  <SelectTile
                    active={mode === 'light'}
                    onClick={() => setMode('light', true)}
                    icon={<Sun />}
                    label={t('themes.lightMode')}
                  />
                  <SelectTile
                    active={mode === 'dark'}
                    onClick={() => setMode('dark', true)}
                    icon={<Moon />}
                    label={t('themes.darkMode')}
                  />
                </SelectTileRow>
              </Card>

              {/* 界面风格 */}
              <Card className="glass-card p-4 sm:p-5 space-y-3.5">
                <LabelWithHelp
                  icon={<Blend className="w-4 h-4 text-primary" />}
                  label={t('themes.interfaceStyle')}
                  description={t('themes.styleDesc')}
                  className="text-sm font-semibold text-foreground cursor-default"
                />
                <SelectTileRow className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <SelectTile
                    active={style === 'solid'}
                    onClick={() => setStyle('solid', true)}
                    icon={
                      <span
                        className={cn(
                          'block h-5 w-5 rounded-md',
                          style === 'solid'
                            ? 'bg-primary-foreground shadow-[inset_0_0_0_1px_hsl(var(--primary-foreground)/0.45)]'
                            : 'bg-foreground/70',
                        )}
                      />
                    }
                    label={t('themes.solidStyle')}
                  />
                  <SelectTile
                    active={style === 'glassmorphism'}
                    onClick={() => setStyle('glassmorphism', true)}
                    icon={
                      <span className="block w-5 h-5 rounded-md bg-primary/70 backdrop-blur-md border border-white/40 shadow-xs" />
                    }
                    label={t('themes.glassStyle')}
                  />
                  <SelectTile
                    active={style === 'luminous'}
                    onClick={() => setStyle('luminous', true)}
                    icon={
                      <span className="relative block w-5 h-5 rounded-md bg-gradient-to-b from-primary/60 via-primary/30 to-transparent backdrop-blur-md border border-white/70 shadow-[0_0_12px_hsl(var(--primary)/0.65),inset_0_1.5px_1px_rgba(255,255,255,0.95)] overflow-hidden">
                        <span className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/40 to-transparent animate-pulse" />
                      </span>
                    }
                    label={t('themes.luminousStyle')}
                  />
                  <SelectTile
                    active={style === 'liquid'}
                    onClick={() => setStyle('liquid', true)}
                    icon={
                      <span className="relative block w-5 h-5 rounded-md bg-white/10 dark:bg-white/5 backdrop-blur-[2px] border border-white/80 dark:border-white/50 shadow-[0_0_0_1px_rgba(255,255,255,0.25),inset_0_1.5px_0_rgba(255,255,255,0.95),inset_0_-1px_1px_rgba(0,0,0,0.35)]" />
                    }
                    label={t('themes.liquidStyle')}
                  />
                </SelectTileRow>
                {style === 'liquid' && (
                  <div className="mt-1 flex items-center justify-between gap-3 border-t border-border/40 pt-3.5">
                    <LabelWithHelp
                      label={t('themes.liquidRefraction')}
                      description={t('themes.liquidRefractionDesc')}
                      className="min-w-0 truncate text-sm font-medium text-foreground cursor-default"
                    />
                    <Switch
                      checked={liquidRefraction}
                      onCheckedChange={setLiquidRefraction}
                      aria-label={t('themes.liquidRefraction')}
                      className="shrink-0"
                    />
                  </div>
                )}
              </Card>

              {/* 图标颜色 */}
              <Card className="glass-card p-4 sm:p-5 space-y-3.5">
                <LabelWithHelp
                  icon={<Paintbrush className="w-4 h-4 text-primary" />}
                  label={t('themes.iconColor')}
                  description={t('themes.iconColorDesc')}
                  className="text-sm font-semibold text-foreground cursor-default"
                />
                <SelectTileRow className="grid grid-cols-3 gap-2.5">
                  {iconColorOptions.map((option) => (
                    <SelectTile
                      key={option.id}
                      active={iconColor === option.id}
                      onClick={() => setIconColor(option.id, true)}
                      icon={<span className="text-xl leading-none">{option.icon}</span>}
                      label={t(option.name)}
                    />
                  ))}
                </SelectTileRow>
              </Card>
            </div>

            {/* ==================== 右列：主题与色彩 ==================== */}
            <div className={pageStackClass}>
              <div className="flex items-center gap-2 px-1 text-sm font-semibold text-muted-foreground">
                <Palette className="w-4 h-4 text-primary" />
                <span>{t('themes.groupPalette')}</span>
              </div>

              {/* 主题预设风格 */}
              <Card className="glass-card p-4 sm:p-5 space-y-3.5">
                <LabelWithHelp
                  icon={<Layers className="w-4 h-4 text-primary" />}
                  label={t('themes.themePreset')}
                  description={t('themes.themePresetDesc')}
                  className="text-sm font-semibold text-foreground cursor-default"
                />
                <SelectTileRow className="grid grid-cols-2 gap-2.5">
                  <SelectTile
                    active={themePreset === 'default'}
                    onClick={() => setThemePreset('default', true)}
                    icon={<Palette />}
                    label={t('themes.defaultStyle')}
                  />
                  <SelectTile
                    active={themePreset === 'shadcn'}
                    onClick={() => setThemePreset('shadcn', true)}
                    icon={<span className="block w-5 h-5 rounded border-2 border-current" />}
                    label={t('themes.shadcnStyle')}
                  />
                </SelectTileRow>
              </Card>

              {/* 主题颜色 */}
              <Card className="glass-card p-4 sm:p-5 space-y-3.5">
                <LabelWithHelp
                  icon={<Palette className="w-4 h-4 text-primary" />}
                  label={t('themes.themeColor')}
                  description={t('themes.themeColorDesc')}
                  className="text-sm font-semibold text-foreground cursor-default"
                />
                <SelectTileRow className="grid grid-cols-3 gap-2.5">
                  {themeColors.map((theme) => (
                    <SelectTile
                      key={theme.id}
                      active={color === theme.id}
                      onClick={() => {
                        setColor(theme.id, true);
                        if (themePreset === 'shadcn') {
                          setThemePreset('default', true);
                        }
                      }}
                      icon={
                        <span
                          className={cn(
                            'relative flex items-center justify-center w-5 h-5 rounded-full shadow-xs transition-transform group-hover:scale-110',
                            color === theme.id
                              ? 'ring-2 ring-white/70 shadow-md scale-105'
                              : 'ring-1 ring-black/15 dark:ring-white/25',
                          )}
                          style={{ backgroundColor: theme.color }}
                        />
                      }
                      label={t(theme.name)}
                    />
                  ))}
                </SelectTileRow>
              </Card>
            </div>
          </div>
        )}
      />

      {/* ============================ 背景 Tab ============================ */}
      <KeptPane
        active={tab === 'background'}
        live
        preload
        render={() => (
          <div className={pageStackClass}>
            {/* 背景模糊 */}
            <Card className="glass-card p-4 sm:p-5 space-y-3 md:space-y-4">
              <ThemeSliderControl
                label={
                  <LabelWithHelp
                    label={t('themes.backgroundBlurValue')}
                    description={t('themes.backgroundBlurDesc')}
                    className="text-sm font-semibold text-foreground cursor-default"
                  />
                }
                value={backgroundBlur}
                unit="px"
                min={0}
                max={40}
                step={1}
                onLiveChange={(v) =>
                  document.documentElement.style.setProperty('--background-blur', `${v}px`)
                }
                onCommit={(v) => setBackgroundBlur(v, true)}
                presets={[
                  { v: 0, l: 'themes.clear' },
                  { v: 20, l: 'themes.moderate' },
                  { v: 40, l: 'themes.blurry' },
                ]}
              />

              {style === 'solid' && (
                <p className="text-xs text-muted-foreground border-l-2 border-primary/50 pl-2">
                  {t('themes.tip')}
                </p>
              )}
            </Card>

            {/* 背景壁纸墙 */}
            <Card className="glass-card p-4 sm:p-5 space-y-3.5">
              <LabelWithHelp
                icon={<Image className="w-5 h-5 text-primary" />}
                label={t('themes.bgSettings')}
                description={t('themes.bgSettingsDesc')}
                className="text-base font-semibold"
              />

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-3.5 p-1.5">
                {/* 首位：无背景 */}
                <BgThumb
                  active={backgroundImage === null}
                  onClick={() => handleSelectBackground(null)}
                  label={t('themes.noBg')}
                >
                  <div className="w-full h-full bg-muted/40 flex items-center justify-center text-muted-foreground">
                    <ImageOff className="w-6 h-6 opacity-60" />
                  </div>
                </BgThumb>

                {/* 第二位：自定义背景 */}
                {lastCustomBg ? (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (isCustomImage) {
                        setCustomDialogOpen(true);
                      } else {
                        handleSelectBackground(lastCustomBg);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (isCustomImage) setCustomDialogOpen(true);
                        else handleSelectBackground(lastCustomBg);
                      }
                    }}
                    className={cn(
                      'group relative aspect-video w-full rounded-lg overflow-hidden transition-all duration-150 hover:scale-[1.02] hover:z-10 focus-visible:outline-none cursor-pointer',
                      isCustomImage
                        ? 'z-10 ring-2 ring-primary ring-offset-2 ring-offset-background shadow-md'
                        : 'ring-1 ring-border/70 hover:ring-primary/40',
                    )}
                  >
                    {isVideoBackgroundUrl(lastCustomBg) ? (
                      <BgMedia url={lastCustomBg} playTrigger="hover" className="h-full w-full" />
                    ) : lastCustomBg.startsWith('data:') || lastCustomBg.startsWith('http') ? (
                      <img
                        src={lastCustomBg}
                        alt={t('themes.customBg')}
                        className="h-full w-full object-cover"
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <div className="h-full w-full" style={{ background: lastCustomBg }} />
                    )}
                    <span className="absolute top-1.5 right-1.5 max-w-[85%] truncate rounded-full bg-background/90 text-foreground border border-border/40 px-2 py-0.5 text-[10px] font-medium leading-tight shadow-xs pointer-events-none">
                      {t('themes.customBg')}
                    </span>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCustomDialogOpen(true);
                          }}
                          className="absolute bottom-1.5 right-1.5 p-1 rounded-full bg-background/90 hover:bg-background text-foreground border border-border/40 shadow-xs transition-transform hover:scale-110"
                          aria-label={t('themes.customBg')}
                        >
                          <Settings className="w-3.5 h-3.5 text-muted-foreground hover:text-foreground" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>{t('themes.customBg')}</TooltipContent>
                    </Tooltip>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCustomDialogOpen(true)}
                    className={cn(
                      'group relative aspect-video w-full rounded-lg border-2 border-dashed border-border/70 hover:border-primary/60 hover:bg-primary/5 transition-all duration-150 flex flex-col items-center justify-center gap-1.5 text-muted-foreground hover:text-foreground focus-visible:outline-none',
                      isCustomImage &&
                        'z-10 ring-2 ring-primary ring-offset-2 ring-offset-background shadow-md',
                    )}
                  >
                    <Plus className="w-5 h-5 text-primary/70 group-hover:text-primary transition-colors" />
                    <span className="text-xs font-medium">{t('themes.customBg')}</span>
                  </button>
                )}

                {/* 其后：所有预设壁纸直出图片墙（视频预设用 thumb 静图 + Film 角标） */}
                {allBgPresets.map((bg) => (
                  <BgThumb
                    key={bg.id}
                    active={backgroundImage === bg.value}
                    onClick={() => handleSelectBackground(bg.value)}
                    label={t(bg.name)}
                  >
                    {bg.value.startsWith('linear-gradient') ? (
                      <div className="w-full h-full" style={{ background: bg.value }} />
                    ) : (
                      <img
                        src={bg.anim ?? thumbSrc(bg.thumb ?? bg.value)}
                        alt={t(bg.name)}
                        className="w-full h-full object-cover"
                        loading="lazy"
                        decoding="async"
                      />
                    )}
                    {isVideoBackgroundUrl(bg.value) && (
                      <Film className="absolute bottom-1.5 left-1.5 w-3.5 h-3.5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]" />
                    )}
                  </BgThumb>
                ))}
              </div>
            </Card>
          </div>
        )}
      />

      {/* ============================ 杂项 Tab ============================ */}
      <KeptPane
        active={tab === 'misc'}
        live
        preload
        render={() => (
          <div className={cn('glass-card-grid grid lg:grid-cols-2', pageGapClass)}>
            {/* ==================== 左列：材质与光影 ==================== */}
            <div className={pageStackClass}>
              <div className="flex items-center gap-2 px-1 text-sm font-semibold text-muted-foreground">
                <Paintbrush className="w-4 h-4 text-primary" />
                <span>{t('themes.groupMaterial')}</span>
              </div>

              {/* 卡片透明度 */}
              <Card className="glass-card p-4 sm:p-5 space-y-3 md:space-y-4">
                <ThemeSliderControl
                  label={
                    <LabelWithHelp
                      icon={<Droplet className="w-4 h-4 text-primary" />}
                      label={t('themes.cardOpacity')}
                      description={t('themes.cardOpacityDesc')}
                      className="text-sm font-semibold text-foreground cursor-default"
                    />
                  }
                  value={cardOpacity}
                  unit="%"
                  min={0}
                  max={100}
                  step={1}
                  onLiveChange={(v) =>
                    document.documentElement.style.setProperty('--card-opacity', String(v / 100))
                  }
                  onCommit={(v) => setCardOpacity(v, true)}
                  presets={[
                    { v: 0, l: 'themes.transparent' },
                    { v: 50, l: 'themes.standardOpacity' },
                    { v: 100, l: 'themes.opaque' },
                  ]}
                />
              </Card>

              {/* 毛玻璃 / 光感玻璃强度 */}
              {style !== 'solid' && (
                <Card className="glass-card p-4 sm:p-5 space-y-3 md:space-y-4">
                  <ThemeSliderControl
                    label={
                      <LabelWithHelp
                        icon={<Blend className="w-4 h-4 text-primary" />}
                        label={t('themes.glassIntensity')}
                        description={t('themes.glassIntensityDesc')}
                        className="text-sm font-semibold text-foreground cursor-default"
                      />
                    }
                    value={blurIntensity}
                    unit="px"
                    min={0}
                    max={24}
                    step={1}
                    onLiveChange={(v) =>
                      document.documentElement.style.setProperty('--blur-intensity', `${v}px`)
                    }
                    onCommit={(v) => setBlurIntensity(v, true)}
                    presets={[
                      { v: 0, l: 'themes.blurNone' },
                      { v: 6, l: 'themes.slight' },
                      { v: 12, l: 'themes.moderate' },
                      { v: 18, l: 'themes.blurry' },
                      { v: 24, l: 'themes.strong' },
                    ]}
                  />
                </Card>
              )}

              {/* 圆角强度 */}
              <Card className="glass-card p-4 sm:p-5 space-y-3 md:space-y-4">
                <ThemeSliderControl
                  label={
                    <LabelWithHelp
                      icon={<CornerDownRight className="w-4 h-4 text-primary" />}
                      label={t('themes.borderRadius')}
                      description={t('themes.borderRadiusDesc')}
                      className="text-sm font-semibold text-foreground cursor-default"
                    />
                  }
                  value={borderRadius}
                  unit="px"
                  min={0}
                  max={32}
                  step={1}
                  onLiveChange={(v) =>
                    document.documentElement.style.setProperty('--radius', `${v}px`)
                  }
                  onCommit={(v) => setBorderRadius(v, true)}
                  presets={[
                    { v: 0, l: 'themes.radiusNone' },
                    { v: 8, l: 'themes.radiusDefault' },
                    { v: 16, l: 'themes.standard' },
                    { v: 24, l: 'themes.radiusMedium' },
                    { v: 32, l: 'themes.radiusLarge' },
                  ]}
                />
              </Card>

              {/* 阴影强度 */}
              <Card className="glass-card p-4 sm:p-5 space-y-3 md:space-y-4">
                <ThemeSliderControl
                  label={
                    <LabelWithHelp
                      icon={<CloudFog className="w-4 h-4 text-primary" />}
                      label={t('themes.shadowIntensity')}
                      description={t('themes.shadowIntensityDesc')}
                      className="text-sm font-semibold text-foreground cursor-default"
                    />
                  }
                  value={shadowIntensity}
                  unit="%"
                  min={0}
                  max={200}
                  step={5}
                  onLiveChange={(v) =>
                    document.documentElement.style.setProperty('--shadow-strength', String(v / 100))
                  }
                  onCommit={(v) => setShadowIntensity(v, true)}
                  presets={[
                    { v: 0, l: 'themes.shadowNone' },
                    { v: 55, l: 'themes.scaleDefault' },
                    { v: 100, l: 'themes.standard' },
                    { v: 150, l: 'themes.shadowMedium' },
                    { v: 200, l: 'themes.shadowStrong' },
                  ]}
                />
              </Card>
            </div>

            {/* ==================== 右列：布局与缩放 ==================== */}
            <div className={pageStackClass}>
              <div className="flex items-center gap-2 px-1 text-sm font-semibold text-muted-foreground">
                <SlidersHorizontal className="w-4 h-4 text-primary" />
                <span>{t('themes.groupLayout')}</span>
              </div>

              {/* 侧边栏布局 */}
              <Card className="glass-card p-4 sm:p-5 space-y-3 md:space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 md:gap-4">
                  <LabelWithHelp
                    icon={<PanelLeft className="w-4 h-4 text-primary" />}
                    label={t('themes.sidebarLayout')}
                    description={t('themes.sidebarLayoutDesc')}
                    className="text-sm font-semibold text-foreground cursor-default"
                  />
                  <TabButtonGroup
                    options={[
                      {
                        value: 'floating',
                        label: t('themes.sidebarFloating'),
                        icon: <SquareStack className="w-4 h-4" />,
                      },
                      {
                        value: 'docked',
                        label: t('themes.sidebarDocked'),
                        icon: <PanelLeft className="w-4 h-4" />,
                      },
                      {
                        value: 'line',
                        label: t('themes.sidebarLine'),
                        icon: <SeparatorVertical className="w-4 h-4" />,
                      },
                    ]}
                    value={sidebarLayout}
                    onValueChange={(v) =>
                      setSidebarLayout(v as 'floating' | 'docked' | 'line', true)
                    }
                  />
                </div>
              </Card>

              {/* 默认折叠侧边栏 */}
              <Card className="glass-card p-4 sm:p-5 space-y-3 md:space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 md:gap-4">
                  <LabelWithHelp
                    icon={
                      sidebarDefaultCollapsed ? (
                        <PanelLeftClose className="w-4 h-4 text-primary" />
                      ) : (
                        <PanelLeftOpen className="w-4 h-4 text-primary" />
                      )
                    }
                    label={t('themes.sidebarDefaultCollapsed')}
                    description={t('themes.sidebarDefaultCollapsedDesc')}
                    className="text-sm font-semibold text-foreground cursor-default"
                  />
                  <TabButtonGroup
                    options={[
                      { value: 'expanded', label: t('themes.sidebarExpanded') },
                      { value: 'collapsed', label: t('themes.sidebarCollapsed') },
                    ]}
                    value={sidebarDefaultCollapsed ? 'collapsed' : 'expanded'}
                    onValueChange={(v) => setSidebarDefaultCollapsed(v === 'collapsed', true)}
                  />
                </div>
              </Card>

              {/* 界面缩放 */}
              <Card className="glass-card p-4 sm:p-5 space-y-3 md:space-y-4">
                <ThemeSliderControl
                  label={
                    <LabelWithHelp
                      icon={<Type className="w-4 h-4 text-primary" />}
                      label={t('themes.uiScale')}
                      description={t('themes.uiScaleDesc')}
                      className="text-sm font-semibold text-foreground cursor-default"
                    />
                  }
                  value={uiScale}
                  unit="%"
                  min={80}
                  max={120}
                  step={5}
                  onLiveChange={(v) => {
                    document.documentElement.style.fontSize = v === 100 ? '' : `${v}%`;
                  }}
                  onCommit={(v) => setUiScale(v, true)}
                  presets={[
                    { v: 80, l: 'themes.scaleCompact' },
                    { v: 100, l: 'themes.scaleDefault' },
                    { v: 120, l: 'themes.scaleComfortable' },
                  ]}
                />
              </Card>
            </div>
          </div>
        )}
      />

      {/* ============================ 预设 Tab ============================ */}
      <KeptPane
        active={tab === 'presets'}
        live
        preload
        render={() => (
          <Card className="glass-card">
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Bookmark className="w-5 h-5" />
                  {t('themes.presets')}
                </CardTitle>
                <CardDescription>{t('themes.presetsDesc')}</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {presetsLoading ? (
                <div
                  className={cn(
                    'glass-card-grid grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3',
                    pageGapClass,
                  )}
                >
                  {['skel-1', 'skel-2', 'skel-3'].map((id) => (
                    <Skeleton key={id} className="h-40 rounded-lg" />
                  ))}
                </div>
              ) : presetsError ? (
                <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
                  <AlertTriangle className="w-8 h-8 text-destructive" />
                  <p className="text-muted-foreground">{presetsError}</p>
                  <Button variant="outline" onClick={loadPresets}>
                    <RefreshCw className="w-4 h-4 mr-2" />
                    {t('themes.retry')}
                  </Button>
                </div>
              ) : presets.length === 0 && presetTotal === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
                  <FolderOpen className="w-10 h-10 text-muted-foreground opacity-50" />
                  <p className="text-muted-foreground">{t('themes.noPresets')}</p>
                  <p className="text-sm text-muted-foreground/80 max-w-sm">
                    {t('themes.noPresetsHint')}
                  </p>
                  <Button className="mt-2 gap-2" onClick={openSaveDialog}>
                    <Save className="w-4 h-4" />
                    {t('themes.saveAsPreset')}
                  </Button>
                </div>
              ) : (
                <div
                  className={cn(
                    'glass-card-grid grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3',
                    pageGapClass,
                  )}
                >
                  {presets.map((preset) => (
                    <div
                      key={preset.name}
                      className={cn(
                        'group flex flex-col overflow-hidden rounded-lg border transition-colors',
                        preset.is_active
                          ? 'border-primary/60 ring-1 ring-primary/30'
                          : 'border-border/60 hover:border-primary/40',
                      )}
                    >
                      {/* 背景预览 */}
                      <div className="relative h-28 w-full">
                        <PresetPreview config={preset.config} />
                        {/* 顶部右侧徽标 */}
                        <div className="absolute top-2 right-2 flex gap-1">
                          {preset.is_active && (
                            <Badge className="border-transparent bg-primary text-primary-foreground hover:bg-primary">
                              {t('themes.activeBadge')}
                            </Badge>
                          )}
                          {!preset.valid && (
                            <Tooltip openOnClick={false}>
                              <TooltipTrigger asChild>
                                <Badge variant="destructive">{t('themes.invalidBadge')}</Badge>
                              </TooltipTrigger>
                              <TooltipContent>{t('themes.invalidHint')}</TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                      </div>
                      {/* 底部：名称（+ 时间副标题） + 操作 同一行 */}
                      <div className="flex items-center justify-between gap-2 p-3">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full ring-1 ring-border"
                            style={{ background: colorHslOf(preset.config?.color) }}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium leading-tight">
                              {preset.name}
                            </p>
                            {preset.mtime ? (
                              <p className="truncate text-xs text-muted-foreground leading-tight">
                                {formatMtime(preset.mtime)}
                              </p>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8"
                            disabled={
                              preset.is_active || !preset.valid || applyingName === preset.name
                            }
                            onClick={() => handleApplyPreset(preset)}
                          >
                            {applyingName === preset.name ? (
                              <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-4 h-4 mr-1.5" />
                            )}
                            {preset.is_active ? t('themes.applied') : t('themes.apply')}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2 text-destructive hover:text-destructive"
                            onClick={() => setDeleteTarget(preset)}
                            aria-label={t('themes.delete')}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* 分页控件 */}
              {presetTotalPages > 1 && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-4">
                  <span className="text-xs text-muted-foreground mr-1">
                    {t('themes.pagination.label', { total: presetTotal })}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={presetPage <= 1 || presetsLoading}
                    onClick={() => setPresetPage((p) => Math.max(1, p - 1))}
                  >
                    {t('themes.pagination.prev')}
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    {t('themes.pagination.page', {
                      current: presetPage,
                      total: presetTotalPages,
                    })}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={presetPage >= presetTotalPages || presetsLoading}
                    onClick={() => setPresetPage((p) => Math.min(presetTotalPages, p + 1))}
                  >
                    {t('themes.pagination.next')}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      />

      {/* ============================ 自定义背景弹窗 ============================ */}
      <Dialog open={customDialogOpen} onOpenChange={setCustomDialogOpen}>
        <DialogContent className="glass-card sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Upload className="w-5 h-5 text-primary" />
              {t('themes.customBg')}
            </DialogTitle>
            <DialogDescription>{t('themes.uploadCustomDesc')}</DialogDescription>
          </DialogHeader>

          <div className="space-y-3 md:space-y-4 py-2">
            {/* 上传本地图片 */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">{t('themes.uploadLocalImage')}</Label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => {
                  handleFileUpload(e);
                  setCustomDialogOpen(false);
                }}
                className="hidden"
              />
              <Button
                variant="outline"
                className="w-full h-10 border-dashed"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="w-4 h-4 mr-2" />
                {t('themes.uploadImage')}
              </Button>
            </div>

            <div className="relative flex items-center justify-center my-1">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-border/60" />
              </div>
              <span className="relative bg-card px-2 text-xs text-muted-foreground uppercase">
                {t('themes.or')}
              </span>
            </div>

            {/* 输入网络图片链接 */}
            <div className="space-y-2">
              <Label htmlFor="custom-bg-url" className="text-sm font-medium">
                {t('themes.imageUrlTitle')}
              </Label>
              <div className="flex gap-2">
                <Input
                  id="custom-bg-url"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleCustomUrl();
                      setCustomDialogOpen(false);
                    }
                  }}
                  placeholder={t('themes.imageLink')}
                  className="h-10 flex-1"
                />
                <Button
                  onClick={() => {
                    handleCustomUrl();
                    setCustomDialogOpen(false);
                  }}
                  className="h-10 shrink-0"
                >
                  <Link className="w-4 h-4 mr-1.5" />
                  {t('themes.apply')}
                </Button>
              </div>
            </div>

            {/* 若当前为自定义背景，展示当前图片与清除按钮 */}
            {isCustomImage && backgroundImage && (
              <div className="space-y-2 pt-2 border-t border-border/50">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">{t('themes.currentBg')}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                    onClick={() => {
                      clearBackground();
                      setCustomDialogOpen(false);
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-1" />
                    {t('themes.clearBg')}
                  </Button>
                </div>
                <div className="relative aspect-video w-full rounded-lg overflow-hidden border border-border/70">
                  {isVideoBackgroundUrl(backgroundImage) ? (
                    <BgMedia url={backgroundImage} className="h-full w-full" />
                  ) : backgroundImage.startsWith('data:') || backgroundImage.startsWith('http') ? (
                    <img
                      src={backgroundImage}
                      alt={t('themes.currentBg')}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full" style={{ background: backgroundImage }} />
                  )}
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ============================ 保存预设弹窗 ============================ */}
      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent className="glass-card">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Save className="w-5 h-5 text-primary" />
              {t('themes.saveAsPreset')}
            </DialogTitle>
            <DialogDescription>{t('themes.savePresetDesc')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 md:space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="preset-name">{t('themes.presetName')}</Label>
              <Input
                id="preset-name"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && trimmedName && !saving) handleSavePreset();
                }}
                placeholder={t('themes.presetNamePlaceholder')}
                autoFocus
              />
              {nameExists ? (
                <p className="text-xs text-amber-500 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {t('themes.presetExists')}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">{t('themes.presetNameHint')}</p>
              )}
            </div>
            {/* 当前设置摘要 */}
            <div className="space-y-2">
              <Label className="text-muted-foreground">{t('themes.currentSettings')}</Label>
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary">
                  {mode === 'dark' ? t('themes.darkMode') : t('themes.lightMode')}
                </Badge>
                <Badge variant="secondary">
                  {style === 'liquid'
                    ? t('themes.liquidStyle')
                    : style === 'luminous'
                      ? t('themes.luminousStyle')
                      : style === 'glassmorphism'
                        ? t('themes.glassStyle')
                        : t('themes.solidStyle')}
                </Badge>
                {currentColorName && <Badge variant="secondary">{t(currentColorName)}</Badge>}
                <Badge variant="secondary">
                  {themePreset === 'shadcn' ? t('themes.shadcnStyle') : t('themes.defaultStyle')}
                </Badge>
                <Badge variant="secondary">
                  {sidebarLayout === 'floating'
                    ? t('themes.sidebarFloating')
                    : sidebarLayout === 'line'
                      ? t('themes.sidebarLine')
                      : t('themes.sidebarDocked')}
                </Badge>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSaveOpen(false)}>
              {t('themes.cancel')}
            </Button>
            <Button onClick={handleSavePreset} disabled={saving || !trimmedName}>
              {saving ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Save className="w-4 h-4 mr-2" />
              )}
              {nameExists ? t('themes.overwriteSave') : t('themes.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ============================ 删除确认弹窗 ============================ */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent className="glass-card">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('themes.deletePresetTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('themes.deletePresetConfirm', { name: deleteTarget?.name ?? '' })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('themes.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                confirmDeletePreset();
              }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4 mr-2" />
              )}
              {t('themes.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PinnedPage>
  );
}
