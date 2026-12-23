import { useEffect, useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { Activity, Coins, Layers, ShieldAlert, Table2, TrendingUp, Zap } from 'lucide-react';
import {
  BAR_RADIUS_TOP,
  BAR_THICKNESS,
  CATEGORY_AXIS_BASE,
  EChartsWrapper,
  VALUE_AXIS_BASE,
  barFill,
  compactTick,
  niceMax,
  softAreaFill,
  stackedCells,
  useChartAxisColors,
  useSeriesRamp,
  withAlpha,
} from '@/components/charts';
import { Skeleton } from '@/components/ui/skeleton';
import { TabButtonGroup } from '@/components/ui/TabButtonGroup';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useLanguage } from '@/contexts/LanguageContext';
import { aiPerformanceApi, aiStatisticsApi } from '@/lib/api';
import type { TokenRangeDailyItem, TokenTrendBreakdownData } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  DETAIL_TD,
  DETAIL_TD_NUM,
  DETAIL_TH,
  DETAIL_TH_NUM,
  DetailDialogShell,
  DetailEmpty,
  DetailKpiStrip,
  DetailSection,
  DetailTable,
} from './DetailPrimitives';
import {
  detailBottomLegend,
  formatCompactNumber,
  formatCostWithCurrency,
  formatShare,
  pickSeriesColor,
} from './types';
import type { Currency, DateRangeWindow, TokenByModel, TokenByType } from './types';

interface TooltipEntry {
  axisValue?: string;
  color?: string;
  seriesName?: string;
  value?: number | string | null;
}

function buildTokenStackTooltip(totalLabel: string) {
  return (params: unknown): string => {
    if (!Array.isArray(params) || params.length === 0) return '';
    const list = params as TooltipEntry[];
    let total = 0;
    let rows = '';
    for (const p of list) {
      const val = Number(p.value ?? 0);
      if (!Number.isFinite(val) || val <= 0) continue;
      total += val;
      rows += `<div style="display:flex;align-items:center;justify-content:space-between;gap:16px;margin:2px 0"><span style="display:flex;align-items:center;gap:6px"><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${p.color ?? ''}"></span>${p.seriesName ?? ''}</span><span style="font-weight:600">${formatCompactNumber(val)}</span></div>`;
    }
    if (!rows) return '';
    return `<div style="min-width:170px"><div style="font-weight:600;margin-bottom:6px">${list[0]?.axisValue ?? ''}</div>${rows}<div style="border-top:1px solid rgba(128,128,128,0.2);margin-top:6px;padding-top:6px;display:flex;justify-content:space-between"><span>${totalLabel}</span><span style="font-weight:700">${formatCompactNumber(total)}</span></div></div>`;
  };
}

// ============================================================================
// 1. 数据明细弹窗（彻底扁平化：无卡片套卡片、无重复表、无误导性「当日明细」）
// ============================================================================

