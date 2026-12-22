import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  ChevronDown,
  ChevronUp,
  Cpu,
  Film,
  Fingerprint,
  Gauge,
  Hash,
  Info,
  Key,
  KeyRound,
  Network,
  Plus,
  Plug2,
  Search,
  Server,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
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
import { ModelBrandIcon, ProviderBrandIcon } from '@/components/ui/model-brand-icon';
import { getProviderLabel } from '@/lib/providerBrand';
import { useLanguage } from '@/contexts/LanguageContext';
import { passthroughRender } from '../shared/PassthroughOption';
import { getModelCapabilities } from '../constants.tsx';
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
 * provider 切换 OpenAI / Anthropic / Gemini 时，后端并不下发的字段会自动隐藏：
 *  - `embedding_model`：后端不下发，整体移除
 *  - `max_tokens`：仅 Anthropic 等 provider 暴露
 *  - `remote_web_search`：OpenAI / Anthropic 暴露
 *  - `usage_stats_mode` / `request_method` / `send_back_thinking`：仅 OpenAI 系列暴露
 *  - `forward_end_user_id` / `end_user_id_salt`：OpenAI / Anthropic / Gemini 均暴露
 *  - `video_*`：仅 OpenAI 系列且启用「视频分析」能力时暴露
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
  const selectedPresetId = selectedPreset?.id ?? null;
  useEffect(() => {
    if (selectedPresetId !== null) {
      setShowEndpointOverride(false);
    }
  }, [selectedPresetId]);
  useEffect(() => {
    if (!open) {
      setPresetCategory('all');
      setPresetSearch('');
      setShowEndpointOverride(false);
    }
  }, [open]);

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
        item.name.toLowerCase().includes(kw) ||
        item.vendor.toLowerCase().includes(kw) ||
        item.default_model.toLowerCase().includes(kw) ||
        item.recommended_models.some((m) => m.toLowerCase().includes(kw))
      );
    });
  }, [providerPresets, presetCategory, presetSearch]);
  const showManualProtocol = !selectedPreset || showEndpointOverride;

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

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onReset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-[760px] md:max-w-[820px] max-h-[88vh] flex flex-col p-6 glass-card">
        <DialogHeader className="shrink-0 pb-2 border-b border-border/40">
          <DialogTitle className="flex items-center gap-2 text-xl font-bold">
            <Plus className="w-5 h-5 text-primary" />
            {t('aiConfig.openaiConfig.createNew')}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {t('aiConfig.openaiConfig.createConfigAriaDesc')}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto pr-2 py-3 space-y-6">
          <div className="space-y-5">
            {/* 快速选择厂商 / 套餐预设 */}
            {providerPresets.length > 0 && (
              <div className="space-y-2.5 rounded-lg border border-border/50 bg-muted/20 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                    <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span>{t('aiConfig.serviceProvider.presetPickerTitle')}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {selectedPreset && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs gap-1"
                        onClick={() => setShowEndpointOverride((v) => !v)}
                      >
                        <SlidersHorizontal className="w-3 h-3" />
                        {showEndpointOverride
                          ? t('aiConfig.serviceProvider.presetHideEndpoint')
                          : t('aiConfig.serviceProvider.presetOverrideEndpoint')}
                        {showEndpointOverride ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant={selectedPreset ? 'outline' : 'secondary'}
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      onClick={() => {
                        onApplyPreset(null);
                        setShowEndpointOverride(true);
                      }}
                    >
                      {selectedPreset
                        ? t('aiConfig.serviceProvider.presetSwitch')
                        : t('aiConfig.serviceProvider.presetCustomProtocol')}
                    </Button>
                  </div>
                </div>

                {selectedPreset ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary/30 bg-background/70 px-3 py-2">
                      <ModelBrandIcon
                        modelName={selectedPreset.icon_model_hint}
                        provider={selectedPreset.provider}
                        size={20}
                        className="shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-foreground truncate">
                            {selectedPreset.name}
                          </span>
                          <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                            {getProviderLabel(selectedPreset.provider)}
                          </Badge>
                        </div>
                        <p className="text-[11px] font-mono text-muted-foreground truncate">
                          {selectedPreset.base_url || baseUrlPlaceholder}
                        </p>
                      </div>
                    </div>
                    {selectedPreset.note && (
                      <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-md px-2.5 py-1.5">
                        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{selectedPreset.note}</span>
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1">
                        {presetCategories.map((cat) => (
                          <Button
                            key={cat.id}
                            type="button"
                            variant={presetCategory === cat.id ? 'default' : 'outline'}
                            size="sm"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => setPresetCategory(cat.id)}
                          >
                            {cat.label}
                          </Button>
                        ))}
                      </div>
                      <div className="relative w-full sm:w-44">
                        <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                        <Input
                          value={presetSearch}
                          onChange={(e) => setPresetSearch(e.target.value)}
                          placeholder={t('aiConfig.serviceProvider.presetSearchPlaceholder')}
                          className="h-7 pl-6 text-xs"
                        />
                      </div>
                    </div>

                    {filteredPresets.length === 0 ? (
                      <p className="text-xs text-muted-foreground text-center py-4">
                        {t('aiConfig.serviceProvider.presetEmpty')}
                      </p>
                    ) : (
                      <div className="max-h-48 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 pr-1">
                        {filteredPresets.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => onApplyPreset(preset)}
                            className="flex items-center gap-2 rounded-md border border-border/50 bg-background/60 px-2.5 py-2 text-left transition-colors hover:border-primary/60 hover:bg-primary/5 min-w-0"
                          >
                            <ModelBrandIcon
                              modelName={preset.icon_model_hint}
                              provider={preset.provider}
                              size={18}
                              className="shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-medium text-foreground truncate">
                                {preset.name}
                              </div>
                              <div className="text-[10px] text-muted-foreground truncate">
                                {categoryLabelMap.get(preset.category) ?? preset.vendor} ·{' '}
                                {getProviderLabel(preset.provider)}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Provider 切换 */}
            {showManualProtocol && (
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  {t('aiConfig.providerConfig.provider')}
                </Label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <Button
                    type="button"
                    variant={provider === 'openai' ? 'default' : 'outline'}
                    size="sm"
                    className="gap-2 h-9 text-xs justify-center"
                    onClick={() => {
                      onChangeProvider('openai');
                      onFetchProviderConfigOptions('openai');
                    }}
                  >
                    <ProviderBrandIcon provider="openai" size={15} className="shrink-0" />
                    <span className="truncate">OpenAI 兼容</span>
                  </Button>
                  <Button
                    type="button"
                    variant={provider === 'anthropic' ? 'default' : 'outline'}
                    size="sm"
                    className="gap-2 h-9 text-xs justify-center"
                    onClick={() => {
                      onChangeProvider('anthropic');
                      onFetchProviderConfigOptions('anthropic');
                    }}
                  >
                    <ProviderBrandIcon provider="anthropic" size={15} className="shrink-0" />
                    <span className="truncate">Anthropic</span>
                  </Button>
                  <Button
                    type="button"
                    variant={provider === 'gemini' ? 'default' : 'outline'}
                    size="sm"
                    className="gap-2 h-9 text-xs justify-center"
                    onClick={() => {
                      onChangeProvider('gemini');
                      onFetchProviderConfigOptions('gemini');
                    }}
                  >
                    <ProviderBrandIcon provider="gemini" size={15} className="shrink-0" />
                    <span className="truncate">Gemini</span>
                  </Button>
                  <Button
                    type="button"
                    variant={provider === 'vertex' ? 'default' : 'outline'}
                    size="sm"
                    className="gap-2 h-9 text-xs justify-center"
                    onClick={() => {
                      onChangeProvider('vertex');
                      onFetchProviderConfigOptions('vertex');
                    }}
                  >
                    <ProviderBrandIcon provider="vertex" size={15} className="shrink-0" />
                    <span className="truncate">Vertex AI</span>
                  </Button>
                </div>
              </div>
            )}

            {/* 配置名称 */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground" htmlFor="configName">
                {t('aiConfig.openaiConfig.configName')}
              </Label>
              <Input
                id="configName"
                value={configName}
                onChange={(e) => {
                  setConfigName(e.target.value);
                  onChangeConfigName(e.target.value);
                }}
                placeholder={t('aiConfig.openaiConfig.configNamePlaceholder')}
                className="h-9 text-sm"
              />
            </div>

            {/* Vertex AI：认证方式与 IAM 参数 */}
            {isVertex && (
              <>
                <div className="space-y-1.5">
                  <LabelWithHelp
                    icon={<KeyRound className="w-3.5 h-3.5" />}
                    label={t('aiConfig.serviceProvider.vertexAuthMode')}
                    description={getVertexAuthModeDescription(t, vertexAuthMode)}
                  />
                  <InputWithDropdown
                    value={vertexAuthMode}
                    onChange={onChangeAuthMode}
                    options={vertexAuthModeOptions}
                    formatLabel={(raw) => getVertexAuthModeLabel(t, raw)}
                    placeholder={t('aiConfig.serviceProvider.vertexAuthMode')}
                    inputPlaceholder={t('aiConfig.serviceProvider.vertexAuthMode')}
                  />
                </div>

                {vertexAuthMode === 'service_account' && (
                  <>
                    <div className="grid grid-cols-2 gap-4 sm:gap-5">
                      <div className="space-y-1.5">
                        <LabelWithHelp
                          icon={<Hash className="w-3.5 h-3.5" />}
                          label={t('aiConfig.serviceProvider.vertexProject')}
                          description={t('aiConfig.serviceProvider.vertexProjectDesc')}
                        />
                        <Input
                          value={project}
                          onChange={(e) => onChangeProject(e.target.value)}
                          placeholder={t('aiConfig.serviceProvider.vertexProjectPlaceholder')}
                          className="h-9 text-sm"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <LabelWithHelp
                          icon={<Network className="w-3.5 h-3.5" />}
                          label={t('aiConfig.serviceProvider.vertexLocation')}
                          description={t('aiConfig.serviceProvider.vertexLocationDesc')}
                        />
                        <InputWithDropdown
                          value={location || 'global'}
                          onChange={onChangeLocation}
                          options={vertexLocationOptions}
                          placeholder={t('aiConfig.serviceProvider.vertexLocation')}
                          inputPlaceholder="global"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <LabelWithHelp
                        icon={<Key className="w-3.5 h-3.5" />}
                        label={t('aiConfig.serviceProvider.vertexServiceAccountJson')}
                        description={t('aiConfig.serviceProvider.vertexServiceAccountJsonDesc')}
                      />
                      <ConfigField
                        fieldKey="service_account_json"
                        field={{
                          type: 'password',
                          label: 'service_account_json',
                          value: serviceAccountJson,
                          placeholder: t(
                            'aiConfig.serviceProvider.vertexServiceAccountJsonPlaceholder',
                          ),
                          description: '',
                        }}
                        showLabel={false}
                        onChange={(_k, v) => onChangeServiceAccountJson(v as string)}
                      />
                    </div>
                  </>
                )}
              </>
            )}

            {/* API Base URL */}
            {showManualProtocol && (
              <div className="space-y-1.5">
                <LabelWithHelp
                  icon={<Server className="w-3.5 h-3.5" />}
                  label={t('aiConfig.serviceProvider.apiBaseUrl')}
                  description={getApiBaseUrlDescription(t, provider)}
                />
                <InputWithDropdown
                  value={baseUrl}
                  onChange={onChangeBaseUrl}
                  options={options?.base_url || []}
                  placeholder={isVertex ? baseUrlPlaceholder : '选择或输入 API Base URL'}
                  inputPlaceholder={baseUrlPlaceholder}
                  className={
                    showBaseUrlWarning ? 'border-red-500 text-red-600 dark:text-red-400' : undefined
                  }
                />
                {showBaseUrlWarning && (
                  <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1 mt-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {t('aiConfig.openaiConfig.baseUrlTrailingSlashWarning')}
                  </p>
                )}
                {showGeminiBaseUrlSuffixHint && (
                  <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1 mt-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {t('aiConfig.openaiConfig.geminiBaseUrlSuffixWarning')}
                  </p>
                )}
              </div>
            )}

            {/* API 密钥 */}
            {(!isVertex || vertexAuthMode !== 'service_account') && (
              <div className="space-y-1.5">
                <LabelWithHelp
                  icon={<Key className="w-3.5 h-3.5" />}
                  label={t('aiConfig.serviceProvider.apiKey')}
                  description={
                    apiKeyHintPrefixes.length > 0
                      ? `输入调用凭证。支持配置多个密钥以均衡调用。${t('aiConfig.serviceProvider.apiKeyHint', { prefixes: apiKeyHintPrefixes.join(', ') })}`
                      : '输入调用凭据，按回车添加多个密钥，支持多 Key 轮换与负载。'
                  }
                />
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
              </div>
            )}

            {/* 调用模型名称 */}
            <div className="space-y-1.5">
              <LabelWithHelp
                icon={<Cpu className="w-3.5 h-3.5" />}
                label={t('aiConfig.serviceProvider.apiModel')}
                description="指定调用模型的标识符。支持从厂商预设列表选择，也可从上游端点在线探测可用模型。"
              />
              <ModelSelectDropdown
                value={model}
                onChange={onChangeModel}
                presetOptions={mergedModelPresets}
                discoveredModels={fetchedModels}
                isFetching={isFetching}
                placeholder="选择或输入模型名称"
                inputPlaceholder={modelPlaceholder}
              />
            </div>
          </div>

          {/* 模型与推理 */}
          <div className="pt-6 border-t border-border/40 space-y-5">
            {/* 模型支持能力 */}
            <div className="space-y-1.5">
              <LabelWithHelp
                icon={<Sparkles className="w-3.5 h-3.5" />}
                label={t('aiConfig.serviceProvider.modelCapabilities')}
                description="显式声明当前模型具备的模态处理能力（看图、语音、视频等）。启用视频分析后可在下方进一步配置全模态视频输入参数。"
              />
              <ChipGroup
                options={capabilities}
                value={modelSupport}
                onValueChange={onChangeModelSupport}
              />
            </div>

            {/* OpenAI 系列：请求方式 + 思考等级 并排 */}
            {isOpenAISeries ? (
              <>
                <div className="grid grid-cols-2 gap-4 sm:gap-5">
                  <div className="space-y-1.5">
                    <LabelWithHelp
                      icon={<Plug2 className="w-3.5 h-3.5" />}
                      label={t('aiConfig.serviceProvider.requestMethod')}
                      description={
                        requestMethod ? getRequestMethodDescription(t, requestMethod) : undefined
                      }
                    />
                    <InputWithDropdown
                      value={requestMethod}
                      onChange={onChangeRequestMethod}
                      options={requestMethodOptions}
                      formatLabel={(raw) => getRequestMethodLabel(t, raw)}
                      placeholder={t('aiConfig.serviceProvider.requestMethod')}
                      inputPlaceholder={t('aiConfig.serviceProvider.requestMethod')}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <LabelWithHelp
                      icon={<Gauge className="w-3.5 h-3.5" />}
                      label={t('aiConfig.serviceProvider.modelEffort')}
                      description="模型的思考/推理深度档位。adaptive 不传参数由模型自行决定；enable/disable 显式控制；minimal~max 发送指定深度。"
                    />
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
                  </div>
                </div>

                <div className="space-y-1.5">
                  <LabelWithHelp
                    icon={<Hash className="w-3.5 h-3.5" />}
                    label={t('aiConfig.serviceProvider.maxConcurrency')}
                    description="单个配置允许同时进行的 LLM 请求数(1~12)。并发占满后新请求自动切换至备用(2nd)配置，实现负载均衡。"
                  />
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
                </div>
              </>
            ) : (
              /* Anthropic / Gemini 系列 */
              <>
                <div className="grid grid-cols-2 gap-4 sm:gap-5">
                  <div className="space-y-1.5">
                    <LabelWithHelp
                      icon={<Gauge className="w-3.5 h-3.5" />}
                      label={t('aiConfig.serviceProvider.modelEffort')}
                      description="模型的思考/推理深度档位。adaptive 不传参数由模型自行决定；enable/disable 显式控制；minimal~max 发送指定深度。"
                    />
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
                  </div>

                  <div className="space-y-1.5">
                    <LabelWithHelp
                      icon={<Hash className="w-3.5 h-3.5" />}
                      label={t('aiConfig.serviceProvider.maxConcurrency')}
                      description="单个配置允许同时进行的 LLM 请求数(1~12)。并发占满后新请求自动切换至备用(2nd)配置，实现负载均衡。"
                    />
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
                  </div>
                </div>

                {/* 仅 Anthropic：max_tokens */}
                {isAnthropic && (
                  <div className="space-y-1.5">
                    <LabelWithHelp
                      icon={<Hash className="w-3.5 h-3.5" />}
                      label={t('aiConfig.serviceProvider.maxTokens')}
                      description="Anthropic Messages API 单次响应的最大 Token 数限制。"
                    />
                    <InputWithDropdown
                      value={maxTokens}
                      onChange={onChangeMaxTokens}
                      options={maxTokensOptions}
                      placeholder={t('aiConfig.serviceProvider.maxTokens')}
                      inputPlaceholder={t('aiConfig.serviceProvider.maxTokens')}
                    />
                  </div>
                )}
              </>
            )}
          </div>

          {/* 全模态视频输入（仅 OpenAI 系列 且 勾选「视频分析」时才展示） */}
          {isOpenAISeries && hasVideoCapability && (
            <div className="pt-6 border-t border-border/40 space-y-5">
              <div className="text-xs text-muted-foreground bg-primary/5 border border-primary/20 rounded-md px-3 py-2 leading-relaxed">
                {t('aiConfig.serviceProvider.sectionVideoAlert')}
              </div>

              {/* 视频输入格式 */}
              <div className="space-y-1.5">
                <LabelWithHelp
                  icon={<Film className="w-3.5 h-3.5" />}
                  label={t('aiConfig.serviceProvider.videoInputFormat')}
                  description={getVideoInputFormatDescription(t, videoInputFormat || 'video_url')}
                />
                <InputWithDropdown
                  value={videoInputFormat || 'video_url'}
                  onChange={onChangeVideoInputFormat}
                  options={videoInputFormatOptions}
                  formatLabel={(raw) => getVideoInputFormatLabel(t, raw)}
                  placeholder={t('aiConfig.serviceProvider.videoInputFormat')}
                  inputPlaceholder={t('aiConfig.serviceProvider.videoInputFormat')}
                />
              </div>

              {/* 当选择 video_url 时展开全模态视频参数 */}
              {videoInputFormat === 'video_url' ? (
                <div className="space-y-5 pt-2 border-t border-border/20">
                  <div className="grid grid-cols-2 gap-4 sm:gap-5">
                    {/* 采样帧率 */}
                    <div className="space-y-1.5">
                      <LabelWithHelp
                        icon={<Gauge className="w-3.5 h-3.5" />}
                        label={t('aiConfig.serviceProvider.videoFps')}
                        description={t('aiConfig.serviceProvider.videoFpsDescription')}
                      />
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
                    </div>

                    {/* 内联大小上限 */}
                    <div className="space-y-1.5">
                      <LabelWithHelp
                        icon={<Hash className="w-3.5 h-3.5" />}
                        label={t('aiConfig.serviceProvider.videoInlineMaxMb')}
                        description={t('aiConfig.serviceProvider.videoInlineMaxMbDescription')}
                      />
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
                    </div>
                  </div>

                  {/* 公网 URL 直通 */}
                  <div className="space-y-1.5">
                    <LabelWithHelp
                      icon={<Network className="w-3.5 h-3.5" />}
                      label={t('aiConfig.serviceProvider.videoUrlPassthrough')}
                      description={getVideoUrlPassthroughDescription(
                        t,
                        videoUrlPassthrough || 'off',
                      )}
                    />
                    <InputWithDropdown
                      value={videoUrlPassthrough}
                      onChange={onChangeVideoUrlPassthrough}
                      options={videoUrlPassthroughOptions}
                      formatLabel={(raw) => getVideoUrlPassthroughLabel(t, raw)}
                      placeholder={t('aiConfig.serviceProvider.videoUrlPassthrough')}
                      inputPlaceholder={t('aiConfig.serviceProvider.videoUrlPassthrough')}
                    />
                  </div>

                  {/* 视频块额外参数 (JSON) */}
                  <div className="space-y-1.5">
                    <LabelWithHelp
                      icon={<Plug2 className="w-3.5 h-3.5" />}
                      label={t('aiConfig.serviceProvider.videoPartExtra')}
                      description={t('aiConfig.serviceProvider.videoPartExtraDescription')}
                    />
                    <Input
                      value={videoPartExtra}
                      onChange={(e) => onChangeVideoPartExtra(e.target.value)}
                      placeholder={t('aiConfig.serviceProvider.videoPartExtraPlaceholder')}
                      className="font-mono text-xs h-9"
                    />
                  </div>
                </div>
              ) : (
                <div className="text-xs text-muted-foreground/80 italic px-1">
                  {t('aiConfig.serviceProvider.videoFileModeHint')}
                </div>
              )}
            </div>
          )}

          {/* 协议与高级网络 */}
          <div className="pt-6 border-t border-border/40 space-y-5">
            {/* Anthropic：远端搜索 + 调用方标识透传 */}
            {isAnthropic && (
              <div className="grid grid-cols-2 gap-4 sm:gap-5">
                <div className="space-y-1.5">
                  <LabelWithHelp
                    icon={<Search className="w-3.5 h-3.5" />}
                    label={t('aiConfig.serviceProvider.remoteWebSearch')}
                    description={getRemoteWebSearchDescription(t, remoteWebSearch || 'on')}
                  />
                  <InputWithDropdown
                    value={remoteWebSearch}
                    onChange={onChangeRemoteWebSearch}
                    options={remoteWebSearchOptions}
                    formatLabel={(raw) => getRemoteWebSearchLabel(t, raw)}
                    placeholder={t('aiConfig.serviceProvider.remoteWebSearch')}
                    inputPlaceholder={t('aiConfig.serviceProvider.remoteWebSearch')}
                  />
                </div>

                <div className="space-y-1.5">
                  <LabelWithHelp
                    icon={<Fingerprint className="w-3.5 h-3.5" />}
                    label={t('aiConfig.serviceProvider.forwardEndUserId')}
                    description={getForwardEndUserIdDescription(t, forwardEndUserId, provider)}
                  />
                  <InputWithDropdown
                    value={forwardEndUserId}
                    onChange={onChangeForwardEndUserId}
                    options={forwardEndUserIdOptions}
                    formatLabel={(raw) => getForwardEndUserIdLabel(t, raw)}
                    placeholder={t('aiConfig.serviceProvider.forwardEndUserId')}
                    inputPlaceholder={t('aiConfig.serviceProvider.forwardEndUserId')}
                  />
                </div>
              </div>
            )}

            {/* Gemini / Vertex AI：调用方标识透传 */}
            {(isGemini || isVertex) && (
              <div className="space-y-1.5">
                <LabelWithHelp
                  icon={<Fingerprint className="w-3.5 h-3.5" />}
                  label={t('aiConfig.serviceProvider.forwardEndUserId')}
                  description={getForwardEndUserIdDescription(t, forwardEndUserId, provider)}
                />
                <InputWithDropdown
                  value={forwardEndUserId}
                  onChange={onChangeForwardEndUserId}
                  options={forwardEndUserIdOptions}
                  formatLabel={(raw) => getForwardEndUserIdLabel(t, raw)}
                  placeholder={t('aiConfig.serviceProvider.forwardEndUserId')}
                  inputPlaceholder={t('aiConfig.serviceProvider.forwardEndUserId')}
                />
              </div>
            )}

            {/* OpenAI 系列：流式 Usage + 远端搜索、思考回传 + 用户标识透传 */}
            {isOpenAISeries && (
              <>
                <div className="grid grid-cols-2 gap-4 sm:gap-5">
                  <div className="space-y-1.5">
                    <LabelWithHelp
                      icon={<TrendingUp className="w-3.5 h-3.5" />}
                      label={t('aiConfig.serviceProvider.usageStatsMode')}
                      description="流式响应中 usage 的解析模式：incremental（仅最后 chunk）或 cumulative（累计，如 SiliconFlow/vLLM）。auto 为自动探测。"
                    />
                    <InputWithDropdown
                      value={usageStatsMode}
                      onChange={onChangeUsageStatsMode}
                      options={usageStatsModeOptions}
                      formatLabel={(raw) => getUsageStatsModeLabel(t, raw)}
                      placeholder={t('aiConfig.serviceProvider.usageStatsMode')}
                      inputPlaceholder={t('aiConfig.serviceProvider.usageStatsMode')}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <LabelWithHelp
                      icon={<Search className="w-3.5 h-3.5" />}
                      label={t('aiConfig.serviceProvider.remoteWebSearch')}
                      description={getRemoteWebSearchDescription(t, remoteWebSearch || 'on')}
                    />
                    <InputWithDropdown
                      value={remoteWebSearch}
                      onChange={onChangeRemoteWebSearch}
                      options={remoteWebSearchOptions}
                      formatLabel={(raw) => getRemoteWebSearchLabel(t, raw)}
                      placeholder={t('aiConfig.serviceProvider.remoteWebSearch')}
                      inputPlaceholder={t('aiConfig.serviceProvider.remoteWebSearch')}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 sm:gap-5">
                  <div className="space-y-1.5">
                    <LabelWithHelp
                      icon={<Brain className="w-3.5 h-3.5" />}
                      label={t('aiConfig.serviceProvider.sendBackThinking')}
                      description="多轮对话中是否将历史上下文中的思考过程重新回发给模型。遇网关报错可置为 off。"
                    />
                    <InputWithDropdown
                      value={sendBackThinking}
                      onChange={onChangeSendBackThinking}
                      options={sendBackThinkingOptions}
                      formatLabel={(raw) => getSendBackThinkingLabel(t, raw)}
                      placeholder={t('aiConfig.serviceProvider.sendBackThinking')}
                      inputPlaceholder={t('aiConfig.serviceProvider.sendBackThinking')}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <LabelWithHelp
                      icon={<Fingerprint className="w-3.5 h-3.5" />}
                      label={t('aiConfig.serviceProvider.forwardEndUserId')}
                      description={getForwardEndUserIdDescription(t, forwardEndUserId, provider)}
                    />
                    <InputWithDropdown
                      value={forwardEndUserId}
                      onChange={onChangeForwardEndUserId}
                      options={forwardEndUserIdOptions}
                      formatLabel={(raw) => getForwardEndUserIdLabel(t, raw)}
                      placeholder={t('aiConfig.serviceProvider.forwardEndUserId')}
                      inputPlaceholder={t('aiConfig.serviceProvider.forwardEndUserId')}
                    />
                  </div>
                </div>
              </>
            )}

            {forwardEndUserId === 'hashed' && (
              <div className="space-y-1.5 rounded-lg border border-border/30 bg-muted/20 p-3">
                <LabelWithHelp
                  icon={<KeyRound className="w-3.5 h-3.5" />}
                  label={t('aiConfig.serviceProvider.endUserIdSalt')}
                  description={t('aiConfig.serviceProvider.endUserIdSaltHint')}
                />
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
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="shrink-0 pt-3 border-t border-border/40 gap-2">
          <Button
            variant="outline"
            onClick={() => {
              onReset();
              onOpenChange(false);
            }}
          >
            {t('common.cancel')}
          </Button>
          <Button onClick={onSubmit}>{t('common.confirm')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
