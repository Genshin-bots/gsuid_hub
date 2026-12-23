import {
  useState,
  useEffect,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTheme } from '@/contexts/ThemeContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/lib/utils';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ConfigGrid, TagsInput, pluginConfigItemToFieldDef } from '@/components/config';
import { convertPluginConfigValueForSave } from '@/lib/configSaveValue';
import type { ConfigFormData, ConfigValue } from '@/components/config';
import { CheckListField } from '@/components/config/CheckListField';
import { LabelWithHelp } from '@/components/ui/label-with-help';
import { Slider } from '@/components/ui/slider';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import {
  ArrowLeft,
  BookOpen,
  Loader2,
  Plus,
  Copy,
  Trash2,
  Sparkles,
  User,
  Check,
  Brain,
  Bot,
  RefreshCw,
  Search,
  Image as ImageIcon,
  Music,
  FileText,
  Upload,
  Eye,
  ImagePlus,
  Music2,
  Globe,
  Users,
  PowerOff,
  Settings,
  AlertCircle,
  MessageSquare,
  MessageCircle,
  MessageSquarePlus,
  MessageSquareText,
  MessagesSquare,
  Clock,
  Compass,
  Workflow,
  Wrench,
  X,
  Layers,
  ScrollText,
  Smile,
  Store,
  Lock,
  DatabaseBackup,
} from 'lucide-react';
import { PersonaAudioPlayer } from '@/components/persona/PersonaAudioPlayer';
import { PersonaMemePackTab } from '@/components/persona/PersonaMemePackTab';
import { PersonaJournalTab } from '@/components/persona/PersonaJournalTab';
import { PersonaActiveJobBanner } from '@/components/persona/PersonaActiveJobBanner';
import { PersonaDangerZone } from '@/components/persona/PersonaDangerZone';
import { usePersonaJobController } from '@/components/persona/usePersonaJobController';
// 支持的音频格式
const SUPPORTED_AUDIO_FORMATS = ['mp3', 'ogg', 'wav', 'm4a', 'flac'];
const SUPPORTED_AUDIO_MIME_TYPES = [
  'audio/mpeg', // mp3
  'audio/ogg', // ogg
  'audio/wav', // wav
  'audio/x-m4a', // m4a
  'audio/flac', // flac
  'audio/mp3', // mp3 (alternative)
  'audio/wave', // wav (alternative)
];
import {
  getApiErrorMessage,
  personaApi,
  promptGroupApi,
  capabilityAgentsApi,
  type AgentNodeItem,
  type PersonaListItem,
  type PersonaConfig,
  type ChannelScope,
  type AIMode,
  type AutonomyCareZone,
  type CuriosityFocus,
  type PluginConfigItem,
  type PersonaConfigUpdateRequest,
  type PersonaToolCatalog,
  type SpeechShapeSpec,
} from '@/lib/api';
import { FALLBACK_SPEECH_SHAPE, SPEECH_SOFT_MAX, SPEECH_SOFT_MIN } from '@/lib/speechShape';
import { toast } from 'sonner';
import { pageGapClass, pageStackClass, PinnedPage } from '@/components/layout/PinnedPage';
import { GlassAlert } from '@/components/ui/glass-alert';
import {
  TabButtonGroup,
  tabToolbarControlClass,
  tabToolbarGroupWrapClass,
} from '@/components/ui/TabButtonGroup';
import {
  activePromptGroupLines,
  DEFAULT_PROMPT_GROUP,
} from '@/components/persona/activePromptGroups';
import {
  PromptGroupPanel,
  type PromptGroupPanelHandle,
} from '@/components/persona/PromptGroupPanel';
import { CapabilityAgentsPanel } from '@/components/persona/CapabilityAgentsPanel';
import { useCapabilityAgents } from '@/components/persona/useCapabilityAgents';
import { enabledIdsToSpec, specToEnabledIds } from '@/lib/capabilityAgentAllowlist';
import { enabledPluginsToSpec, specToEnabledPlugins } from '@/lib/personaToolScope';
import {
  findChannelConflicts,
  hasChannelConflicts,
  isPersonaScopeEnabled,
  resolveChannelScopes,
  type ChannelConflicts,
  type PersonaChannel,
  type ResolvedChannelScopes,
} from '@/lib/personaScope';
import { PersonaToolScopeEditor } from '@/components/persona/PersonaToolScopeEditor';
// ============================================================================
// 类型定义
// ============================================================================
interface PersonaCardData extends PersonaListItem {
  enabled: boolean;
  groups: string[];
  users: string[];
  content: string;
  config?: PersonaConfig;
}
// AI 模式选项
const AI_MODE_OPTIONS: {
  value: AIMode;
  label: string;
  icon: React.ReactNode;
  description: string;
}[] = [
  {
    value: '提及应答',
    label: '提及应答',
    icon: <MessageSquare className="w-4 h-4" />,
    description: '被@时自动回复',
  },
  {
    value: '定时巡检',
    label: '定时巡检',
    icon: <Clock className="w-4 h-4" />,
    description: '定时检查处理任务',
  },
  {
    value: '命令补充',
    label: '命令补充',
    icon: <MessageCircle className="w-4 h-4" />,
    description: '命令返回后再补一句',
  },
  {
    value: '自主行动',
    label: '自主行动',
    icon: <Compass className="w-4 h-4" />,
    description: '空闲时自己看一眼，再决定要不要说',
  },
];
const CHANNEL_SCOPE_OPTIONS: {
  value: ChannelScope;
  labelKey: string;
  groupDescKey: string;
  privateDescKey: string;
  icon: React.ReactNode;
}[] = [
  {
    value: 'off',
    labelKey: 'personaConfig.channelScopeOff',
    groupDescKey: 'personaConfig.channelGroupOffDesc',
    privateDescKey: 'personaConfig.channelPrivateOffDesc',
    icon: <PowerOff className="w-4 h-4" />,
  },
  {
    value: 'specific',
    labelKey: 'personaConfig.channelScopeSpecific',
    groupDescKey: 'personaConfig.channelGroupSpecificDesc',
    privateDescKey: 'personaConfig.channelPrivateSpecificDesc',
    icon: <Users className="w-4 h-4" />,
  },
  {
    value: 'all',
    labelKey: 'personaConfig.channelScopeAll',
    groupDescKey: 'personaConfig.channelGroupAllDesc',
    privateDescKey: 'personaConfig.channelPrivateAllDesc',
    icon: <Globe className="w-4 h-4" />,
  },
];
const CONFIG_OPTION_BUTTON =
  'ui-field-trigger flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors text-left min-h-[3.5rem]';
/** 常驻直装工具名：每轮必然在场，白名单里默认勾上，其余工具才需要用户显式钉。 */
function collectAlwaysMountedTools(catalog: PersonaToolCatalog | null): string[] {
  if (!catalog) return [];
  const names = new Set<string>();
  for (const tools of Object.values(catalog.tools ?? {})) {
    for (const tool of tools) {
      if (tool.always_mounted) names.add(tool.name);
    }
  }
  return Array.from(names).sort();
}
const CARD_BADGE = 'h-5 px-1.5 text-[10px] font-sans font-medium';
function formatConflictDetail(
  conflicts: ChannelConflicts,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  const parts: string[] = [];
  if (conflicts.group.length > 0) {
    parts.push(t('personaConfig.channelGlobalGroupEntry', { name: conflicts.group.join('、') }));
  }
  if (conflicts.private.length > 0) {
    parts.push(
      t('personaConfig.channelGlobalPrivateEntry', { name: conflicts.private.join('、') }),
    );
  }
  return parts.join(' / ');
}
// ============================================================================
// 工具函数
// ============================================================================
// 截取 markdown 文本的预览内容
/**
 * 表情三键（总开关 / 频率 / 冷却）已在独立的「表情包」Tab 完整呈现与管理。
 * 人格设定 Tab 聚焦称呼与失败短句，排除这组字段以避免重复和类型脱节。
 */
const PERSONA_SETTINGS_EXCLUDED_KEYS = new Set([
  '_MemeDivider',
  'allow_meme_reply',
  'meme_frequency',
  'meme_send_cooldown_sec',
]);

function settingsToFormData(
  config: Record<string, PluginConfigItem>,
  excludeKeys: Set<string> = PERSONA_SETTINGS_EXCLUDED_KEYS,
): ConfigFormData {
  const out: ConfigFormData = {};
  for (const [key, item] of Object.entries(config)) {
    if (excludeKeys.has(key)) continue;
    out[key] = pluginConfigItemToFieldDef(key, item);
  }
  return out;
}

