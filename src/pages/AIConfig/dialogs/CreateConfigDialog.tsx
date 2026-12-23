import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Check,
  Cpu,
  FileText,
  Film,
  Fingerprint,
  Gauge,
  Hash,
  Info,
  Key,
  KeyRound,
  Layers,
  Link2,
  Lock,
  Network,
  Plus,
  Plug2,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Unlock,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfigField } from '@/components/config';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { InputWithDropdown } from '@/components/ui/input-with-dropdown';
import { LabelWithHelp } from '@/components/ui/label-with-help';
import { ModelSelectDropdown } from '@/components/ui/model-select-dropdown';
import { Label } from '@/components/ui/label';
import { ChipGroup } from '@/components/ui/MultiSelectChipGroup';
import { TabButtonGroup } from '@/components/ui/TabButtonGroup';
import { ModelBrandIcon, ProviderBrandIcon } from '@/components/ui/model-brand-icon';
import { getProviderLabel } from '@/lib/providerBrand';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/lib/utils';
import { passthroughRender } from '../shared/PassthroughOption';
import { ServiceAccountJsonField } from '../shared/ServiceAccountJsonField';
import { DEFAULT_SESSION_ID_HEADER_OPTIONS, getModelCapabilities } from '../constants.tsx';
import {
  getApiBaseUrlDescription,
  getModelEffortLabel,
  getUsageStatsModeLabel,
  getRequestMethodLabel,
  getRequestMethodDescription,
  getRemoteWebSearchLabel,
  getRemoteWebSearchDescription,
  getSendBackThinkingLabel,
  getForwardEndUserIdLabel,
  getForwardEndUserIdDescription,
  getVideoInputFormatLabel,
  getVideoInputFormatDescription,
  getVideoUrlPassthroughLabel,
  getVideoUrlPassthroughDescription,
  getVertexAuthModeLabel,
  getVertexAuthModeDescription,
} from '../constants.tsx';
import { hasGeminiBaseUrlSuffix } from '@/lib/geminiBaseUrl';
import type { ProviderConfigOptions, ProviderPreset } from '@/lib/api';

type DialogSection = 'presets' | 'basic' | 'capabilities' | 'video' | 'network';

type PendingUnlockAction =
  | { kind: 'unlock' }
  | { kind: 'provider'; value: string }
  | { kind: 'auth_mode'; value: string };

function ConfigRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 px-4 sm:px-5 py-3.5 sm:py-4 sm:grid sm:grid-cols-[minmax(180px,230px)_minmax(0,1fr)] sm:items-start sm:gap-4">
      <div className="min-w-0 sm:pt-2.5">{label}</div>
      <div className="min-w-0 space-y-1.5">{children}</div>
    </div>
  );
}

export interface CreateConfigDialogProps {
  open: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;

  /** 当前选中的 provider 类型 ('openai' / 'anthropic' / 'gemini' / 'vertex') */
  provider: string;
  configName: string;
  baseUrl: string;
  apiKeys: string[];
  model: string;
  modelSupport: string[];
  modelEffort: string;
  maxConcurrency: number;
  /** 仅 Anthropic：最大输出 Token */
  maxTokens: string;
  /** 仅 OpenAI 系列：用量统计模式 */
  usageStatsMode: string;
  /** 仅 OpenAI 系列：请求方式（Anthropic 不存在） */
  requestMethod: string;
  /** OpenAI / Anthropic：远端 Web Search off/on */
  remoteWebSearch: string;
  /** 仅 OpenAI 系列：思考回传 auto/off */
  sendBackThinking: string;
  /** OpenAI / Anthropic / Gemini：终端用户标识透传 off/hashed/raw */
  forwardEndUserId: string;
  /** OpenAI / Anthropic / Gemini：`hashed` 模式的盐值 */
  endUserIdSalt: string;
  /** 全 provider 共有：会话 ID 请求头（如 x-opencode-session / CommandCode-Session-Id） */
  sessionIdHeader: string;
  /** 仅 OpenAI 系列：视频输入格式 file/video_url */
  videoInputFormat: string;
  /** 仅 OpenAI 系列：视频采样帧率 */
  videoFps: number;
  /** 仅 OpenAI 系列：视频块额外参数 (JSON) */
  videoPartExtra: string;
  /** 仅 OpenAI 系列：视频内联大小上限 (MB) */
  videoInlineMaxMb: number;
  /** 仅 OpenAI 系列：视频公网 URL 直通 off/on */
  videoUrlPassthrough: string;
  /** 仅 Vertex AI：认证方式 api_key/service_account */
  authMode: string;
  /** 仅 Vertex AI：GCP Project ID */
  project: string;
  /** 仅 Vertex AI：区域 */
  location: string;
  /** 仅 Vertex AI：Service Account JSON 或路径 */
  serviceAccountJson: string;

  /** 厂商与套餐声明式预设列表 */
  providerPresets: ProviderPreset[];
  /** 当前选中的预设（为空表示自定义协议） */
  selectedPreset: ProviderPreset | null;
  onApplyPreset: (preset: ProviderPreset | null) => void;

  fetchedModels: string[];
  isFetching: boolean;

  providerConfigOptions: ProviderConfigOptions | null;

  baseUrlHasTrailingSlash: (url: string) => boolean;

  onOpenChange: (open: boolean) => void;
  onChangeProvider: (provider: string) => void;
  onFetchProviderConfigOptions: (provider: string) => void;
  onChangeConfigName: (v: string) => void;
  onChangeBaseUrl: (v: string) => void;
  onChangeApiKeys: (v: string[]) => void;
  onChangeModel: (v: string) => void;
  onChangeModelEffort: (v: string) => void;
  onChangeModelSupport: (v: string[]) => void;
  onChangeMaxConcurrency: (v: number) => void;
  /** 仅 Anthropic：切到 anthropic 时被实际调用 */
  onChangeMaxTokens: (v: string) => void;
  /** 仅 OpenAI 系列 */
  onChangeUsageStatsMode: (v: string) => void;
  /** 仅 OpenAI 系列 */
  onChangeRequestMethod: (v: string) => void;
  /** OpenAI / Anthropic */
  onChangeRemoteWebSearch: (v: string) => void;
  /** 仅 OpenAI 系列 */
  onChangeSendBackThinking: (v: string) => void;
  /** OpenAI / Anthropic / Gemini */
  onChangeForwardEndUserId: (v: string) => void;
  /** OpenAI / Anthropic / Gemini */
  onChangeEndUserIdSalt: (v: string) => void;
  /** 全 provider 共有：会话 ID 请求头 */
  onChangeSessionIdHeader: (v: string) => void;
  /** 仅 OpenAI 系列 */
  onChangeVideoInputFormat: (v: string) => void;
  /** 仅 OpenAI 系列 */
  onChangeVideoFps: (v: number) => void;
  /** 仅 OpenAI 系列 */
  onChangeVideoPartExtra: (v: string) => void;
  /** 仅 OpenAI 系列 */
  onChangeVideoInlineMaxMb: (v: number) => void;
  /** 仅 OpenAI 系列 */
  onChangeVideoUrlPassthrough: (v: string) => void;
  /** 仅 Vertex AI */
  onChangeAuthMode: (v: string) => void;
  /** 仅 Vertex AI */
  onChangeProject: (v: string) => void;
  /** 仅 Vertex AI */
  onChangeLocation: (v: string) => void;
  /** 仅 Vertex AI */
  onChangeServiceAccountJson: (v: string) => void;