export function DataDetailDialog({
  open,
  onOpenChange,
  scopeBadge,
  loading,
  tokenByModel,
  tokenByType,
  dailyRows,
  totalInput,
  totalOutput,
  totalCacheRead,
  totalCacheWrite,
  totalCost,
  currency,
  cnyRate,
  typeLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scopeBadge: string;
  loading: boolean;
  tokenByModel: TokenByModel[];
  tokenByType: TokenByType[];
  dailyRows: TokenRangeDailyItem[];
  totalInput: number;
  totalOutput: number;
  totalCacheRead: number;
  totalCacheWrite: number;
  totalCost: number;
  currency: Currency;
  cnyRate: number;
  typeLabel: (raw: string) => string;
}) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<'models' | 'types' | 'daily'>('models');

  const sortedModels = useMemo(
    () =>
      [...tokenByModel].sort(
        (a, b) =>
          (b.input_tokens ?? 0) +
          (b.output_tokens ?? 0) -
          ((a.input_tokens ?? 0) + (a.output_tokens ?? 0)),
      ),
    [tokenByModel],
  );

  const sortedTypes = useMemo(
    () =>
      [...tokenByType].sort(
        (a, b) =>
          (b.input_tokens ?? 0) +
          (b.output_tokens ?? 0) -
          ((a.input_tokens ?? 0) + (a.output_tokens ?? 0)),
      ),
    [tokenByType],
  );

  const grandTotal = totalInput + totalOutput;
  const uncachedInput = Math.max(0, totalInput - totalCacheRead);
  const totalTypeReqs = useMemo(
    () => sortedTypes.reduce((sum, item) => sum + (item.request_count ?? 0), 0),
    [sortedTypes],
  );

  const tabOptions = [
    {
      value: 'models',
      label: `${t('aiStatistics.modelDetail')} (${sortedModels.length})`,
      icon: <Coins className="h-4 w-4" />,
    },
    {
      value: 'types',
      label: `${t('aiStatistics.typeDetail')} (${sortedTypes.length})`,
      icon: <Layers className="h-4 w-4" />,
    },
    {
      value: 'daily',
      label: `${t('aiStatistics.dailyDetail')} (${dailyRows.length})`,
      icon: <Table2 className="h-4 w-4" />,
    },
  ];

  return (
    <DetailDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={t('aiStatistics.dataDetail')}
      description={t('aiStatistics.dataDetailHint')}
      icon={Layers}
      scopeBadge={scopeBadge}
      toolbar={
        <TabButtonGroup
          options={tabOptions}
          value={tab}
          onValueChange={(v) => setTab(v as 'models' | 'types' | 'daily')}
        />
      }
    >
      {loading ? (
        <Skeleton className="h-56 w-full" />
      ) : (
        <>
          <DetailKpiStrip
            items={[
              {
                label: t('aiStatistics.totalTokens'),
                value: formatCompactNumber(grandTotal),
                sub: `${grandTotal.toLocaleString()}`,
              },
              {
                label: t('aiStatistics.inputTokens'),
                value: formatCompactNumber(totalInput),
                sub: `${t('aiStatistics.uncachedInput')} ${formatCompactNumber(uncachedInput)} · ${t('aiStatistics.cacheHit')} ${formatCompactNumber(totalCacheRead)}`,
              },
              {
                label: t('aiStatistics.outputTokens'),
                value: formatCompactNumber(totalOutput),
                sub: `${t('aiStatistics.cacheHitRate')} ${formatShare(totalCacheRead, totalInput)}`,
              },
              {
                label: t('aiStatistics.totalCost'),
                value: formatCostWithCurrency(totalCost, currency, cnyRate),
                sub:
                  totalCacheWrite > 0
                    ? `${t('aiStatistics.cacheWriteTokens')} ${formatCompactNumber(totalCacheWrite)}`
                    : `${t('aiStatistics.itemCount', { count: sortedModels.length })}`,
                accentClass: 'text-emerald-500',
              },
            ]}
          />

          {tab === 'models' && (
            <DetailTable
              emptyLabel={t('common.noData')}
              head={
                <>
                  <th className={DETAIL_TH}>{t('aiStatistics.model')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.inputTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.uncachedInput')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheReadTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheWriteTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.outputTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.totalTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheHitRate')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.share')}</th>
                  <th className={DETAIL_TH_NUM}>
                    {t('aiStatistics.costUnit', { symbol: currency })}
                  </th>
                </>
              }
              footer={
                <tr>
                  <td className={DETAIL_TD}>{t('aiStatistics.summaryTotal')}</td>
                  <td className={DETAIL_TD_NUM}>{totalInput.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{uncachedInput.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{totalCacheRead.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{totalCacheWrite.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{totalOutput.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{grandTotal.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{formatShare(totalCacheRead, totalInput)}</td>
                  <td className={DETAIL_TD_NUM}>100.0%</td>
                  <td className={cn(DETAIL_TD_NUM, 'text-emerald-500')}>
                    {formatCostWithCurrency(totalCost, currency, cnyRate)}
                  </td>
                </tr>
              }
            >
              {sortedModels.map((item, i) => {
                const inp = item.input_tokens ?? 0;
                const outp = item.output_tokens ?? 0;
                const cr = item.cache_read_tokens ?? 0;
                const cw = item.cache_write_tokens ?? 0;
                const tot = inp + outp;
                return (
                  <tr key={`${item.model}-${i}`} className="transition-colors hover:bg-muted/25">
                    <td className={cn(DETAIL_TD, 'font-medium')}>{item.model || '-'}</td>
                    <td className={DETAIL_TD_NUM}>{inp.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{Math.max(0, inp - cr).toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{cr.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{cw.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{outp.toLocaleString()}</td>
                    <td className={cn(DETAIL_TD_NUM, 'font-medium')}>{tot.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{formatShare(cr, inp)}</td>
                    <td className={DETAIL_TD_NUM}>{formatShare(tot, grandTotal)}</td>
                    <td className={cn(DETAIL_TD_NUM, 'font-medium text-emerald-500/90')}>
                      {formatCostWithCurrency(item.cost, currency, cnyRate)}
                    </td>
                  </tr>
                );
              })}
            </DetailTable>
          )}

          {tab === 'types' && (
            <DetailTable
              emptyLabel={t('common.noData')}
              head={
                <>
                  <th className={DETAIL_TH}>{t('aiStatistics.type')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.requestCount')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.inputTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.outputTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheReadTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheWriteTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.totalTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.avgTokensPerRequest')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheHitRate')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.share')}</th>
                </>
              }
              footer={
                <tr>
                  <td className={DETAIL_TD}>{t('aiStatistics.summaryTotal')}</td>
                  <td className={DETAIL_TD_NUM}>{totalTypeReqs.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{totalInput.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{totalOutput.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{totalCacheRead.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{totalCacheWrite.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{grandTotal.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>
                    {totalTypeReqs > 0
                      ? Math.round(grandTotal / totalTypeReqs).toLocaleString()
                      : '—'}
                  </td>
                  <td className={DETAIL_TD_NUM}>{formatShare(totalCacheRead, totalInput)}</td>
                  <td className={DETAIL_TD_NUM}>100.0%</td>
                </tr>
              }
            >
              {sortedTypes.map((item, i) => {
                const inp = item.input_tokens ?? 0;
                const outp = item.output_tokens ?? 0;
                const cr = item.cache_read_tokens ?? 0;
                const cw = item.cache_write_tokens ?? 0;
                const reqs = item.request_count ?? 0;
                const tot = inp + outp;
                const label = item.type ? typeLabel(item.type) : '-';
                return (
                  <tr key={`${item.type}-${i}`} className="transition-colors hover:bg-muted/25">
                    <td className={cn(DETAIL_TD, 'font-medium')}>
                      {item.type ? (
                        <Tooltip openOnClick={false}>
                          <TooltipTrigger asChild>
                            <span>{label}</span>
                          </TooltipTrigger>
                          <TooltipContent>{item.type}</TooltipContent>
                        </Tooltip>
                      ) : (
                        label
                      )}
                    </td>
                    <td className={DETAIL_TD_NUM}>{reqs > 0 ? reqs.toLocaleString() : '—'}</td>
                    <td className={DETAIL_TD_NUM}>{inp.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{outp.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{cr.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{cw.toLocaleString()}</td>
                    <td className={cn(DETAIL_TD_NUM, 'font-medium')}>{tot.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>
                      {reqs > 0 ? Math.round(tot / reqs).toLocaleString() : '—'}
                    </td>
                    <td className={DETAIL_TD_NUM}>{formatShare(cr, inp)}</td>
                    <td className={DETAIL_TD_NUM}>{formatShare(tot, grandTotal)}</td>
                  </tr>
                );
              })}
            </DetailTable>
          )}

          {tab === 'daily' && (
            <DetailTable
              emptyLabel={t('aiStatistics.noDataInRange')}
              head={
                <>
                  <th className={DETAIL_TH}>{t('aiStatistics.date')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.inputTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.outputTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheReadTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheWriteTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.totalTokens')}</th>
                  <th className={DETAIL_TH_NUM}>
                    {t('aiStatistics.costUnit', { symbol: currency })}
                  </th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.userTurnCount')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.agentRunCount')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.avgTokensPerUserTurn')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.avgAgentRunsPerUserTurn')}</th>
                </>
              }
            >
              {dailyRows.map((d) => (
                <tr key={d.date} className="transition-colors hover:bg-muted/25">
                  <td className={cn(DETAIL_TD, 'font-mono text-xs')}>{d.date}</td>
                  <td className={DETAIL_TD_NUM}>{(d.input_tokens ?? 0).toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{(d.output_tokens ?? 0).toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{(d.cache_read_tokens ?? 0).toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{(d.cache_write_tokens ?? 0).toLocaleString()}</td>
                  <td className={cn(DETAIL_TD_NUM, 'font-medium')}>
                    {(d.total_tokens ?? 0).toLocaleString()}
                  </td>
                  <td className={cn(DETAIL_TD_NUM, 'font-medium text-emerald-500/90')}>
                    {formatCostWithCurrency(d.total_cost, currency, cnyRate)}
                  </td>
                  <td className={DETAIL_TD_NUM}>{(d.user_turn_count ?? 0).toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{(d.agent_run_count ?? 0).toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>
                    {Math.round(d.avg_tokens_per_user_turn ?? 0).toLocaleString()}
                  </td>
                  <td className={DETAIL_TD_NUM}>
                    {(d.avg_agent_runs_per_user_turn ?? 0).toFixed(2)}
                  </td>
                </tr>
              ))}
            </DetailTable>
          )}
        </>
      )}
    </DetailDialogShell>
  );
}

// ============================================================================
// 2. 缓存命中率详情弹窗
// ============================================================================

export function CacheDetailDialog({
  open,
  onOpenChange,
  scopeBadge,
  totalInput,
  totalCacheRead,
  totalCacheWrite,
  dailyRows,
  tokenByModel,
  tokenByType,
  typeLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scopeBadge: string;
  totalInput: number;
  totalCacheRead: number;
  totalCacheWrite: number;
  dailyRows: TokenRangeDailyItem[];
  tokenByModel: TokenByModel[];
  tokenByType: TokenByType[];
  typeLabel: (raw: string) => string;
}) {
  const { t } = useLanguage();
  const ramp = useSeriesRamp();
  const axis = useChartAxisColors();
  const [tab, setTab] = useState<'trend' | 'models' | 'types'>('trend');
  const [prefixBreaks, setPrefixBreaks] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    aiPerformanceApi
      .getPrefixBreaks()
      .then((res) => {
        if (!cancelled) setPrefixBreaks(res ?? {});
      })
      .catch(() => {
        if (!cancelled) setPrefixBreaks({});
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const uncached = Math.max(0, totalInput - totalCacheRead);
  const breakEntries = useMemo(
    () =>
      Object.entries(prefixBreaks ?? {})
        .filter(([, count]) => count > 0)
        .sort((a, b) => b[1] - a[1]),
    [prefixBreaks],
  );

  const trendOption = useMemo<EChartsOption>(() => {
    const names = [
      t('aiStatistics.cacheHit'),
      t('aiStatistics.uncachedInput'),
      t('aiStatistics.cacheWriteTokens'),
      t('aiStatistics.cacheHitRate'),
    ];
    const tokenMax = niceMax(
      dailyRows.map((d) => (d.input_tokens ?? 0) + (d.cache_write_tokens ?? 0)),
    );
    return {
      animationDuration: 500,
      grid: { left: 10, right: 16, top: 16, bottom: 42, containLabel: true },
      xAxis: {
        ...CATEGORY_AXIS_BASE,
        data: dailyRows.map((d) => d.date.slice(5)),
        axisLabel: { fontSize: 11 },
      },
      yAxis: [
        {
          ...VALUE_AXIS_BASE,
          min: 0,
          max: tokenMax,
          axisLabel: { fontSize: 11, color: axis.text, formatter: compactTick },
        },
        {
          ...VALUE_AXIS_BASE,
          min: 0,
          max: 100,
          position: 'right',
          splitLine: { show: false },
          axisLabel: { fontSize: 11, color: axis.text, formatter: '{value}%' },
        },
      ],
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: detailBottomLegend(names, axis.muted),
      series: [
        {
          name: names[0],
          type: 'bar',
          stack: 'cache',
          yAxisIndex: 0,
          barMaxWidth: 20,
          itemStyle: { color: ramp[2] },
          data: dailyRows.map((d) => d.cache_read_tokens ?? 0),
        },
        {
          name: names[1],
          type: 'bar',
          stack: 'cache',
          yAxisIndex: 0,
          barMaxWidth: 20,
          itemStyle: { color: withAlpha(ramp[0], 0.65) },
          data: dailyRows.map((d) =>
            Math.max(0, (d.input_tokens ?? 0) - (d.cache_read_tokens ?? 0)),
          ),
        },
        {
          name: names[2],
          type: 'bar',
          stack: 'cache',
          yAxisIndex: 0,
          barMaxWidth: 20,
          itemStyle: { color: ramp[3], borderRadius: BAR_RADIUS_TOP },
          data: dailyRows.map((d) => d.cache_write_tokens ?? 0),
        },
        {
          name: names[3],
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.25,
          symbolSize: 5,
          lineStyle: { width: 2.5, cap: 'round' },
          itemStyle: { color: ramp[1] },
          data: dailyRows.map((d) => {
            const inp = d.input_tokens ?? 0;
            const cr = d.cache_read_tokens ?? 0;
            return inp > 0 ? Number(((cr / inp) * 100).toFixed(1)) : 0;
          }),
        },
      ],
    };
  }, [dailyRows, ramp, axis.text, axis.muted, t]);

  const sortedModels = useMemo(
    () => [...tokenByModel].sort((a, b) => (b.input_tokens ?? 0) - (a.input_tokens ?? 0)),
    [tokenByModel],
  );
  const sortedTypes = useMemo(
    () => [...tokenByType].sort((a, b) => (b.input_tokens ?? 0) - (a.input_tokens ?? 0)),
    [tokenByType],
  );

  return (
    <DetailDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={t('aiStatistics.cacheHitRate')}
      description={t('aiStatistics.cacheDetailHint')}
      icon={Zap}
      scopeBadge={scopeBadge}
      toolbar={
        <TabButtonGroup
          options={[
            {
              value: 'trend',
              label: t('aiStatistics.dailyTrend'),
              icon: <TrendingUp className="h-4 w-4" />,
            },
            {
              value: 'models',
              label: `${t('aiStatistics.byModel')} (${sortedModels.length})`,
              icon: <Coins className="h-4 w-4" />,
            },
            {
              value: 'types',
              label: `${t('aiStatistics.byType')} (${sortedTypes.length})`,
              icon: <Layers className="h-4 w-4" />,
            },
          ]}
          value={tab}
          onValueChange={(v) => setTab(v as 'trend' | 'models' | 'types')}
        />
      }
    >
      <DetailKpiStrip
        items={[
          {
            label: t('aiStatistics.cacheHitRate'),
            value: formatShare(totalCacheRead, totalInput),
            sub: `${formatCompactNumber(totalCacheRead)} / ${formatCompactNumber(totalInput)}`,
          },
          {
            label: t('aiStatistics.cacheHit'),
            value: formatCompactNumber(totalCacheRead),
            sub: totalCacheRead.toLocaleString(),
          },
          {
            label: t('aiStatistics.uncachedInput'),
            value: formatCompactNumber(uncached),
            sub: uncached.toLocaleString(),
          },
          {
            label: t('aiStatistics.cacheWriteTokens'),
            value: formatCompactNumber(totalCacheWrite),
            sub: totalCacheWrite.toLocaleString(),
          },
        ]}
      />

      {tab === 'trend' && (
        <>
          <DetailSection title={t('aiStatistics.cacheTrendChart')} icon={Activity}>
            {dailyRows.length > 0 ? (
              <EChartsWrapper option={trendOption} height={300} />
            ) : (
              <DetailEmpty label={t('aiStatistics.noDataInRange')} />
            )}
          </DetailSection>

          {breakEntries.length > 0 ? (
            <DetailSection
              title={t('aiStatistics.prefixBreaks')}
              icon={ShieldAlert}
              extra={
                <span className="text-xs text-muted-foreground">
                  {t('aiStatistics.prefixBreaksHint')}
                </span>
              }
            >
              <div className="flex flex-wrap gap-2">
                {breakEntries.map(([reason, count]) => (
                  <span
                    key={reason}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border/40 bg-muted/30 px-2.5 py-1 text-xs"
                  >
                    <span className="font-mono text-muted-foreground">{reason}</span>
                    <span className="font-semibold tabular-nums">{count.toLocaleString()}</span>
                  </span>
                ))}
              </div>
            </DetailSection>
          ) : null}

          <DetailSection
            title={t('aiStatistics.dailyDetail')}
            icon={Table2}
            extra={
              <span className="text-xs tabular-nums text-muted-foreground">
                {t('aiStatistics.itemCount', { count: dailyRows.length })}
              </span>
            }
          >
            <DetailTable
              emptyLabel={t('aiStatistics.noDataInRange')}
              head={
                <>
                  <th className={DETAIL_TH}>{t('aiStatistics.date')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.inputTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheHit')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.uncachedInput')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheWriteTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheHitRate')}</th>
                </>
              }
            >
              {dailyRows.map((d) => {
                const inp = d.input_tokens ?? 0;
                const cr = d.cache_read_tokens ?? 0;
                return (
                  <tr key={d.date} className="transition-colors hover:bg-muted/25">
                    <td className={cn(DETAIL_TD, 'font-mono text-xs')}>{d.date}</td>
                    <td className={DETAIL_TD_NUM}>{inp.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{cr.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{Math.max(0, inp - cr).toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>
                      {(d.cache_write_tokens ?? 0).toLocaleString()}
                    </td>
                    <td className={cn(DETAIL_TD_NUM, 'font-medium')}>{formatShare(cr, inp)}</td>
                  </tr>
                );
              })}
            </DetailTable>
          </DetailSection>
        </>
      )}

      {tab === 'models' && (
        <DetailTable
          emptyLabel={t('common.noData')}
          head={
            <>
              <th className={DETAIL_TH}>{t('aiStatistics.model')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.inputTokens')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheHit')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.uncachedInput')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheWriteTokens')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheHitRate')}</th>
            </>
          }
        >
          {sortedModels.map((m, idx) => {
            const inp = m.input_tokens ?? 0;
            const cr = m.cache_read_tokens ?? 0;
            return (
              <tr key={`${m.model}-${idx}`} className="transition-colors hover:bg-muted/25">
                <td className={cn(DETAIL_TD, 'font-medium')}>{m.model || '-'}</td>
                <td className={DETAIL_TD_NUM}>{inp.toLocaleString()}</td>
                <td className={DETAIL_TD_NUM}>{cr.toLocaleString()}</td>
                <td className={DETAIL_TD_NUM}>{Math.max(0, inp - cr).toLocaleString()}</td>
                <td className={DETAIL_TD_NUM}>{(m.cache_write_tokens ?? 0).toLocaleString()}</td>
                <td className={cn(DETAIL_TD_NUM, 'font-medium')}>{formatShare(cr, inp)}</td>
              </tr>
            );
          })}
        </DetailTable>
      )}

      {tab === 'types' && (
        <DetailTable
          emptyLabel={t('common.noData')}
          head={
            <>
              <th className={DETAIL_TH}>{t('aiStatistics.type')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.inputTokens')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheHit')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.uncachedInput')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheWriteTokens')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheHitRate')}</th>
            </>
          }
        >
          {sortedTypes.map((item, idx) => {
            const inp = item.input_tokens ?? 0;
            const cr = item.cache_read_tokens ?? 0;
            return (
              <tr key={`${item.type}-${idx}`} className="transition-colors hover:bg-muted/25">
                <td className={cn(DETAIL_TD, 'font-medium')}>
                  {item.type ? (
                    <Tooltip openOnClick={false}>
                      <TooltipTrigger asChild>
                        <span>{typeLabel(item.type)}</span>
                      </TooltipTrigger>
                      <TooltipContent>{item.type}</TooltipContent>
                    </Tooltip>
                  ) : (
                    '-'
                  )}
                </td>
                <td className={DETAIL_TD_NUM}>{inp.toLocaleString()}</td>
                <td className={DETAIL_TD_NUM}>{cr.toLocaleString()}</td>
                <td className={DETAIL_TD_NUM}>{Math.max(0, inp - cr).toLocaleString()}</td>
                <td className={DETAIL_TD_NUM}>{(item.cache_write_tokens ?? 0).toLocaleString()}</td>
                <td className={cn(DETAIL_TD_NUM, 'font-medium')}>{formatShare(cr, inp)}</td>
              </tr>
            );
          })}
        </DetailTable>
      )}
    </DetailDialogShell>
  );
}

// ============================================================================
// 3. 每日趋势详情弹窗
// ============================================================================

export function DailyTrendDetailDialog({
  open,
  onOpenChange,
  scopeBadge,
  dailyRows,
  currency,
  cnyRate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scopeBadge: string;
  dailyRows: TokenRangeDailyItem[];
  currency: Currency;
  cnyRate: number;
}) {
  const { t } = useLanguage();
  const ramp = useSeriesRamp();
  const axis = useChartAxisColors();
  const [chartMode, setChartMode] = useState<'tokens' | 'cost'>('tokens');

  const totals = useMemo(() => {
    let input = 0;
    let output = 0;
    let cacheRead = 0;
    let cacheWrite = 0;
    let cost = 0;
    let peakDay = '';
    let peakTokens = 0;
    for (const d of dailyRows) {
      input += d.input_tokens ?? 0;
      output += d.output_tokens ?? 0;
      cacheRead += d.cache_read_tokens ?? 0;
      cacheWrite += d.cache_write_tokens ?? 0;
      cost += d.total_cost ?? 0;
      const tot = d.total_tokens ?? 0;
      if (tot > peakTokens) {
        peakTokens = tot;
        peakDay = d.date;
      }
    }
    const total = input + output;
    const avgDaily = dailyRows.length > 0 ? total / dailyRows.length : 0;
    return { input, output, cacheRead, cacheWrite, total, cost, avgDaily, peakDay, peakTokens };
  }, [dailyRows]);

  const tokenOption = useMemo<EChartsOption>(() => {
    const names = [
      t('aiStatistics.totalTokens'),
      t('aiStatistics.inputTokens'),
      t('aiStatistics.outputTokens'),
      t('aiStatistics.cacheReadTokens'),
      t('aiStatistics.cacheWriteTokens'),
    ];
    const totalValues = dailyRows.map((d) => d.total_tokens ?? 0);
    return {
      animationDuration: 500,
      grid: {
        left: 10,
        right: 16,
        top: 16,
        bottom: dailyRows.length > 20 ? 64 : 42,
        containLabel: true,
      },
      dataZoom:
        dailyRows.length > 20
          ? [{ type: 'inside' }, { type: 'slider', bottom: 26, height: 18 }]
          : undefined,
      xAxis: {
        ...CATEGORY_AXIS_BASE,
        data: dailyRows.map((d) => d.date.slice(5)),
        axisLabel: { fontSize: 11 },
      },
      yAxis: {
        ...VALUE_AXIS_BASE,
        min: 0,
        max: niceMax(totalValues),
        axisLabel: { fontSize: 11, formatter: compactTick },
      },
      tooltip: { trigger: 'axis', axisPointer: { type: 'line', lineStyle: { type: 'dashed' } } },
      legend: detailBottomLegend(names, axis.muted),
      series: [
        {
          name: names[0],
          type: 'line',
          smooth: 0.25,
          symbolSize: 5,
          lineStyle: { width: 2.5, cap: 'round' },
          itemStyle: { color: ramp[0] },
          areaStyle: { color: softAreaFill(ramp[0]) },
          data: totalValues,
        },
        {
          name: names[1],
          type: 'line',
          smooth: 0.25,
          showSymbol: false,
          lineStyle: { width: 1.8 },
          itemStyle: { color: ramp[1] },
          data: dailyRows.map((d) => d.input_tokens ?? 0),
        },
        {
          name: names[2],
          type: 'line',
          smooth: 0.25,
          showSymbol: false,
          lineStyle: { width: 1.8 },
          itemStyle: { color: ramp[2] },
          data: dailyRows.map((d) => d.output_tokens ?? 0),
        },
        {
          name: names[3],
          type: 'line',
          smooth: 0.25,
          showSymbol: false,
          lineStyle: { width: 1.8 },
          itemStyle: { color: ramp[3] },
          data: dailyRows.map((d) => d.cache_read_tokens ?? 0),
        },
        {
          name: names[4],
          type: 'line',
          smooth: 0.25,
          showSymbol: false,
          lineStyle: { width: 1.5, type: 'dashed' },
          itemStyle: { color: pickSeriesColor(ramp, 4) },
          data: dailyRows.map((d) => d.cache_write_tokens ?? 0),
        },
      ],
    };
  }, [dailyRows, ramp, axis.muted, t]);

  const costOption = useMemo<EChartsOption>(() => {
    const sym = currency === 'CNY' ? '¥' : '$';
    const mult = currency === 'CNY' ? cnyRate : 1;
    const dailyCost = dailyRows.map((d) => Number(((d.total_cost ?? 0) * mult).toFixed(4)));
    let running = 0;
    const cumulative = dailyCost.map((v) => {
      running += v;
      return Number(running.toFixed(4));
    });
    const names = [t('aiStatistics.dailyCost'), t('aiStatistics.cumulativeCost')];
    return {
      animationDuration: 500,
      grid: { left: 10, right: 16, top: 16, bottom: 42, containLabel: true },
      xAxis: {
        ...CATEGORY_AXIS_BASE,
        data: dailyRows.map((d) => d.date.slice(5)),
        axisLabel: { fontSize: 11 },
      },
      yAxis: [
        {
          ...VALUE_AXIS_BASE,
          min: 0,
          axisLabel: { fontSize: 11, color: axis.text, formatter: `${sym}{value}` },
        },
        {
          ...VALUE_AXIS_BASE,
          min: 0,
          position: 'right',
          splitLine: { show: false },
          axisLabel: { fontSize: 11, color: axis.text, formatter: `${sym}{value}` },
        },
      ],
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: detailBottomLegend(names, axis.muted),
      series: [
        {
          name: names[0],
          type: 'bar',
          yAxisIndex: 0,
          barMaxWidth: 22,
          itemStyle: { color: barFill(ramp[0]), borderRadius: BAR_RADIUS_TOP },
          data: dailyCost,
        },
        {
          name: names[1],
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.25,
          symbolSize: 5,
          lineStyle: { width: 2.5 },
          itemStyle: { color: '#10b981' },
          data: cumulative,
        },
      ],
    };
  }, [dailyRows, currency, cnyRate, ramp, axis.text, axis.muted, t]);

  return (
    <DetailDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={t('aiStatistics.dailyTrend')}
      description={t('aiStatistics.dailyTrendDetailHint')}
      icon={Activity}
      scopeBadge={scopeBadge}
      toolbar={
        <TabButtonGroup
          options={[
            {
              value: 'tokens',
              label: t('aiStatistics.tokenUsage'),
              icon: <Activity className="h-4 w-4" />,
            },
            {
              value: 'cost',
              label: t('aiStatistics.costTrend'),
              icon: <Coins className="h-4 w-4" />,
            },
          ]}
          value={chartMode}
          onValueChange={(v) => setChartMode(v as 'tokens' | 'cost')}
        />
      }
    >
      <DetailKpiStrip
        items={[
          {
            label: t('aiStatistics.totalTokens'),
            value: formatCompactNumber(totals.total),
            sub: totals.total.toLocaleString(),
          },
          {
            label: t('aiStatistics.avgDailyTokens'),
            value: formatCompactNumber(totals.avgDaily),
            sub: t('aiStatistics.itemCount', { count: dailyRows.length }),
          },
          {
            label: t('aiStatistics.peakDay'),
            value: formatCompactNumber(totals.peakTokens),
            sub: totals.peakDay || '—',
          },
          {
            label: t('aiStatistics.totalCost'),
            value: formatCostWithCurrency(totals.cost, currency, cnyRate),
            sub: `${t('aiStatistics.cacheHitRate')} ${formatShare(totals.cacheRead, totals.input)}`,
            accentClass: 'text-emerald-500',
          },
        ]}
      />

      <DetailSection
        title={chartMode === 'tokens' ? t('aiStatistics.dailyTrend') : t('aiStatistics.costTrend')}
        icon={TrendingUp}
      >
        {dailyRows.length > 0 ? (
          <EChartsWrapper option={chartMode === 'tokens' ? tokenOption : costOption} height={320} />
        ) : (
          <DetailEmpty label={t('aiStatistics.noDataInRange')} />
        )}
      </DetailSection>

      <DetailSection
        title={t('aiStatistics.dailyDetail')}
        icon={Table2}
        extra={
          <span className="text-xs tabular-nums text-muted-foreground">
            {t('aiStatistics.itemCount', { count: dailyRows.length })}
          </span>
        }
      >
        <DetailTable
          emptyLabel={t('aiStatistics.noDataInRange')}
          head={
            <>
              <th className={DETAIL_TH}>{t('aiStatistics.date')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.inputTokens')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.uncachedInput')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheReadTokens')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheWriteTokens')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.outputTokens')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.totalTokens')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheHitRate')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.costUnit', { symbol: currency })}</th>
            </>
          }
          footer={
            <tr>
              <td className={DETAIL_TD}>{t('aiStatistics.summaryTotal')}</td>
              <td className={DETAIL_TD_NUM}>{totals.input.toLocaleString()}</td>
              <td className={DETAIL_TD_NUM}>
                {Math.max(0, totals.input - totals.cacheRead).toLocaleString()}
              </td>
              <td className={DETAIL_TD_NUM}>{totals.cacheRead.toLocaleString()}</td>
              <td className={DETAIL_TD_NUM}>{totals.cacheWrite.toLocaleString()}</td>
              <td className={DETAIL_TD_NUM}>{totals.output.toLocaleString()}</td>
              <td className={DETAIL_TD_NUM}>{totals.total.toLocaleString()}</td>
              <td className={DETAIL_TD_NUM}>{formatShare(totals.cacheRead, totals.input)}</td>
              <td className={cn(DETAIL_TD_NUM, 'text-emerald-500')}>
                {formatCostWithCurrency(totals.cost, currency, cnyRate)}
              </td>
            </tr>
          }
        >
          {dailyRows.map((d) => {
            const inp = d.input_tokens ?? 0;
            const cr = d.cache_read_tokens ?? 0;
            return (
              <tr key={d.date} className="transition-colors hover:bg-muted/25">
                <td className={cn(DETAIL_TD, 'font-mono text-xs')}>{d.date}</td>
                <td className={DETAIL_TD_NUM}>{inp.toLocaleString()}</td>
                <td className={DETAIL_TD_NUM}>{Math.max(0, inp - cr).toLocaleString()}</td>
                <td className={DETAIL_TD_NUM}>{cr.toLocaleString()}</td>
                <td className={DETAIL_TD_NUM}>{(d.cache_write_tokens ?? 0).toLocaleString()}</td>
                <td className={DETAIL_TD_NUM}>{(d.output_tokens ?? 0).toLocaleString()}</td>
                <td className={cn(DETAIL_TD_NUM, 'font-medium')}>
                  {(d.total_tokens ?? 0).toLocaleString()}
                </td>
                <td className={DETAIL_TD_NUM}>{formatShare(cr, inp)}</td>
                <td className={cn(DETAIL_TD_NUM, 'font-medium text-emerald-500/90')}>
                  {formatCostWithCurrency(d.total_cost, currency, cnyRate)}
                </td>
              </tr>
            );
          })}
        </DetailTable>
      </DetailSection>
    </DetailDialogShell>
  );
}

// ============================================================================
// 4. 各模型 / 各类型 Token 消耗全量详情弹窗（完整图表 + 按需每日分项趋势 + 完整表格）
// ============================================================================

export function ModelTokenDetailDialog({
  open,
  onOpenChange,
  scopeBadge,
  dateWindow,
  isRangeScope,
  tokenByModel,
  currency,
  cnyRate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scopeBadge: string;
  dateWindow: DateRangeWindow;
  isRangeScope: boolean;
  tokenByModel: TokenByModel[];
  currency: Currency;
  cnyRate: number;
}) {
  const { t } = useLanguage();
  const ramp = useSeriesRamp();
  const axis = useChartAxisColors();
  const [tab, setTab] = useState<'overview' | 'trend'>('overview');
  const [trendMetric, setTrendMetric] = useState<'tokens' | 'cost'>('tokens');
  const [trendData, setTrendData] = useState<TokenTrendBreakdownData | null>(null);
  const [trendLoading, setTrendLoading] = useState(false);

  const rangeKey = `${dateWindow.start_date ?? ''}|${dateWindow.end_date ?? ''}`;

  useEffect(() => {
    setTrendData(null);
  }, [rangeKey]);

  useEffect(() => {
    if (!open || tab !== 'trend' || !isRangeScope || trendData !== null) return;
    let cancelled = false;
    setTrendLoading(true);
    aiStatisticsApi
      .getTokenTrendBreakdown('model', dateWindow.start_date, dateWindow.end_date)
      .then((res) => {
        if (!cancelled) setTrendData(res);
      })
      .catch((err) => {
        console.warn('[AIStatistics] token-trend-breakdown?group_by=model 不可用', err);
        if (!cancelled) {
          setTrendData({
            start_date: dateWindow.start_date ?? '',
            end_date: dateWindow.end_date ?? '',
            group_by: 'model',
            dates: [],
            series: [],
          });
        }
      })
      .finally(() => {
        if (!cancelled) setTrendLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, tab, isRangeScope, trendData, dateWindow.start_date, dateWindow.end_date]);

  const sorted = useMemo(
    () =>
      [...tokenByModel].sort(
        (a, b) =>
          (b.input_tokens ?? 0) +
          (b.output_tokens ?? 0) -
          ((a.input_tokens ?? 0) + (a.output_tokens ?? 0)),
      ),
    [tokenByModel],
  );

  const grandTotal = useMemo(
    () =>
      sorted.reduce((sum, item) => sum + (item.input_tokens ?? 0) + (item.output_tokens ?? 0), 0),
    [sorted],
  );
  const totalCost = useMemo(
    () => sorted.reduce((sum, item) => sum + (item.cost ?? 0), 0),
    [sorted],
  );
  const topModel = sorted[0];
  const topModelTotal = topModel ? (topModel.input_tokens ?? 0) + (topModel.output_tokens ?? 0) : 0;

  const fullBarOption = useMemo<EChartsOption>(() => {
    const names = [
      t('aiStatistics.uncachedInput'),
      t('aiStatistics.cacheHit'),
      t('aiStatistics.outputTokens'),
    ];
    const rows = sorted.map((m) => {
      const inp = m.input_tokens ?? 0;
      const cr = m.cache_read_tokens ?? 0;
      return [Math.max(0, inp - cr), cr, m.output_tokens ?? 0];
    });
    const cells = stackedCells(rows);
    const max = niceMax(rows.map((r) => r[0] + r[1] + r[2]));
    return {
      animationDuration: 500,
      grid: { left: 8, right: 24, top: 10, bottom: 38, containLabel: true },
      xAxis: {
        ...VALUE_AXIS_BASE,
        max,
        axisLabel: { fontSize: 11, formatter: compactTick },
      },
      yAxis: {
        ...CATEGORY_AXIS_BASE,
        data: sorted.map((m) => m.model || 'Unknown'),
        inverse: true,
        axisLabel: { fontSize: 11, width: 220, overflow: 'truncate' },
      },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: buildTokenStackTooltip(t('aiStatistics.totalTokens')),
      },
      legend: detailBottomLegend(names, axis.muted),
      series: names.map((name, idx) => ({
        name,
        type: 'bar' as const,
        stack: 'total',
        barMaxWidth: BAR_THICKNESS,
        itemStyle: { color: ramp[idx] },
        data: cells.map((row) => row[idx]),
      })),
    };
  }, [sorted, ramp, axis.muted, t]);

  const dailyTrendOption = useMemo<EChartsOption>(() => {
    const dates = trendData?.dates ?? [];
    const topSeries = (trendData?.series ?? []).slice(0, 8);
    const mult = currency === 'CNY' ? cnyRate : 1;
    const sym = currency === 'CNY' ? '¥' : '$';
    const names = topSeries.map((s) => s.name);
    return {
      animationDuration: 500,
      grid: { left: 10, right: 16, top: 16, bottom: 44, containLabel: true },
      xAxis: {
        ...CATEGORY_AXIS_BASE,
        data: dates.map((d) => d.slice(5)),
        axisLabel: { fontSize: 11 },
      },
      yAxis: {
        ...VALUE_AXIS_BASE,
        min: 0,
        axisLabel: {
          fontSize: 11,
          formatter: trendMetric === 'cost' ? (v: number) => `${sym}${v}` : compactTick,
        },
      },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: detailBottomLegend(names, axis.muted),
      series: topSeries.map((s, idx) => ({
        name: s.name,
        type: 'bar' as const,
        stack: 'models',
        barMaxWidth: 22,
        itemStyle: { color: pickSeriesColor(ramp, idx) },
        data:
          trendMetric === 'cost'
            ? s.daily_cost.map((c) => Number((c * mult).toFixed(4)))
            : s.daily_tokens,
      })),
    };
  }, [trendData, trendMetric, currency, cnyRate, ramp, axis.muted]);

  const chartHeight = Math.min(Math.max(sorted.length * 32 + 64, 180), 460);

  return (
    <DetailDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={t('aiStatistics.tokenByModel')}
      description={t('aiStatistics.modelDetailHint')}
      icon={Coins}
      scopeBadge={scopeBadge}
      toolbar={
        isRangeScope ? (
          <TabButtonGroup
            options={[
              {
                value: 'overview',
                label: t('aiStatistics.compositionOverview'),
                icon: <Coins className="h-4 w-4" />,
              },
              {
                value: 'trend',
                label: t('aiStatistics.dailyTrend'),
                icon: <TrendingUp className="h-4 w-4" />,
              },
            ]}
            value={tab}
            onValueChange={(v) => setTab(v as 'overview' | 'trend')}
          />
        ) : undefined
      }
    >
      <DetailKpiStrip
        items={[
          {
            label: t('aiStatistics.modelCount'),
            value: String(sorted.length),
          },
          {
            label: t('aiStatistics.totalTokens'),
            value: formatCompactNumber(grandTotal),
            sub: grandTotal.toLocaleString(),
          },
          {
            label: t('aiStatistics.topConsumer'),
            value: topModel?.model || '—',
            sub: topModel ? formatShare(topModelTotal, grandTotal) : undefined,
          },
          {
            label: t('aiStatistics.totalCost'),
            value: formatCostWithCurrency(totalCost, currency, cnyRate),
            accentClass: 'text-emerald-500',
          },
        ]}
      />

      {tab === 'overview' || !isRangeScope ? (
        <>
          <DetailSection title={t('aiStatistics.allModelsChart')} icon={Coins}>
            {sorted.length > 0 ? (
              <EChartsWrapper option={fullBarOption} height={chartHeight} />
            ) : (
              <DetailEmpty label={t('common.noData')} />
            )}
          </DetailSection>

          <DetailSection
            title={t('aiStatistics.modelDetail')}
            icon={Table2}
            extra={
              <span className="text-xs tabular-nums text-muted-foreground">
                {t('aiStatistics.itemCount', { count: sorted.length })}
              </span>
            }
          >
            <DetailTable
              emptyLabel={t('common.noData')}
              head={
                <>
                  <th className={DETAIL_TH}>{t('aiStatistics.model')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.inputTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.uncachedInput')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheReadTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheWriteTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.outputTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.totalTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheHitRate')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.share')}</th>
                  <th className={DETAIL_TH_NUM}>
                    {t('aiStatistics.costUnit', { symbol: currency })}
                  </th>
                </>
              }
            >
              {sorted.map((item, idx) => {
                const inp = item.input_tokens ?? 0;
                const outp = item.output_tokens ?? 0;
                const cr = item.cache_read_tokens ?? 0;
                const tot = inp + outp;
                return (
                  <tr key={`${item.model}-${idx}`} className="transition-colors hover:bg-muted/25">
                    <td className={cn(DETAIL_TD, 'font-medium')}>{item.model || '-'}</td>
                    <td className={DETAIL_TD_NUM}>{inp.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{Math.max(0, inp - cr).toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{cr.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>
                      {(item.cache_write_tokens ?? 0).toLocaleString()}
                    </td>
                    <td className={DETAIL_TD_NUM}>{outp.toLocaleString()}</td>
                    <td className={cn(DETAIL_TD_NUM, 'font-medium')}>{tot.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{formatShare(cr, inp)}</td>
                    <td className={DETAIL_TD_NUM}>{formatShare(tot, grandTotal)}</td>
                    <td className={cn(DETAIL_TD_NUM, 'font-medium text-emerald-500/90')}>
                      {formatCostWithCurrency(item.cost, currency, cnyRate)}
                    </td>
                  </tr>
                );
              })}
            </DetailTable>
          </DetailSection>
        </>
      ) : (
        <DetailSection
          title={t('aiStatistics.dailyModelTrend')}
          icon={TrendingUp}
          extra={
            <TabButtonGroup
              options={[
                { value: 'tokens', label: t('aiStatistics.tokenUsage') },
                { value: 'cost', label: t('aiStatistics.totalCost') },
              ]}
              value={trendMetric}
              onValueChange={(v) => setTrendMetric(v as 'tokens' | 'cost')}
            />
          }
        >
          {trendLoading ? (
            <Skeleton className="h-[320px] w-full" />
          ) : trendData && trendData.series.length > 0 ? (
            <EChartsWrapper option={dailyTrendOption} height={340} />
          ) : (
            <DetailEmpty label={t('aiStatistics.noDataInRange')} />
          )}
        </DetailSection>
      )}
    </DetailDialogShell>
  );
}

export function TypeTokenDetailDialog({
  open,
  onOpenChange,
  scopeBadge,
  dateWindow,
  isRangeScope,
  tokenByType,
  typeLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scopeBadge: string;
  dateWindow: DateRangeWindow;
  isRangeScope: boolean;
  tokenByType: TokenByType[];
  typeLabel: (raw: string) => string;
}) {
  const { t } = useLanguage();
  const ramp = useSeriesRamp();
  const axis = useChartAxisColors();
  const [tab, setTab] = useState<'overview' | 'trend'>('overview');
  const [trendMetric, setTrendMetric] = useState<'tokens' | 'requests'>('tokens');
  const [trendData, setTrendData] = useState<TokenTrendBreakdownData | null>(null);
  const [trendLoading, setTrendLoading] = useState(false);

  const rangeKey = `${dateWindow.start_date ?? ''}|${dateWindow.end_date ?? ''}`;

  useEffect(() => {
    setTrendData(null);
  }, [rangeKey]);

  useEffect(() => {
    if (!open || tab !== 'trend' || !isRangeScope || trendData !== null) return;
    let cancelled = false;
    setTrendLoading(true);
    aiStatisticsApi
      .getTokenTrendBreakdown('type', dateWindow.start_date, dateWindow.end_date)
      .then((res) => {
        if (!cancelled) setTrendData(res);
      })
      .catch((err) => {
        console.warn('[AIStatistics] token-trend-breakdown?group_by=type 不可用', err);
        if (!cancelled) {
          setTrendData({
            start_date: dateWindow.start_date ?? '',
            end_date: dateWindow.end_date ?? '',
            group_by: 'type',
            dates: [],
            series: [],
          });
        }
      })
      .finally(() => {
        if (!cancelled) setTrendLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, tab, isRangeScope, trendData, dateWindow.start_date, dateWindow.end_date]);

  const sorted = useMemo(
    () =>
      [...tokenByType].sort(
        (a, b) =>
          (b.input_tokens ?? 0) +
          (b.output_tokens ?? 0) -
          ((a.input_tokens ?? 0) + (a.output_tokens ?? 0)),
      ),
    [tokenByType],
  );

  const grandTotal = useMemo(
    () =>
      sorted.reduce((sum, item) => sum + (item.input_tokens ?? 0) + (item.output_tokens ?? 0), 0),
    [sorted],
  );
  const totalRequests = useMemo(
    () => sorted.reduce((sum, item) => sum + (item.request_count ?? 0), 0),
    [sorted],
  );

  const fullBarOption = useMemo<EChartsOption>(() => {
    const names = [
      t('aiStatistics.uncachedInput'),
      t('aiStatistics.cacheHit'),
      t('aiStatistics.outputTokens'),
    ];
    const rows = sorted.map((item) => {
      const inp = item.input_tokens ?? 0;
      const cr = item.cache_read_tokens ?? 0;
      return [Math.max(0, inp - cr), cr, item.output_tokens ?? 0];
    });
    const cells = stackedCells(rows);
    const max = niceMax(rows.map((r) => r[0] + r[1] + r[2]));
    return {
      animationDuration: 500,
      grid: { left: 8, right: 24, top: 10, bottom: 38, containLabel: true },
      xAxis: {
        ...VALUE_AXIS_BASE,
        max,
        axisLabel: { fontSize: 11, formatter: compactTick },
      },
      yAxis: {
        ...CATEGORY_AXIS_BASE,
        data: sorted.map((item) => (item.type ? typeLabel(item.type) : 'Unknown')),
        inverse: true,
        axisLabel: { fontSize: 11, width: 220, overflow: 'truncate' },
      },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: buildTokenStackTooltip(t('aiStatistics.totalTokens')),
      },
      legend: detailBottomLegend(names, axis.muted),
      series: names.map((name, idx) => ({
        name,
        type: 'bar' as const,
        stack: 'total',
        barMaxWidth: BAR_THICKNESS,
        itemStyle: { color: ramp[idx] },
        data: cells.map((row) => row[idx]),
      })),
    };
  }, [sorted, ramp, axis.muted, typeLabel, t]);

  const dailyTrendOption = useMemo<EChartsOption>(() => {
    const dates = trendData?.dates ?? [];
    const topSeries = (trendData?.series ?? []).slice(0, 8);
    const names = topSeries.map((s) => typeLabel(s.name));
    return {
      animationDuration: 500,
      grid: { left: 10, right: 16, top: 16, bottom: 44, containLabel: true },
      xAxis: {
        ...CATEGORY_AXIS_BASE,
        data: dates.map((d) => d.slice(5)),
        axisLabel: { fontSize: 11 },
      },
      yAxis: {
        ...VALUE_AXIS_BASE,
        min: 0,
        axisLabel: { fontSize: 11, formatter: compactTick },
      },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: detailBottomLegend(names, axis.muted),
      series: topSeries.map((s, idx) => ({
        name: names[idx],
        type: 'bar' as const,
        stack: 'types',
        barMaxWidth: 22,
        itemStyle: { color: pickSeriesColor(ramp, idx) },
        data: trendMetric === 'requests' ? s.daily_requests : s.daily_tokens,
      })),
    };
  }, [trendData, trendMetric, ramp, axis.muted, typeLabel]);

  const chartHeight = Math.min(Math.max(sorted.length * 30 + 64, 180), 480);

  return (
    <DetailDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={t('aiStatistics.tokenByType')}
      description={t('aiStatistics.typeDetailHint')}
      icon={Layers}
      scopeBadge={scopeBadge}
      toolbar={
        isRangeScope ? (
          <TabButtonGroup
            options={[
              {
                value: 'overview',
                label: t('aiStatistics.compositionOverview'),
                icon: <Layers className="h-4 w-4" />,
              },
              {
                value: 'trend',
                label: t('aiStatistics.dailyTrend'),
                icon: <TrendingUp className="h-4 w-4" />,
              },
            ]}
            value={tab}
            onValueChange={(v) => setTab(v as 'overview' | 'trend')}
          />
        ) : undefined
      }
    >
      <DetailKpiStrip
        items={[
          {
            label: t('aiStatistics.typeCount'),
            value: String(sorted.length),
          },
          {
            label: t('aiStatistics.totalTokens'),
            value: formatCompactNumber(grandTotal),
            sub: grandTotal.toLocaleString(),
          },
          {
            label: t('aiStatistics.requestCount'),
            value: totalRequests > 0 ? totalRequests.toLocaleString() : '—',
          },
          {
            label: t('aiStatistics.avgTokensPerRequest'),
            value: totalRequests > 0 ? formatCompactNumber(grandTotal / totalRequests) : '—',
          },
        ]}
      />

      {tab === 'overview' || !isRangeScope ? (
        <>
          <DetailSection title={t('aiStatistics.allTypesChart')} icon={Layers}>
            {sorted.length > 0 ? (
              <EChartsWrapper option={fullBarOption} height={chartHeight} />
            ) : (
              <DetailEmpty label={t('common.noData')} />
            )}
          </DetailSection>

          <DetailSection
            title={t('aiStatistics.typeDetail')}
            icon={Table2}
            extra={
              <span className="text-xs tabular-nums text-muted-foreground">
                {t('aiStatistics.itemCount', { count: sorted.length })}
              </span>
            }
          >
            <DetailTable
              emptyLabel={t('common.noData')}
              head={
                <>
                  <th className={DETAIL_TH}>{t('aiStatistics.type')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.requestCount')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.inputTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.outputTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheReadTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheWriteTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.totalTokens')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.avgTokensPerRequest')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheHitRate')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.share')}</th>
                </>
              }
            >
              {sorted.map((item, idx) => {
                const inp = item.input_tokens ?? 0;
                const outp = item.output_tokens ?? 0;
                const cr = item.cache_read_tokens ?? 0;
                const reqs = item.request_count ?? 0;
                const tot = inp + outp;
                return (
                  <tr key={`${item.type}-${idx}`} className="transition-colors hover:bg-muted/25">
                    <td className={cn(DETAIL_TD, 'font-medium')}>
                      {item.type ? (
                        <Tooltip openOnClick={false}>
                          <TooltipTrigger asChild>
                            <span>{typeLabel(item.type)}</span>
                          </TooltipTrigger>
                          <TooltipContent>{item.type}</TooltipContent>
                        </Tooltip>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className={DETAIL_TD_NUM}>{reqs > 0 ? reqs.toLocaleString() : '—'}</td>
                    <td className={DETAIL_TD_NUM}>{inp.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{outp.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{cr.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>
                      {(item.cache_write_tokens ?? 0).toLocaleString()}
                    </td>
                    <td className={cn(DETAIL_TD_NUM, 'font-medium')}>{tot.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>
                      {reqs > 0 ? Math.round(tot / reqs).toLocaleString() : '—'}
                    </td>
                    <td className={DETAIL_TD_NUM}>{formatShare(cr, inp)}</td>
                    <td className={DETAIL_TD_NUM}>{formatShare(tot, grandTotal)}</td>
                  </tr>
                );
              })}
            </DetailTable>
          </DetailSection>
        </>
      ) : (
        <DetailSection
          title={t('aiStatistics.dailyTypeTrend')}
          icon={TrendingUp}
          extra={
            <TabButtonGroup
              options={[
                { value: 'tokens', label: t('aiStatistics.tokenUsage') },
                { value: 'requests', label: t('aiStatistics.requestCount') },
              ]}
              value={trendMetric}
              onValueChange={(v) => setTrendMetric(v as 'tokens' | 'requests')}
            />
          }
        >
          {trendLoading ? (
            <Skeleton className="h-[320px] w-full" />
          ) : trendData && trendData.series.length > 0 ? (
            <EChartsWrapper option={dailyTrendOption} height={340} />
          ) : (
            <DetailEmpty label={t('aiStatistics.noDataInRange')} />
          )}
        </DetailSection>
      )}
    </DetailDialogShell>
  );
}
