import { type ReactNode, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Cpu,
  Film,
  Fingerprint,
  Gauge,
  Globe,
  Hash,
  Key,
  KeyRound,
  Link2,
  Loader2,
  Network,
  Plug2,
  Search,
  Server,
  Settings,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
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
import { ModelSelectDropdown } from '@/components/ui/model-select-dropdown';
import { LabelWithHelp } from '@/components/ui/label-with-help';
import { ChipGroup } from '@/components/ui/MultiSelectChipGroup';
import { TabButtonGroup } from '@/components/ui/TabButtonGroup';
import { ProviderBrandIcon } from '@/components/ui/model-brand-icon';
import { getProviderLabel } from '@/lib/providerBrand';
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
import type { OpenAIConfigData, ProviderConfigOptions } from '@/lib/api';

type DialogSection = 'basic' | 'capabilities' | 'video' | 'network';

function ConfigRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 px-4 sm:px-5 py-3.5 sm:py-4 sm:grid sm:grid-cols-[minmax(180px,230px)_minmax(0,1fr)] sm:items-start sm:gap-4">
      <div className="min-w-0 sm:pt-2.5">{label}</div>
      <div className="min-w-0 space-y-1.5">{children}</div>
    </div>
  );
}

export interface EditConfigDialogProps {
  open: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
  configName: string;
  /**
   * 当前正在编辑的配置所属的 provider（`openai` / `anthropic` / `gemini` / `vertex` 等）。
   */
  editingConfigProvider: string;
  data: OpenAIConfigData | null;
  isLoading: boolean;
  isSaving: boolean;
  providerConfigOptions: ProviderConfigOptions | null;
  fetchedModels: string[];
  isFetching: boolean;
  baseUrlHasTrailingSlash: (url: string) => boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * 更新单个字段。`max_concurrency` 走 number、`max_tokens / usage_stats_mode`
   * 走 string、`model_support / api_key` 走 string[]。签名放宽到 unknown
   * 以同时容纳所有类型。
   */
  onChangeField: (field: keyof OpenAIConfigData, value: unknown) => void;
  onChangeModelEffort: (val: string) => void;
  onSave: () => void;
}

/**
 * 「编辑配置文件」Dialog。
 *
 * 采用与「向量存储与孤儿缓存管理」一致的左摘要导航 / 右独立滚动列表布局：
 * 桌面端锁定高度保证左右齐高；移动端自动退回单列流式布局。
 */
