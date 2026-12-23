import { AlertTriangle, Check, Edit3, Plus, Settings2, ShieldCheck, Trash2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { ModelBrandIcon, ProviderBrandIcon } from '@/components/ui/model-brand-icon';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { TruncatedText } from '@/components/ui/truncated-text';
import type { AITaskGraphHubNode, AllConfigItem } from '@/lib/api';
import { cn, formatTokens } from '@/lib/utils';
import { formatUsageShare, type StarHubLayoutItem, type StarUsageMetric } from './starGraphModel';

export interface StarHubCardProps {
  t: (key: string, params?: Record<string, string | number>) => string;
  item: StarHubLayoutItem;
  allConfigsList: readonly AllConfigItem[];
  configByName: ReadonlyMap<string, AllConfigItem>;
  /** 配置文件摘要列表是否已加载完成（避免加载期间误报“配置文件不存在”） */
  hasLoadedConfigs?: boolean;
  metric: StarUsageMetric;
  /** 图谱内是否存在非零用量，用于决定是否渲染星核底部占比进度条 */
  hasAnyGraphUsage?: boolean;
  /** 动态半高（显示占比进度条时略高，供坐标居中与连线终点保持一致） */
  halfHeight?: number;
  /** 实际高档默认槽位（chat 连向的星核，与后端槽位推导语义一致） */
  isHighDefault: boolean;
  /** 实际低档默认槽位（turn_router 连向的星核） */
  isLowDefault: boolean;
  isHighlighted: boolean;
  isDropTarget: boolean;
  isUnconfiguredBlocked: boolean;
  isDragging?: boolean;
  canRemove: boolean;
  popoverOpen: boolean;
  onPopoverOpenChange: (open: boolean) => void;
  onActivateHub?: (hubId: string) => void;
  onPointerDownHub: (e: React.PointerEvent<HTMLDivElement>, hubId: string) => void;
  onSelectPrimary: (hubId: string, fullName: string) => void;
  onSelectSecondary: (hubId: string, fullName: string) => void;
  onRequestCreateForHub: (hubId: string) => void;
  onOpenEditConfig: (configName: string, provider: string) => void;
  onRequestRemoveHub: (node: AITaskGraphHubNode, connectedCount: number) => void;
}

export const HUB_CARD_HALF_W = 112;
export const HUB_CARD_HALF_H = 50;
export const HUB_CARD_HALF_H_WITH_USAGE = 58;

function providerShortLabel(provider: string): string {
  if (provider === 'openai') return 'OpenAI';
  if (provider === 'anthropic') return 'Anthropic';
  if (provider === 'gemini') return 'Gemini';
  if (provider === 'vertex') return 'Vertex AI';
  return provider;
}

export function StarHubCard({
  t,
  item,
  allConfigsList,
  configByName,
  hasLoadedConfigs = true,
  metric,
  hasAnyGraphUsage = false,
  halfHeight = HUB_CARD_HALF_H,
  isHighDefault,
  isLowDefault,
  isHighlighted,
  isDropTarget,
  isUnconfiguredBlocked,
  isDragging = false,
  canRemove,
  popoverOpen,
  onPopoverOpenChange,
  onActivateHub,
  onPointerDownHub,
  onSelectPrimary,
  onSelectSecondary,
  onRequestCreateForHub,
  onOpenEditConfig,
  onRequestRemoveHub,
}: StarHubCardProps) {
  const { node, x, y, connectedTaskCount, totalTokens, totalRequests, usageShare } = item;
  const primaryItem = node.primary ? configByName.get(node.primary) : undefined;
  const secondaryItem = node.secondary ? configByName.get(node.secondary) : undefined;
  const isPlaceholder = !node.primary;
  const isMissingPrimary = Boolean(hasLoadedConfigs && node.primary && !primaryItem);
  const isMissingSecondary = Boolean(hasLoadedConfigs && node.secondary && !secondaryItem);

  const rolePlaceholderTitle =
    node.role === 'high'
      ? t('aiConfig.starGraph.placeholderHigh')
      : node.role === 'low'
        ? t('aiConfig.starGraph.placeholderLow')
        : t('aiConfig.starGraph.placeholderCustom');

  const usageSummaryText =
    metric === 'tokens'
      ? `${formatTokens(totalTokens)} tok`
      : t('aiConfig.starGraph.requestsShort', { count: totalRequests.toLocaleString() });

  const secondaryCandidates = allConfigsList.filter((c) => c.name !== node.primary);

  const handleCardClick = () => {
    if (isPlaceholder && allConfigsList.length === 0) {
      onRequestCreateForHub(node.id);
      return;
    }
    onPopoverOpenChange(!popoverOpen);
  };

  return (
    <ContextMenu
      onOpenChange={(next) => {
        if (next) {
          onPopoverOpenChange(false);
          onActivateHub?.(node.id);
        }
      }}
    >
      <ContextMenuTrigger asChild>
        <div
          data-hub-id={node.id}
          style={{
            transform: `translate(${x - HUB_CARD_HALF_W}px, ${y - halfHeight}px)`,
            width: HUB_CARD_HALF_W * 2,
          }}
          className={cn(
            'absolute left-0 top-0 z-20 select-none',
            !isDragging && 'transition-transform duration-200 ease-out',
          )}
          onPointerDown={(e) => onPointerDownHub(e, node.id)}
        >
          <Popover open={popoverOpen} onOpenChange={onPopoverOpenChange}>
            <PopoverTrigger asChild>
              <div
                role="button"
                tabIndex={0}
                onFocus={() => onActivateHub?.(node.id)}
                onClick={(e) => {
                  e.stopPropagation();
                  // 阻止 Radix PopoverTrigger 二次翻转状态（尤其无配置文件点占位星核跳新建时避免叠开空弹窗）
                  e.preventDefault();
                  onActivateHub?.(node.id);
                  handleCardClick();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onActivateHub?.(node.id);
                    handleCardClick();
                    return;
                  }
                  if (
                    (e.key === 'Delete' || e.key === 'Backspace') &&
                    !e.ctrlKey &&
                    !e.metaKey &&
                    !e.altKey
                  ) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!canRemove) return;
                    onPopoverOpenChange(false);
                    onRequestRemoveHub(node, connectedTaskCount);
                  }
                }}
                className={cn(
                  'glass-card rounded-2xl p-[12px] transition-all duration-200 cursor-pointer border touch-none',
                  isPlaceholder
                    ? 'border-dashed border-primary/60 bg-primary/5 hover:bg-primary/10'
                    : isMissingPrimary
                      ? 'border-destructive/75 ring-2 ring-destructive/25'
                      : isMissingSecondary
                        ? 'border-amber-500/75 ring-2 ring-amber-500/25'
                        : 'border-border/70 hover:border-primary/60',
                  isHighlighted && 'ring-2 ring-primary/40 border-primary/70 shadow-lg',
                  isDropTarget && 'scale-105 ring-4 ring-primary/50 border-primary',
                  isUnconfiguredBlocked && 'ring-2 ring-amber-500/70 border-amber-500',
                )}
              >
                {isPlaceholder ? (
                  <div className="flex items-center gap-[12px] min-w-0">
                    <div className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-dashed border-primary/50 bg-primary/10 text-primary">
                      <Plus className="h-[24px] w-[24px] shrink-0" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-[6px] min-w-0">
                        <TruncatedText
                          text={rolePlaceholderTitle}
                          className="text-[12px] leading-[16px] font-semibold text-foreground"
                        />
                      </div>
                      <Tooltip openOnClick={false}>
                        <TooltipTrigger asChild>
                          <p className="mt-[2px] text-[11px] text-primary/90 truncate">
                            {t('aiConfig.starGraph.clickToConfigure')} ·{' '}
                            {t('aiConfig.starGraph.connectedCount', { count: connectedTaskCount })}
                          </p>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-sm break-all">
                          {t('aiConfig.starGraph.clickToConfigure')}
                        </TooltipContent>
                      </Tooltip>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-[6px] min-w-0">
                    <div className="flex items-center gap-[10px] min-w-0">
                      <div className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl bg-muted/50 border border-border/50">
                        <ModelBrandIcon
                          modelName={primaryItem?.model_name}
                          provider={primaryItem?.provider}
                          size={30}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-[6px] min-w-0">
                          <TruncatedText
                            text={primaryItem?.config_name ?? node.primary}
                            className="text-[14px] leading-[20px] font-semibold text-foreground"
                          />
                          {isHighDefault && (
                            <Badge
                              variant="outline"
                              className="h-[16px] px-[4px] py-0 text-[10px] font-normal shrink-0"
                            >
                              {t('aiConfig.starGraph.roleHighBadge')}
                            </Badge>
                          )}
                          {isLowDefault && (
                            <Badge
                              variant="outline"
                              className="h-[16px] px-[4px] py-0 text-[10px] font-normal shrink-0"
                            >
                              {t('aiConfig.starGraph.roleLowBadge')}
                            </Badge>
                          )}
                        </div>
                        <div className="mt-[2px] flex items-center gap-[6px] min-w-0 text-[11px] text-muted-foreground">
                          {primaryItem ? (
                            <>
                              <ProviderBrandIcon
                                provider={primaryItem.provider}
                                size={11}
                                className="shrink-0"
                              />
                              <TruncatedText text={primaryItem.model_name} />
                            </>
                          ) : isMissingPrimary ? (
                            <span className="inline-flex items-center gap-[4px] text-destructive truncate">
                              <AlertTriangle className="h-[12px] w-[12px] shrink-0" />
                              {t('aiConfig.starGraph.configMissing')}
                            </span>
                          ) : (
                            <TruncatedText text={node.primary} />
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-[6px] border-t border-border/40 pt-[6px]">
                      <div className="flex items-center justify-between gap-[6px] text-[10px] text-muted-foreground">
                        <span className="truncate shrink-0">
                          {t('aiConfig.starGraph.connectedCount', { count: connectedTaskCount })} ·{' '}
                          {usageSummaryText}
                        </span>
                        {node.secondary && (
                          <Tooltip delayDuration={150}>
                            <TooltipTrigger asChild>
                              <span
                                className={cn(
                                  'inline-flex min-w-0 items-center gap-[4px] rounded px-[6px] py-[2px] text-[10px]',
                                  isMissingSecondary
                                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                    : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
                                )}
                              >
                                {isMissingSecondary ? (
                                  <AlertTriangle className="h-[12px] w-[12px] shrink-0" />
                                ) : (
                                  <ShieldCheck className="h-[12px] w-[12px] shrink-0" />
                                )}
                                <span className="truncate">
                                  {secondaryItem?.config_name ?? node.secondary}
                                </span>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="text-xs">
                              {isMissingSecondary
                                ? t('aiConfig.starGraph.backupConfigMissingTooltip', {
                                    name: node.secondary,
                                  })
                                : `${t('aiConfig.starGraph.backupLabel')}: ${secondaryItem?.config_name ?? node.secondary}`}
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>

                      {hasAnyGraphUsage && (
                        <Tooltip delayDuration={150}>
                          <TooltipTrigger asChild>
                            <div className="flex items-center gap-[8px]">
                              <div className="h-[6px] flex-1 overflow-hidden rounded-full bg-foreground/10">
                                {usageShare > 0 && (
                                  <div
                                    className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out"
                                    style={{
                                      width: `${Math.min(100, Math.max(3, usageShare * 100))}%`,
                                    }}
                                  />
                                )}
                              </div>
                              <span
                                className={cn(
                                  'shrink-0 text-[10px] tabular-nums',
                                  usageShare > 0
                                    ? 'font-semibold text-foreground/90'
                                    : 'text-muted-foreground/70',
                                )}
                              >
                                {formatUsageShare(usageShare)}
                              </span>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent side="bottom" className="text-xs tabular-nums">
                            {t('aiConfig.starGraph.usageShareOfTotal', {
                              share: formatUsageShare(usageShare),
                            })}
                          </TooltipContent>
                        </Tooltip>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </PopoverTrigger>

            <PopoverContent
              className="w-80 p-3 space-y-3 glass-card"
              align="center"
              sideOffset={8}
              onWheel={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground truncate">
                  {t('aiConfig.starGraph.hubInspectorTitle')}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  {primaryItem && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 gap-1 px-2 text-xs"
                      onClick={() => {
                        onPopoverOpenChange(false);
                        onOpenEditConfig(primaryItem.config_name, primaryItem.provider);
                      }}
                    >
                      <Edit3 className="h-3.5 w-3.5 shrink-0" />
                      {t('common.edit')}
                    </Button>
                  )}
                  {canRemove && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-destructive hover:text-destructive"
                          aria-label={t('aiConfig.starGraph.removeHub')}
                          onClick={() => {
                            onPopoverOpenChange(false);
                            onRequestRemoveHub(node, connectedTaskCount);
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="bottom">
                        {t('aiConfig.starGraph.removeHub')}
                      </TooltipContent>
                    </Tooltip>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-muted-foreground">
                    {t('aiConfig.taskModels.primaryLabel')}
                  </span>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline"
                    onClick={() => {
                      onPopoverOpenChange(false);
                      onRequestCreateForHub(node.id);
                    }}
                  >
                    <Plus className="h-3 w-3 shrink-0" />
                    {t('aiConfig.openaiConfig.createNew')}
                  </button>
                </div>
                {isMissingPrimary && (
                  <div className="flex items-start gap-1.5 rounded-lg border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-[11px] text-destructive">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 break-all">
                      {t('aiConfig.starGraph.missingPrimaryInPopover', { name: node.primary })}
                    </span>
                  </div>
                )}
                <div className="max-h-40 overflow-y-auto space-y-1 rounded-lg border border-border/50 p-1">
                  {allConfigsList.length === 0 ? (
                    <p className="py-3 text-center text-xs text-muted-foreground">
                      {t('aiConfig.taskConfig.emptyHint')}
                    </p>
                  ) : (
                    allConfigsList.map((cfg) => {
                      const selected = cfg.name === node.primary;
                      return (
                        <button
                          key={cfg.name}
                          type="button"
                          onClick={() => onSelectPrimary(node.id, cfg.name)}
                          className={cn(
                            'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors',
                            selected ? 'bg-primary/12 text-foreground' : 'hover:bg-muted/60',
                          )}
                        >
                          <ModelBrandIcon
                            modelName={cfg.model_name}
                            provider={cfg.provider}
                            size={16}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs font-medium truncate">
                                {cfg.config_name}
                              </span>
                              <span className="text-[10px] text-muted-foreground shrink-0">
                                {providerShortLabel(cfg.provider)}
                              </span>
                            </div>
                            <p className="text-[10px] text-muted-foreground truncate">
                              {cfg.model_name}
                            </p>
                          </div>
                          {selected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {node.primary && (
                <div className="space-y-1.5 border-t border-border/40 pt-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      {t('aiConfig.taskModels.secondaryLabel')}
                    </span>
                    {node.secondary && (
                      <button
                        type="button"
                        className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground hover:text-foreground"
                        onClick={() => onSelectSecondary(node.id, '')}
                      >
                        <X className="h-3 w-3 shrink-0" />
                        {t('aiConfig.taskModels.clearSecondary')}
                      </button>
                    )}
                  </div>
                  {isMissingSecondary && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/45 bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <Tooltip openOnClick={false}>
                          <TooltipTrigger asChild>
                            <span className="truncate">
                              {t('aiConfig.starGraph.missingSecondaryInPopover', {
                                name: node.secondary,
                              })}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-sm break-all">
                            {node.secondary}
                          </TooltipContent>
                        </Tooltip>
                      </span>
                      <button
                        type="button"
                        onClick={() => onSelectSecondary(node.id, '')}
                        className="shrink-0 font-medium underline underline-offset-2 hover:opacity-80"
                      >
                        {t('aiConfig.taskModels.clearSecondary')}
                      </button>
                    </div>
                  )}
                  {secondaryCandidates.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">
                      {t('aiConfig.starGraph.noBackupCandidate')}
                    </p>
                  ) : (
                    <div className="max-h-32 overflow-y-auto space-y-1 rounded-lg border border-border/50 p-1">
                      {secondaryCandidates.map((cfg) => {
                        const selected = cfg.name === node.secondary;
                        return (
                          <button
                            key={`sec-${cfg.name}`}
                            type="button"
                            onClick={() => onSelectSecondary(node.id, selected ? '' : cfg.name)}
                            className={cn(
                              'flex w-full items-center gap-2 rounded-md px-2 py-1 text-left transition-colors',
                              selected ? 'bg-emerald-500/12 text-foreground' : 'hover:bg-muted/60',
                            )}
                          >
                            <ModelBrandIcon
                              modelName={cfg.model_name}
                              provider={cfg.provider}
                              size={14}
                            />
                            <span className="text-xs truncate flex-1">{cfg.config_name}</span>
                            <span className="text-[10px] text-muted-foreground truncate max-w-[96px]">
                              {cfg.model_name}
                            </span>
                            {selected && (
                              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </PopoverContent>
          </Popover>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-52">
        <ContextMenuItem
          onSelect={() => {
            onActivateHub?.(node.id);
            onPopoverOpenChange(true);
          }}
        >
          <Settings2 className="mr-2 h-4 w-4 shrink-0" />
          <span className="truncate">{t('aiConfig.starGraph.hubInspectorTitle')}</span>
        </ContextMenuItem>
        {primaryItem && (
          <ContextMenuItem
            onSelect={() => {
              onPopoverOpenChange(false);
              onOpenEditConfig(primaryItem.config_name, primaryItem.provider);
            }}
          >
            <Edit3 className="mr-2 h-4 w-4 shrink-0" />
            <span className="truncate">{t('common.edit')}</span>
          </ContextMenuItem>
        )}
        <ContextMenuSeparator />
        <ContextMenuItem
          disabled={!canRemove}
          className="text-destructive focus:text-destructive"
          onSelect={() => {
            if (!canRemove) return;
            onPopoverOpenChange(false);
            onRequestRemoveHub(node, connectedTaskCount);
          }}
        >
          <Trash2 className="mr-2 h-4 w-4 shrink-0" />
          <span className="truncate">{t('aiConfig.starGraph.removeHub')}</span>
          <ContextMenuShortcut>Del</ContextMenuShortcut>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