  onReset: () => void;
  onSubmit: () => void;
}

/**
 * 「新建配置文件」Dialog。
 *
 * 采用与「向量存储与孤儿缓存管理」一致的左摘要导航 / 右独立滚动列表布局：
 * 桌面端锁定高度保证左右齐高；移动端自动退回单列流式布局。
 */
export function CreateConfigDialog(props: CreateConfigDialogProps) {
  const {
    open,
    t,
    provider,
    baseUrl,
    apiKeys,
    model,
    modelSupport,
    modelEffort,
    maxConcurrency,
    maxTokens,
    usageStatsMode,
    requestMethod,
    remoteWebSearch,
    sendBackThinking,
    forwardEndUserId,
    endUserIdSalt,
    sessionIdHeader,
    videoInputFormat,
    videoFps,
    videoPartExtra,
    videoInlineMaxMb,
    videoUrlPassthrough,
    authMode,
    project,
    location,
    serviceAccountJson,
    providerPresets,
    selectedPreset,
    onApplyPreset,
    fetchedModels,
    isFetching,
    providerConfigOptions,
    baseUrlHasTrailingSlash,
    onOpenChange,
    onChangeProvider,
    onFetchProviderConfigOptions,
    onChangeConfigName,
    onChangeBaseUrl,
    onChangeApiKeys,
    onChangeModel,
    onChangeModelEffort,
    onChangeModelSupport,
    onChangeMaxConcurrency,
    onChangeMaxTokens,
    onChangeUsageStatsMode,
    onChangeRequestMethod,
    onChangeRemoteWebSearch,
    onChangeSendBackThinking,
    onChangeForwardEndUserId,
    onChangeEndUserIdSalt,
    onChangeSessionIdHeader,
    onChangeVideoInputFormat,
    onChangeVideoFps,
    onChangeVideoPartExtra,
    onChangeVideoInlineMaxMb,
    onChangeVideoUrlPassthrough,
    onChangeAuthMode,
    onChangeProject,
    onChangeLocation,
    onChangeServiceAccountJson,
    onReset,
    onSubmit,
  } = props;

  const [configName, setConfigName] = useState(props.configName);
  useEffect(() => {
    setConfigName(props.configName);
  }, [props.configName]);

  const [presetCategory, setPresetCategory] = useState<string>('all');
  const [presetSearch, setPresetSearch] = useState('');
  const [showEndpointOverride, setShowEndpointOverride] = useState(false);
  const [unlockConfirmOpen, setUnlockConfirmOpen] = useState(false);
  const [pendingUnlockAction, setPendingUnlockAction] = useState<PendingUnlockAction | null>(null);
  const [activeSection, setActiveSection] = useState<DialogSection>(() =>
    selectedPreset || providerPresets.length === 0 ? 'basic' : 'presets',
  );

  const selectedPresetId = selectedPreset?.id ?? null;
  const prevOpenRef = useRef(false);
  const unlockCancelBtnRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (unlockConfirmOpen) {
      unlockCancelBtnRef.current?.focus({ preventScroll: true });
    }
  }, [unlockConfirmOpen]);
  useEffect(() => {
    if (selectedPresetId !== null) {
      setShowEndpointOverride(false);
    }
  }, [selectedPresetId]);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setActiveSection(selectedPresetId || providerPresets.length === 0 ? 'basic' : 'presets');
    } else if (!open && prevOpenRef.current) {
      setPresetCategory('all');
      setPresetSearch('');
      setShowEndpointOverride(false);
      setUnlockConfirmOpen(false);
      setPendingUnlockAction(null);
    }
    prevOpenRef.current = open;
  }, [open, selectedPresetId, providerPresets.length]);

  const presetCategories = useMemo(
    () => [
      { id: 'all', label: t('aiConfig.serviceProvider.presetCategoryAll') },
      { id: 'coding_plan', label: t('aiConfig.serviceProvider.presetCategoryCodingPlan') },
      { id: 'china_cloud', label: t('aiConfig.serviceProvider.presetCategoryChinaCloud') },
      { id: 'china_vendor', label: t('aiConfig.serviceProvider.presetCategoryChinaVendor') },
      { id: 'aggregator', label: t('aiConfig.serviceProvider.presetCategoryAggregator') },
      { id: 'global_official', label: t('aiConfig.serviceProvider.presetCategoryGlobalOfficial') },
    ],
    [t],
  );
  const categoryLabelMap = useMemo(
    () => new Map(presetCategories.map((c) => [c.id, c.label])),
    [presetCategories],
  );
  const filteredPresets = useMemo(() => {
    const kw = presetSearch.trim().toLowerCase();
    return providerPresets.filter((item) => {
      if (presetCategory !== 'all' && item.category !== presetCategory) return false;
      if (!kw) return true;
      return (
        (item.name ?? '').toLowerCase().includes(kw) ||
        (item.vendor ?? '').toLowerCase().includes(kw) ||
        (item.default_model ?? '').toLowerCase().includes(kw) ||
        (item.recommended_models ?? []).some((m) =>
          String(m ?? '')
            .toLowerCase()
            .includes(kw),
        )
      );
    });
  }, [providerPresets, presetCategory, presetSearch]);

  const { language } = useLanguage();
  const showRaw = language !== 'en-US';

  const capabilities = getModelCapabilities(t);
  const showBaseUrlWarning = baseUrlHasTrailingSlash(baseUrl);
  const isAnthropic = provider === 'anthropic';
  const isGemini = provider === 'gemini';
  const isVertex = provider === 'vertex';
  const isOpenAISeries = !isAnthropic && !isGemini && !isVertex;
  const vertexAuthMode = authMode || 'api_key';
  const showGeminiBaseUrlSuffixHint = isGemini && hasGeminiBaseUrlSuffix(baseUrl);
  const baseUrlPlaceholder = isVertex
    ? t('aiConfig.serviceProvider.vertexBaseUrlPlaceholder')
    : isGemini
      ? 'https://generativelanguage.googleapis.com'
      : isAnthropic
        ? 'https://api.anthropic.com'
        : 'https://api.openai.com/v1';
  const modelPlaceholder =
    isGemini || isVertex ? 'gemini-2.5-flash' : isAnthropic ? 'claude-sonnet-4-6' : 'gpt-4o-mini';
  const hasVideoCapability = modelSupport.includes('video');
  const showVideoSection = isOpenAISeries && hasVideoCapability;
  const effectiveSection: DialogSection =
    activeSection === 'video' && !showVideoSection
      ? 'capabilities'
      : activeSection === 'presets' && providerPresets.length === 0
        ? 'basic'
        : activeSection;

  const options = providerConfigOptions?.options;
  const mergedModelPresets = useMemo(() => {
    const base = options?.model_name || [];
    if (!selectedPreset || selectedPreset.recommended_models.length === 0) return base;
    const seen = new Set<string>();
    const out: string[] = [];
    for (const m of [...selectedPreset.recommended_models, ...base]) {
      if (m && !seen.has(m)) {
        seen.add(m);
        out.push(m);
      }
    }
    return out;
  }, [options?.model_name, selectedPreset]);

  const apiKeyHintPrefixes = useMemo(() => {
    if (selectedPreset?.key_prefix_hint) return [selectedPreset.key_prefix_hint];
    return options?.api_key && options.api_key.length > 0 ? options.api_key : [];
  }, [selectedPreset?.key_prefix_hint, options?.api_key]);
  const modelEffortOptions =
    options?.model_effort && options.model_effort.length > 0
      ? options.model_effort
      : ['adaptive', 'enable', 'disable', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
  const maxConcurrencyOptions =
    options?.max_concurrency && options.max_concurrency.length > 0
      ? options.max_concurrency
      : [1, 2, 3, 4, 5, 6, 8, 10, 11, 12];
  const maxTokensOptions =
    options?.max_tokens && options.max_tokens.length > 0
      ? options.max_tokens
      : ['4096', '8192', '16384', '32768'];
  const usageStatsModeOptions =
    options?.usage_stats_mode && options.usage_stats_mode.length > 0
      ? options.usage_stats_mode
      : ['auto', 'incremental', 'cumulative'];
  const requestMethodOptions =
    options?.request_method && options.request_method.length > 0
      ? options.request_method
      : ['chat_completions', 'responses'];
  const remoteWebSearchOptions =
    options?.remote_web_search && options.remote_web_search.length > 0
      ? options.remote_web_search
      : ['off', 'on'];
  const sendBackThinkingOptions =
    options?.send_back_thinking && options.send_back_thinking.length > 0
      ? options.send_back_thinking
      : ['auto', 'off'];
  const forwardEndUserIdOptions =
    options?.forward_end_user_id && options.forward_end_user_id.length > 0
      ? options.forward_end_user_id
      : ['off', 'hashed', 'raw'];
  const sessionIdHeaderOptions =
    options?.session_id_header && options.session_id_header.length > 0
      ? options.session_id_header
      : DEFAULT_SESSION_ID_HEADER_OPTIONS;
  const rawVideoInputFormatOptions =
    options?.video_input_format && options.video_input_format.length > 0
      ? options.video_input_format
      : ['video_url', 'file'];
  const videoInputFormatOptions = rawVideoInputFormatOptions.includes('video_url')
    ? ['video_url', ...rawVideoInputFormatOptions.filter((o) => o !== 'video_url')]
    : rawVideoInputFormatOptions;
  const videoUrlPassthroughOptions =
    options?.video_url_passthrough && options.video_url_passthrough.length > 0
      ? options.video_url_passthrough
      : ['off', 'on'];
  const videoFpsOptions =
    options?.video_fps && options.video_fps.length > 0 ? options.video_fps : [0, 0.5, 1, 2, 4];
  const videoInlineMaxMbOptions =
    options?.video_inline_max_mb && options.video_inline_max_mb.length > 0
      ? options.video_inline_max_mb
      : [6, 12, 20, 50, 100];
  const vertexAuthModeOptions =
    options?.auth_mode && options.auth_mode.length > 0
      ? options.auth_mode
      : ['api_key', 'service_account'];
  const vertexLocationOptions =
    options?.location && options.location.length > 0
      ? options.location
      : [
          'global',
          'us-central1',
          'us-east5',
          'us-west1',
          'asia-northeast1',
          'asia-southeast1',
          'europe-west4',
          'us',
          'eu',
        ];

  const navItems: Array<{
    id: DialogSection;
    label: string;
    icon: ReactNode;
    badge?: number | string;
  }> = [
    ...(providerPresets.length > 0
      ? [
          {
            id: 'presets' as const,
            label: t('aiConfig.serviceProvider.presetPickerTitle'),
            icon: <Sparkles className="w-3.5 h-3.5 shrink-0" />,
            badge: providerPresets.length,
          },
        ]
      : []),
    {
      id: 'basic',
      label: t('aiConfig.serviceProvider.sectionBasic'),
      icon: <Server className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'capabilities',
      label: t('aiConfig.serviceProvider.sectionCapabilities'),
      icon: <Gauge className="w-3.5 h-3.5 shrink-0" />,
      badge: modelSupport.length,
    },
    ...(showVideoSection
      ? [
          {
            id: 'video' as const,
            label: t('aiConfig.serviceProvider.sectionVideo'),
            icon: <Film className="w-3.5 h-3.5 shrink-0" />,
          },
        ]
      : []),
    {
      id: 'network',
      label: t('aiConfig.serviceProvider.sectionNetwork'),
      icon: <Network className="w-3.5 h-3.5 shrink-0" />,
    },
  ];

  const activeEndpoint = selectedPreset?.base_url || baseUrl || baseUrlPlaceholder;
  const providerBadgeLabel = getProviderLabel(selectedPreset?.provider || provider);
  const activeSummaryName = selectedPreset?.name || configName || providerBadgeLabel;
  const showSummaryProviderBadge =
    activeSummaryName.trim().toLowerCase() !== providerBadgeLabel.trim().toLowerCase();

  const isPresetLocked = Boolean(selectedPreset && !showEndpointOverride);

  const requestUnlock = (action: PendingUnlockAction = { kind: 'unlock' }) => {
    setPendingUnlockAction(action);
    setUnlockConfirmOpen(true);
  };

  const clearPresetSessionHeaderIfChanged = (nextProvider: string) => {
    if (
      selectedPreset?.session_id_header &&
      nextProvider !== selectedPreset.provider &&
      sessionIdHeader === selectedPreset.session_id_header
    ) {
      onChangeSessionIdHeader('');
    }
  };

  const handleSelectProvider = (nextProvider: string) => {
    if (nextProvider === provider) return;
    if (isPresetLocked) {
      requestUnlock({ kind: 'provider', value: nextProvider });
      return;
    }
    clearPresetSessionHeaderIfChanged(nextProvider);
    onChangeProvider(nextProvider);
    onFetchProviderConfigOptions(nextProvider);
  };

  const handleSelectAuthMode = (nextMode: string) => {
    if (nextMode === vertexAuthMode) return;
    if (isPresetLocked) {
      requestUnlock({ kind: 'auth_mode', value: nextMode });
      return;
    }
    onChangeAuthMode(nextMode);
  };

  const handleCancelUnlock = () => {
    setUnlockConfirmOpen(false);
    setPendingUnlockAction(null);
  };

  const handleConfirmUnlock = () => {
    setShowEndpointOverride(true);
    const action = pendingUnlockAction;
    setPendingUnlockAction(null);
    setUnlockConfirmOpen(false);
    if (action?.kind === 'provider') {
      clearPresetSessionHeaderIfChanged(action.value);
      onChangeProvider(action.value);
      onFetchProviderConfigOptions(action.value);
    } else if (action?.kind === 'auth_mode') {
      onChangeAuthMode(action.value);
    }
  };

  const handleClose = () => {
    onReset();
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && unlockConfirmOpen) {
          handleCancelUnlock();
          return;
        }
        if (!next) onReset();
        onOpenChange(next);
      }}
    >
      <DialogContent
        className="w-[95vw] max-w-[95vw] max-h-[88dvh] lg:w-[75vw] lg:min-w-[min(94vw,1080px)] lg:max-w-[min(94vw,1800px)] lg:h-[75vh] lg:min-h-[min(86vh,680px)] flex flex-col gap-4 p-4 sm:p-6 glass-card"
        onPointerDownOutside={(e) => {
          if (unlockConfirmOpen) e.preventDefault();
        }}
        onInteractOutside={(e) => {
          if (unlockConfirmOpen) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (unlockConfirmOpen) {
            e.preventDefault();
            handleCancelUnlock();
          }
        }}
      >
        <DialogHeader className="shrink-0 pr-8">
          <DialogTitle className="flex items-center gap-2 text-xl font-bold">
            <Plus className="w-5 h-5 text-primary shrink-0" />
            <span className="truncate">{t('aiConfig.openaiConfig.createNew')}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {t('aiConfig.openaiConfig.createConfigAriaDesc')}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] gap-4 flex-1 min-h-0 overflow-y-auto lg:overflow-hidden">
          {/* 左侧：配置摘要、分区导航与操作 */}
          <aside className="flex flex-col gap-3 shrink-0 lg:h-full lg:min-h-0">
            <div className="rounded-lg border border-border/50 bg-background/40 p-3.5 space-y-3">
              <div className="flex items-start gap-2.5 min-w-0">
                {selectedPreset ? (
                  <ModelBrandIcon
                    modelName={selectedPreset.icon_model_hint}
                    provider={selectedPreset.provider}
                    size={22}
                    className="shrink-0 mt-0.5"
                  />
                ) : (
                  <ProviderBrandIcon provider={provider} size={22} className="shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <p
                      className="text-xs font-semibold text-foreground truncate"
                      title={activeSummaryName}
                    >
                      {activeSummaryName}
                    </p>
                    {showSummaryProviderBadge && (
                      <Badge variant="outline" className="h-4 px-1.5 text-[10px] shrink-0">
                        {providerBadgeLabel}
                      </Badge>
                    )}
                  </div>
                  <p
                    className="text-[11px] font-mono text-muted-foreground truncate"
                    title={activeEndpoint}
                  >
                    {activeEndpoint}
                  </p>
                </div>
              </div>

              <div className="h-px bg-border/40" />

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground shrink-0">
                    {t('aiConfig.openaiConfig.configName')}
                  </span>
                  <span
                    className="font-medium truncate max-w-[140px]"
                    title={configName || undefined}
                  >
                    {configName || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground shrink-0">
                    {t('aiConfig.serviceProvider.apiModel')}
                  </span>
                  <span
                    className="font-mono font-medium truncate max-w-[140px]"
                    title={model || undefined}
                  >
                    {model || '—'}
                  </span>
                </div>
                {isVertex && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground shrink-0">
                      {t('aiConfig.serviceProvider.vertexAuthMode')}
                    </span>
                    <span
                      className="font-medium truncate max-w-[140px]"
                      title={getVertexAuthModeLabel(t, vertexAuthMode)}
                    >
                      {getVertexAuthModeLabel(t, vertexAuthMode)}
                    </span>
                  </div>
                )}
                {(!isVertex || vertexAuthMode !== 'service_account') && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground shrink-0">
                      {t('aiConfig.serviceProvider.apiKey')}
                    </span>
                    <span className="font-medium tabular-nums">{apiKeys.length}</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground shrink-0">
                    {t('aiConfig.serviceProvider.maxConcurrency')}
                  </span>
                  <span className="font-medium tabular-nums">{maxConcurrency}</span>
                </div>
              </div>
            </div>

            <nav className="flex flex-row lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible pb-0.5 lg:pb-0">
              {navItems.map((item) => {
                const isActive = effectiveSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveSection(item.id)}
                    className={cn(
                      'shrink-0 lg:shrink lg:w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors border',
                      isActive
                        ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                        : 'bg-background/35 border-border/50 text-foreground hover:bg-background/60',
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0 truncate">
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={cn(
                          'tabular-nums text-[11px] px-1.5 py-0.5 rounded-full shrink-0',
                          isActive
                            ? 'bg-primary-foreground/20 text-primary-foreground'
                            : 'bg-muted text-muted-foreground',
                        )}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {selectedPreset?.note && (
              <div className="hidden lg:flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300 overflow-y-auto max-h-36">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{selectedPreset.note}</span>
              </div>
            )}

            <div className="hidden lg:flex lg:flex-col gap-2 lg:mt-auto">
              <Button size="sm" onClick={onSubmit} className="w-full justify-center">
                {t('common.confirm')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleClose}
                className="w-full justify-center"
              >
                {t('common.cancel')}
              </Button>
            </div>
          </aside>

          {/* 右侧：与左侧等高的独立滚动列表 */}
          <div className="min-w-0 flex flex-col lg:min-h-0 overflow-hidden rounded-lg border border-border/50 bg-background/30">
            {/* 右侧顶部标题栏（非 sticky，避免在弹窗内嵌套 backdrop-blur 影响输入框合成与 IME） */}
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-border/50 bg-background/80">
              {effectiveSection === 'presets' && (
                <>
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="w-4 h-4 text-primary shrink-0" />
                    <span className="text-xs font-semibold truncate">
                      {t('aiConfig.serviceProvider.presetPickerTitle')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <div className="relative flex-1 sm:w-48">
                      <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 z-10 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                      <Input
                        type="text"
                        autoComplete="off"
                        value={presetSearch}
                        onChange={(e) => setPresetSearch(e.target.value)}
                        placeholder={t('aiConfig.serviceProvider.presetSearchPlaceholder')}
                        className="h-8 pl-8 text-xs"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 px-2.5 text-xs shrink-0"
                      onClick={() => {
                        onApplyPreset(null);
                        setShowEndpointOverride(true);
                        setActiveSection('basic');
                      }}
                    >
                      {t('aiConfig.serviceProvider.presetCustomProtocol')}
                    </Button>
                  </div>
                </>
              )}

              {effectiveSection === 'basic' && (
                <>
                  <div className="flex items-center gap-2 min-w-0">
                    <Server className="w-4 h-4 text-primary shrink-0" />
                    <span className="text-xs font-semibold truncate">
                      {t('aiConfig.serviceProvider.sectionBasic')}
                    </span>
                    <span className="hidden sm:inline text-[11px] text-muted-foreground truncate">
                      {t('aiConfig.serviceProvider.sectionBasicDesc')}
                    </span>
                  </div>
                  {providerPresets.length > 0 && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {selectedPreset && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs gap-1"
                          onClick={() => {
                            if (showEndpointOverride) {
                              setShowEndpointOverride(false);
                            } else {
                              requestUnlock({ kind: 'unlock' });
                            }
                          }}
                        >
                          {showEndpointOverride ? (
                            <Lock className="w-3 h-3" />
                          ) : (
                            <Unlock className="w-3 h-3" />
                          )}
                          {showEndpointOverride
                            ? t('aiConfig.serviceProvider.presetHideEndpoint')
                            : t('aiConfig.serviceProvider.presetUnlockBtn')}
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-xs"
                        onClick={() => setActiveSection('presets')}
                      >
                        {t('aiConfig.serviceProvider.presetSwitch')}
                      </Button>
                    </div>
                  )}
                </>
              )}

              {effectiveSection === 'capabilities' && (
                <div className="flex items-center gap-2 min-w-0">
                  <Gauge className="w-4 h-4 text-primary shrink-0" />
                  <span className="text-xs font-semibold truncate">
                    {t('aiConfig.serviceProvider.sectionCapabilities')}
                  </span>
                  <span className="hidden sm:inline text-[11px] text-muted-foreground truncate">
                    {t('aiConfig.serviceProvider.sectionCapabilitiesDesc')}
                  </span>
                </div>
              )}

              {effectiveSection === 'video' && (
                <div className="flex items-center gap-2 min-w-0">
                  <Film className="w-4 h-4 text-primary shrink-0" />
                  <span className="text-xs font-semibold truncate">
                    {t('aiConfig.serviceProvider.sectionVideo')}
                  </span>
                  <span className="hidden sm:inline text-[11px] text-muted-foreground truncate">
                    {t('aiConfig.serviceProvider.sectionVideoDesc')}
                  </span>
                </div>
              )}

              {effectiveSection === 'network' && (
                <div className="flex items-center gap-2 min-w-0">
                  <Network className="w-4 h-4 text-primary shrink-0" />
                  <span className="text-xs font-semibold truncate">
                    {t('aiConfig.serviceProvider.sectionNetwork')}
                  </span>
                  <span className="hidden sm:inline text-[11px] text-muted-foreground truncate">
                    {t('aiConfig.serviceProvider.sectionNetworkDesc')}
                  </span>
                </div>
              )}
            </div>

            {/* 预设分类条 */}
            {effectiveSection === 'presets' && (
              <div className="shrink-0 flex flex-wrap gap-1.5 px-4 py-2 border-b border-border/40 bg-background/40">
                {presetCategories.map((cat) => (
                  <Button
                    key={cat.id}
                    type="button"
                    variant={presetCategory === cat.id ? 'default' : 'outline'}
                    size="sm"
                    className="h-6 px-2.5 text-[11px]"
                    onClick={() => setPresetCategory(cat.id)}
                  >
                    {cat.label}
                  </Button>
                ))}
              </div>
            )}

            {/* 右侧滚动内容区 */}
            <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
              {/* 预设列表 */}
              {effectiveSection === 'presets' &&
                (filteredPresets.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-14 px-4">
                    {t('aiConfig.serviceProvider.presetEmpty')}
                  </p>
                ) : (
                  <div className="divide-y divide-border/40">
                    {filteredPresets.map((preset) => {
                      const isSelected = selectedPreset?.id === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            onApplyPreset(preset);
                            setActiveSection('basic');
                          }}
                          className={cn(
                            'w-full flex items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-background/60',
                            isSelected && 'bg-primary/5',
                          )}
                        >
                          <ModelBrandIcon
                            modelName={preset.icon_model_hint}
                            provider={preset.provider}
                            size={20}
                            className="shrink-0"
                          />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs font-semibold text-foreground truncate">
                                {preset.name}
                              </span>
                              <Badge variant="outline" className="h-4 px-1.5 text-[10px] shrink-0">
                                {getProviderLabel(preset.provider)}
                              </Badge>
                              {preset.provider === 'vertex' && preset.auth_mode && (
                                <Badge
                                  variant="secondary"
                                  className="h-4 px-1.5 text-[10px] shrink-0"
                                >
                                  {getVertexAuthModeLabel(t, preset.auth_mode)}
                                </Badge>
                              )}
                              <span className="hidden sm:inline text-[11px] text-muted-foreground truncate">
                                {categoryLabelMap.get(preset.category) ?? preset.vendor}
                              </span>
                            </div>
                            <p className="text-[11px] font-mono text-muted-foreground truncate">
                              {preset.base_url || preset.default_model}
                            </p>
                          </div>
                          <div className="shrink-0">
                            {isSelected ? (
                              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-primary/15 text-primary">
                                <Check className="w-3.5 h-3.5" />
                              </span>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">
                                {preset.default_model && (
                                  <span className="hidden md:inline font-mono max-w-[160px] truncate align-middle inline-block">
                                    {preset.default_model}
                                  </span>
                                )}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ))}

              {/* 基础与连接 */}
              {effectiveSection === 'basic' && (
                <div>
                  {selectedPreset?.note && (
                    <div className="lg:hidden flex items-start gap-2 mx-4 mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">
                      <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{selectedPreset.note}</span>
                    </div>
                  )}

                  <div className="divide-y divide-border/40">
                    {/* Provider / 认证方式始终平铺可选；预设锁定态下切到其它选项先二次确认，确认后立即解锁并切换 */}
                    <ConfigRow
                      label={
                        <div className="flex min-w-0 items-center gap-2">
                          <Layers className="w-3.5 h-3.5 shrink-0" />
                          <Label className="text-sm font-semibold truncate">
                            {t('aiConfig.providerConfig.provider')}
                          </Label>
                        </div>
                      }
                    >
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {[
                          { id: 'openai', label: 'OpenAI 兼容' },
                          { id: 'anthropic', label: 'Anthropic' },
                          { id: 'gemini', label: 'Gemini' },
                          { id: 'vertex', label: 'Vertex AI' },
                        ].map((item) => (
                          <Button
                            key={item.id}
                            type="button"
                            variant={provider === item.id ? 'default' : 'outline'}
                            size="sm"
                            className="gap-1.5 h-9 text-xs justify-center"
                            onClick={() => handleSelectProvider(item.id)}
                          >
                            <ProviderBrandIcon provider={item.id} size={15} className="shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </Button>
                        ))}
                      </div>
                    </ConfigRow>

                    <ConfigRow
                      label={
                        <LabelWithHelp
                          icon={<Server className="w-3.5 h-3.5 shrink-0" />}
                          label={t('aiConfig.serviceProvider.apiBaseUrl')}
                          description={getApiBaseUrlDescription(t, provider)}
                        />
                      }
                    >
                      {isPresetLocked ? (
                        <button
                          type="button"
                          onClick={() => requestUnlock({ kind: 'unlock' })}
                          className="inline-flex h-10 max-w-full items-center gap-2 rounded-md border border-dashed border-border bg-muted/40 px-3.5 text-sm text-foreground transition-colors hover:border-primary/50 hover:bg-muted/60"
                        >
                          <span className="font-mono text-xs truncate" title={activeEndpoint}>
                            {activeEndpoint}
                          </span>
                          <Lock className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                        </button>
                      ) : (
                        <>
                          <InputWithDropdown
                            value={baseUrl}
                            onChange={onChangeBaseUrl}
                            options={options?.base_url || []}
                            placeholder={isVertex ? baseUrlPlaceholder : '选择或输入 API Base URL'}
                            inputPlaceholder={baseUrlPlaceholder}
                            className={
                              showBaseUrlWarning
                                ? 'border-red-500 text-red-600 dark:text-red-400'
                                : undefined
                            }
                          />
                          {showBaseUrlWarning && (
                            <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              {t('aiConfig.openaiConfig.baseUrlTrailingSlashWarning')}
                            </p>
                          )}
                          {showGeminiBaseUrlSuffixHint && (
                            <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              {t('aiConfig.openaiConfig.geminiBaseUrlSuffixWarning')}
                            </p>
                          )}
                        </>
                      )}
                    </ConfigRow>

                    {isVertex && (
                      <ConfigRow
                        label={
                          <LabelWithHelp
                            icon={<KeyRound className="w-3.5 h-3.5 shrink-0" />}
                            label={t('aiConfig.serviceProvider.vertexAuthMode')}
                            description={getVertexAuthModeDescription(t, vertexAuthMode)}
                          />
                        }
                      >
                        <TabButtonGroup
                          value={vertexAuthMode}
                          onValueChange={handleSelectAuthMode}
                          options={vertexAuthModeOptions.map((mode) => ({
                            value: mode,
                            label: getVertexAuthModeLabel(t, mode),
                            icon:
                              mode === 'service_account' ? (
                                <ShieldCheck className="w-3.5 h-3.5" />
                              ) : (
                                <Key className="w-3.5 h-3.5" />
                              ),
                          }))}
                        />
                      </ConfigRow>
                    )}

                    <ConfigRow
                      label={
                        <div className="flex min-w-0 items-center gap-2">
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          <Label className="text-sm font-semibold truncate" htmlFor="configName">
                            {t('aiConfig.openaiConfig.configName')}
                          </Label>
                        </div>
                      }
                    >
                      <Input
                        id="configName"
                        value={configName}
                        onChange={(e) => {
                          setConfigName(e.target.value);
                          onChangeConfigName(e.target.value);
                        }}
                        placeholder={t('aiConfig.openaiConfig.configNamePlaceholder')}
                        className="h-10 text-sm"
                      />
                    </ConfigRow>

                    {isVertex && vertexAuthMode === 'service_account' && (
                      <>
                        <ConfigRow
                          label={
                            <LabelWithHelp
                              icon={<Hash className="w-3.5 h-3.5 shrink-0" />}
                              label={t('aiConfig.serviceProvider.vertexProject')}
                              description={t('aiConfig.serviceProvider.vertexProjectDesc')}
                            />
                          }
                        >
                          <Input
                            value={project}
                            onChange={(e) => onChangeProject(e.target.value)}
                            placeholder={t('aiConfig.serviceProvider.vertexProjectPlaceholder')}
                            className="h-10 text-sm"
                          />
                        </ConfigRow>

                        <ConfigRow
                          label={
                            <LabelWithHelp
                              icon={<Network className="w-3.5 h-3.5 shrink-0" />}
                              label={t('aiConfig.serviceProvider.vertexLocation')}
                              description={t('aiConfig.serviceProvider.vertexLocationDesc')}
                            />
                          }
                        >
                          <InputWithDropdown
                            value={location || 'global'}
                            onChange={onChangeLocation}
                            options={vertexLocationOptions}
                            placeholder={t('aiConfig.serviceProvider.vertexLocation')}
                            inputPlaceholder="global"
                          />
                        </ConfigRow>

                        <ConfigRow
                          label={
                            <LabelWithHelp
                              icon={<Key className="w-3.5 h-3.5 shrink-0" />}
                              label={t('aiConfig.serviceProvider.vertexServiceAccountJson')}
                              description={t(
                                'aiConfig.serviceProvider.vertexServiceAccountJsonDesc',
                              )}
                            />
                          }
                        >
                          <ServiceAccountJsonField
                            t={t}
                            value={serviceAccountJson}
                            onChange={onChangeServiceAccountJson}
                            onDetectedProjectId={(detected) => {
                              if (!project.trim()) onChangeProject(detected);
                            }}
                            placeholder={t(
                              'aiConfig.serviceProvider.vertexServiceAccountJsonPlaceholder',
                            )}
                          />
                        </ConfigRow>
                      </>
                    )}

                    {(!isVertex || vertexAuthMode !== 'service_account') && (
                      <ConfigRow
                        label={
                          <LabelWithHelp
                            icon={<Key className="w-3.5 h-3.5" />}
                            label={t('aiConfig.serviceProvider.apiKey')}
                            description={
                              apiKeyHintPrefixes.length > 0
                                ? `输入调用凭证。支持配置多个密钥以均衡调用。${t('aiConfig.serviceProvider.apiKeyHint', { prefixes: apiKeyHintPrefixes.join(', ') })}`
                                : '输入调用凭据，按回车添加多个密钥，支持多 Key 轮换与负载。'
                            }
                          />
                        }
                      >
                        <ConfigField
                          fieldKey="api_key"
                          field={{
                            type: 'tags',
                            label: 'api_key',
                            value: apiKeys,
                            placeholder: '输入 API 密钥（回车添加，支持多个）',
                            description: '',
                          }}
                          showLabel={false}
                          onChange={(_k, v) => onChangeApiKeys(v as string[])}
                        />
                      </ConfigRow>
                    )}

                    <ConfigRow
                      label={
                        <LabelWithHelp
                          icon={<Cpu className="w-3.5 h-3.5" />}
                          label={t('aiConfig.serviceProvider.apiModel')}
                          description="指定调用模型的标识符。支持从厂商预设列表选择，也可从上游端点在线探测可用模型。"
                        />
                      }
                    >
                      <ModelSelectDropdown
                        value={model}
                        onChange={onChangeModel}
                        presetOptions={mergedModelPresets}
                        discoveredModels={fetchedModels}
                        isFetching={isFetching}
                        placeholder="选择或输入模型名称"
                        inputPlaceholder={modelPlaceholder}
                      />
                    </ConfigRow>
                  </div>
                </div>
              )}

              {/* 模型与推理 */}
              {effectiveSection === 'capabilities' && (
                <div className="divide-y divide-border/40">
                  <ConfigRow
                    label={
                      <LabelWithHelp
                        icon={<Sparkles className="w-3.5 h-3.5" />}
                        label={t('aiConfig.serviceProvider.modelCapabilities')}
                        description="显式声明当前模型具备的模态处理能力（看图、语音、视频等）。启用视频分析后可在左侧「全模态视频输入」进一步配置参数。"
                      />
                    }
                  >
                    <ChipGroup
                      options={capabilities}
                      value={modelSupport}
                      onValueChange={onChangeModelSupport}
                    />
                  </ConfigRow>

                  <ConfigRow
                    label={
                      <LabelWithHelp
                        icon={<Gauge className="w-3.5 h-3.5" />}
                        label={t('aiConfig.serviceProvider.modelEffort')}
                        description="模型的思考/推理深度档位。adaptive 不传参数由模型自行决定；enable/disable 显式控制；minimal~max 发送指定深度。"
                      />
                    }
                  >
                    <InputWithDropdown
                      value={modelEffort}
                      onChange={onChangeModelEffort}
                      options={modelEffortOptions}
                      formatLabel={(raw) => getModelEffortLabel(t, raw)}
                      renderOption={passthroughRender(showRaw, (raw) =>
                        getModelEffortLabel(t, raw),
                      )}
                      placeholder={t('aiConfig.serviceProvider.modelEffort')}
                      inputPlaceholder={t('aiConfig.serviceProvider.modelEffort')}
                    />
                  </ConfigRow>

                  <ConfigRow
                    label={
                      <LabelWithHelp
                        icon={<Hash className="w-3.5 h-3.5" />}
                        label={t('aiConfig.serviceProvider.maxConcurrency')}
                        description="单个配置允许同时进行的 LLM 请求数(1~12)。并发占满后新请求自动切换至备用(2nd)配置，实现负载均衡。"
                      />
                    }
                  >
                    <InputWithDropdown
                      value={maxConcurrency}
                      onChange={(val) => {
                        const parsed = parseInt(val, 10);
                        onChangeMaxConcurrency(Number.isNaN(parsed) ? 1 : parsed);
                      }}
                      options={maxConcurrencyOptions}
                      placeholder={t('aiConfig.serviceProvider.maxConcurrency')}
                      inputPlaceholder={t('aiConfig.serviceProvider.maxConcurrency')}
                    />
                  </ConfigRow>

                  {isAnthropic && (
                    <ConfigRow
                      label={
                        <LabelWithHelp
                          icon={<Hash className="w-3.5 h-3.5" />}
                          label={t('aiConfig.serviceProvider.maxTokens')}
                          description="Anthropic Messages API 单次响应的最大 Token 数限制。"
                        />
                      }
                    >
                      <InputWithDropdown
                        value={maxTokens}
                        onChange={onChangeMaxTokens}
                        options={maxTokensOptions}
                        placeholder={t('aiConfig.serviceProvider.maxTokens')}
                        inputPlaceholder={t('aiConfig.serviceProvider.maxTokens')}
                      />
                    </ConfigRow>
                  )}
                </div>
              )}

              {/* 全模态视频输入 */}
              {effectiveSection === 'video' && showVideoSection && (
                <div>
                  <div className="mx-4 mt-3 text-xs text-muted-foreground bg-primary/5 border border-primary/20 rounded-md px-3 py-2 leading-relaxed">
                    {t('aiConfig.serviceProvider.sectionVideoAlert')}
                  </div>
                  <div className="divide-y divide-border/40">
                    <ConfigRow
                      label={
                        <LabelWithHelp
                          icon={<Film className="w-3.5 h-3.5" />}
                          label={t('aiConfig.serviceProvider.videoInputFormat')}
                          description={getVideoInputFormatDescription(
                            t,
                            videoInputFormat || 'video_url',
                          )}
                        />
                      }
                    >
                      <InputWithDropdown
                        value={videoInputFormat || 'video_url'}
                        onChange={onChangeVideoInputFormat}
                        options={videoInputFormatOptions}
                        formatLabel={(raw) => getVideoInputFormatLabel(t, raw)}
                        placeholder={t('aiConfig.serviceProvider.videoInputFormat')}
                        inputPlaceholder={t('aiConfig.serviceProvider.videoInputFormat')}
                      />
                    </ConfigRow>

                    {videoInputFormat === 'video_url' ? (
                      <>
                        <ConfigRow
                          label={
                            <LabelWithHelp
                              icon={<Gauge className="w-3.5 h-3.5" />}
                              label={t('aiConfig.serviceProvider.videoFps')}
                              description={t('aiConfig.serviceProvider.videoFpsDescription')}
                            />
                          }
                        >
                          <InputWithDropdown
                            value={videoFps}
                            onChange={(val) => {
                              const parsed = parseFloat(val);
                              onChangeVideoFps(Number.isNaN(parsed) ? 0 : parsed);
                            }}
                            options={videoFpsOptions}
                            placeholder={t('aiConfig.serviceProvider.videoFps')}
                            inputPlaceholder="0 或 2.0"
                          />
                        </ConfigRow>

                        <ConfigRow
                          label={
                            <LabelWithHelp
                              icon={<Hash className="w-3.5 h-3.5" />}
                              label={t('aiConfig.serviceProvider.videoInlineMaxMb')}
                              description={t(
                                'aiConfig.serviceProvider.videoInlineMaxMbDescription',
                              )}
                            />
                          }
                        >
                          <InputWithDropdown
                            value={videoInlineMaxMb}
                            onChange={(val) => {
                              const parsed = parseInt(val, 10);
                              onChangeVideoInlineMaxMb(Number.isNaN(parsed) ? 12 : parsed);
                            }}
                            options={videoInlineMaxMbOptions}
                            placeholder={t('aiConfig.serviceProvider.videoInlineMaxMb')}
                            inputPlaceholder="12"
                          />
                        </ConfigRow>

                        <ConfigRow
                          label={
                            <LabelWithHelp
                              icon={<Network className="w-3.5 h-3.5" />}
                              label={t('aiConfig.serviceProvider.videoUrlPassthrough')}
                              description={getVideoUrlPassthroughDescription(
                                t,
                                videoUrlPassthrough || 'off',
                              )}
                            />
                          }
                        >
                          <InputWithDropdown
                            value={videoUrlPassthrough}
                            onChange={onChangeVideoUrlPassthrough}
                            options={videoUrlPassthroughOptions}
                            formatLabel={(raw) => getVideoUrlPassthroughLabel(t, raw)}
                            placeholder={t('aiConfig.serviceProvider.videoUrlPassthrough')}
                            inputPlaceholder={t('aiConfig.serviceProvider.videoUrlPassthrough')}
                          />
                        </ConfigRow>

                        <ConfigRow
                          label={
                            <LabelWithHelp
                              icon={<Plug2 className="w-3.5 h-3.5" />}
                              label={t('aiConfig.serviceProvider.videoPartExtra')}
                              description={t('aiConfig.serviceProvider.videoPartExtraDescription')}
                            />
                          }
                        >
                          <Input
                            value={videoPartExtra}
                            onChange={(e) => onChangeVideoPartExtra(e.target.value)}
                            placeholder={t('aiConfig.serviceProvider.videoPartExtraPlaceholder')}
                            className="font-mono text-xs h-10"
                          />
                        </ConfigRow>
                      </>
                    ) : (
                      <div className="px-4 py-3 text-xs text-muted-foreground/80 italic">
                        {t('aiConfig.serviceProvider.videoFileModeHint')}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 协议与高级网络 */}
              {effectiveSection === 'network' && (
                <div className="divide-y divide-border/40">
                  {isOpenAISeries && (
                    <>
                      <ConfigRow
                        label={
                          <LabelWithHelp
                            icon={<Plug2 className="w-3.5 h-3.5" />}
                            label={t('aiConfig.serviceProvider.requestMethod')}
                            description={
                              requestMethod
                                ? getRequestMethodDescription(t, requestMethod)
                                : undefined
                            }
                          />
                        }
                      >
                        <InputWithDropdown
                          value={requestMethod}
                          onChange={onChangeRequestMethod}
                          options={requestMethodOptions}
                          formatLabel={(raw) => getRequestMethodLabel(t, raw)}
                          placeholder={t('aiConfig.serviceProvider.requestMethod')}
                          inputPlaceholder={t('aiConfig.serviceProvider.requestMethod')}
                        />
                      </ConfigRow>

                      <ConfigRow
                        label={
                          <LabelWithHelp
                            icon={<TrendingUp className="w-3.5 h-3.5" />}
                            label={t('aiConfig.serviceProvider.usageStatsMode')}
                            description="流式响应中 usage 的解析模式：incremental（仅最后 chunk）或 cumulative（累计，如 SiliconFlow/vLLM）。auto 为自动探测。"
                          />
                        }
                      >
                        <InputWithDropdown
                          value={usageStatsMode}
                          onChange={onChangeUsageStatsMode}
                          options={usageStatsModeOptions}
                          formatLabel={(raw) => getUsageStatsModeLabel(t, raw)}
                          placeholder={t('aiConfig.serviceProvider.usageStatsMode')}
                          inputPlaceholder={t('aiConfig.serviceProvider.usageStatsMode')}
                        />
                      </ConfigRow>

                      <ConfigRow
                        label={
                          <LabelWithHelp
                            icon={<Search className="w-3.5 h-3.5" />}
                            label={t('aiConfig.serviceProvider.remoteWebSearch')}
                            description={getRemoteWebSearchDescription(t, remoteWebSearch || 'on')}
                          />
                        }
                      >
                        <InputWithDropdown
                          value={remoteWebSearch}
                          onChange={onChangeRemoteWebSearch}
                          options={remoteWebSearchOptions}
                          formatLabel={(raw) => getRemoteWebSearchLabel(t, raw)}
                          placeholder={t('aiConfig.serviceProvider.remoteWebSearch')}
                          inputPlaceholder={t('aiConfig.serviceProvider.remoteWebSearch')}
                        />
                      </ConfigRow>

                      <ConfigRow
                        label={
                          <LabelWithHelp
                            icon={<Brain className="w-3.5 h-3.5" />}
                            label={t('aiConfig.serviceProvider.sendBackThinking')}
                            description="多轮对话中是否将历史上下文中的思考过程重新回发给模型。遇网关报错可置为 off。"
                          />
                        }
                      >
                        <InputWithDropdown
                          value={sendBackThinking}
                          onChange={onChangeSendBackThinking}
                          options={sendBackThinkingOptions}
                          formatLabel={(raw) => getSendBackThinkingLabel(t, raw)}
                          placeholder={t('aiConfig.serviceProvider.sendBackThinking')}
                          inputPlaceholder={t('aiConfig.serviceProvider.sendBackThinking')}
                        />
                      </ConfigRow>
                    </>
                  )}

                  {isAnthropic && (
                    <ConfigRow
                      label={
                        <LabelWithHelp
                          icon={<Search className="w-3.5 h-3.5" />}
                          label={t('aiConfig.serviceProvider.remoteWebSearch')}
                          description={getRemoteWebSearchDescription(t, remoteWebSearch || 'on')}
                        />
                      }
                    >
                      <InputWithDropdown
                        value={remoteWebSearch}
                        onChange={onChangeRemoteWebSearch}
                        options={remoteWebSearchOptions}
                        formatLabel={(raw) => getRemoteWebSearchLabel(t, raw)}
                        placeholder={t('aiConfig.serviceProvider.remoteWebSearch')}
                        inputPlaceholder={t('aiConfig.serviceProvider.remoteWebSearch')}
                      />
                    </ConfigRow>
                  )}

                  <ConfigRow
                    label={
                      <LabelWithHelp
                        icon={<Fingerprint className="w-3.5 h-3.5" />}
                        label={t('aiConfig.serviceProvider.forwardEndUserId')}
                        description={getForwardEndUserIdDescription(t, forwardEndUserId, provider)}
                      />
                    }
                  >
                    <InputWithDropdown
                      value={forwardEndUserId}
                      onChange={onChangeForwardEndUserId}
                      options={forwardEndUserIdOptions}
                      formatLabel={(raw) => getForwardEndUserIdLabel(t, raw)}
                      placeholder={t('aiConfig.serviceProvider.forwardEndUserId')}
                      inputPlaceholder={t('aiConfig.serviceProvider.forwardEndUserId')}
                    />
                  </ConfigRow>

                  {forwardEndUserId === 'hashed' && (
                    <ConfigRow
                      label={
                        <LabelWithHelp
                          icon={<KeyRound className="w-3.5 h-3.5" />}
                          label={t('aiConfig.serviceProvider.endUserIdSalt')}
                          description={t('aiConfig.serviceProvider.endUserIdSaltHint')}
                        />
                      }
                    >
                      <ConfigField
                        fieldKey="end_user_id_salt"
                        field={{
                          type: 'password',
                          label: 'end_user_id_salt',
                          value: endUserIdSalt,
                          placeholder: t('aiConfig.serviceProvider.endUserIdSaltPlaceholder'),
                          description: '',
                        }}
                        showLabel={false}
                        onChange={(_k, v) => onChangeEndUserIdSalt(v as string)}
                      />
                    </ConfigRow>
                  )}

                  <ConfigRow
                    label={
                      <LabelWithHelp
                        icon={<Link2 className="w-3.5 h-3.5" />}
                        label={t('aiConfig.serviceProvider.sessionIdHeader')}
                        description={t('aiConfig.serviceProvider.sessionIdHeaderDesc')}
                      />
                    }
                  >
                    <InputWithDropdown
                      value={sessionIdHeader}
                      onChange={onChangeSessionIdHeader}
                      options={sessionIdHeaderOptions}
                      formatLabel={(raw) =>
                        raw ? raw : t('aiConfig.serviceProvider.sessionIdHeaderOff')
                      }
                      placeholder={t('aiConfig.serviceProvider.sessionIdHeaderPlaceholder')}
                      inputPlaceholder={t('aiConfig.serviceProvider.sessionIdHeaderPlaceholder')}
                    />
                  </ConfigRow>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 移动端底栏按钮（桌面端已固定在左侧 aside 底部） */}
        <DialogFooter className="lg:hidden shrink-0 pt-2 border-t border-border/40 gap-2">
          <Button variant="outline" onClick={handleClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={onSubmit}>{t('common.confirm')}</Button>
        </DialogFooter>

        {/* 弹窗内确认层：避免在玻璃 Dialog 上叠加第二个全屏 Radix modal Portal 与 backdrop-filter，
              从根源消除关闭确认框时连带关闭/隐藏外层弹窗及合成抖动的风险。 */}
        {unlockConfirmOpen && (
          <div
            className="absolute inset-0 z-30 flex items-center justify-center rounded-[inherit] bg-white/40 dark:bg-black/50 p-4"
            onClick={(e) => {
              e.stopPropagation();
              handleCancelUnlock();
            }}
          >
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="create-config-unlock-title"
              aria-describedby="create-config-unlock-desc"
              className="w-full max-w-[440px] rounded-xl border border-border/70 bg-background p-6 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="space-y-2 text-left">
                <h3
                  id="create-config-unlock-title"
                  className="flex items-center gap-2 text-lg font-semibold text-foreground"
                >
                  <Unlock className="w-4 h-4 text-primary shrink-0" />
                  {t('aiConfig.serviceProvider.presetUnlockTitle')}
                </h3>
                <p
                  id="create-config-unlock-desc"
                  className="text-sm text-muted-foreground leading-relaxed"
                >
                  {t('aiConfig.serviceProvider.presetUnlockDesc', {
                    name: selectedPreset?.name ?? '',
                  })}
                </p>
              </div>
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <Button
                  ref={unlockCancelBtnRef}
                  type="button"
                  variant="outline"
                  onClick={handleCancelUnlock}
                >
                  {t('common.cancel')}
                </Button>
                <Button type="button" onClick={handleConfirmUnlock}>
                  {t('aiConfig.serviceProvider.presetUnlockConfirm')}
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
