import * as React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  CloudUpload,
  Copy,
  HardDrive,
  Layers,
  Loader2,
  Play,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import { DynamicConfigPanel } from '@/components/config';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NumberInput } from '@/components/ui/number-input';
import { PluginIcon } from '@/components/ui/plugin-icon';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useLanguage } from '@/contexts/LanguageContext';
import type {
  ImageHostInstanceItem,
  ImageHostInstancePolicy,
  ImageHostRoutingPolicy,
  ImageHostTestResult,
  MediaHostKind,
  PluginConfigItem,
} from '@/lib/api';
import { cn } from '@/lib/utils';
import { isFieldValueEqual } from '../classifyGroups';
import { SmoothCollapse } from '../shared/Motion';
import { countModifiedConfigFields, formatMaxFileBytes } from './imageHostUtils';

interface ImageHostProviderCardProps {
  instance: ImageHostInstanceItem;
  policy: ImageHostInstancePolicy;
  originalPolicy?: ImageHostInstancePolicy;
  routing: ImageHostRoutingPolicy;
  weightShare: { percent: number; scope: 'tier' | 'global' } | null;
  configDraft: Record<string, PluginConfigItem>;
  originalConfig?: Record<string, PluginConfigItem>;
  labelDraft: string;
  originalLabel: string;
  isSavingConfig: boolean;
  isTesting: boolean;
  testResult?: ImageHostTestResult;
  onUpdatePolicy: (patch: Partial<ImageHostInstancePolicy>) => void;
  onUpdateConfigField: (fieldKey: string, value: unknown) => void;
  onUpdateLabel: (label: string) => void;
  onResetConfig: () => void;
  onSaveConfig: () => Promise<boolean>;
  onTest: () => Promise<unknown>;
  onResetCircuit: () => Promise<unknown>;
  onClone: () => void;
  onDelete: () => Promise<unknown>;
}

/** 等展开动画（300ms）结束后再滚动，否则测到的是收起态高度 */
const EXPAND_SCROLL_DELAY_MS = 320;

function renderSourceIcon(instance: ImageHostInstanceItem) {
  if (!instance.builtin) {
    return <PluginIcon pluginName={instance.plugin_name} className="h-5 w-5 shrink-0" />;
  }
  switch (instance.icon || instance.driver_name) {
    case 's3':
      return <Layers className="h-5 w-5 shrink-0 text-amber-500" />;
    case 'smms':
      return <CloudUpload className="h-5 w-5 shrink-0 text-sky-500" />;
    default:
      return <HardDrive className="h-5 w-5 shrink-0 text-emerald-500" />;
  }
}

/**
 * 托管账号列表中的单行（扁平行，不再是卡片套卡片）：
 * 身份与状态 → 调度参数与操作 → 可折叠的账号配置面板（与卡片左右齐平）。
 */
