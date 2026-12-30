import * as React from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CloudUpload,
  Layers,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { GlassAlert } from '@/components/ui/glass-alert';
import { NumberInput } from '@/components/ui/number-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useLanguage } from '@/contexts/LanguageContext';
import type {
  ImageHostFinalFallbackMode,
  ImageHostInstanceItem,
  ImageHostRoutingStrategy,
} from '@/lib/api';
import { pageStackClass } from '@/components/layout/PinnedPage';
import { cn } from '@/lib/utils';
import type { ImageHostsController } from '../hooks/useImageHosts';
import { FlipList, SmoothCollapse } from '../shared/Motion';
import {
  FIELD_GRID_CLASS,
  FieldShell,
  ProgressiveSectionCard,
  SWITCH_GRID_CLASS,
  SwitchTile,
} from '../shared/ProgressivePrimitives';
import { ImageHostCreateDialog } from './ImageHostCreateDialog';
import { ImageHostProviderCard } from './ImageHostProviderCard';
import {
  computeWeightSharePercent,
  filterInstances,
  type InstanceFilterMode,
  sortInstancesForDisplay,
} from './imageHostUtils';

interface ImageHostSectionProps {
  controller: ImageHostsController;
  remoteDependentPlatforms: string[];
}

export function ImageHostSection({ controller, remoteDependentPlatforms }: ImageHostSectionProps) {
  const { t } = useLanguage();
  const [filterMode, setFilterMode] = React.useState<InstanceFilterMode>('all');
  const [createDialogOpen, setCreateDialogOpen] = React.useState(false);
  const [createDriverKey, setCreateDriverKey] = React.useState<string | null>(null);
  const [cloneSource, setCloneSource] = React.useState<ImageHostInstanceItem | null>(null);

  const { overview, policyDraft, originalPolicy } = controller;

  const instances = React.useMemo(() => overview?.instances ?? [], [overview?.instances]);
  const drivers = React.useMemo(() => overview?.drivers ?? [], [overview?.drivers]);
  const orphans = React.useMemo(
    () => overview?.orphaned_instances ?? [],
    [overview?.orphaned_instances],
  );
  const policyMap = React.useMemo(() => policyDraft?.instances ?? {}, [policyDraft?.instances]);
  const savedPolicyMap = React.useMemo(
    () => originalPolicy?.instances ?? {},
    [originalPolicy?.instances],
  );

  const enabledInstances = React.useMemo(
    () => instances.filter((i) => (policyMap[i.instance_id] ?? i.policy).enabled),
    [instances, policyMap],
  );
  const openCircuitCount = React.useMemo(
    () => enabledInstances.filter((i) => i.runtime.circuit_state === 'open').length,
    [enabledInstances],
  );
  const readyRemoteCount = React.useMemo(
    () => enabledInstances.filter((i) => i.capabilities.kind === 'remote' && i.configured).length,
    [enabledInstances],
  );
  // 按已保存状态排序：编辑时行不会从指针下跳走，保存后再平滑重排
  const hasPluginInstances = React.useMemo(() => instances.some((i) => !i.builtin), [instances]);
  // 没有插件账号时「框架内置」与「全部」等价，隐藏后旧选中值回落到「全部」
  const activeFilter: InstanceFilterMode =
    !hasPluginInstances && (filterMode === 'builtin' || filterMode === 'plugin')
      ? 'all'
      : filterMode;
  const visibleInstances = React.useMemo(
    () =>
      sortInstancesForDisplay(filterInstances(instances, policyMap, activeFilter), savedPolicyMap),
    [activeFilter, instances, policyMap, savedPolicyMap],
  );
  const hasPendingReorder = React.useMemo(() => {
    const orderOf = (map: typeof policyMap) =>
      sortInstancesForDisplay(instances, map)
        .map((i) => i.instance_id)
        .join('|');
    return orderOf(policyMap) !== orderOf(savedPolicyMap);
  }, [instances, policyMap, savedPolicyMap]);
  const filterCounts = React.useMemo(
    () => ({
      all: instances.length,
      enabled: filterInstances(instances, policyMap, 'enabled').length,
      builtin: filterInstances(instances, policyMap, 'builtin').length,
      plugin: filterInstances(instances, policyMap, 'plugin').length,
    }),
    [instances, policyMap],
  );

  if (controller.isLoading) {
    return (
      <div className={pageStackClass}>
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    );
  }

  if (controller.loadError || !overview || !policyDraft) {
    return (
      <GlassAlert tone="warning" icon={AlertTriangle}>
        <div className="flex w-full items-center justify-between gap-3">
          <span className="text-xs sm:text-sm">
            {controller.loadError || t('frameworkConfig.loadFailed')}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void controller.refresh()}
            className="h-8 gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{t('common.refresh')}</span>
          </Button>
        </div>
      </GlassAlert>
    );
  }

  const enablePicSrv = policyDraft.enable_pic_srv;
  const routing = policyDraft.routing;
  const cb = policyDraft.circuit_breaker;
  const cleanup = policyDraft.cleanup;
  const hasMultiDrivers = drivers.some((d) => d.supports_multi_profile);
  const hasDisabledConflict = !enablePicSrv && remoteDependentPlatforms.length > 0;
  const hasNoReadyRemoteConflict =
    enablePicSrv && readyRemoteCount === 0 && remoteDependentPlatforms.length > 0;
  const filterOptions: ReadonlyArray<readonly [InstanceFilterMode, string]> = [
    ['all', t('frameworkConfig.media.imageHost.filterAll')],
    ['enabled', t('frameworkConfig.media.imageHost.filterEnabled')],
    ...(hasPluginInstances
      ? ([
          ['builtin', t('frameworkConfig.media.imageHost.filterBuiltin')],
          ['plugin', t('frameworkConfig.media.imageHost.filterPlugin')],
        ] as const)
      : []),
  ];

  const openCreate = (dk: string | null) => {
    setCloneSource(null);
    setCreateDriverKey(dk);
    setCreateDialogOpen(true);
  };

  const openClone = (inst: ImageHostInstanceItem) => {
    setCloneSource(inst);
    setCreateDriverKey(inst.driver_key);
    setCreateDialogOpen(true);
  };

  return (
    <div>
      {/* 卡片 1：固定锚定在顶部，切换开关时位置永不跳动 */}
      <ProgressiveSectionCard
        icon={<CloudUpload className="h-5 w-5" />}
        title={t('frameworkConfig.media.imageHost.sectionTitle')}
        help={t('frameworkConfig.media.imageHost.sectionHelp')}
        changedCount={controller.policyChangedCount}
        onResetSection={controller.resetPolicy}
        masterSwitch={{
          checked: enablePicSrv,
          onCheckedChange: controller.setEnablePicSrv,
          collapsedHint: t('frameworkConfig.media.picSrvCollapsedHint'),
          collapsedNotice: hasDisabledConflict ? (
            <GlassAlert tone="warning" icon={AlertTriangle}>
              <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold sm:text-sm">
                    {t('frameworkConfig.media.conflictTitle')}
                  </p>
                  <p className="mt-0.5 truncate text-xs opacity-90">
                    {t('frameworkConfig.media.conflictDesc', {
                      platforms: remoteDependentPlatforms.slice(0, 4).join(' / '),
                      count: remoteDependentPlatforms.length,
                    })}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => controller.setEnablePicSrv(true)}
                  className="button-solid h-9 shrink-0 self-start whitespace-nowrap text-xs sm:self-auto"
                >
                  {t('frameworkConfig.media.enablePicSrvNow')}
                </Button>
              </div>
            </GlassAlert>
          ) : undefined,
        }}
        headerExtra={
          <div className="flex items-center gap-1.5">
            <Badge variant="secondary" className="hidden h-6 px-2 text-[11px] sm:inline-flex">
              {t('frameworkConfig.media.imageHost.enabledSummary', {
                enabled: enabledInstances.length,
                total: instances.length,
              })}
            </Badge>
            {openCircuitCount > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void controller.resetCircuit(undefined)}
                title={t('frameworkConfig.media.imageHost.resetAllCircuits', {
                  count: openCircuitCount,
                })}
                className="h-7 gap-1 border-destructive/40 px-2 text-[11px] text-destructive hover:bg-destructive/10"
              >
                <ShieldAlert className="h-3 w-3" />
                <span className="hidden sm:inline">
                  {t('frameworkConfig.media.imageHost.resetAllCircuits', {
                    count: openCircuitCount,
                  })}
                </span>
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => void controller.refresh()}
              disabled={controller.isRefreshing}
              className="h-7 w-7"
              title={t('common.refresh')}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', controller.isRefreshing && 'animate-spin')} />
            </Button>
          </div>
        }
      >
        {hasNoReadyRemoteConflict && (
          <GlassAlert tone="warning" icon={AlertTriangle}>
            <p className="text-xs sm:text-sm">
              {t('frameworkConfig.media.imageHost.noReadyRemoteAlert', {
                count: remoteDependentPlatforms.length,
              })}
            </p>
          </GlassAlert>
        )}

        <div className={FIELD_GRID_CLASS}>
          <FieldShell
            label={t('frameworkConfig.media.imageHost.strategyLabel')}
            help={t('frameworkConfig.media.imageHost.strategyHelp')}
          >
            <Select
              value={routing.strategy}
              onValueChange={(v) =>
                controller.updateRouting('strategy', v as ImageHostRoutingStrategy)
              }
            >
              <SelectTrigger className="h-10 bg-background/60">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="priority">
                  {t('frameworkConfig.media.imageHost.strategyPriority')}
                </SelectItem>
                <SelectItem value="round_robin">
                  {t('frameworkConfig.media.imageHost.strategyRoundRobin')}
                </SelectItem>
                <SelectItem value="weighted_round_robin">
                  {t('frameworkConfig.media.imageHost.strategyWeightedRR')}
                </SelectItem>
                <SelectItem value="random">
                  {t('frameworkConfig.media.imageHost.strategyRandom')}
                </SelectItem>
                <SelectItem value="weighted_random">
                  {t('frameworkConfig.media.imageHost.strategyWeightedRandom')}
                </SelectItem>
              </SelectContent>
            </Select>
          </FieldShell>

          <FieldShell
            label={t('frameworkConfig.media.imageHost.finalFallbackLabel')}
            help={t('frameworkConfig.media.imageHost.finalFallbackHelp')}
          >
            <Select
              value={routing.final_fallback}
              onValueChange={(v) =>
                controller.updateRouting('final_fallback', v as ImageHostFinalFallbackMode)
              }
            >
              <SelectTrigger className="h-10 bg-background/60">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="base64">
                  {t('frameworkConfig.media.imageHost.fallbackBase64')}
                </SelectItem>
                <SelectItem value="local">
                  {t('frameworkConfig.media.imageHost.fallbackLocal')}
                </SelectItem>
                <SelectItem value="error">
                  {t('frameworkConfig.media.imageHost.fallbackError')}
                </SelectItem>
              </SelectContent>
            </Select>
          </FieldShell>

          <FieldShell
            label={t('frameworkConfig.media.imageHost.timeoutSecLabel')}
            help={t('frameworkConfig.media.imageHost.timeoutSecHelp')}
          >
            <NumberInput
              min={1}
              max={300}
              step={5}
              suffix="s"
              value={String(routing.timeout_sec)}
              onValueChange={(next) => {
                const n = Number(next);
                if (!Number.isNaN(n) && n >= 1) controller.updateRouting('timeout_sec', n);
              }}
            />
          </FieldShell>
        </div>

        <div className={cn(SWITCH_GRID_CLASS, 'border-t border-border/40 pt-4')}>
          <SwitchTile
            label={t('frameworkConfig.media.imageHost.failoverLabel')}
            help={t('frameworkConfig.media.imageHost.failoverHelp')}
            checked={routing.failover_enabled}
            onCheckedChange={(v) => controller.updateRouting('failover_enabled', v)}
          >
            <FieldShell label={t('frameworkConfig.media.imageHost.maxAttemptsLabel')}>
              <NumberInput
                min={1}
                max={10}
                step={1}
                value={String(routing.max_attempts)}
                onValueChange={(next) => {
                  const n = Math.round(Number(next));
                  if (!Number.isNaN(n) && n >= 1) controller.updateRouting('max_attempts', n);
                }}
              />
            </FieldShell>
          </SwitchTile>

          <SwitchTile
            label={t('frameworkConfig.media.imageHost.circuitBreakerLabel')}
            help={t('frameworkConfig.media.imageHost.circuitBreakerHelp')}
            checked={cb.enabled}
            onCheckedChange={(v) => controller.updateCircuitBreaker('enabled', v)}
            className="lg:col-span-2"
          >
            <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:gap-x-6">
              <FieldShell label={t('frameworkConfig.media.imageHost.cbFailThreshold')}>
                <NumberInput
                  min={1}
                  max={50}
                  step={1}
                  value={String(cb.failure_threshold)}
                  onValueChange={(next) => {
                    const n = Math.round(Number(next));
                    if (!Number.isNaN(n) && n >= 1) {
                      controller.updateCircuitBreaker('failure_threshold', n);
                    }
                  }}
                />
              </FieldShell>

              <FieldShell label={t('frameworkConfig.media.imageHost.cbCooldownSec')}>
                <NumberInput
                  min={5}
                  max={86400}
                  step={10}
                  suffix="s"
                  value={String(cb.cooldown_sec)}
                  onValueChange={(next) => {
                    const n = Math.round(Number(next));
                    if (!Number.isNaN(n) && n >= 5) {
                      controller.updateCircuitBreaker('cooldown_sec', n);
                    }
                  }}
                />
              </FieldShell>
            </div>
          </SwitchTile>
        </div>

        <div className={cn(FIELD_GRID_CLASS, 'border-t border-border/40 pt-4')}>
          <FieldShell
            label={t('frameworkConfig.media.imageHost.cleanupChatDelayLabel')}
            help={t('frameworkConfig.media.imageHost.cleanupChatDelayHelp')}
          >
            <NumberInput
              min={0}
              max={86400}
              step={10}
              suffix="s"
              value={String(cleanup.chat_delay_sec)}
              onValueChange={(next) => {
                const n = Math.round(Number(next));
                if (!Number.isNaN(n) && n >= 0) {
                  controller.updateCleanup('chat_delay_sec', n);
                }
              }}
            />
          </FieldShell>

          <FieldShell
            label={t('frameworkConfig.media.imageHost.cleanupMarkdownDelayLabel')}
            help={t('frameworkConfig.media.imageHost.cleanupMarkdownDelayHelp')}
          >
            <NumberInput
              min={0}
              max={2592000}
              step={3600}
              suffix="s"
              value={String(cleanup.markdown_delay_sec)}
              onValueChange={(next) => {
                const n = Math.round(Number(next));
                if (!Number.isNaN(n) && n >= 0) {
                  controller.updateCleanup('markdown_delay_sec', n);
                }
              }}
            />
          </FieldShell>
        </div>
      </ProgressiveSectionCard>

      {/* 卡片 2：托管账号（随媒体托管开关平滑展开/收起，收起时不留多余间距） */}
      <SmoothCollapse
        open={enablePicSrv}
        enterDelayMs={140}
        innerClassName="pt-[var(--page-row-gap)]"
      >
        <ProgressiveSectionCard
          icon={<Layers className="h-5 w-5" />}
          title={t('frameworkConfig.media.imageHost.poolCardTitle')}
          help={t('frameworkConfig.media.imageHost.poolCardHelp')}
          changedCount={controller.totalConfigChangedFields}
          headerExtra={
            hasMultiDrivers ? (
              <Button
                type="button"
                size="sm"
                onClick={() => openCreate(null)}
                className="button-solid h-8 gap-1.5 px-2.5 text-xs sm:px-3"
                aria-label={t('frameworkConfig.media.imageHost.addAccountBtn')}
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {t('frameworkConfig.media.imageHost.addAccountBtn')}
                </span>
              </Button>
            ) : undefined
          }
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="tablist"
              className="-mx-1 flex items-center gap-1 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]"
            >
              {filterOptions.map(([mode, label]) => {
                const active = activeFilter === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilterMode(mode)}
                    className={cn(
                      'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors',
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                    )}
                  >
                    <span>{label}</span>
                    <span
                      className={cn(
                        'tabular-nums text-[10px]',
                        active ? 'opacity-80' : 'opacity-60',
                      )}
                    >
                      {filterCounts[mode]}
                    </span>
                  </button>
                );
              })}
            </div>

            {hasPendingReorder && (
              <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground animate-in fade-in duration-200">
                <ArrowUpDown className="h-3 w-3 shrink-0" />
                <span>{t('frameworkConfig.media.imageHost.reorderPendingHint')}</span>
              </span>
            )}
          </div>

          {visibleInstances.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/60 py-8 text-center text-xs text-muted-foreground">
              {t('frameworkConfig.media.imageHost.emptyInstances')}
            </div>
          ) : (
            <FlipList
              orderKey={visibleInstances.map((i) => i.instance_id).join('|')}
              className="divide-y divide-border/50 border-t border-border/40"
            >
              {visibleInstances.map((item) => {
                const curPol = policyMap[item.instance_id] ?? item.policy;
                const origPol = originalPolicy?.instances[item.instance_id];
                const share = computeWeightSharePercent(
                  item,
                  curPol,
                  instances,
                  policyMap,
                  routing,
                );
                return (
                  <div
                    key={item.instance_id}
                    data-flip-id={item.instance_id}
                    className="py-4 last:pb-1"
                  >
                    <ImageHostProviderCard
                      instance={item}
                      policy={curPol}
                      originalPolicy={origPol}
                      routing={routing}
                      weightShare={share}
                      configDraft={controller.configDrafts[item.instance_id] ?? item.config}
                      originalConfig={controller.originalConfigs[item.instance_id] ?? item.config}
                      labelDraft={controller.labelDrafts[item.instance_id] ?? item.label}
                      originalLabel={controller.originalLabels[item.instance_id] ?? item.label}
                      isSavingConfig={controller.savingConfigId === item.instance_id}
                      isTesting={controller.testingId === item.instance_id}
                      testResult={controller.testResults[item.instance_id]}
                      onUpdatePolicy={(patch) =>
                        controller.updateInstancePolicy(item.instance_id, patch)
                      }
                      onUpdateConfigField={(k, v) =>
                        controller.updateInstanceConfigField(item.instance_id, k, v)
                      }
                      onUpdateLabel={(next) =>
                        controller.updateInstanceLabel(item.instance_id, next)
                      }
                      onResetConfig={() => controller.resetInstanceConfig(item.instance_id)}
                      onSaveConfig={() => controller.saveInstanceConfig(item.instance_id)}
                      onTest={() => controller.testInstance(item.instance_id)}
                      onResetCircuit={() => controller.resetCircuit(item.instance_id)}
                      onClone={() => openClone(item)}
                      onDelete={() => controller.deleteInstance(item.instance_id)}
                    />
                  </div>
                );
              })}
            </FlipList>
          )}

          {orphans.length > 0 && (
            <div className="space-y-2 border-t border-border/40 pt-3">
              <p className="text-xs font-medium text-muted-foreground">
                {t('frameworkConfig.media.imageHost.orphanTitle', { count: orphans.length })}
              </p>
              <div className="divide-y divide-border/40">
                {orphans.map((o) => (
                  <div
                    key={o.instance_id}
                    className="flex items-center justify-between gap-2 py-1.5 text-xs"
                  >
                    <code className="min-w-0 truncate font-mono text-[11px] text-muted-foreground">
                      {o.instance_id}
                    </code>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void controller.deleteInstance(o.instance_id)}
                      className="h-7 shrink-0 gap-1 px-2 text-xs text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>{t('frameworkConfig.media.imageHost.cleanOrphan')}</span>
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </ProgressiveSectionCard>
      </SmoothCollapse>

      <ImageHostCreateDialog
        open={createDialogOpen}
        onOpenChange={setCreateDialogOpen}
        drivers={drivers}
        instances={instances}
        initialDriverKey={createDriverKey}
        cloneSource={cloneSource}
        onCreate={controller.createInstance}
        onTestInstance={controller.testInstance}
      />
    </div>
  );
}