function settingsToPayload(
  config: Record<string, PluginConfigItem>,
  excludeKeys: Set<string> = PERSONA_SETTINGS_EXCLUDED_KEYS,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(config)) {
    if (excludeKeys.has(key)) continue;
    const result = convertPluginConfigValueForSave({
      type: item.type,
      rawType: item.type,
      value: item.value,
    });
    if (!result.skip) {
      payload[key] = result.value;
    }
  }
  return payload;
}
function getMarkdownPreview(content: string, maxLength: number = 100): string {
  if (!content) return '';
  const cleaned = content
    .replace(/^#+ .*/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .replace(/\[(.*?)\]\(.*?\)/g, '$1')
    .trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.substring(0, maxLength)}...`;
}
// 将文件转换为 base64
function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
// 获取范围标签样式
function getChannelBadgeStyle(scopes: ResolvedChannelScopes) {
  if (scopes.group_scope === 'all' && scopes.private_scope === 'all') {
    return 'bg-blue-500/15 text-blue-600 border border-blue-500/30';
  }
  if (scopes.group_scope === 'all' && scopes.private_scope === 'off') {
    return 'bg-sky-500/15 text-sky-600 border border-sky-500/30';
  }
  if (scopes.group_scope === 'off' && scopes.private_scope === 'all') {
    return 'bg-violet-500/15 text-violet-600 border border-violet-500/30';
  }
  if (scopes.group_scope === 'all' || scopes.private_scope === 'all') {
    return 'bg-indigo-500/15 text-indigo-600 border border-indigo-500/30';
  }
  if (scopes.group_scope === 'specific' || scopes.private_scope === 'specific') {
    return 'bg-green-500/15 text-green-600 border border-green-500/30';
  }
  return 'bg-gray-500/15 text-gray-500 border border-gray-500/30';
}
function speechShapeOf(config: PersonaConfig | undefined): SpeechShapeSpec {
  const shape = config?.speech_shape;
  if (!shape || shape.tiers.length === 0) return FALLBACK_SPEECH_SHAPE;
  return shape;
}

function boundInt(raw: string, min: number, max: number, fallback: number): number {
  if (!/^\d+$/.test(raw)) return fallback;
  const value = Number(raw);
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function getChannelBadgeLabel(
  scopes: ResolvedChannelScopes,
  groupCount: number,
  userCount: number,
  t: (key: string, params?: Record<string, string | number>) => string,
) {
  if (scopes.group_scope === 'off' && scopes.private_scope === 'off') {
    return t('personaConfig.scopeDisabled');
  }
  if (scopes.group_scope === 'all' && scopes.private_scope === 'all') {
    return t('personaConfig.scopeGlobal');
  }
  if (scopes.group_scope === 'all' && scopes.private_scope === 'off') {
    return t('personaConfig.scopeGlobalGroup');
  }
  if (scopes.group_scope === 'off' && scopes.private_scope === 'all') {
    return t('personaConfig.scopeGlobalPrivate');
  }
  const parts: string[] = [];
  if (scopes.group_scope === 'all') {
    parts.push(t('personaConfig.scopeGlobalGroup'));
  } else if (scopes.group_scope === 'specific') {
    parts.push(
      groupCount > 0
        ? t('personaConfig.scopeGroupCountShort', { count: groupCount })
        : `${t('personaConfig.channelGroup')}:${t('personaConfig.channelScopeSpecific')}`,
    );
  }
  if (scopes.private_scope === 'all') {
    parts.push(t('personaConfig.scopeGlobalPrivate'));
  } else if (scopes.private_scope === 'specific') {
    parts.push(
      userCount > 0
        ? t('personaConfig.scopeUserCountShort', { count: userCount })
        : `${t('personaConfig.channelPrivate')}:${t('personaConfig.channelScopeSpecific')}`,
    );
  }
  return parts.join(' · ');
}
// ============================================================================
// 组件定义
// ============================================================================
function clampProbability(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  const stepped = Math.round(value * 20) / 20;
  return Math.min(1, Math.max(0, stepped));
}

function formatProbability(value: number): string {
  return String(Math.round(value * 100) / 100);
}

const ASIDE_IMAGE_DEFAULT = 0.2;
const ASIDE_TEXT_DEFAULT = 0.35;
const ASIDE_MIXED_DEFAULT = 0.25;
const ACTIVE_HOURS_DEFAULT = ['08:00-23:30'];
const AUTONOMY_INTERVAL_DEFAULT = 45;
const DRIVE_TRAIT_DEFAULT = 50;
const ARC_PERSISTENCE_DEFAULT = 2;
const TIMEZONE_OPTIONS = [
  'Asia/Shanghai',
  'Asia/Hong_Kong',
  'Asia/Taipei',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Asia/Singapore',
  'Asia/Bangkok',
  'Asia/Dubai',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Moscow',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'America/Sao_Paulo',
  'Australia/Sydney',
  'Pacific/Auckland',
  'UTC',
];

function timezoneChoices(current: string): string[] {
  if (TIMEZONE_OPTIONS.includes(current)) return TIMEZONE_OPTIONS;
  return [current, ...TIMEZONE_OPTIONS];
}

function boundedInt(raw: string, low: number, high: number, fallback: number): number {
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(high, Math.max(low, value));
}

function knownAIModes(modes: readonly string[] | undefined): AIMode[] {
  if (!modes) return [];
  const known = new Set<string>(AI_MODE_OPTIONS.map((mode) => mode.value));
  const out: AIMode[] = [];
  for (const mode of modes) {
    let item = mode;
    if (mode === '余韵点评' || mode === '命令接话') item = '命令补充';
    if (mode === '自由活动') item = '自主行动';
    if (!known.has(item)) continue;
    if (out.includes(item as AIMode)) continue;
    out.push(item as AIMode);
  }
  return out;
}

function asideBadge(config: PersonaConfig | undefined, toolsMark: string): string {
  const image = Math.round((config?.aside_image_probability ?? ASIDE_IMAGE_DEFAULT) * 100);
  const text = Math.round((config?.aside_text_probability ?? ASIDE_TEXT_DEFAULT) * 100);
  const mixed = Math.round((config?.aside_mixed_probability ?? ASIDE_MIXED_DEFAULT) * 100);
  const probs = `${image}·${text}·${mixed}`;
  return toolsMark ? `${probs}·${toolsMark}` : probs;
}

function SpeechSliderField({
  id,
  icon,
  label,
  description,
  raw,
  min,
  max,
  fallback,
  disabled,
  onChange,
}: {
  id: string;
  icon?: ReactNode;
  label: string;
  description: string;
  raw: string;
  min: number;
  max: number;
  fallback: number;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const value = boundInt(raw, min, max, fallback);
  return (
    <div className={cn('space-y-3', disabled && 'opacity-50')}>
      <LabelWithHelp
        htmlFor={id}
        icon={icon}
        label={label}
        description={description}
        className="text-sm font-medium"
      />
      <div className="flex items-center gap-3">
        <Slider
          aria-label={label}
          disabled={disabled}
          className="min-w-0 flex-1"
          min={min}
          max={max}
          step={1}
          value={[value]}
          onValueChange={(next) => {
            const picked = next[0];
            if (picked !== undefined) onChange(String(picked));
          }}
        />
        <Input
          id={id}
          inputMode="numeric"
          aria-label={label}
          disabled={disabled}
          min={min}
          max={max}
          value={raw}
          onChange={(event) => onChange(event.target.value.replace(/\D/g, ''))}
          onBlur={() => onChange(String(value))}
          className="h-10 w-16 shrink-0 px-2 text-center tabular-nums"
        />
      </div>
    </div>
  );
}

function ProbabilityField({
  id,
  label,
  value,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const [raw, setRaw] = useState(formatProbability(value));
  useEffect(() => {
    setRaw(formatProbability(value));
  }, [value]);
  return (
    <div className={cn('space-y-2', disabled && 'opacity-50')}>
      <Label htmlFor={id} className="text-sm font-medium">
        {label}
      </Label>
      <div className="flex items-center gap-3">
        <Slider
          aria-label={label}
          disabled={disabled}
          className="min-w-0 flex-1"
          min={0}
          max={1}
          step={0.05}
          value={[value]}
          onValueChange={(next) => {
            const picked = next[0];
            if (picked !== undefined) onChange(clampProbability(picked, value));
          }}
        />
        <Input
          id={id}
          disabled={disabled}
          inputMode="decimal"
          aria-label={label}
          min={0}
          max={1}
          step={0.05}
          value={raw}
          onChange={(event) => setRaw(event.target.value)}
          onBlur={() => {
            const parsed = clampProbability(Number(raw), value);
            onChange(parsed);
            setRaw(formatProbability(parsed));
          }}
          className="h-10 w-16 shrink-0 px-2 text-center tabular-nums"
        />
      </div>
    </div>
  );
}

function SpeechFields({
  shape,
  chatStyleText,
  speechSoftText,
  onChatStyleText,
  onSpeechSoftText,
}: {
  shape: SpeechShapeSpec;
  chatStyleText: string;
  speechSoftText: string;
  onChatStyleText: (value: string) => void;
  onSpeechSoftText: (value: string) => void;
}) {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:gap-4">
      <SpeechSliderField
        id="persona-chat-style"
        label={t('personaConfig.chatStyle')}
        description={t('personaConfig.chatStyleHint')}
        raw={chatStyleText}
        min={shape.chat_style_min}
        max={shape.chat_style_max}
        fallback={50}
        onChange={onChatStyleText}
      />
      <SpeechSliderField
        id="persona-speech-soft"
        label={t('personaConfig.speechSoft')}
        description={t('personaConfig.speechSoftHint', { count: shape.soft_default })}
        raw={speechSoftText}
        min={SPEECH_SOFT_MIN}
        max={SPEECH_SOFT_MAX}
        fallback={shape.soft_default}
        onChange={onSpeechSoftText}
      />
    </div>
  );
}

/** 配置 Tab 的分区卡片：图标 + 节标题，内容区可用 locked 整块冻结。 */
function ConfigSection({
  icon,
  title,
  description,
  locked,
  children,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  locked?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="glass-card p-4 sm:p-5">
      <header className="mb-3 flex items-center gap-2.5 sm:mb-4">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary [&_svg]:h-4 [&_svg]:w-4">
          {icon}
        </span>
        {description ? (
          <LabelWithHelp
            label={title}
            description={description}
            className="text-sm font-semibold"
          />
        ) : (
          <h3 className="text-sm font-semibold leading-none">{title}</h3>
        )}
      </header>
      {/* git 市场人格的行为配置由仓库拥有：锁只加在内容区，卡片表面保持可读。
          inert 同时禁指针/键盘/读屏且没有 fieldset 的布局怪癖；
          React 18 不认布尔 inert，须传空串才落到 DOM */}
      <div
        {...(locked ? ({ inert: '' } as object) : {})}
        className={cn(
          'flex flex-col gap-5',
          locked && 'pointer-events-none select-none opacity-60',
        )}
      >
        {children}
      </div>
    </section>
  );
}

export default function PersonaConfigPage() {
  const { style } = useTheme();
  const promptPanelRef = useRef<PromptGroupPanelHandle>(null);
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const settingsRequestIdRef = useRef(0);
  const inlineEditorRef = useRef<HTMLDivElement>(null);
  const isGlass = style !== 'solid';
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const initialTab =
    rawTab === 'capability-agents' || rawTab === 'capabilityAgents'
      ? 'capabilityAgents'
      : rawTab === 'prompts'
        ? 'prompts'
        : 'personas';
  const [libraryView, setLibraryViewState] = useState<'prompts' | 'personas' | 'capabilityAgents'>(
    initialTab,
  );

  const setLibraryView = useCallback(
    (next: 'prompts' | 'personas' | 'capabilityAgents') => {
      // 切换顶栏主视图或重点「人格」时退出内联编辑回到列表
      settingsRequestIdRef.current += 1;
      setEditingPersona(null);
      setLibraryViewState(next);
      setSearchParams(
        next === 'capabilityAgents'
          ? { tab: 'capability-agents' }
          : next === 'prompts'
            ? { tab: 'prompts' }
            : {},
        { replace: true },
      );
    },
    [setSearchParams],
  );

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'capability-agents' || tabParam === 'capabilityAgents') {
      setLibraryViewState('capabilityAgents');
    } else if (tabParam === 'prompts') {
      setLibraryViewState('prompts');
    } else {
      setLibraryViewState('personas');
    }
  }, [searchParams]);

  const capability = useCapabilityAgents();
  // 状态
  const [personaList, setPersonaList] = useState<PersonaListItem[]>([]);
  const [personaDetails, setPersonaDetails] = useState<Record<string, PersonaCardData>>({});
  const [personaConfigs, setPersonaConfigs] = useState<Record<string, PersonaConfig>>({});
  const [heartbeatStatus, setHeartbeatStatus] = useState<
    Record<
      string,
      {
        enabled: boolean;
        job_registered: boolean;
        inspect_interval: number | null;
        job_id: string | null;
      }
    >
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [isCopying, setIsCopying] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  // AI 创建对话框状态
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [newPersonaName, setNewPersonaName] = useState('');
  const [newPersonaQuery, setNewPersonaQuery] = useState('');
  // 手动创建对话框状态
  const [createManuallyDialogOpen, setCreateManuallyDialogOpen] = useState(false);
  const [newPersonaContent, setNewPersonaContent] = useState('');
  // 内联编辑视图状态（editingPersona !== null 即处于编辑态）
  const [editingPersona, setEditingPersona] = useState<PersonaCardData | null>(null);
  const builtinPersona = editingPersona?.builtin === true || editingPersona?.name === '早柚';
  // git 市场导入的人格：内容/资源/行为配置由仓库拥有，仅双通道范围与目标列表可改
  const managedPersona = editingPersona?.managed === true;
  const [promptGroupNames, setPromptGroupNames] = useState<string[]>(['默认']);
  const [editingPromptGroup, setEditingPromptGroup] = useState('默认');
  const [speechShape, setSpeechShape] = useState<SpeechShapeSpec>(FALLBACK_SPEECH_SHAPE);
  const [chatStyleText, setChatStyleText] = useState('50');
  const [speechSoftText, setSpeechSoftText] = useState('60');
  const [editContent, setEditContent] = useState('');
  const [editingGroups, setEditingGroups] = useState<string[]>([]);
  const [editingUsers, setEditingUsers] = useState<string[]>([]);
  const [editingAIModes, setEditingAIModes] = useState<AIMode[]>([]);
  const [editingGroupScope, setEditingGroupScope] = useState<ChannelScope>('off');
  const [editingPrivateScope, setEditingPrivateScope] = useState<ChannelScope>('off');
  const [editingInspectInterval, setEditingInspectInterval] = useState<number>(10);
  const [editingKeywords, setEditingKeywords] = useState<string[]>([]);
  const [asideImage, setAsideImage] = useState(ASIDE_IMAGE_DEFAULT);
  const [asideText, setAsideText] = useState(ASIDE_TEXT_DEFAULT);
  const [asideMixed, setAsideMixed] = useState(ASIDE_MIXED_DEFAULT);
  const [asideAllowTools, setAsideAllowTools] = useState(false);
  const [activeHours, setActiveHours] = useState<string[]>(ACTIVE_HOURS_DEFAULT);
  const [timezone, setTimezone] = useState('Asia/Shanghai');
  const [autonomyInterval, setAutonomyInterval] = useState(AUTONOMY_INTERVAL_DEFAULT);
  const [careMinZone, setCareMinZone] = useState<AutonomyCareZone>('familiar');
  const [driveInitiativeText, setDriveInitiativeText] = useState(String(DRIVE_TRAIT_DEFAULT));
  const [driveEnduranceText, setDriveEnduranceText] = useState(String(DRIVE_TRAIT_DEFAULT));
  const [curiosityFocus, setCuriosityFocus] = useState<CuriosityFocus>('balanced');
  const [arcPersistence, setArcPersistence] = useState(ARC_PERSISTENCE_DEFAULT);
  const [allowMemeReply, setAllowMemeReply] = useState(true);
  const [memeFrequency, setMemeFrequency] = useState(50);
  const [memeSendCooldownSec, setMemeSendCooldownSec] = useState(0);
  // 字段都由 AI 行动模式带出。关掉时不隐藏、只冻结，避免这一行塌掉。
  const showInspectInterval = editingAIModes.includes('定时巡检');
  const showTriggerKeywords = editingAIModes.includes('提及应答');
  const showAside = editingAIModes.includes('命令补充');
  const showAutonomy = editingAIModes.includes('自主行动');
  const showActiveHours = showInspectInterval || showAutonomy;
  // 驱动参数同时喂巡检与自主行动的稳态，任一主动模式开启才可改。
  const showDriveTraits = showInspectInterval || showAutonomy;
  const [editingToolNames, setEditingToolNames] = useState<string[]>([]);
  const [editingEnabledPlugins, setEditingEnabledPlugins] = useState<string[]>([]);
  const [toolCatalog, setToolCatalog] = useState<PersonaToolCatalog | null>(null);
  const [delegableAgents, setDelegableAgents] = useState<AgentNodeItem[]>([]);
  const [editingEnabledAgents, setEditingEnabledAgents] = useState<string[]>([]);
  const [editingSettings, setEditingSettings] = useState<Record<string, PluginConfigItem>>({});
  const displaySettings = useMemo(() => {
    const result: Record<string, PluginConfigItem> = {};
    for (const [k, v] of Object.entries(editingSettings)) {
      if (!PERSONA_SETTINGS_EXCLUDED_KEYS.has(k)) {
        result[k] = v;
      }
    }
    return result;
  }, [editingSettings]);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('markdown');
  // 文件上传状态
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isUploadingAudio, setIsUploadingAudio] = useState(false);
  // 二次确认对话框状态
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [copyConfirmOpen, setCopyConfirmOpen] = useState(false);
  const [copyTarget, setCopyTarget] = useState<string | null>(null);
  const [saveConfirmOpen, setSaveConfirmOpen] = useState(false);
  const [scopeChangeConfirmOpen, setScopeChangeConfirmOpen] = useState(false);
  const [pendingScopeChange, setPendingScopeChange] = useState<{
    personaName: string;
    patch: Partial<ResolvedChannelScopes>;
    conflicts: ChannelConflicts;
  } | null>(null);
  // 图片预览对话框
  const [imagePreviewOpen, setImagePreviewOpen] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState('');
  const [previewImageTitle, setPreviewImageTitle] = useState('');
  // 统一文件上传引用和状态
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadTargetPersona, setUploadTargetPersona] = useState<string | null>(null);
  const [uploadType, setUploadType] = useState<'avatar' | 'image' | 'audio'>('avatar');
  // 资源刷新时间戳 - 用于强制刷新图片缓存
  const [resourceTimestamp, setResourceTimestamp] = useState<number>(Date.now());
  // 可委派能力代理：列表项（node_id 为主键，display_name 兜底）
  const capabilityAgentItems = useMemo(
    () =>
      delegableAgents.map((a) => ({
        value: a.node_id,
        label: a.display_name || a.node_id,
        description: a.when_to_use || a.node_id,
      })),
    [delegableAgents],
  );
  // 获取所有人格卡片数据
  const personaCards = useMemo(() => {
    return personaList.map((item) => {
      const config = personaConfigs[item.name];
      return {
        ...item,
        enabled: isPersonaScopeEnabled(config),
        groups: config?.target_groups || [],
        users: config?.target_users || [],
        content: personaDetails[item.name]?.content || '',
        config: config,
      };
    });
  }, [personaList, personaDetails, personaConfigs]);
  const activePromptLines = useMemo(
    () =>
      activePromptGroupLines(
        personaCards.map((persona) => ({
          name: persona.name,
          enabled: persona.enabled,
          promptGroup: persona.config?.prompt_group,
        })),
      ),
    [personaCards],
  );
  const activeByGroup = useMemo(() => {
    const grouped: Record<string, string[]> = {};
    for (const line of activePromptLines) grouped[line.group] = line.names;
    return grouped;
  }, [activePromptLines]);
  // 加载人格列表与配置
  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);
      const [listData, allConfigs, hbStatus, agentList, catalog] = await Promise.all([
        personaApi.getPersonaList(),
        personaApi.getAllPersonaConfigs().catch(() => ({}) as Record<string, PersonaConfig>),
        personaApi.getHeartbeatStatus().catch(() => null),
        capabilityAgentsApi
          .getList(undefined, { delegable: true })
          .catch(() => ({ items: [], count: 0 })),
        personaApi.getToolCatalog().catch(() => null),
      ]);
      setDelegableAgents(agentList.items ?? []);
      setToolCatalog(catalog);
      setPersonaList(listData);
      setPersonaConfigs(allConfigs);
      try {
        const groups = await promptGroupApi.list();
        setPromptGroupNames(groups.map((group) => group.name));
      } catch {
        setPromptGroupNames(['默认']);
      }
      if (hbStatus?.items) {
        const map: typeof heartbeatStatus = {};
        for (const item of hbStatus.items) {
          map[item.persona_name] = {
            enabled: item.enabled,
            job_registered: item.job_registered,
            inspect_interval: item.inspect_interval,
            job_id: item.job_id,
          };
        }
        setHeartbeatStatus(map);
      }
      // 加载每个人格的详情
      const detailsMap: Record<string, PersonaCardData> = {};
      await Promise.all(
        listData.map(async (item) => {
          try {
            const detail = await personaApi.getPersona(item.name);
            const config = allConfigs[item.name];
            detailsMap[item.name] = {
              name: detail.name,
              content: detail.content,
              has_avatar: detail.metadata?.has_avatar ?? item.has_avatar,
              has_image: detail.metadata?.has_image ?? item.has_image,
              has_audio: detail.metadata?.has_audio ?? item.has_audio,
              enabled: isPersonaScopeEnabled(config),
              groups: config?.target_groups || [],
              users: config?.target_users || [],
              config: config,
            };
          } catch {
            detailsMap[item.name] = {
              name: item.name,
              has_avatar: item.has_avatar,
              has_image: item.has_image,
              has_audio: item.has_audio,
              enabled: false,
              groups: [],
              users: [],
              content: '',
              config: allConfigs[item.name],
            };
          }
        }),
      );
      setPersonaDetails(detailsMap);
    } catch (error) {
      console.error('Failed to load persona data:', error);
      toast.error(tRef.current('personaConfig.loadFailed'));
    } finally {
      setIsLoading(false);
    }
  }, []);
  useEffect(() => {
    void loadData();
  }, [loadData]);
  // 进入内联编辑视图时自动滚回顶部（桌面滚 .page-pinned-body，移动端滚 window）
  const editingPersonaName = editingPersona?.name ?? null;
  const personaJobs = usePersonaJobController(editingPersonaName);
  useEffect(() => {
    if (!editingPersonaName) return;
    const body = inlineEditorRef.current?.closest('.page-pinned-body');
    if (body) {
      body.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [editingPersonaName]);
  // 创建新人格
  const handleCreatePersona = async () => {
    if (!newPersonaName.trim()) {
      toast.error(t('common.error'));
      return;
    }
    if (!newPersonaQuery.trim()) {
      toast.error(t('common.error'));
      return;
    }
    try {
      setIsCreating(true);
      await personaApi.createPersona({
        name: newPersonaName.trim(),
        query: newPersonaQuery.trim(),
      });
      toast.success(t('personaConfig.createSuccess'));
      setCreateDialogOpen(false);
      setNewPersonaName('');
      setNewPersonaQuery('');
      await loadData();
    } catch (error) {
      console.error('Failed to create persona:', error);
      const errorMsg = error instanceof Error ? error.message : '';
      toast.error(errorMsg || t('personaConfig.createFailed'));
    } finally {
      setIsCreating(false);
    }
  };
  // 手动创建新人格
  const handleAddPersona = async () => {
    if (!newPersonaName.trim()) {
      toast.error(t('common.error'));
      return;
    }
    if (!newPersonaContent.trim()) {
      toast.error(t('common.error'));
      return;
    }
    try {
      setIsCreating(true);
      await personaApi.addPersona({
        name: newPersonaName.trim(),
        content: newPersonaContent.trim(),
      });
      toast.success(t('personaConfig.createSuccess'));
      setCreateManuallyDialogOpen(false);
      setNewPersonaName('');
      setNewPersonaContent('');
      await loadData();
    } catch (error) {
      console.error('Failed to add persona:', error);
      const errorMsg = error instanceof Error ? error.message : '';
      toast.error(errorMsg || t('personaConfig.createFailed'));
    } finally {
      setIsCreating(false);
    }
  };
  // 处理单通道范围变更（群聊 / 私聊独立互斥）
  const handleChannelScopeChange = async (
    personaName: string,
    channel: PersonaChannel,
    newValue: ChannelScope,
  ) => {
    const current = resolveChannelScopes(personaConfigs[personaName]);
    const currentValue = channel === 'group' ? current.group_scope : current.private_scope;
    if (currentValue === newValue) return;
    const patch: Partial<ResolvedChannelScopes> =
      channel === 'group' ? { group_scope: newValue } : { private_scope: newValue };
    const conflicts = findChannelConflicts(personaConfigs, personaName, patch);
    if (hasChannelConflicts(conflicts)) {
      setPendingScopeChange({ personaName, patch, conflicts });
      setScopeChangeConfirmOpen(true);
      return;
    }
    await applyChannelScopeChange(personaName, patch);
  };
  // 应用通道范围变更
  const applyChannelScopeChange = async (
    personaName: string,
    patch: Partial<ResolvedChannelScopes>,
  ) => {
    try {
      setIsSavingConfig(true);
      // 只发改动的键：后端按 key 逐项应用；git 市场人格走白名单
      await personaApi.updatePersonaConfig(personaName, patch);
      toast.success(t('personaConfig.configUpdated'));
      await loadData();
    } catch (error) {
      console.error('Failed to update persona scope:', error);
      toast.error(getApiErrorMessage(error, t('personaConfig.configUpdateFailed')));
    } finally {
      setIsSavingConfig(false);
      setPendingScopeChange(null);
    }
  };
  // 确认切换通道全局范围（后端原子关闭对方冲突通道，保留对方另一通道）
  const handleConfirmScopeChange = async () => {
    if (!pendingScopeChange) return;

    try {
      setIsSavingConfig(true);
      await personaApi.updatePersonaConfig(pendingScopeChange.personaName, {
        ...pendingScopeChange.patch,
        takeover_conflicts: true,
      });
      toast.success(t('personaConfig.configUpdated'));
      await loadData();
    } catch (error) {
      console.error('Failed to update persona scope:', error);
      toast.error(getApiErrorMessage(error, t('personaConfig.configUpdateFailed')));
    } finally {
      setIsSavingConfig(false);
      setPendingScopeChange(null);
      setScopeChangeConfirmOpen(false);
    }
  };
  // 处理 AI 模式变更
  const handleAIModesChange = async (personaName: string, newModes: AIMode[]) => {
    try {
      setIsSavingConfig(true);
      await personaApi.updatePersonaConfig(personaName, {
        ai_mode: newModes,
      });
      toast.success(t('personaConfig.configUpdated'));
      await loadData();
    } catch (error) {
      console.error('Failed to update persona AI modes:', error);
      toast.error(getApiErrorMessage(error, t('personaConfig.configUpdateFailed')));
    } finally {
      setIsSavingConfig(false);
    }
  };
  const closeInlineEditor = useCallback(() => {
    settingsRequestIdRef.current += 1;
    setEditingPersona(null);
    setEditContent('');
    setEditingGroups([]);
    setEditingUsers([]);
    setEditingAIModes([]);
    setEditingGroupScope('off');
    setEditingPrivateScope('off');
    setEditingSettings({});
    setSettingsLoaded(false);
    setSettingsLoading(false);
    setSettingsError(null);
  }, []);
  const loadPersonaSettings = useCallback(async (personaName: string) => {
    const reqId = ++settingsRequestIdRef.current;
    setSettingsLoading(true);
    setSettingsLoaded(false);
    setSettingsError(null);
    try {
      const data = await personaApi.getPersonaSettings(personaName);
      if (reqId !== settingsRequestIdRef.current) return;
      setEditingSettings(data ?? {});
      setSettingsLoaded(true);
    } catch (error) {
      if (reqId !== settingsRequestIdRef.current) return;
      console.error('Failed to load persona settings:', error);
      const errMsg = getApiErrorMessage(
        error,
        tRef.current('personaConfig.personaSettingsLoadFailed'),
      );
      setSettingsError(errMsg);
      toast.error(errMsg);
      setEditingSettings({});
      setSettingsLoaded(false);
    } finally {
      if (reqId === settingsRequestIdRef.current) {
        setSettingsLoading(false);
      }
    }
  }, []);
  const handleSettingsChange = useCallback((key: string, value: ConfigValue) => {
    setEditingSettings((prev) => {
      const current = prev[key];
      if (!current) return prev;
      return { ...prev, [key]: { ...current, value } };
    });
  }, []);
  // 打开编辑对话框（点击卡片）
  const handleCardClick = (persona: PersonaCardData) => {
    const resolvedScopes = resolveChannelScopes(persona.config);
    setEditingPersona(persona);
    setEditContent(persona.content);
    setEditingGroups([...persona.groups]);
    setEditingUsers([...persona.users]);
    setEditingAIModes(knownAIModes(persona.config?.ai_mode));
    setEditingGroupScope(resolvedScopes.group_scope);
    setEditingPrivateScope(resolvedScopes.private_scope);
    setEditingPromptGroup(persona.config?.prompt_group || '默认');
    const shape = speechShapeOf(persona.config);
    setSpeechShape(shape);
    setChatStyleText(String(persona.config?.chat_style ?? 50));
    setSpeechSoftText(
      String(
        boundInt(
          String(persona.config?.speech_len_soft ?? shape.soft_default),
          SPEECH_SOFT_MIN,
          SPEECH_SOFT_MAX,
          shape.soft_default,
        ),
      ),
    );
    setEditingInspectInterval(persona.config?.inspect_interval || 10);
    setEditingKeywords(persona.config?.keywords || []);
    setAsideImage(
      clampProbability(
        persona.config?.aside_image_probability ?? ASIDE_IMAGE_DEFAULT,
        ASIDE_IMAGE_DEFAULT,
      ),
    );
    setAsideText(
      clampProbability(
        persona.config?.aside_text_probability ?? ASIDE_TEXT_DEFAULT,
        ASIDE_TEXT_DEFAULT,
      ),
    );
    setAsideMixed(
      clampProbability(
        persona.config?.aside_mixed_probability ?? ASIDE_MIXED_DEFAULT,
        ASIDE_MIXED_DEFAULT,
      ),
    );
    setAsideAllowTools(persona.config?.aside_allow_tools === true);
    setActiveHours(
      persona.config?.active_hours && persona.config.active_hours.length > 0
        ? persona.config.active_hours
        : ACTIVE_HOURS_DEFAULT,
    );
    setTimezone(persona.config?.timezone || 'Asia/Shanghai');
    setAutonomyInterval(persona.config?.autonomy_interval_minutes ?? AUTONOMY_INTERVAL_DEFAULT);
    setCareMinZone(persona.config?.autonomy_care_min_zone === 'close' ? 'close' : 'familiar');
    setDriveInitiativeText(String(persona.config?.social_initiative ?? DRIVE_TRAIT_DEFAULT));
    setDriveEnduranceText(String(persona.config?.energy_endurance ?? DRIVE_TRAIT_DEFAULT));
    setCuriosityFocus(persona.config?.curiosity_focus ?? 'balanced');
    setArcPersistence(persona.config?.arc_persistence ?? ARC_PERSISTENCE_DEFAULT);
    setAllowMemeReply(persona.config?.allow_meme_reply !== false);
    setMemeFrequency(
      typeof persona.config?.meme_frequency === 'number' ? persona.config.meme_frequency : 50,
    );
    setMemeSendCooldownSec(
      typeof persona.config?.meme_send_cooldown_sec === 'number'
        ? persona.config.meme_send_cooldown_sec
        : 0,
    );
    // 常驻直装工具默认就在白名单里：每轮必然在场，不必让用户手动勾一遍
    const configuredToolNames = persona.config?.tool_names ?? [];
    setEditingToolNames(
      configuredToolNames.length > 0 ? configuredToolNames : collectAlwaysMountedTools(toolCatalog),
    );
    setEditingEnabledPlugins(
      specToEnabledPlugins(
        persona.config?.enabled_tools,
        (toolCatalog?.plugins ?? []).map((p) => p.name),
      ),
    );
    setEditingEnabledAgents(
      specToEnabledIds(
        persona.config?.capability_agents,
        delegableAgents.map((a) => a.node_id),
      ),
    );
    setEditingSettings({});
    setSettingsLoaded(false);
    setSettingsError(null);
    setActiveTab('markdown');
    void loadPersonaSettings(persona.name);
  };
  // 点击头像上传 - 直接触发文件选择
  const handleAvatarClick = (e: React.MouseEvent, persona: PersonaCardData) => {
    e.stopPropagation();
    if (persona.managed === true) {
      toast.info(t('personaConfig.managedResourceReadonly'));
      return;
    }
    setUploadTargetPersona(persona.name);
    setUploadType('avatar');
    // 延迟触发点击，确保状态已更新
    setTimeout(() => {
      fileInputRef.current?.click();
    }, 0);
  };
  // 点击立绘上传 - 直接触发文件选择
  const handleImageClick = (e: React.MouseEvent, persona: PersonaCardData) => {
    e.stopPropagation();
    if (persona.managed === true) {
      toast.info(t('personaConfig.managedResourceReadonly'));
      return;
    }
    setUploadTargetPersona(persona.name);
    setUploadType('image');
    setTimeout(() => {
      fileInputRef.current?.click();
    }, 0);
  };
  // 点击音频上传 - 直接触发文件选择
  const handleAudioClick = (e: React.MouseEvent, persona: PersonaCardData) => {
    e.stopPropagation();
    if (persona.managed === true) {
      toast.info(t('personaConfig.managedResourceReadonly'));
      return;
    }
    setUploadTargetPersona(persona.name);
    setUploadType('audio');
    setTimeout(() => {
      fileInputRef.current?.click();
    }, 0);
  };
  // 统一处理文件上传
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !uploadTargetPersona) return;
    try {
      if (uploadType === 'avatar') {
        // 验证文件类型
        if (!file.type.startsWith('image/')) {
          toast.error(t('personaConfig.invalidImageType'));
          return;
        }
        // 验证文件大小 (5MB)
        if (file.size > 5 * 1024 * 1024) {
          toast.error(t('personaConfig.imageSizeLimit'));
          return;
        }
        setIsUploadingAvatar(true);
        const base64 = await fileToBase64(file);
        await personaApi.uploadAvatar(uploadTargetPersona, base64);
        toast.success(t('personaConfig.avatarUploadSuccess'));
      } else if (uploadType === 'image') {
        // 验证文件类型
        if (!file.type.startsWith('image/')) {
          toast.error(t('personaConfig.invalidImageType'));
          return;
        }
        // 验证文件大小 (5MB)
        if (file.size > 5 * 1024 * 1024) {
          toast.error(t('personaConfig.imageSizeLimit'));
          return;
        }
        setIsUploadingImage(true);
        const base64 = await fileToBase64(file);
        await personaApi.uploadImage(uploadTargetPersona, base64);
        toast.success(t('personaConfig.imageUploadSuccess'));
      } else if (uploadType === 'audio') {
        // 验证文件类型 - 支持多种音频格式
        const isValidAudioType = SUPPORTED_AUDIO_MIME_TYPES.some(
          (mimeType) =>
            file.type.toLowerCase().includes(mimeType.toLowerCase()) ||
            file.type.toLowerCase().startsWith('audio/'),
        );
        if (!isValidAudioType && !file.type.startsWith('audio/')) {
          toast.error(t('personaConfig.invalidAudioType'));
          return;
        }
        // 验证文件大小 (10MB)
        if (file.size > 10 * 1024 * 1024) {
          toast.error(t('personaConfig.audioSizeLimit'));
          return;
        }
        // 检测音频格式
        let audioFormat = 'mp3'; // 默认格式
        const fileName = file.name.toLowerCase();
        for (const format of SUPPORTED_AUDIO_FORMATS) {
          if (fileName.endsWith(`.${format}`)) {
            audioFormat = format;
            break;
          }
        }
        setIsUploadingAudio(true);
        const base64 = await fileToBase64(file);
        await personaApi.uploadAudio(uploadTargetPersona, base64, audioFormat);
        toast.success(t('personaConfig.audioUploadSuccess'));
      }
      // 更新资源时间戳，强制刷新图片缓存
      setResourceTimestamp(Date.now());
      // 更新 editingPersona 状态，使编辑对话框立即显示新上传的资源
      if (editingPersona && editingPersona.name === uploadTargetPersona) {
        setEditingPersona({
          ...editingPersona,
          has_avatar: uploadType === 'avatar' ? true : editingPersona.has_avatar,
          has_image: uploadType === 'image' ? true : editingPersona.has_image,
          has_audio: uploadType === 'audio' ? true : editingPersona.has_audio,
        });
      }
      await loadData();
    } catch (error) {
      console.error('Failed to upload file:', error);
      if (uploadType === 'avatar') {
        toast.error(t('personaConfig.avatarUploadFailed'));
      } else if (uploadType === 'image') {
        toast.error(t('personaConfig.imageUploadFailed'));
      } else {
        toast.error(t('personaConfig.audioUploadFailed'));
      }
    } finally {
      setIsUploadingAvatar(false);
      setIsUploadingImage(false);
      setIsUploadingAudio(false);
      // 清空 input 值，允许重复选择同一文件
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };
  // 保存编辑
  // 提交体与脏检测共用同一份 payload：改这里即同时改保存与「未保存」判断的口径
  const configPayload = useMemo<PersonaConfigUpdateRequest>(() => {
    // git 市场人格由仓库拥有行为配置，后端只放行通道范围与目标列表，其余键一并提交会被拒
    if (managedPersona) {
      return {
        group_scope: editingGroupScope,
        private_scope: editingPrivateScope,
        target_groups: editingGroups,
        target_users: editingUsers,
      };
    }
    return {
      ai_mode: knownAIModes(editingAIModes),
      group_scope: editingGroupScope,
      private_scope: editingPrivateScope,
      target_groups: editingGroups,
      target_users: editingUsers,
      inspect_interval: editingInspectInterval,
      keywords: editingKeywords,
      aside_image_probability: asideImage,
      aside_text_probability: asideText,
      aside_mixed_probability: asideMixed,
      aside_allow_tools: asideAllowTools,
      active_hours: activeHours,
      timezone: timezone.trim(),
      autonomy_interval_minutes: boundedInt(
        String(autonomyInterval),
        15,
        720,
        AUTONOMY_INTERVAL_DEFAULT,
      ),
      autonomy_care_min_zone: careMinZone,
      social_initiative: boundInt(driveInitiativeText, 0, 100, DRIVE_TRAIT_DEFAULT),
      energy_endurance: boundInt(driveEnduranceText, 0, 100, DRIVE_TRAIT_DEFAULT),
      curiosity_focus: curiosityFocus,
      arc_persistence: arcPersistence,
      allow_meme_reply: allowMemeReply,
      meme_frequency: memeFrequency,
      meme_send_cooldown_sec: memeSendCooldownSec,
      ...(toolCatalog && toolCatalog.plugins.length > 0
        ? {
            enabled_tools: enabledPluginsToSpec(
              editingEnabledPlugins,
              toolCatalog.plugins.map((p) => p.name),
            ),
          }
        : {}),
      tool_names: editingToolNames,
      prompt_group: editingPromptGroup,
      chat_style: boundInt(
        chatStyleText,
        speechShape.chat_style_min,
        speechShape.chat_style_max,
        50,
      ),
      speech_len_soft: boundInt(
        speechSoftText,
        SPEECH_SOFT_MIN,
        SPEECH_SOFT_MAX,
        speechShape.soft_default,
      ),
      ...(delegableAgents.length > 0
        ? {
            capability_agents: enabledIdsToSpec(
              editingEnabledAgents,
              delegableAgents.map((a) => a.node_id),
            ),
          }
        : {}),
    };
  }, [
    managedPersona,
    editingGroupScope,
    editingPrivateScope,
    editingGroups,
    editingUsers,
    editingAIModes,
    editingInspectInterval,
    editingKeywords,
    asideImage,
    asideText,
    asideMixed,
    asideAllowTools,
    activeHours,
    timezone,
    autonomyInterval,
    careMinZone,
    driveInitiativeText,
    driveEnduranceText,
    curiosityFocus,
    arcPersistence,
    allowMemeReply,
    memeFrequency,
    memeSendCooldownSec,
    toolCatalog,
    editingEnabledPlugins,
    editingToolNames,
    editingPromptGroup,
    chatStyleText,
    speechSoftText,
    speechShape,
    delegableAgents,
    editingEnabledAgents,
  ]);
  const editSignature = editingPersona
    ? JSON.stringify({ config: configPayload, content: editContent })
    : null;
  const settingsSignature = settingsLoaded
    ? JSON.stringify(settingsToPayload(editingSettings))
    : null;
  const [dirtyBaseline, setDirtyBaseline] = useState<{
    edit: string | null;
    settings: string | null;
  }>({ edit: null, settings: null });
  const editSignatureRef = useRef<string | null>(null);
  const settingsSignatureRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    editSignatureRef.current = editSignature;
    settingsSignatureRef.current = settingsSignature;
  });
  // 工具目录 / 能力代理晚到时重取基线，避免惰性加载把签名差异误报成脏
  useEffect(() => {
    setDirtyBaseline((prev) =>
      prev.edit === editSignatureRef.current ? prev : { ...prev, edit: editSignatureRef.current },
    );
  }, [editingPersonaName, toolCatalog, delegableAgents]);
  useEffect(() => {
    setDirtyBaseline((prev) =>
      prev.settings === settingsSignatureRef.current
        ? prev
        : { ...prev, settings: settingsSignatureRef.current },
    );
  }, [editingPersonaName, settingsLoaded]);
  const isDirty =
    editingPersona !== null &&
    ((dirtyBaseline.edit !== null && editSignature !== dirtyBaseline.edit) ||
      (dirtyBaseline.settings !== null && settingsSignature !== dirtyBaseline.settings));
  const handleSaveEdit = async () => {
    if (!editingPersona) return;
    try {
      setIsSaving(true);
      const saveConflicts = findChannelConflicts(personaConfigs, editingPersona.name, {
        group_scope: editingGroupScope,
        private_scope: editingPrivateScope,
      });
      const takeoverConflicts = hasChannelConflicts(saveConflicts);
      // 保存 AI 模式和启用范围配置（冲突抢占交由后端在其余字段全部校验通过后原子执行）。
      await personaApi.updatePersonaConfig(editingPersona.name, {
        ...configPayload,
        ...(takeoverConflicts ? { takeover_conflicts: true } : {}),
      });
      // 保存 Markdown 内容（仅在内容发生变化时）
      if (!builtinPersona && !managedPersona && editContent !== editingPersona.content) {
        await personaApi.updatePersonaContent(editingPersona.name, editContent);
      }
      if (settingsLoaded && !managedPersona) {
        await personaApi.updatePersonaSettings(
          editingPersona.name,
          settingsToPayload(editingSettings),
        );
      }
      toast.success(t('personaConfig.saveSuccess'));
      closeInlineEditor();
      await loadData();
    } catch (error) {
      console.error('Failed to save persona:', error);
      toast.error(getApiErrorMessage(error, t('personaConfig.saveFailed')));
    } finally {
      setIsSaving(false);
    }
  };
  // 打开删除确认
  const handleDeleteClick = (e: React.MouseEvent, personaName: string) => {
    e.stopPropagation();
    setDeleteTarget(personaName);
    setDeleteConfirmOpen(true);
  };
  const handleCopyClick = (e: React.MouseEvent, personaName: string) => {
    e.stopPropagation();
    setCopyTarget(personaName);
    setCopyConfirmOpen(true);
  };
  const handleConfirmCopy = async () => {
    if (!copyTarget) return;
    try {
      setIsCopying(copyTarget);
      const data = await personaApi.copyPersona(copyTarget);
      const newName = data?.name ?? '';
      toast.success(
        newName
          ? t('personaConfig.copySuccessNamed', { name: newName })
          : t('personaConfig.copySuccess'),
      );
      setCopyConfirmOpen(false);
      setCopyTarget(null);
      await loadData();
    } catch (error) {
      console.error('Failed to copy persona:', error);
      toast.error(getApiErrorMessage(error, t('personaConfig.copyFailed')));
    } finally {
      setIsCopying(null);
    }
  };
  // 处理卡片上的群聊标签变化（直接保存）
  const handleGroupsChange = async (personaName: string, groups: string[]) => {
    try {
      await personaApi.updatePersonaConfig(personaName, {
        target_groups: groups,
      });
      // 重新加载数据以更新显示
      await loadData();
    } catch (error) {
      console.error('Failed to save groups:', error);
      toast.error(getApiErrorMessage(error, t('common.saveFailed')));
    }
  };
  // 处理卡片上的私聊用户标签变化（直接保存）
  const handleUsersChange = async (personaName: string, users: string[]) => {
    try {
      await personaApi.updatePersonaConfig(personaName, {
        target_users: users,
      });
      await loadData();
    } catch (error) {
      console.error('Failed to save target users:', error);
      toast.error(getApiErrorMessage(error, t('common.saveFailed')));
    }
  };
  // 确认删除
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setIsDeleting(deleteTarget);
      await personaApi.deletePersona(deleteTarget);
      toast.success(t('personaConfig.deleteSuccess'));
      setDeleteConfirmOpen(false);
      setDeleteTarget(null);
      await loadData();
    } catch (error) {
      console.error('Failed to delete persona:', error);
      const errorMsg = error instanceof Error ? error.message : '';
      toast.error(
        errorMsg
          ? `${t('personaConfig.deleteFailed')}: ${errorMsg}`
          : t('personaConfig.deleteFailed'),
      );
    } finally {
      setIsDeleting(null);
    }
  };
  // 打开图片预览
  const openImagePreview = (url: string, title: string) => {
    setPreviewImageUrl(url);
    setPreviewImageTitle(title);
    setImagePreviewOpen(true);
  };
  // 渲染人格卡片 - 美观的卡片设计，带红色主题和毛玻璃效果
  const renderPersonaCard = (persona: PersonaCardData) => {
    const preview = getMarkdownPreview(persona.content);
    const avatarUrl = personaApi.getAvatarUrl(persona.name, resourceTimestamp);
    const imageUrl = personaApi.getImageUrl(persona.name, resourceTimestamp);
    const hasImage = persona.has_image;
    const channelScopes = resolveChannelScopes(persona.config);
    const aiModes = knownAIModes(persona.config?.ai_mode);
    const inspectInterval = persona.config?.inspect_interval;
    const hb = heartbeatStatus[persona.name];
    return (
      <Card
        key={persona.name}
        onClick={() => handleCardClick(persona)}
        className={cn(
          'relative min-w-0 cursor-pointer transition-colors duration-300 group',
          'glass-card border border-primary/20 hover:border-primary/40',
        )}
      >
        {/* 立绘贴边铺满。宿主不能 overflow-hidden（会把玻璃阴影切成直角），
            圆角裁切放在这一层。 */}
        {hasImage && (
          <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-[inherit]">
            <img
              src={imageUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className={cn(
                'w-full h-full object-cover transition-opacity',
                isGlass ? 'opacity-30 group-hover:opacity-40' : 'opacity-15 group-hover:opacity-20',
              )}
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = 'none';
              }}
            />
            <div className="persona-card-image-fade absolute inset-0" />
          </div>
        )}
        <CardContent className="relative z-10 flex h-full flex-col gap-3 p-4 sm:p-6">
          {/* === 区域1: 头像和基本信息 === */}
          <div className="flex items-center gap-3">
            {/* 头像 - 带红色主题边框 */}
            <Tooltip openOnClick={false}>
              <TooltipTrigger asChild>
                <div
                  onClick={(e) => handleAvatarClick(e, persona)}
                  className={cn(
                    'w-14 h-14 rounded-xl flex items-center justify-center overflow-hidden shrink-0',
                    'cursor-pointer transition-all',
                    'ring-2 ring-primary/30 hover:ring-primary/60',
                    persona.has_avatar ? 'bg-transparent' : 'bg-primary/10',
                  )}
                >
                  {persona.has_avatar ? (
                    <img
                      src={avatarUrl}
                      alt={persona.name}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <Upload className="w-5 h-5 text-primary/60" />
                  )}
                </div>
              </TooltipTrigger>
              <TooltipContent>{t('personaConfig.uploadAvatar')}</TooltipContent>
            </Tooltip>
            {/* 名称和状态 */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-base truncate">{persona.name}</h3>
                <div className="flex items-center shrink-0 gap-0.5">
                  {persona.managed === true && (
                    <Tooltip openOnClick={false}>
                      <TooltipTrigger asChild>
                        <Badge
                          variant="outline"
                          className="theme-chip theme-chip-tint mr-1 text-xs font-normal text-sky-500 border-sky-500"
                        >
                          <Lock className="mr-1 h-3 w-3" />
                          {t('personaConfig.managedBadge')}
                        </Badge>
                      </TooltipTrigger>
                      <TooltipContent>{t('personaConfig.managedHint')}</TooltipContent>
                    </Tooltip>
                  )}
                  <Tooltip openOnClick={false}>
                    <TooltipTrigger asChild>
                      <span className="inline-flex">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={(e) => handleCopyClick(e, persona.name)}
                          className="h-7 w-7 text-muted-foreground hover:text-primary hover:bg-primary/10"
                          disabled={isCopying === persona.name || isDeleting === persona.name}
                          aria-label={t('personaConfig.copyPersona')}
                        >
                          {isCopying === persona.name ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                        </Button>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>{t('personaConfig.copyPersona')}</TooltipContent>
                  </Tooltip>
                  {persona.builtin !== true &&
                    persona.managed !== true &&
                    persona.name !== '早柚' && (
                      <Tooltip openOnClick={false}>
                        <TooltipTrigger asChild>
                          <span className="inline-flex">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={(e) => handleDeleteClick(e, persona.name)}
                              className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                              disabled={isDeleting === persona.name || isCopying === persona.name}
                              aria-label={t('personaConfig.deleteConfirm')}
                            >
                              {isDeleting === persona.name ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Trash2 className="h-4 w-4" />
                              )}
                            </Button>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>{t('personaConfig.deleteConfirm')}</TooltipContent>
                      </Tooltip>
                    )}
                </div>
              </div>
              {/* 状态行：巡检状态合并为单枚圆点徽章，间隔交给「定时巡检」模式按钮展示 */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                {hb && (
                  <Tooltip openOnClick={false}>
                    <TooltipTrigger asChild>
                      <Badge variant="outline" className={cn(CARD_BADGE, 'gap-1')}>
                        <span
                          className={cn(
                            'h-1.5 w-1.5 shrink-0 rounded-full',
                            !hb.enabled
                              ? 'bg-muted-foreground/50'
                              : hb.job_registered
                                ? 'bg-emerald-500'
                                : 'bg-amber-500',
                          )}
                        />
                        {hb.enabled
                          ? hb.job_registered
                            ? t('personaConfig.heartbeatEnabled')
                            : `${t('personaConfig.heartbeatEnabled')} · ${t('personaConfig.jobMissing')}`
                          : t('personaConfig.heartbeatDisabled')}
                      </Badge>
                    </TooltipTrigger>
                    <TooltipContent>
                      {hb.job_registered
                        ? t('personaConfig.jobRegistered')
                        : t('personaConfig.jobMissing')}
                    </TooltipContent>
                  </Tooltip>
                )}
                <span className="text-xs text-muted-foreground truncate min-w-0">
                  {t('personaConfig.personaPromptGroupLine', {
                    name: persona.config?.prompt_group?.trim() || DEFAULT_PROMPT_GROUP,
                  })}
                </span>
              </div>
            </div>
          </div>
          {/* === 区域2: 内容预览 === */}
          <p className="text-xs text-muted-foreground line-clamp-2 break-words whitespace-pre-wrap min-h-[32px]">
            {preview || t('common.noData')}
          </p>
          {/* === 区域3: 资源状态（胶囊按钮） === */}
          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            {[
              {
                key: 'avatar',
                has: persona.has_avatar,
                icon: ImageIcon,
                label: t('personaConfig.avatar'),
                onClick: handleAvatarClick,
                activeColor: 'green',
              },
              {
                key: 'image',
                has: persona.has_image,
                icon: ImagePlus,
                label: t('personaConfig.image'),
                onClick: handleImageClick,
                activeColor: 'blue',
              },
              {
                key: 'audio',
                has: persona.has_audio,
                icon: Music2,
                label: t('personaConfig.audio'),
                onClick: handleAudioClick,
                activeColor: 'purple',
              },
            ].map(({ key, has, icon: Icon, label, onClick, activeColor }) => {
              // 悬浮时胶囊自身文案切成「添加/替换」：原生 title 悬浮提示慢且容易被忽略
              const hoverLabel = has
                ? t('personaConfig.replaceResource', { name: label })
                : t('personaConfig.addResource', { name: label });
              return (
                <button
                  key={key}
                  onClick={(e) => onClick(e, persona)}
                  className={cn(
                    // 命名 group/pill：卡片根元素自带无别名 group，无别名的 group-hover 会被卡片 hover 一并触发
                    'group/pill flex items-center gap-1.5 px-3 h-6 rounded-full text-[11px] font-medium transition-all',
                    has
                      ? activeColor === 'green'
                        ? 'bg-green-500/15 text-green-600 dark:text-green-400 border border-green-500/30 hover:bg-green-500/25'
                        : activeColor === 'blue'
                          ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30 hover:bg-blue-500/25'
                          : 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/30 hover:bg-purple-500/25'
                      : 'bg-muted/30 text-muted-foreground border border-border/30 hover:bg-muted/50',
                  )}
                  title={hoverLabel}
                >
                  {/* 图标槽两格叠放：缺失态默认 X，悬浮换成「+」与「添加」文案配套 */}
                  <span className="grid h-3 w-3 shrink-0 place-items-center">
                    <span
                      className={cn(
                        'col-start-1 row-start-1',
                        !has && 'group-hover/pill:invisible',
                      )}
                    >
                      {has ? <Icon className="w-3 h-3" /> : <X className="w-3 h-3" />}
                    </span>
                    {!has && (
                      <span className="col-start-1 row-start-1 invisible group-hover/pill:visible">
                        <Plus className="w-3 h-3" />
                      </span>
                    )}
                  </span>
                  {/* 文案槽两格叠放：默认资源名 → 悬浮「添加/替换」；同格堆叠保证胶囊宽度不跳动 */}
                  <span className="hidden sm:grid">
                    <span className="col-start-1 row-start-1 group-hover/pill:invisible">
                      {label}
                    </span>
                    <span className="col-start-1 row-start-1 invisible group-hover/pill:visible">
                      {hoverLabel}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {/* === 区域4: 启用范围与 AI 行动模式（同一设置块，统一分割线与节标题） === */}
          <div
            className="pt-3 border-t border-primary/10 flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            {/* 双通道启用范围（群聊 / 私聊独立 3 档分段控件） */}
            <div>
              <div className="flex items-center gap-1.5 mb-2">
                <Globe className="w-3.5 h-3.5 text-primary/60" />
                <Label className="text-[11px] font-medium text-muted-foreground leading-none">
                  {t('personaConfig.enableScope')}
                </Label>
              </div>
              <div className="flex flex-col gap-2">
                {(
                  [
                    {
                      channel: 'group' as const,
                      label: t('personaConfig.channelGroup'),
                      icon: <MessagesSquare className="h-3 w-3 shrink-0 text-primary/70" />,
                      value: channelScopes.group_scope,
                    },
                    {
                      channel: 'private' as const,
                      label: t('personaConfig.channelPrivate'),
                      icon: <MessageCircle className="h-3 w-3 shrink-0 text-primary/70" />,
                      value: channelScopes.private_scope,
                    },
                  ] as const
                ).map((row) => (
                  <div
                    key={row.channel}
                    className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-2"
                  >
                    <span className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground truncate">
                      {row.icon}
                      <span className="truncate">{row.label}</span>
                    </span>
                    <div className="grid grid-cols-3 gap-0.5 rounded-lg border border-border/40 bg-muted/20 p-0.5">
                      {CHANNEL_SCOPE_OPTIONS.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() =>
                            handleChannelScopeChange(persona.name, row.channel, option.value)
                          }
                          disabled={isSavingConfig}
                          className={cn(
                            'h-6 rounded-md text-[11px] flex items-center justify-center gap-1 min-w-0 transition-all',
                            row.value === option.value
                              ? 'bg-primary/15 text-primary shadow-sm'
                              : 'text-muted-foreground hover:bg-muted/40',
                          )}
                        >
                          <span className="flex h-3 w-3 shrink-0 items-center justify-center [&_svg]:h-3 [&_svg]:w-3">
                            {option.icon}
                          </span>
                          <span className="min-w-0 truncate">{t(option.labelKey)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            {/* AI 行动模式 */}
            <div>
              <div className="flex items-center gap-1.5 mb-2">
                <Settings className="w-3.5 h-3.5 text-primary/60" />
                <Label className="text-[11px] font-medium text-muted-foreground leading-none">
                  {t('personaConfig.aiModes')}
                </Label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {AI_MODE_OPTIONS.map((mode) => {
                  const isSelected = aiModes.includes(mode.value);
                  const modeButton = (
                    <button
                      key={persona.managed === true ? undefined : mode.value}
                      type="button"
                      disabled={persona.managed === true}
                      onClick={() => {
                        const newModes = isSelected
                          ? aiModes.filter((m) => m !== mode.value)
                          : [...aiModes, mode.value];
                        handleAIModesChange(persona.name, newModes as AIMode[]);
                      }}
                      className={cn(
                        'relative flex w-full items-center gap-1.5 px-2.5 h-8 rounded-lg text-[11px] font-sans font-medium text-left transition-all border',
                        'disabled:cursor-not-allowed disabled:opacity-60',
                        isSelected
                          ? 'bg-primary/15 text-primary border-primary/40 shadow-sm'
                          : 'bg-transparent text-muted-foreground border-border/30 hover:bg-muted/30 hover:border-border/50',
                      )}
                    >
                      <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0">
                        {mode.icon}
                      </span>
                      <span className="flex-1 min-w-0 truncate text-left">{mode.label}</span>
                      {mode.value === '定时巡检' && isSelected && inspectInterval && (
                        <span className="shrink-0 text-[11px] font-medium text-primary/70">
                          {inspectInterval}
                          {t('personaConfig.minutesUnit')}
                        </span>
                      )}
                      {mode.value === '命令补充' && isSelected && (
                        <Tooltip openOnClick={false}>
                          <TooltipTrigger asChild>
                            <span className="shrink-0 text-[11px] font-medium text-primary/70">
                              {asideBadge(
                                persona.config,
                                persona.config?.aside_allow_tools
                                  ? t('personaConfig.asideToolsShort')
                                  : '',
                              )}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>{t('personaConfig.asideBadgeHint')}</TooltipContent>
                        </Tooltip>
                      )}
                      {mode.value === '自主行动' && isSelected && (
                        <span className="shrink-0 text-[11px] font-medium text-primary/70">
                          {persona.config?.autonomy_interval_minutes ?? AUTONOMY_INTERVAL_DEFAULT}
                          {t('personaConfig.minutesUnit')}
                        </span>
                      )}
                      {mode.value === '提及应答' &&
                        isSelected &&
                        (persona.config?.keywords?.length ?? 0) > 0 && (
                          <span className="shrink-0 text-[11px] font-medium text-primary/70">
                            {persona.config?.keywords?.length}
                            {t('personaConfig.keywordsCountSuffix')}
                          </span>
                        )}
                    </button>
                  );
                  if (persona.managed === true) {
                    return (
                      <Tooltip key={mode.value} openOnClick={false}>
                        <TooltipTrigger asChild>
                          <span className="flex min-w-0">{modeButton}</span>
                        </TooltipTrigger>
                        <TooltipContent>{t('personaConfig.managedConfigHint')}</TooltipContent>
                      </Tooltip>
                    );
                  }
                  return modeButton;
                })}
              </div>
            </div>
          </div>
          {/* === 区域5: 关联群聊 / 私聊用户（按通道独立展示） === */}
          {channelScopes.group_scope === 'specific' && (
            <div className="pt-3 border-t border-primary/10" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center gap-1.5 mb-2">
                <Users className="w-3.5 h-3.5 text-primary/60" />
                <Label className="text-[11px] font-medium text-muted-foreground leading-none">
                  {t('personaConfig.enabledGroups')}
                </Label>
              </div>
              <TagsInput
                value={persona.groups}
                onChange={(groups) => handleGroupsChange(persona.name, groups)}
                placeholder={t('personaConfig.groupsPlaceholder')}
              />
            </div>
          )}
          {channelScopes.private_scope === 'specific' && (
            <div className="pt-3 border-t border-primary/10" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center gap-1.5 mb-2">
                <MessageCircle className="w-3.5 h-3.5 text-primary/60" />
                <Label className="text-[11px] font-medium text-muted-foreground leading-none">
                  {t('personaConfig.enabledUsers')}
                </Label>
              </div>
              <TagsInput
                value={persona.users}
                onChange={(users) => handleUsersChange(persona.name, users)}
                placeholder={t('personaConfig.usersPlaceholder')}
              />
            </div>
          )}
        </CardContent>
      </Card>
    );
  };
  return (
    <>
      {/* 隐藏的文件输入框 - 用于所有上传 */}
      <input
        type="file"
        ref={fileInputRef}
        className="hidden"
        onChange={handleFileUpload}
        accept={
          uploadType === 'audio'
            ? 'audio/mpeg,audio/mp3,audio/ogg,audio/wav,audio/x-m4a,audio/flac,audio/wave'
            : 'image/png,image/jpeg,image/jpg'
        }
      />
      <PinnedPage
        className="min-w-0"
        header={
          <div className="min-w-0 sm:overflow-x-auto">
            <h1 className="sm:whitespace-nowrap text-3xl font-bold flex items-center gap-3">
              <Brain className="w-8 h-8 shrink-0" />
              {t('personaConfig.title')}
            </h1>
            <p className="sm:whitespace-nowrap text-muted-foreground mt-1">
              {t('personaConfig.description')}
            </p>
          </div>
        }
        toolbar={
          <div className="flex w-full min-w-0 flex-col gap-3 md:gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <div className={tabToolbarGroupWrapClass}>
                <TabButtonGroup
                  value={libraryView}
                  onValueChange={(value) =>
                    setLibraryView(value as 'personas' | 'capabilityAgents' | 'prompts')
                  }
                  options={[
                    {
                      value: 'personas',
                      label: t('personaConfig.tabPersonas'),
                      icon: <User className="h-4 w-4" />,
                    },
                    {
                      value: 'capabilityAgents',
                      label: t('personaConfig.tabCapabilityAgents'),
                      icon: <Bot className="h-4 w-4" />,
                    },
                    {
                      value: 'prompts',
                      label: t('personaConfig.tabPrompts'),
                      icon: <ScrollText className="h-4 w-4" />,
                    },
                  ]}
                />
              </div>
              {/* 图四红框：切换到人格代理页签后在右侧自动出现的三个 button group（图三） */}
              {libraryView === 'capabilityAgents' && (
                <div className={cn(tabToolbarGroupWrapClass, 'shrink animate-in fade-in-50')}>
                  <TabButtonGroup
                    options={capability.sourceOptions}
                    value={capability.activeSource}
                    onValueChange={(value) => capability.setActiveSource(value as any)}
                  />
                </div>
              )}
            </div>
            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
              {libraryView === 'personas' && !editingPersona ? (
                <>
                  <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
                    <DialogTrigger asChild>
                      <Button
                        className={cn(
                          tabToolbarControlClass,
                          'flex-1 gap-2 whitespace-nowrap sm:flex-none',
                        )}
                      >
                        <Sparkles className="h-4 w-4" />
                        {t('personaConfig.createNew')}
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="sm:max-w-[500px]">
                      <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                          <Sparkles className="h-5 w-5 text-primary" />
                          {t('personaConfig.createNew')}
                        </DialogTitle>
                        <DialogDescription>{t('personaConfig.createNewDesc')}</DialogDescription>
                      </DialogHeader>
                      <div className="space-y-3 md:space-y-4 py-4">
                        <div className="space-y-2">
                          <Label htmlFor="persona-name">{t('personaConfig.personaName')}</Label>
                          <Input
                            id="persona-name"
                            placeholder={t('personaConfig.personaNamePlaceholder')}
                            value={newPersonaName}
                            onChange={(e) => setNewPersonaName(e.target.value)}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="persona-query">{t('personaConfig.personaQuery')}</Label>
                          <Textarea
                            id="persona-query"
                            placeholder={t('personaConfig.personaQueryPlaceholder')}
                            value={newPersonaQuery}
                            onChange={(e) => setNewPersonaQuery(e.target.value)}
                            rows={4}
                          />
                        </div>
                      </div>
                      <DialogFooter>
                        <Button
                          variant="outline"
                          onClick={() => setCreateDialogOpen(false)}
                          disabled={isCreating}
                        >
                          {t('common.cancel')}
                        </Button>
                        <Button
                          onClick={handleCreatePersona}
                          disabled={isCreating || !newPersonaName.trim() || !newPersonaQuery.trim()}
                          className="gap-2"
                        >
                          {isCreating ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              {t('personaConfig.creating')}
                            </>
                          ) : (
                            <>
                              <Sparkles className="h-4 w-4" />
                              {t('common.confirm')}
                            </>
                          )}
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                  {/* 手动创建按钮 */}
                  <Dialog
                    open={createManuallyDialogOpen}
                    onOpenChange={setCreateManuallyDialogOpen}
                  >
                    <DialogTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          tabToolbarControlClass,
                          'flex-1 gap-2 whitespace-nowrap sm:flex-none',
                        )}
                      >
                        <Plus className="h-4 w-4" />
                        {t('personaConfig.createNewManually')}
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="sm:max-w-[500px]">
                      <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                          <Plus className="h-5 w-5 text-primary" />
                          {t('personaConfig.createNewManually')}
                        </DialogTitle>
                        <DialogDescription>
                          {t('personaConfig.createNewManuallyDesc')}
                        </DialogDescription>
                      </DialogHeader>
                      <div className="space-y-3 md:space-y-4 py-4">
                        <div className="space-y-2">
                          <Label htmlFor="persona-name-manual">
                            {t('personaConfig.personaName')}
                          </Label>
                          <Input
                            id="persona-name-manual"
                            placeholder={t('personaConfig.personaNamePlaceholder')}
                            value={newPersonaName}
                            onChange={(e) => setNewPersonaName(e.target.value)}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="persona-content-manual">
                            {t('personaConfig.personaContent')}
                          </Label>
                          <Textarea
                            id="persona-content-manual"
                            placeholder={t('personaConfig.personaContentPlaceholder')}
                            value={newPersonaContent}
                            onChange={(e) => setNewPersonaContent(e.target.value)}
                            rows={8}
                          />
                        </div>
                      </div>
                      <DialogFooter>
                        <Button
                          variant="outline"
                          onClick={() => setCreateManuallyDialogOpen(false)}
                          disabled={isCreating}
                        >
                          {t('common.cancel')}
                        </Button>
                        <Button
                          onClick={handleAddPersona}
                          disabled={
                            isCreating || !newPersonaName.trim() || !newPersonaContent.trim()
                          }
                          className="gap-2"
                        >
                          {isCreating ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              {t('common.loading')}
                            </>
                          ) : (
                            <>
                              <Plus className="h-4 w-4" />
                              {t('common.confirm')}
                            </>
                          )}
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                  {/* 人格市场入口：git 整包导入 / 更新 / 卸载在独立页面完成 */}
                  <Button
                    variant="outline"
                    className={cn(
                      tabToolbarControlClass,
                      'flex-1 gap-2 whitespace-nowrap sm:flex-none',
                    )}
                    onClick={() => navigate('/persona-store')}
                  >
                    <Store className="h-4 w-4" />
                    {t('personaConfig.personaStore')}
                  </Button>
                </>
              ) : libraryView === 'personas' ? null : libraryView === 'prompts' ? (
                <Button
                  className={cn(
                    tabToolbarControlClass,
                    'flex-1 gap-2 whitespace-nowrap sm:flex-none',
                  )}
                  onClick={() => promptPanelRef.current?.openCreate()}
                >
                  <Plus className="h-4 w-4" />
                  {t('personaConfig.promptCreate')}
                </Button>
              ) : (
                /* 图 5：能力代理操控与搜索控件（搜索、刷新、新建节点），收成一行靠右对齐 */
                <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
                  <div className="relative min-w-0 flex-1 sm:w-[200px] sm:flex-none md:w-[260px]">
                    <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={capability.searchQuery}
                      onChange={(event) => capability.setSearchQuery(event.target.value)}
                      placeholder={t('aiCapabilityAgents.searchPlaceholder')}
                      className={cn(tabToolbarControlClass, 'pl-9 w-full')}
                    />
                  </div>
                  <Button
                    variant="outline"
                    onClick={capability.loadData}
                    disabled={capability.isLoading}
                    className={cn(tabToolbarControlClass, 'gap-2 shrink-0')}
                  >
                    {capability.isLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4" />
                    )}
                    <span className="hidden sm:inline">{t('common.refresh')}</span>
                  </Button>
                  <Button
                    onClick={() => capability.openDialog('create')}
                    className={cn(tabToolbarControlClass, 'gap-2 shrink-0')}
                  >
                    <Plus className="h-4 w-4" />
                    <span>{t('aiCapabilityAgents.newProfile')}</span>
                  </Button>
                </div>
              )}
            </div>
          </div>
        }
      >
        {libraryView === 'prompts' ? (
          <PromptGroupPanel
            ref={promptPanelRef}
            activeByGroup={activeByGroup}
            activeLines={activePromptLines}
            activeReady={!isLoading}
          />
        ) : libraryView === 'capabilityAgents' ? (
          <CapabilityAgentsPanel capability={capability} />
        ) : !editingPersona ? (
          <div>
            <div className="mb-3 space-y-3">
              <GlassAlert tone="warning">{t('personaConfig.builtinPersonaWarning')}</GlassAlert>
              {/* 双通道全局兜底提示 */}
              {(() => {
                const groupFallbacks = personaCards
                  .filter((p) => resolveChannelScopes(p.config).group_scope === 'all')
                  .map((p) => p.name);
                const privateFallbacks = personaCards
                  .filter((p) => resolveChannelScopes(p.config).private_scope === 'all')
                  .map((p) => p.name);
                const summaryParts: string[] = [];
                if (groupFallbacks.length > 0) {
                  summaryParts.push(
                    t('personaConfig.channelGlobalGroupEntry', { name: groupFallbacks.join('、') }),
                  );
                }
                if (privateFallbacks.length > 0) {
                  summaryParts.push(
                    t('personaConfig.channelGlobalPrivateEntry', {
                      name: privateFallbacks.join('、'),
                    }),
                  );
                }
                const anyFallback = summaryParts.length > 0;
                const anyEnabled = personaCards.some((p) => isPersonaScopeEnabled(p.config));
                const specificTargets = Array.from(
                  new Set(
                    personaCards.flatMap((p) => {
                      const sc = resolveChannelScopes(p.config);
                      return [
                        ...(sc.group_scope === 'specific'
                          ? p.groups.map((id) => `${t('personaConfig.channelGroup')}:${id}`)
                          : []),
                        ...(sc.private_scope === 'specific'
                          ? p.users.map((id) => `${t('personaConfig.channelPrivate')}:${id}`)
                          : []),
                      ];
                    }),
                  ),
                );
                return (
                  <>
                    {anyFallback && (
                      <GlassAlert tone="info" icon={Globe}>
                        {t('personaConfig.channelGlobalSummary', {
                          detail: summaryParts.join(' ｜ '),
                        })}
                      </GlassAlert>
                    )}
                    {!anyEnabled && personaCards.length > 0 && (
                      <GlassAlert tone="warning">
                        {t('personaConfig.noPersonaEnabledWarning')}
                      </GlassAlert>
                    )}
                    {!anyFallback && anyEnabled && (
                      <GlassAlert
                        tone="warning"
                        className="grid w-full max-w-full grid-cols-[auto_minmax(0,1fr)]"
                        contentClassName="whitespace-normal break-all"
                      >
                        {t('personaConfig.specificOnlyTargetsWarning', {
                          targets: specificTargets.join('、') || t('personaConfig.noTargets'),
                        })}
                      </GlassAlert>
                    )}
                  </>
                );
              })()}
            </div>
            {/* 人格列表 - 固定列数的响应式网格。不用 auto-fit：空轨道会被折叠成 0，
            只剩一张卡时它就被拉满整行；卡片内部为双行 3 档范围胶囊的窄卡设计。 */}
            {isLoading ? (
              <div className="flex items-center justify-center h-64">
                <Loader2 className="w-8 h-8 animate-spin" />
              </div>
            ) : personaCards.length === 0 ? (
              <>
                {/* 无人格警告 */}
                <GlassAlert tone="warning">{t('personaConfig.noPersonaAtAllWarning')}</GlassAlert>
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <User className="h-12 w-12 text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">{t('personaConfig.noPersonas')}</p>
                  <Button variant="link" onClick={() => setCreateDialogOpen(true)} className="mt-2">
                    {t('personaConfig.createNew')}
                  </Button>
                </div>
              </>
            ) : (
              <div
                className={cn(
                  'glass-card-grid grid min-w-0 grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3',
                  pageGapClass,
                )}
              >
                {personaCards.map(renderPersonaCard)}
              </div>
            )}
          </div>
        ) : (
          /* 内联人格编辑面板：顶栏/底栏与各 Tab 自带玻璃面，外层只排版；
             不加 overflow-hidden，避免切到子玻璃卡的光感/液态高光边 */
          <div ref={inlineEditorRef} className={cn('shadow-safe min-w-0', pageStackClass)}>
            <PersonaActiveJobBanner controller={personaJobs} />
            <Tabs
              value={activeTab}
              onValueChange={setActiveTab}
              className={cn('min-w-0', pageStackClass)}
            >
              {/* 顶栏合行：左（返回 + 人格信息）｜右（8 个子页签，宽屏同行省高度，窄屏自动折行横滑） */}
              <div className="glass-card flex flex-wrap items-center gap-x-3 gap-y-2.5 px-3 py-2.5 sm:px-4 sm:py-3">
                <div className="order-1 flex min-w-0 shrink-0 items-center gap-2 sm:gap-2.5">
                  <Tooltip openOnClick={false}>
                    <TooltipTrigger asChild>
                      <span className="inline-flex shrink-0">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={closeInlineEditor}
                          disabled={isSaving}
                          className="h-9 shrink-0 gap-1.5"
                          aria-label={t('personaConfig.backToList')}
                        >
                          <ArrowLeft className="h-4 w-4" />
                          <span className="hidden sm:inline">{t('personaConfig.backToList')}</span>
                        </Button>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>{t('personaConfig.backToList')}</TooltipContent>
                  </Tooltip>
                  <div className="flex min-w-0 items-center gap-2">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-primary/30 bg-primary/10">
                      {editingPersona.has_avatar ? (
                        <img
                          src={personaApi.getAvatarUrl(editingPersona.name, resourceTimestamp)}
                          alt={editingPersona.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Brain className="h-4 w-4 text-primary" />
                      )}
                    </div>
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <h2 className="max-w-[8rem] truncate text-base font-semibold sm:max-w-[14rem]">
                        {editingPersona.name}
                      </h2>
                      <Badge
                        className={cn(
                          CARD_BADGE,
                          'hidden sm:inline-flex',
                          getChannelBadgeStyle({
                            group_scope: editingGroupScope,
                            private_scope: editingPrivateScope,
                          }),
                        )}
                      >
                        {getChannelBadgeLabel(
                          {
                            group_scope: editingGroupScope,
                            private_scope: editingPrivateScope,
                          },
                          editingGroups.length,
                          editingUsers.length,
                          t,
                        )}
                      </Badge>
                      {managedPersona && (
                        <Badge variant="secondary" className={cn(CARD_BADGE, 'gap-1')}>
                          <Lock className="h-2.5 w-2.5" />
                          {t('personaConfig.managedBadge')}
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
                <div className="order-3 w-full min-w-0 xl:order-2 xl:flex xl:w-auto xl:flex-1 xl:justify-end">
                  <div className="w-full max-w-full min-w-0 md:w-auto">
                    <TabButtonGroup
                      collapseOnMobile
                      size="sm"
                      buttonClassName="px-2.5 xl:px-3"
                      value={activeTab}
                      onValueChange={setActiveTab}
                      options={[
                        {
                          value: 'markdown',
                          label: t('personaConfig.personaMarkdown'),
                          icon: <FileText className="h-4 w-4" />,
                        },
                        {
                          value: 'config',
                          label: t('personaConfig.config'),
                          icon: <Settings className="h-4 w-4" />,
                        },
                        {
                          value: 'settings',
                          label: t('personaConfig.personaSettings'),
                          icon: <Sparkles className="h-4 w-4" />,
                        },
                        {
                          value: 'media',
                          label: t('personaConfig.mediaAssets'),
                          icon: <ImageIcon className="h-4 w-4" />,
                        },
                        {
                          value: 'meme_packs',
                          label: t('personaConfig.memePacks'),
                          icon: <Smile className="h-4 w-4" />,
                        },
                        {
                          value: 'journal',
                          label: t('personaConfig.journal'),
                          icon: <BookOpen className="h-4 w-4" />,
                        },
                        {
                          value: 'memory_reset',
                          label: t('personaReset.tabTitle'),
                          icon: <DatabaseBackup className="h-4 w-4" />,
                        },
                      ]}
                    />
                  </div>
                </div>
              </div>
              <div className="min-w-0">
                <TabsContent value="meme_packs" className="mt-0 hidden data-[state=active]:block">
                  <PersonaMemePackTab
                    personaName={editingPersona.name}
                    allowReply={allowMemeReply}
                    onAllowReplyChange={setAllowMemeReply}
                    frequency={memeFrequency}
                    onFrequencyChange={setMemeFrequency}
                    cooldownSec={memeSendCooldownSec}
                    onCooldownSecChange={setMemeSendCooldownSec}
                    readOnly={managedPersona}
                  />
                </TabsContent>
                <TabsContent value="journal" className="mt-0 hidden data-[state=active]:block">
                  <PersonaJournalTab personaName={editingPersona.name} />
                </TabsContent>
                <TabsContent value="memory_reset" className="mt-0 hidden data-[state=active]:block">
                  <PersonaDangerZone personaName={editingPersona.name} controller={personaJobs} />
                </TabsContent>
                {/* 自述文档 Tab */}
                <TabsContent
                  value="markdown"
                  className="mt-0 hidden flex-col data-[state=active]:flex"
                >
                  <div className={pageStackClass}>
                    {builtinPersona && (
                      <GlassAlert tone="warning" className="shrink-0">
                        {t('personaConfig.builtinPersonaWarning')}
                      </GlassAlert>
                    )}
                    {managedPersona && (
                      <GlassAlert tone="info" className="shrink-0">
                        {t('personaConfig.managedPersonaWarning')}
                      </GlassAlert>
                    )}
                    <div className="relative">
                      {/* 零高 sticky 锚点：文本域内滚动或页面外滚动时都稳在右上角 */}
                      <div className="pointer-events-none sticky top-3 z-10 flex h-0 items-start justify-end pr-3.5">
                        <Badge
                          variant="secondary"
                          className="mt-2.5 h-6 select-none px-2 font-sans text-xs font-medium tabular-nums shadow-sm backdrop-blur-md"
                        >
                          {t('personaConfig.charCount', { count: [...editContent].length })}
                        </Badge>
                      </div>
                      <Textarea
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        readOnly={builtinPersona || managedPersona}
                        className="min-h-[360px] h-[54vh] sm:min-h-[460px] md:h-[calc(100vh-330px)] max-h-[800px] resize-y font-mono text-sm leading-relaxed"
                        placeholder={t('personaConfig.personaQueryPlaceholder')}
                      />
                    </div>
                  </div>
                </TabsContent>
                {/* 配置 Tab：按主题分区卡片，卡片间距走全局 --page-row-gap */}
                <TabsContent value="config" className="mt-0 hidden data-[state=active]:block">
                  <div className={pageStackClass}>
                    {managedPersona && (
                      <GlassAlert tone="info">{t('personaConfig.managedConfigHint')}</GlassAlert>
                    )}
                    {/* 说话风格 */}
                    <ConfigSection
                      icon={<MessageSquareText />}
                      title={t('personaConfig.configSectionVoice')}
                      locked={managedPersona}
                    >
                      <div className="space-y-2">
                        <Label className="text-sm font-medium">
                          {t('personaConfig.promptGroupLabel')}
                        </Label>
                        <Select value={editingPromptGroup} onValueChange={setEditingPromptGroup}>
                          <SelectTrigger className="h-10 w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(promptGroupNames.length > 0 ? promptGroupNames : ['默认']).map(
                              (name) => (
                                <SelectItem key={name} value={name}>
                                  {name}
                                </SelectItem>
                              ),
                            )}
                          </SelectContent>
                        </Select>
                      </div>
                      <SpeechFields
                        shape={speechShape}
                        chatStyleText={chatStyleText}
                        speechSoftText={speechSoftText}
                        onChatStyleText={setChatStyleText}
                        onSpeechSoftText={setSpeechSoftText}
                      />
                    </ConfigSection>
                    {/* 启用范围：左通道标签，右三档选项随宽度换行 */}
                    <ConfigSection icon={<Globe />} title={t('personaConfig.enableScope')}>
                      {(
                        [
                          {
                            channel: 'group' as const,
                            label: t('personaConfig.channelGroup'),
                            icon: <MessagesSquare className="h-3.5 w-3.5 text-primary/70" />,
                            value: editingGroupScope,
                            onSelect: setEditingGroupScope,
                          },
                          {
                            channel: 'private' as const,
                            label: t('personaConfig.channelPrivate'),
                            icon: <MessageCircle className="h-3.5 w-3.5 text-primary/70" />,
                            value: editingPrivateScope,
                            onSelect: setEditingPrivateScope,
                          },
                        ] as const
                      ).map((row) => (
                        <div
                          key={row.channel}
                          className="grid gap-2 sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:items-center"
                        >
                          <div className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                            {row.icon}
                            <span>{row.label}</span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 sm:gap-3 items-stretch">
                            {CHANNEL_SCOPE_OPTIONS.map((option) => (
                              <button
                                key={option.value}
                                type="button"
                                data-active={row.value === option.value || undefined}
                                onClick={() => row.onSelect(option.value)}
                                className={cn(
                                  CONFIG_OPTION_BUTTON,
                                  'h-full min-w-0 max-sm:min-h-11 max-sm:gap-1.5 max-sm:px-2',
                                )}
                              >
                                <div
                                  className={cn(
                                    'p-1.5 rounded-full shrink-0',
                                    row.value === option.value
                                      ? 'bg-primary/20 text-primary'
                                      : 'bg-muted text-muted-foreground',
                                  )}
                                >
                                  {option.icon}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="font-medium text-sm truncate">
                                    {t(option.labelKey)}
                                  </div>
                                  <div className="hidden sm:block text-xs text-muted-foreground mt-1 line-clamp-1">
                                    {t(
                                      row.channel === 'group'
                                        ? option.groupDescKey
                                        : option.privateDescKey,
                                    )}
                                  </div>
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                      {/* 通道全局冲突提示 */}
                      {editingPersona &&
                        (() => {
                          const editConflicts = findChannelConflicts(
                            personaConfigs,
                            editingPersona.name,
                            {
                              group_scope: editingGroupScope,
                              private_scope: editingPrivateScope,
                            },
                          );
                          if (!hasChannelConflicts(editConflicts)) return null;
                          return (
                            <GlassAlert tone="warning" icon={AlertCircle}>
                              {t('personaConfig.channelConflictHint', {
                                detail: formatConflictDetail(editConflicts, t),
                              })}
                            </GlassAlert>
                          );
                        })()}
                      {/* 关联群聊 - 群聊通道为 specific 时显示 */}
                      {editingGroupScope === 'specific' && (
                        <div className="space-y-2">
                          <Label className="text-sm font-medium">
                            {t('personaConfig.enabledGroups')}
                          </Label>
                          <TagsInput
                            value={editingGroups}
                            onChange={setEditingGroups}
                            placeholder={t('personaConfig.groupsPlaceholder')}
                          />
                        </div>
                      )}
                      {/* 关联私聊用户 - 私聊通道为 specific 时显示 */}
                      {editingPrivateScope === 'specific' && (
                        <div className="space-y-2">
                          <Label className="text-sm font-medium">
                            {t('personaConfig.enabledUsers')}
                          </Label>
                          <TagsInput
                            value={editingUsers}
                            onChange={setEditingUsers}
                            placeholder={t('personaConfig.usersPlaceholder')}
                          />
                        </div>
                      )}
                    </ConfigSection>
                    {/* AI 行动模式 */}
                    <ConfigSection
                      icon={<Workflow />}
                      title={t('personaConfig.aiModes')}
                      locked={managedPersona}
                    >
                      {/* 四个 AI 行动模式：窄屏两列，桌面四等分满行 */}
                      <div className="grid grid-cols-2 items-stretch gap-2 sm:gap-3 lg:grid-cols-4">
                        {AI_MODE_OPTIONS.map((mode) => (
                          <button
                            key={mode.value}
                            type="button"
                            data-active={editingAIModes.includes(mode.value) || undefined}
                            onClick={() => {
                              const isSelected = editingAIModes.includes(mode.value);
                              if (isSelected) {
                                setEditingAIModes(editingAIModes.filter((m) => m !== mode.value));
                              } else {
                                setEditingAIModes([...editingAIModes, mode.value]);
                              }
                            }}
                            className={cn(CONFIG_OPTION_BUTTON, 'max-sm:gap-2 max-sm:px-2.5')}
                          >
                            <div
                              className={cn(
                                'p-1.5 rounded-full shrink-0',
                                editingAIModes.includes(mode.value)
                                  ? 'bg-primary/20 text-primary'
                                  : 'bg-muted text-muted-foreground',
                              )}
                            >
                              {mode.icon}
                            </div>
                            <div className="flex-1 min-w-0">
                              {/* 标题与「(即将推出)」合成一行整体截断：窄格下允许省略，不折成两行 */}
                              <div className="font-medium text-sm truncate">{mode.label}</div>
                              <div className="text-xs text-muted-foreground mt-1 line-clamp-1">
                                {mode.description}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                      {/*
                      定时巡检间隔与触发关键词成组并排一行。
                      两个字段都由 AI 行动模式带出，但模式关掉时**不隐藏、只冻结置灰**：
                      隐藏会让这一行塌掉、布局跳来跳去，用户也看不到自己上次配的值，
                      重新勾上还得再找一遍。冻结态的标签同样变灰，控件走各自的 disabled 样式。
                      值一直随 payload 提交（inspect_interval / keywords），冻结不影响已存的数据。
                    */}
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:gap-4">
                        <div className="space-y-2">
                          {/* 冻结态用 opacity 而不是 text-muted-foreground：本主题里
                              --muted-foreground 与 --foreground 同色（240 5% 10%），改文字色等于没改 */}
                          <Label
                            className={cn(
                              'text-sm font-medium',
                              !showInspectInterval && 'opacity-50',
                            )}
                          >
                            {t('personaConfig.inspectInterval')}
                          </Label>
                          <Select
                            disabled={!showInspectInterval}
                            value={editingInspectInterval.toString()}
                            onValueChange={(value) =>
                              setEditingInspectInterval(parseInt(value, 10))
                            }
                          >
                            {/* 冻结态（虚线 + 灰底）由 index.css 的 [role="combobox"]:disabled 规则给：
                              那里对 combobox 的背景/边框是 !important，工具类压不动 */}
                            <SelectTrigger className="h-10 w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="5">
                                {t('personaConfig.inspectInterval5min')}
                              </SelectItem>
                              <SelectItem value="10">
                                {t('personaConfig.inspectInterval10min')}
                              </SelectItem>
                              <SelectItem value="15">
                                {t('personaConfig.inspectInterval15min')}
                              </SelectItem>
                              <SelectItem value="30">
                                {t('personaConfig.inspectInterval30min')}
                              </SelectItem>
                              <SelectItem value="60">
                                {t('personaConfig.inspectInterval60min')}
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <LabelWithHelp
                            label={t('personaConfig.triggerKeywords')}
                            description={t('personaConfig.keywordsHint')}
                            className={cn(
                              'text-sm font-medium',
                              !showTriggerKeywords && 'opacity-50',
                            )}
                          />
                          <TagsInput
                            disabled={!showTriggerKeywords}
                            value={editingKeywords}
                            onChange={setEditingKeywords}
                            placeholder={t('personaConfig.keywordsPlaceholder')}
                          />
                        </div>
                      </div>
                    </ConfigSection>
                    {/* 命令补充 */}
                    <ConfigSection
                      icon={<MessageSquarePlus />}
                      title={t('personaConfig.asideTitle')}
                      description={t('personaConfig.asideHint')}
                      locked={managedPersona}
                    >
                      <div className="grid gap-3 md:gap-4 sm:grid-cols-3">
                        <ProbabilityField
                          id="aside-image"
                          label={t('personaConfig.asideImage')}
                          value={asideImage}
                          disabled={!showAside}
                          onChange={setAsideImage}
                        />
                        <ProbabilityField
                          id="aside-text"
                          label={t('personaConfig.asideText')}
                          value={asideText}
                          disabled={!showAside}
                          onChange={setAsideText}
                        />
                        <ProbabilityField
                          id="aside-mixed"
                          label={t('personaConfig.asideMixed')}
                          value={asideMixed}
                          disabled={!showAside}
                          onChange={setAsideMixed}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-3 rounded-lg border border-border/40 px-3 py-2.5">
                        <LabelWithHelp
                          htmlFor="aside-allow-tools"
                          label={t('personaConfig.asideAllowTools')}
                          description={t('personaConfig.asideAllowToolsHint')}
                          className={cn('text-sm font-medium', !showAside && 'opacity-50')}
                        />
                        <Switch
                          id="aside-allow-tools"
                          checked={asideAllowTools}
                          disabled={!showAside}
                          onCheckedChange={setAsideAllowTools}
                          aria-label={t('personaConfig.asideAllowTools')}
                        />
                      </div>
                    </ConfigSection>
                    {/* 主动与作息 */}
                    <ConfigSection
                      icon={<Compass />}
                      title={t('personaConfig.configSectionProactive')}
                      locked={managedPersona}
                    >
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:gap-4">
                        <div className="space-y-2">
                          <LabelWithHelp
                            label={t('personaConfig.activeHours')}
                            description={t('personaConfig.activeHoursHint')}
                            className={cn('text-sm font-medium', !showActiveHours && 'opacity-50')}
                          />
                          <TagsInput
                            disabled={!showActiveHours}
                            value={activeHours}
                            onChange={setActiveHours}
                            placeholder={t('personaConfig.activeHoursPlaceholder')}
                          />
                        </div>
                        <div className="space-y-2">
                          <LabelWithHelp
                            label={t('personaConfig.timezone')}
                            description={t('personaConfig.timezoneHint')}
                            className={cn('text-sm font-medium', !showActiveHours && 'opacity-50')}
                          />
                          <Select
                            disabled={!showActiveHours}
                            value={timezone}
                            onValueChange={setTimezone}
                          >
                            <SelectTrigger className="h-10 w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {timezoneChoices(timezone).map((zone) => (
                                <SelectItem key={zone} value={zone}>
                                  {zone}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="space-y-3 border-t border-border/30 pt-5">
                        <LabelWithHelp
                          label={t('personaConfig.autonomyTitle')}
                          description={t('personaConfig.autonomyHint')}
                          className={cn('text-sm font-semibold', !showAutonomy && 'opacity-50')}
                        />
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 md:gap-4">
                          <div className={cn('space-y-2', !showAutonomy && 'opacity-50')}>
                            <Label htmlFor="autonomy-interval" className="text-sm font-medium">
                              {t('personaConfig.autonomyInterval')}
                            </Label>
                            <Input
                              id="autonomy-interval"
                              type="number"
                              min={15}
                              max={720}
                              disabled={!showAutonomy}
                              value={autonomyInterval}
                              onChange={(event) => {
                                const value = Number.parseInt(event.target.value, 10);
                                if (Number.isFinite(value)) setAutonomyInterval(value);
                              }}
                              onBlur={() =>
                                setAutonomyInterval((current) =>
                                  boundedInt(String(current), 15, 720, AUTONOMY_INTERVAL_DEFAULT),
                                )
                              }
                            />
                          </div>
                          <div className="space-y-2">
                            <Label
                              className={cn('text-sm font-medium', !showAutonomy && 'opacity-50')}
                            >
                              {t('personaConfig.autonomyCareZone')}
                            </Label>
                            <Select
                              disabled={!showAutonomy}
                              value={careMinZone}
                              onValueChange={(value) =>
                                setCareMinZone(value === 'close' ? 'close' : 'familiar')
                              }
                            >
                              <SelectTrigger className="h-10 w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="familiar">
                                  {t('personaConfig.autonomyCareFamiliar')}
                                </SelectItem>
                                <SelectItem value="close">
                                  {t('personaConfig.autonomyCareClose')}
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2">
                            <LabelWithHelp
                              label={t('personaConfig.curiosityFocus')}
                              description={t('personaConfig.curiosityFocusHint')}
                              className={cn('text-sm font-medium', !showAutonomy && 'opacity-50')}
                            />
                            <Select
                              disabled={!showAutonomy}
                              value={curiosityFocus}
                              onValueChange={(value) => setCuriosityFocus(value as CuriosityFocus)}
                            >
                              <SelectTrigger className="h-10 w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="balanced">
                                  {t('personaConfig.focusBalanced')}
                                </SelectItem>
                                <SelectItem value="people">
                                  {t('personaConfig.focusPeople')}
                                </SelectItem>
                                <SelectItem value="analytical">
                                  {t('personaConfig.focusAnalytical')}
                                </SelectItem>
                                <SelectItem value="whimsical">
                                  {t('personaConfig.focusWhimsical')}
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2">
                            <LabelWithHelp
                              label={t('personaConfig.arcPersistence')}
                              description={t('personaConfig.arcPersistenceHint')}
                              className={cn('text-sm font-medium', !showAutonomy && 'opacity-50')}
                            />
                            <Select
                              disabled={!showAutonomy}
                              value={String(arcPersistence)}
                              onValueChange={(value) => setArcPersistence(parseInt(value, 10))}
                            >
                              <SelectTrigger className="h-10 w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="1">1</SelectItem>
                                <SelectItem value="2">2</SelectItem>
                                <SelectItem value="3">3</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </div>
                      <div className="space-y-3 border-t border-border/30 pt-5">
                        <LabelWithHelp
                          label={t('personaConfig.driveTraits')}
                          description={t('personaConfig.driveTraitsHint')}
                          className={cn('text-sm font-semibold', !showDriveTraits && 'opacity-50')}
                        />
                        <div className="grid gap-3 md:gap-4 sm:grid-cols-2">
                          <SpeechSliderField
                            id="drive-initiative"
                            label={t('personaConfig.socialInitiative')}
                            description={t('personaConfig.socialInitiativeHint')}
                            raw={driveInitiativeText}
                            min={0}
                            max={100}
                            fallback={DRIVE_TRAIT_DEFAULT}
                            disabled={!showDriveTraits}
                            onChange={setDriveInitiativeText}
                          />
                          <SpeechSliderField
                            id="drive-endurance"
                            label={t('personaConfig.energyEndurance')}
                            description={t('personaConfig.energyEnduranceHint')}
                            raw={driveEnduranceText}
                            min={0}
                            max={100}
                            fallback={DRIVE_TRAIT_DEFAULT}
                            disabled={!showDriveTraits}
                            onChange={setDriveEnduranceText}
                          />
                        </div>
                      </div>
                    </ConfigSection>
                    {/* 工具装配：启用工具（按插件）/ 显式工具白名单 */}
                    <ConfigSection
                      icon={<Wrench />}
                      title={t('personaConfig.configSectionTools')}
                      locked={managedPersona}
                    >
                      <PersonaToolScopeEditor
                        catalog={toolCatalog}
                        enabledPlugins={editingEnabledPlugins}
                        onEnabledPluginsChange={setEditingEnabledPlugins}
                        toolNames={editingToolNames}
                        onToolNamesChange={setEditingToolNames}
                        t={t}
                      />
                      <CheckListField
                        label={t('personaConfig.capabilityAgents')}
                        icon={<Layers className="h-4 w-4" />}
                        value={editingEnabledAgents}
                        items={capabilityAgentItems}
                        onChange={setEditingEnabledAgents}
                        searchPlaceholder={t('personaConfig.capabilityAgentsSearchPlaceholder')}
                        emptyText={t('personaConfig.capabilityAgentsEmpty')}
                        help={t('personaConfig.capabilityAgentsHint')}
                        placeholder={t('personaConfig.capabilityAgentsPlaceholder', {
                          total: capabilityAgentItems.length,
                        })}
                        summary={t('personaConfig.listSummary', {
                          selected: editingEnabledAgents.length,
                          total: capabilityAgentItems.length,
                        })}
                        t={t}
                      />
                    </ConfigSection>
                  </div>
                </TabsContent>
                <TabsContent value="settings" className="mt-0 hidden data-[state=active]:block">
                  <div className="glass-card p-4 sm:p-6">
                    {settingsLoading ? (
                      <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {t('common.loading')}
                      </div>
                    ) : Object.keys(displaySettings).length === 0 ? (
                      <div className="flex flex-col items-start justify-between gap-3 rounded-lg border border-border/30 p-4 text-sm text-muted-foreground glass-card glass-alert sm:flex-row sm:items-center">
                        <span>{settingsError ?? t('personaConfig.personaSettingsLoadFailed')}</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="shrink-0 gap-1.5"
                          onClick={() => void loadPersonaSettings(editingPersona.name)}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          {t('common.refresh')}
                        </Button>
                      </div>
                    ) : (
                      <div
                        {...(managedPersona ? ({ inert: '' } as object) : {})}
                        className={cn(
                          managedPersona && 'pointer-events-none select-none opacity-60',
                        )}
                      >
                        <ConfigGrid
                          config={settingsToFormData(displaySettings)}
                          onChange={handleSettingsChange}
                          columns={3}
                        />
                      </div>
                    )}
                  </div>
                </TabsContent>
                {/* 媒体资源 Tab（头像 / 立绘 / 音频单行三列） */}
                <TabsContent value="media" className="mt-0 hidden data-[state=active]:block">
                  <div className={cn('grid grid-cols-1 lg:grid-cols-3', pageGapClass)}>
                    {/* 头像 */}
                    <div className="glass-card flex min-w-0 flex-col gap-3 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label className="flex items-center gap-2 text-sm font-medium">
                          <User className="h-4 w-4" />
                          {t('personaConfig.avatar')}
                        </Label>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          onClick={() => {
                            setUploadTargetPersona(editingPersona.name);
                            setUploadType('avatar');
                            setTimeout(() => fileInputRef.current?.click(), 0);
                          }}
                          disabled={isUploadingAvatar || managedPersona}
                        >
                          {isUploadingAvatar ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Upload className="h-4 w-4" />
                          )}
                          {editingPersona.has_avatar
                            ? t('personaConfig.updateAvatar')
                            : t('personaConfig.uploadAvatar')}
                        </Button>
                      </div>
                      <div className="flex h-[220px] items-center justify-center rounded-lg border border-border/30 bg-foreground/[0.03] p-4 sm:h-[260px]">
                        {editingPersona?.has_avatar ? (
                          <button
                            type="button"
                            onClick={() =>
                              openImagePreview(
                                personaApi.getAvatarUrl(editingPersona.name, resourceTimestamp),
                                t('personaConfig.avatar'),
                              )
                            }
                            className="group relative flex h-full max-w-full items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <img
                              src={personaApi.getAvatarUrl(editingPersona.name, resourceTimestamp)}
                              alt={editingPersona.name}
                              className="max-h-full max-w-full rounded-lg object-contain"
                            />
                            <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
                              <span className="inline-flex items-center gap-1.5 rounded-md bg-secondary px-3 py-1.5 text-xs font-medium text-secondary-foreground shadow-sm">
                                <Eye className="h-3.5 w-3.5" />
                                {t('common.view')}
                              </span>
                            </span>
                          </button>
                        ) : (
                          <div className="text-center">
                            <User className="mx-auto mb-3 h-12 w-12 text-muted-foreground/70" />
                            <p className="text-sm text-muted-foreground">
                              {t('personaConfig.noAvatar')}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 立绘 */}
                    <div className="glass-card flex min-w-0 flex-col gap-3 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label className="flex items-center gap-2 text-sm font-medium">
                          <ImageIcon className="h-4 w-4" />
                          {t('personaConfig.image')}
                        </Label>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          onClick={() => {
                            setUploadTargetPersona(editingPersona.name);
                            setUploadType('image');
                            setTimeout(() => fileInputRef.current?.click(), 0);
                          }}
                          disabled={isUploadingImage || managedPersona}
                        >
                          {isUploadingImage ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Upload className="h-4 w-4" />
                          )}
                          {editingPersona.has_image
                            ? t('personaConfig.updateImage')
                            : t('personaConfig.uploadImage')}
                        </Button>
                      </div>
                      <div className="flex h-[220px] items-center justify-center rounded-lg border border-border/30 bg-foreground/[0.03] p-4 sm:h-[260px]">
                        {editingPersona?.has_image ? (
                          <button
                            type="button"
                            onClick={() =>
                              openImagePreview(
                                personaApi.getImageUrl(editingPersona.name, resourceTimestamp),
                                t('personaConfig.image'),
                              )
                            }
                            className="group relative flex h-full max-w-full items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <img
                              src={personaApi.getImageUrl(editingPersona.name, resourceTimestamp)}
                              alt={editingPersona.name}
                              className="max-h-full max-w-full rounded-lg object-contain"
                            />
                            <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
                              <span className="inline-flex items-center gap-1.5 rounded-md bg-secondary px-3 py-1.5 text-xs font-medium text-secondary-foreground shadow-sm">
                                <Eye className="h-3.5 w-3.5" />
                                {t('common.view')}
                              </span>
                            </span>
                          </button>
                        ) : (
                          <div className="text-center">
                            <ImageIcon className="mx-auto mb-3 h-12 w-12 text-muted-foreground/70" />
                            <p className="text-sm text-muted-foreground">
                              {t('personaConfig.noImage')}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 音频 */}
                    <div className="glass-card flex min-w-0 flex-col gap-3 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label className="flex items-center gap-2 text-sm font-medium">
                          <Music className="h-4 w-4" />
                          {t('personaConfig.audio')}
                        </Label>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          onClick={() => {
                            setUploadTargetPersona(editingPersona.name);
                            setUploadType('audio');
                            setTimeout(() => fileInputRef.current?.click(), 0);
                          }}
                          disabled={isUploadingAudio || managedPersona}
                        >
                          {isUploadingAudio ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Upload className="h-4 w-4" />
                          )}
                          {editingPersona.has_audio
                            ? t('personaConfig.updateAudio')
                            : t('personaConfig.uploadAudio')}
                        </Button>
                      </div>
                      <div className="flex h-[220px] items-center justify-center rounded-lg border border-border/30 bg-foreground/[0.03] p-4 sm:h-[260px]">
                        {editingPersona.has_audio ? (
                          <PersonaAudioPlayer
                            src={personaApi.getAudioUrl(editingPersona.name, resourceTimestamp)}
                            playLabel={t('personaConfig.playAudio')}
                            pauseLabel={t('personaConfig.pauseAudio')}
                            playingLabel={t('personaConfig.playing')}
                            loadFailedMessage={t('personaConfig.loadFailed')}
                            formatHint={t('personaConfig.supportedAudioFormats')}
                          />
                        ) : (
                          <div className="space-y-1.5 text-center">
                            <Music className="mx-auto mb-3 h-12 w-12 text-muted-foreground/70" />
                            <p className="text-sm text-muted-foreground">
                              {t('personaConfig.noAudio')}
                            </p>
                            <p className="text-xs text-muted-foreground/70">
                              {t('personaConfig.supportedAudioFormats')}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </TabsContent>
              </div>
            </Tabs>
            {/* 右下角悬浮：sticky 约束区已扣掉滚动区的 --shadow-bleed 内边距，用 bottom-0；
                bottom-3 会在滚到底时把按钮顶进上方间距 */}
            <div className="pointer-events-none sticky bottom-0 z-30 hidden justify-end gap-2 md:flex">
              <Button
                type="button"
                variant="outline"
                onClick={closeInlineEditor}
                disabled={isSaving}
                className="pointer-events-auto h-10 shadow-lg"
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                onClick={() => setSaveConfirmOpen(true)}
                disabled={isSaving}
                className="button-solid pointer-events-auto h-10 gap-1.5 shadow-lg"
              >
                {isSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                {t('common.save')}
              </Button>
            </div>
            {/* 移动端悬浮保存出现时补一截空白：.shadow-safe 的 padding-block 会压掉 pb-* 工具类 */}
            {isDirty && <div aria-hidden className="h-11 md:hidden" />}
            {/* 移动端悬浮保存：fixed 避让底部悬浮导航；backdrop-filter 祖先会困住 fixed，故 portal 到 body */}
            {editingPersona &&
              isDirty &&
              createPortal(
                <Button
                  type="button"
                  onClick={() => setSaveConfirmOpen(true)}
                  disabled={isSaving}
                  className="button-solid fixed right-[var(--layout-gutter)] bottom-[calc(var(--mobile-tabbar-height)+var(--mobile-tabbar-bottom)+0.5rem)] z-40 h-11 gap-1.5 rounded-full px-5 shadow-lg md:hidden"
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  {t('common.save')}
                </Button>,
                document.body,
              )}
          </div>
        )}
        {/* 图片预览对话框 */}
        <Dialog open={imagePreviewOpen} onOpenChange={setImagePreviewOpen}>
          <DialogContent className="sm:max-w-[800px] sm:max-h-[80vh]">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Eye className="h-5 w-5" />
                {previewImageTitle}
              </DialogTitle>
              <DialogDescription className="sr-only">
                {t('personaConfig.imagePreviewAriaDesc')}
              </DialogDescription>
            </DialogHeader>
            <div className="flex items-center justify-center p-4">
              <img
                src={previewImageUrl}
                alt={previewImageTitle}
                className="max-w-full max-h-[60vh] rounded-lg object-contain"
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setImagePreviewOpen(false)}>
                {t('common.close')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {/* 保存二次确认 */}
        <AlertDialog open={saveConfirmOpen} onOpenChange={setSaveConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('personaConfig.confirmSave')}</AlertDialogTitle>
              <AlertDialogDescription>
                {editingPersona &&
                  (() => {
                    const saveConflicts = findChannelConflicts(
                      personaConfigs,
                      editingPersona.name,
                      {
                        group_scope: editingGroupScope,
                        private_scope: editingPrivateScope,
                      },
                    );
                    return hasChannelConflicts(saveConflicts)
                      ? t('personaConfig.confirmSaveWithChannelConflict', {
                          name: editingPersona.name,
                          detail: formatConflictDetail(saveConflicts, t),
                        })
                      : t('personaConfig.confirmSaveMessage', {
                          name: editingPersona.name,
                        });
                  })()}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
              <AlertDialogAction onClick={handleSaveEdit}>{t('common.confirm')}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        {/* 通道全局冲突确认 */}
        <AlertDialog
          open={scopeChangeConfirmOpen}
          onOpenChange={(open) => {
            setScopeChangeConfirmOpen(open);
            if (!open) setPendingScopeChange(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <AlertCircle className="h-5 w-5 text-amber-500" />
                {t('personaConfig.channelConflictTitle')}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {pendingScopeChange
                  ? t('personaConfig.channelConflictMessage', {
                      detail: formatConflictDetail(pendingScopeChange.conflicts, t),
                      new: pendingScopeChange.personaName,
                    })
                  : ''}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setPendingScopeChange(null)}>
                {t('common.cancel')}
              </AlertDialogCancel>
              <AlertDialogAction onClick={handleConfirmScopeChange}>
                {t('personaConfig.switchGlobal')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        {/* 复制二次确认 */}
        <AlertDialog open={copyConfirmOpen} onOpenChange={setCopyConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('personaConfig.copyConfirm')}</AlertDialogTitle>
              <AlertDialogDescription>
                {t('personaConfig.copyConfirmMessage', {
                  name: copyTarget,
                })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
              <AlertDialogAction onClick={handleConfirmCopy}>
                {t('personaConfig.copyPersona')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        {/* 删除二次确认 */}
        <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('personaConfig.deleteConfirm')}</AlertDialogTitle>
              <AlertDialogDescription>
                {t('personaConfig.deleteConfirmMessage', {
                  name: deleteTarget,
                })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleConfirmDelete}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {t('common.delete')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PinnedPage>
    </>
  );
}