export function ImageHostProviderCard({
  instance,
  policy,
  originalPolicy,
  routing,
  weightShare,
  configDraft,
  originalConfig,
  labelDraft,
  originalLabel,
  isSavingConfig,
  isTesting,
  testResult,
  onUpdatePolicy,
  onUpdateConfigField,
  onUpdateLabel,
  onResetConfig,
  onSaveConfig,
  onTest,
  onResetCircuit,
  onClone,
  onDelete,
}: ImageHostProviderCardProps) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = React.useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = React.useState(false);
  const panelRef = React.useRef<HTMLDivElement>(null);

  const configDiffCount =
    countModifiedConfigFields(configDraft, originalConfig) +
    (!instance.is_default && labelDraft !== originalLabel ? 1 : 0);
  const isPolicyModified = Boolean(originalPolicy && !isFieldValueEqual(policy, originalPolicy));
  const hasConfigFields = Object.keys(configDraft).length > 0;
  const displayLabel = labelDraft || instance.label;

  const runtime = instance.runtime;
  const maxSizeLabel = formatMaxFileBytes(instance.capabilities.max_file_bytes);
  const isPriorityFocused = routing.strategy === 'priority';
  const isWeightFocused =
    routing.strategy === 'weighted_round_robin' ||
    routing.strategy === 'weighted_random' ||
    (routing.strategy === 'priority' && weightShare !== null);
  // 本地托管已有专属「定期清理本地图床」配置，此处仅对支持自动清理的远程源显示实例级开关
  const showAutoDeleteToggle =
    instance.capabilities.kind === 'remote' &&
    instance.capabilities.supports_delete &&
    instance.capabilities.supports_auto_delete;

  const getMediaKindLabel = (kind: MediaHostKind) => {
    switch (kind) {
      case 'image':
        return t('frameworkConfig.media.imageHost.kindImage');
      case 'video':
        return t('frameworkConfig.media.imageHost.kindVideo');
      case 'audio':
        return t('frameworkConfig.media.imageHost.kindAudio');
      default:
        return t('frameworkConfig.media.imageHost.kindFile');
    }
  };

  const metaParts: string[] = [
    instance.builtin
      ? t('frameworkConfig.media.imageHost.sourceBuiltinTag', { name: instance.driver_name })
      : t('frameworkConfig.media.imageHost.sourcePluginTag', {
          plugin: instance.plugin_name,
          name: instance.driver_name,
        }),
    instance.capabilities.kind === 'remote'
      ? t('frameworkConfig.media.imageHost.kindRemote')
      : t('frameworkConfig.media.imageHost.kindLocal'),
    instance.capabilities.supported_media_kinds.map(getMediaKindLabel).join(' / '),
  ];
  if (maxSizeLabel) metaParts.push(`≤ ${maxSizeLabel}`);
  const isSyncedPrimary = instance.is_default && instance.source_kind === 'plugin_config';

  const renderHealthBadge = () => {
    if (!instance.configured) {
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <Badge
              variant="outline"
              className="gap-1 border-muted-foreground/30 text-[11px] font-normal text-muted-foreground"
            >
              <AlertTriangle className="h-3 w-3 text-amber-500" />
              <span>{t('frameworkConfig.media.imageHost.statusUnconfigured')}</span>
            </Badge>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            {instance.config_issue || t('frameworkConfig.media.imageHost.statusUnconfiguredHint')}
          </TooltipContent>
        </Tooltip>
      );
    }

    if (runtime.circuit_state === 'open') {
      return (
        <div className="flex items-center gap-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge
                variant="destructive"
                className="gap-1 bg-destructive/15 text-[11px] text-destructive hover:bg-destructive/20"
              >
                <ShieldAlert className="h-3 w-3" />
                <span>
                  {t('frameworkConfig.media.imageHost.statusCircuitOpen', {
                    sec: runtime.cooldown_remaining_sec,
                  })}
                </span>
              </Badge>
            </TooltipTrigger>
            <TooltipContent className="max-w-sm break-words">
              {runtime.last_error || t('frameworkConfig.media.imageHost.circuitOpenHint')}
            </TooltipContent>
          </Tooltip>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void onResetCircuit()}
            className="h-6 px-2 text-[11px]"
          >
            {t('frameworkConfig.media.imageHost.resetCircuitNow')}
          </Button>
        </div>
      );
    }

    if (runtime.circuit_state === 'half_open') {
      return (
        <Badge
          variant="outline"
          className="gap-1 border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-600 dark:text-amber-300"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          <span>{t('frameworkConfig.media.imageHost.statusHalfOpen')}</span>
        </Badge>
      );
    }

    const rateText =
      runtime.success_rate != null ? `${Math.round(runtime.success_rate * 100)}%` : null;
    const latencyText = runtime.avg_latency_ms != null ? `${runtime.avg_latency_ms}ms` : null;

    return (
      <Badge
        variant="outline"
        className="gap-1.5 border-emerald-500/35 bg-emerald-500/10 text-[11px] text-emerald-700 dark:text-emerald-300"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        <span>{t('frameworkConfig.media.imageHost.statusHealthy')}</span>
        {(rateText || latencyText) && (
          <span className="opacity-80 tabular-nums">
            · {[rateText, latencyText].filter(Boolean).join(' · ')}
          </span>
        )}
      </Badge>
    );
  };

  const handleToggleEnabled = (checked: boolean) => {
    onUpdatePolicy({ enabled: checked });
    if (!hasConfigFields) return;
    if (checked && !instance.configured) {
      setExpanded(true);
      window.setTimeout(() => {
        panelRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }, EXPAND_SCROLL_DELAY_MS);
    } else if (!checked) {
      setExpanded(false);
    }
  };

  const handleSaveAndTest = async () => {
    if (configDiffCount > 0) {
      const ok = await onSaveConfig();
      if (!ok) return;
    }
    await onTest();
  };

  return (
    <div>
      {/* 身份行：图标 + 名称/元信息 + 状态 + 启用开关（开关永远钉在右上角） */}
      <div className="flex items-start gap-3">
        <div
          className={cn(
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border/45 bg-muted/40 transition-[opacity,filter] duration-300',
            !policy.enabled && 'opacity-60 grayscale',
          )}
        >
          {renderSourceIcon(instance)}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <span
                  className={cn(
                    'min-w-0 truncate text-sm font-semibold transition-colors duration-300',
                    policy.enabled ? 'text-foreground' : 'text-muted-foreground',
                  )}
                >
                  {displayLabel}
                </span>
                {(configDiffCount > 0 || isPolicyModified) && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Badge
                        variant="secondary"
                        className="h-5 shrink-0 border border-primary/30 bg-primary/10 px-1.5 text-[10px] font-medium"
                      >
                        {configDiffCount > 0
                          ? t('frameworkConfig.progressive.modifiedCount', {
                              count: configDiffCount,
                            })
                          : t('frameworkConfig.media.imageHost.policyPendingBadge')}
                      </Badge>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-xs">
                      {configDiffCount > 0
                        ? t('frameworkConfig.media.imageHost.configPendingHint')
                        : t('frameworkConfig.media.imageHost.policyPendingHint')}
                    </TooltipContent>
                  </Tooltip>
                )}
              </div>

              <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-4 text-muted-foreground">
                {metaParts.map((part, idx) => (
                  <React.Fragment key={idx}>
                    {idx > 0 && <span className="opacity-50">·</span>}
                    <span>{part}</span>
                  </React.Fragment>
                ))}
                {isSyncedPrimary && (
                  <>
                    <span className="opacity-50">·</span>
                    <span className="text-primary/80">
                      {t('frameworkConfig.media.imageHost.syncedPrimaryBadge')}
                    </span>
                  </>
                )}
              </p>

              <code className="block truncate font-mono text-[10px] leading-4 text-muted-foreground/70">
                {instance.instance_id}
              </code>
            </div>

            <div className="flex shrink-0 items-center gap-2.5 pt-0.5">
              <div className="hidden sm:flex">{renderHealthBadge()}</div>
              <Switch
                checked={policy.enabled}
                onCheckedChange={handleToggleEnabled}
                aria-label={displayLabel}
              />
            </div>
          </div>

          <div className="mt-2 flex sm:hidden">{renderHealthBadge()}</div>
        </div>
      </div>

      {/* 调度行：启用时显示优先级/权重，未启用时同高度换成一行说明，切换开关零跳动 */}
      <div className="mt-3 flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
        {policy.enabled ? (
          <div
            key="schedule"
            className="grid min-h-8 grid-cols-2 items-center gap-2 animate-in fade-in duration-200 sm:flex sm:flex-wrap sm:gap-x-4"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={cn(
                  'shrink-0 whitespace-nowrap text-xs font-medium',
                  isPriorityFocused ? 'text-primary' : 'text-muted-foreground',
                )}
              >
                {t('frameworkConfig.media.imageHost.priorityLabel')}
              </span>
              <NumberInput
                compact
                min={1}
                max={9999}
                step={10}
                value={String(policy.priority)}
                onValueChange={(next) => {
                  const n = Math.round(Number(next));
                  if (!Number.isNaN(n) && n >= 1) onUpdatePolicy({ priority: n });
                }}
                containerClassName="min-w-0 flex-1 sm:w-28 sm:flex-none"
              />
            </div>

            <div className="flex min-w-0 items-center gap-2">
              <span
                className={cn(
                  'shrink-0 whitespace-nowrap text-xs font-medium',
                  isWeightFocused ? 'text-primary' : 'text-muted-foreground',
                )}
              >
                {t('frameworkConfig.media.imageHost.weightLabel')}
              </span>
              <NumberInput
                compact
                min={1}
                max={1000}
                step={10}
                value={String(policy.weight)}
                onValueChange={(next) => {
                  const n = Math.round(Number(next));
                  if (!Number.isNaN(n) && n >= 1) onUpdatePolicy({ weight: n });
                }}
                containerClassName="min-w-0 flex-1 sm:w-28 sm:flex-none"
              />
            </div>

            {showAutoDeleteToggle && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="col-span-2 flex items-center gap-2 sm:col-span-1">
                    <span className="whitespace-nowrap text-xs font-medium text-muted-foreground">
                      {t('frameworkConfig.media.imageHost.instanceAutoDeleteLabel')}
                    </span>
                    <Switch
                      checked={policy.auto_delete !== false}
                      onCheckedChange={(v) => onUpdatePolicy({ auto_delete: v })}
                      aria-label={t('frameworkConfig.media.imageHost.instanceAutoDeleteLabel')}
                    />
                  </div>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">
                  {t('frameworkConfig.media.imageHost.instanceAutoDeleteHelp')}
                </TooltipContent>
              </Tooltip>
            )}

            {weightShare && (
              <span className="col-span-2 text-[11px] tabular-nums text-muted-foreground">
                {weightShare.scope === 'tier'
                  ? t('frameworkConfig.media.imageHost.tierShareBadge', {
                      priority: policy.priority,
                      percent: weightShare.percent,
                    })
                  : t('frameworkConfig.media.imageHost.globalShareBadge', {
                      percent: weightShare.percent,
                    })}
              </span>
            )}
          </div>
        ) : (
          <p
            key="disabled"
            className="flex min-h-8 items-center text-xs text-muted-foreground animate-in fade-in duration-200"
          >
            {t('frameworkConfig.media.imageHost.disabledRowHint')}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-1.5 md:justify-end">
          {testResult && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium',
                    testResult.ok
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'bg-destructive/10 text-destructive',
                  )}
                >
                  {testResult.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {testResult.ok
                      ? `${testResult.latency_ms}ms${testResult.deleted ? ` · ${t('frameworkConfig.media.imageHost.testCleaned')}` : ''}`
                      : t('frameworkConfig.media.imageHost.testFailedShort')}
                  </span>
                </span>
              </TooltipTrigger>
              <TooltipContent className="max-w-sm break-all">
                {testResult.ok ? testResult.url || 'OK' : testResult.error}
              </TooltipContent>
            </Tooltip>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleSaveAndTest()}
            disabled={isTesting || isSavingConfig}
            className="h-8 flex-1 gap-1 px-2.5 text-xs sm:flex-none"
          >
            {isTesting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            <span>
              {configDiffCount > 0
                ? t('frameworkConfig.media.imageHost.saveAndTest')
                : t('frameworkConfig.media.imageHost.testUpload')}
            </span>
          </Button>

          {instance.supports_multi_profile && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClone}
              className="h-8 flex-1 gap-1 px-2.5 text-xs sm:flex-none"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>{t('frameworkConfig.media.imageHost.cloneAccount')}</span>
            </Button>
          )}

          {hasConfigFields && (
            <Button
              type="button"
              variant={expanded ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className="h-8 flex-1 gap-1 px-2.5 text-xs sm:flex-none"
            >
              <span>
                {expanded
                  ? t('frameworkConfig.progressive.collapse')
                  : t('frameworkConfig.media.imageHost.expandConfig')}
              </span>
              <ChevronDown
                className={cn(
                  'h-3.5 w-3.5 transition-transform duration-300',
                  expanded && 'rotate-180',
                )}
              />
            </Button>
          )}

          {!instance.is_default && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setConfirmDeleteOpen(true)}
              className="h-8 w-8 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              title={t('frameworkConfig.media.imageHost.deleteAccount')}
              aria-label={t('frameworkConfig.media.imageHost.deleteAccount')}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* 账号配置：与账号行全宽对齐的浅底内嵌区 */}
      {hasConfigFields && (
        <SmoothCollapse open={expanded} innerClassName="pt-3.5">
          <div
            ref={panelRef}
            className="space-y-4 rounded-lg border border-border/50 bg-muted/20 p-4"
          >
            {!instance.is_default && (
              <div className="max-w-sm space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  {t('frameworkConfig.media.imageHost.accountNameLabel')}
                </label>
                <Input
                  value={labelDraft}
                  onChange={(e) => onUpdateLabel(e.target.value)}
                  className="h-9 bg-background/70"
                />
              </div>
            )}

            <DynamicConfigPanel
              config={configDraft}
              configId={instance.instance_id}
              onChange={(_cid, key, val) => onUpdateConfigField(key, val)}
            />

            <div className="flex flex-col gap-2.5 border-t border-border/40 pt-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-[11px] text-muted-foreground">
                {t('frameworkConfig.media.imageHost.hotReloadHint')}
              </span>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center [&>*:last-child:nth-child(odd)]:col-span-2">
                {configDiffCount > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onResetConfig}
                    disabled={isSavingConfig}
                    className="h-8 gap-1 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{t('frameworkConfig.progressive.resetSection')}</span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleSaveAndTest()}
                  disabled={isSavingConfig || isTesting}
                  className="h-8 gap-1 text-xs"
                >
                  {isTesting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  <span>{t('frameworkConfig.media.imageHost.saveAndTest')}</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void onSaveConfig()}
                  disabled={configDiffCount === 0 || isSavingConfig}
                  className="button-solid h-8 gap-1 text-xs"
                >
                  {isSavingConfig ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>{t('frameworkConfig.media.imageHost.saveHotReload')}</span>
                </Button>
              </div>
            </div>
          </div>
        </SmoothCollapse>
      )}

      <AlertDialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('frameworkConfig.media.imageHost.deleteConfirmTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('frameworkConfig.media.imageHost.deleteConfirmDesc', {
                label: instance.label,
                id: instance.instance_id,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmDeleteOpen(false);
                void onDelete();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