export function EditConfigDialog({
  open,
  t,
  configName,
  editingConfigProvider,
  data,
  isLoading,
  isSaving,
  providerConfigOptions,
  fetchedModels,
  isFetching,
  baseUrlHasTrailingSlash,
  onOpenChange,
  onChangeField,
  onChangeModelEffort,
  onSave,
}: EditConfigDialogProps) {
  const { language } = useLanguage();
  const showRaw = language !== 'en-US';
  const [activeSection, setActiveSection] = useState<DialogSection>('basic');

  useEffect(() => {
    if (open) {
      setActiveSection('basic');
    }
  }, [open]);

  const capabilities = getModelCapabilities(t);
  const options = providerConfigOptions?.options;
  const showBaseUrlWarning = data ? baseUrlHasTrailingSlash(data.base_url) : false;
  const isAnthropic = editingConfigProvider === 'anthropic';
  const isGemini = editingConfigProvider === 'gemini';
  const isVertex = editingConfigProvider === 'vertex';
  const isOpenAISeries = !isAnthropic && !isGemini && !isVertex;
  const vertexAuthMode = data?.auth_mode || 'api_key';
  const showGeminiBaseUrlSuffixHint = isGemini && !!data && hasGeminiBaseUrlSuffix(data.base_url);
  const hasVideoCapability =
    Array.isArray(data?.model_support) && data.model_support.includes('video');
  const showVideoSection = isOpenAISeries && hasVideoCapability;
  const effectiveSection: DialogSection =
    activeSection === 'video' && !showVideoSection ? 'capabilities' : activeSection;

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

  const forwardEndUserId = data?.forward_end_user_id || 'off';
  const videoInputFormat = data?.video_input_format || 'video_url';
  const modelSupportCount = Array.isArray(data?.model_support) ? data.model_support.length : 1;
  const apiKeyCount = Array.isArray(data?.api_key) ? data.api_key.length : 0;
  const providerBadgeLabel = getProviderLabel(editingConfigProvider);
  const showSummaryProviderBadge =
    configName.trim().toLowerCase() !== providerBadgeLabel.trim().toLowerCase();

  const navItems: Array<{
    id: DialogSection;
    label: string;
    icon: ReactNode;
    badge?: number | string;
  }> = [
    {
      id: 'basic',
      label: t('aiConfig.serviceProvider.sectionBasic'),
      icon: <Server className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'capabilities',
      label: t('aiConfig.serviceProvider.sectionCapabilities'),
      icon: <Gauge className="w-3.5 h-3.5 shrink-0" />,
      badge: modelSupportCount,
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] max-w-[95vw] max-h-[88dvh] lg:w-[75vw] lg:min-w-[min(94vw,1080px)] lg:max-w-[min(94vw,1800px)] lg:h-[75vh] lg:min-h-[min(86vh,680px)] flex flex-col gap-4 p-4 sm:p-6 glass-card">
        <DialogHeader className="shrink-0 pr-8">
          <DialogTitle className="flex items-center gap-2 text-xl font-bold">
            <Settings className="w-5 h-5 text-primary shrink-0" />
            <span className="truncate">{t('aiConfig.openaiConfig.editConfigTitle')}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground font-mono">
            {editingConfigProvider} ++ {configName}
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex flex-1 items-center justify-center py-16">
            <Loader2 className="w-7 h-7 animate-spin text-muted-foreground" />
          </div>
        ) : data ? (
          <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] gap-4 flex-1 min-h-0 overflow-y-auto lg:overflow-hidden">
            {/* 左侧：配置摘要、分区导航与操作 */}
            <aside className="flex flex-col gap-3 shrink-0 lg:h-full lg:min-h-0">
              <div className="rounded-lg border border-border/50 bg-background/40 p-3.5 space-y-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <ProviderBrandIcon
                    provider={editingConfigProvider}
                    size={22}
                    className="shrink-0 mt-0.5"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p
                        className="text-xs font-semibold text-foreground truncate"
                        title={configName}
                      >
                        {configName}
                      </p>
                      {showSummaryProviderBadge && (
                        <Badge variant="outline" className="h-4 px-1.5 text-[10px] shrink-0">
                          {providerBadgeLabel}
                        </Badge>
                      )}
                    </div>
                    <p
                      className="text-[11px] font-mono text-muted-foreground truncate"
                      title={data.base_url || undefined}
                    >
                      {data.base_url || '—'}
                    </p>
                  </div>
                </div>

                <div className="h-px bg-border/40" />

                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground shrink-0">
                      {t('aiConfig.serviceProvider.apiModel')}
                    </span>
                    <span
                      className="font-mono font-medium truncate max-w-[140px]"
                      title={data.model_name || undefined}
                    >
                      {data.model_name || '—'}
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
                      <span className="font-medium tabular-nums">{apiKeyCount}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground shrink-0">
                      {t('aiConfig.serviceProvider.maxConcurrency')}
                    </span>
                    <span className="font-medium tabular-nums">
                      {typeof data.max_concurrency === 'number' ? data.max_concurrency : '—'}
                    </span>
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

              <div className="hidden lg:flex lg:flex-col gap-2 lg:mt-auto">
                <Button
                  size="sm"
                  onClick={onSave}
                  disabled={isSaving}
                  className="w-full justify-center"
                >
                  {isSaving && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                  {t('common.save')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenChange(false)}
                  className="w-full justify-center"
                >
                  {t('common.cancel')}
                </Button>
              </div>
            </aside>

            {/* 右侧：与左侧等高的独立滚动列表 */}
            <div className="min-w-0 flex flex-col lg:min-h-0 overflow-hidden rounded-lg border border-border/50 bg-background/30">
              {/* 右侧顶部标题栏（非 sticky，避免在弹窗内嵌套 backdrop-blur） */}
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-border/50 bg-background/80">
                {effectiveSection === 'basic' && (
                  <div className="flex items-center gap-2 min-w-0">
                    <Server className="w-4 h-4 text-primary shrink-0" />
                    <span className="text-xs font-semibold truncate">
                      {t('aiConfig.serviceProvider.sectionBasic')}
                    </span>
                    <span className="hidden sm:inline text-[11px] text-muted-foreground truncate">
                      {t('aiConfig.serviceProvider.sectionBasicDesc')}
                    </span>
                  </div>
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

              <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
                {/* 基础与连接 */}
                {effectiveSection === 'basic' && (
                  <div className="divide-y divide-border/40">
                    {isVertex && (
                      <ConfigRow
                        label={
                          <LabelWithHelp
                            icon={<KeyRound className="w-3.5 h-3.5" />}
                            label={t('aiConfig.serviceProvider.vertexAuthMode')}
                            description={getVertexAuthModeDescription(t, vertexAuthMode)}
                          />
                        }
                      >
                        <TabButtonGroup
                          value={vertexAuthMode}
                          onValueChange={(val) => onChangeField('auth_mode', val)}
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

                    {isVertex && vertexAuthMode === 'service_account' && (
                      <>
                        <ConfigRow
                          label={
                            <LabelWithHelp
                              icon={<Hash className="w-3.5 h-3.5" />}
                              label={t('aiConfig.serviceProvider.vertexProject')}
                              description={t('aiConfig.serviceProvider.vertexProjectDesc')}
                            />
                          }
                        >
                          <Input
                            value={data.project || ''}
                            onChange={(e) => onChangeField('project', e.target.value)}
                            placeholder={t('aiConfig.serviceProvider.vertexProjectPlaceholder')}
                            className="h-10 text-sm"
                          />
                        </ConfigRow>

                        <ConfigRow
                          label={
                            <LabelWithHelp
                              icon={<Network className="w-3.5 h-3.5" />}
                              label={t('aiConfig.serviceProvider.vertexLocation')}
                              description={t('aiConfig.serviceProvider.vertexLocationDesc')}
                            />
                          }
                        >
                          <InputWithDropdown
                            value={data.location || 'global'}
                            onChange={(val) => onChangeField('location', val)}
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
                            value={data.service_account_json || ''}
                            onChange={(val) => onChangeField('service_account_json', val)}
                            onDetectedProjectId={(detected) => {
                              if (!(data.project || '').trim()) onChangeField('project', detected);
                            }}
                            placeholder={t(
                              'aiConfig.serviceProvider.vertexServiceAccountJsonPlaceholder',
                            )}
                          />
                        </ConfigRow>
                      </>
                    )}

                    <ConfigRow
                      label={
                        <LabelWithHelp
                          icon={<Globe className="w-3.5 h-3.5" />}
                          label={t('aiConfig.serviceProvider.apiBaseUrl')}
                          description={getApiBaseUrlDescription(t, editingConfigProvider)}
                        />
                      }
                    >
                      <InputWithDropdown
                        value={data.base_url}
                        onChange={(val) => onChangeField('base_url', val)}
                        options={options?.base_url || []}
                        placeholder={
                          isVertex
                            ? t('aiConfig.serviceProvider.vertexBaseUrlPlaceholder')
                            : '选择或输入 API Base URL'
                        }
                        inputPlaceholder={
                          isVertex
                            ? t('aiConfig.serviceProvider.vertexBaseUrlPlaceholder')
                            : '输入或选择 API Base URL'
                        }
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
                    </ConfigRow>

                    {(!isVertex || vertexAuthMode !== 'service_account') && (
                      <ConfigRow
                        label={
                          <LabelWithHelp
                            icon={<Key className="w-3.5 h-3.5" />}
                            label={t('aiConfig.serviceProvider.apiKey')}
                            description={
                              options?.api_key && options.api_key.length > 0
                                ? `输入调用凭证。支持配置多个密钥以均衡调用。${t('aiConfig.serviceProvider.apiKeyHint', { prefixes: options.api_key.join(', ') })}`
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
                            value: data.api_key || [],
                            placeholder: '输入 API 密钥（回车添加，支持多个）',
                            description: '',
                          }}
                          showLabel={false}
                          onChange={(_k, v) => onChangeField('api_key', v as string[])}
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
                        value={data.model_name}
                        onChange={(val) => onChangeField('model_name', val)}
                        presetOptions={options?.model_name || []}
                        discoveredModels={fetchedModels}
                        isFetching={isFetching}
                        placeholder="选择或输入模型名称"
                        inputPlaceholder="输入或选择模型名称"
                      />
                    </ConfigRow>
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
                        value={Array.isArray(data.model_support) ? data.model_support : ['text']}
                        onValueChange={(v) => onChangeField('model_support', v)}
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
                        value={data.model_effort || 'enable'}
                        onChange={(val) => onChangeModelEffort(val)}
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
                        value={typeof data.max_concurrency === 'number' ? data.max_concurrency : ''}
                        onChange={(val) => {
                          const parsed = parseInt(val, 10);
                          onChangeField('max_concurrency', Number.isNaN(parsed) ? 1 : parsed);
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
                          value={data.max_tokens || ''}
                          onChange={(val) => onChangeField('max_tokens', val)}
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
                            description={getVideoInputFormatDescription(t, videoInputFormat)}
                          />
                        }
                      >
                        <InputWithDropdown
                          value={videoInputFormat}
                          onChange={(val) => onChangeField('video_input_format', val)}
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
                              value={typeof data.video_fps === 'number' ? data.video_fps : 0}
                              onChange={(val) => {
                                const parsed = parseFloat(val);
                                onChangeField('video_fps', Number.isNaN(parsed) ? 0 : parsed);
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
                              value={
                                typeof data.video_inline_max_mb === 'number'
                                  ? data.video_inline_max_mb
                                  : 12
                              }
                              onChange={(val) => {
                                const parsed = parseInt(val, 10);
                                onChangeField(
                                  'video_inline_max_mb',
                                  Number.isNaN(parsed) ? 12 : parsed,
                                );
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
                                  data.video_url_passthrough || 'off',
                                )}
                              />
                            }
                          >
                            <InputWithDropdown
                              value={data.video_url_passthrough || 'off'}
                              onChange={(val) => onChangeField('video_url_passthrough', val)}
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
                                description={t(
                                  'aiConfig.serviceProvider.videoPartExtraDescription',
                                )}
                              />
                            }
                          >
                            <Input
                              value={data.video_part_extra || ''}
                              onChange={(e) => onChangeField('video_part_extra', e.target.value)}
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
                                data.request_method
                                  ? getRequestMethodDescription(t, data.request_method)
                                  : undefined
                              }
                            />
                          }
                        >
                          <InputWithDropdown
                            value={data.request_method || 'chat_completions'}
                            onChange={(val) => onChangeField('request_method', val)}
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
                            value={data.usage_stats_mode || 'auto'}
                            onChange={(val) => onChangeField('usage_stats_mode', val)}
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
                              description={getRemoteWebSearchDescription(
                                t,
                                data.remote_web_search || 'on',
                              )}
                            />
                          }
                        >
                          <InputWithDropdown
                            value={data.remote_web_search || 'on'}
                            onChange={(val) => onChangeField('remote_web_search', val)}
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
                            value={data.send_back_thinking || 'auto'}
                            onChange={(val) => onChangeField('send_back_thinking', val)}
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
                            description={getRemoteWebSearchDescription(
                              t,
                              data.remote_web_search || 'on',
                            )}
                          />
                        }
                      >
                        <InputWithDropdown
                          value={data.remote_web_search || 'on'}
                          onChange={(val) => onChangeField('remote_web_search', val)}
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
                          description={getForwardEndUserIdDescription(
                            t,
                            forwardEndUserId,
                            editingConfigProvider,
                          )}
                        />
                      }
                    >
                      <InputWithDropdown
                        value={forwardEndUserId}
                        onChange={(val) => onChangeField('forward_end_user_id', val)}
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
                            value: data.end_user_id_salt || '',
                            placeholder: t('aiConfig.serviceProvider.endUserIdSaltPlaceholder'),
                            description: '',
                          }}
                          showLabel={false}
                          onChange={(_k, v) => onChangeField('end_user_id_salt', v as string)}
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
                        value={data.session_id_header || ''}
                        onChange={(val) => onChangeField('session_id_header', val)}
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
        ) : (
          <div className="flex flex-1 items-center justify-center text-muted-foreground py-16">
            {t('aiConfig.openaiConfig.noConfig')}
          </div>
        )}

        {/* 移动端底栏按钮（桌面端已固定在左侧 aside 底部） */}
        <DialogFooter className="lg:hidden shrink-0 pt-2 border-t border-border/40 gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button onClick={onSave} disabled={isSaving}>
            {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
