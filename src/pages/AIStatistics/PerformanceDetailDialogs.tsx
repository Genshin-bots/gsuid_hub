import { useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import {
  AlertTriangle,
  CalendarDays,
  Clock,
  Gauge,
  Layers,
  Table2,
  TrendingUp,
  Zap,
} from 'lucide-react';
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
  useChartAxisColors,
  useSeriesRamp,
  withAlpha,
} from '@/components/charts';
import { Skeleton } from '@/components/ui/skeleton';
import { TabButtonGroup } from '@/components/ui/TabButtonGroup';
import { useLanguage } from '@/contexts/LanguageContext';
import type {
  HourlyPerformanceItem,
  HourlyPerformanceRangeItem,
  TokenRangeDailyItem,
} from '@/lib/api';
import {
  aggregatePerformanceByDate,
  aggregatePerformanceByDateAndModel,
  aggregatePerformanceByModel,
} from '@/lib/featureUtils';
import type { PerfHourModel, PerfHourPoint } from '@/lib/featureUtils';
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
  DetailSplitBar,
  DetailTable,
} from './DetailPrimitives';
import { detailBottomLegend, formatCompactNumber, formatShare, pickSeriesColor } from './types';

// ============================================================================
// 1. TTFT / TPS / 请求次数 单指标全量详情弹窗（完整图例 + 24h/按日切换 + 模型汇总 & 逐时段表）
// ============================================================================

export function PerfMetricDetailDialog({
  open,
  onOpenChange,
  metric,
  scopeBadge,
  isRangeScope,
  perfHourSeries,
  performanceData,
  perfRangeRows,
  perfRangeLoading,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  metric: 'ttft' | 'tps' | 'requests';
  scopeBadge: string;
  isRangeScope: boolean;
  perfHourSeries: PerfHourPoint[];
  performanceData: HourlyPerformanceItem[];
  perfRangeRows: HourlyPerformanceRangeItem[];
  perfRangeLoading: boolean;
}) {
  const { t } = useLanguage();
  const ramp = useSeriesRamp();
  const axis = useChartAxisColors();
  const [chartView, setChartView] = useState<'hourly' | 'daily'>('hourly');
  const [tableTab, setTableTab] = useState<'models' | 'slots'>('models');

  const flatRows = useMemo<PerfHourModel[]>(() => {
    if (isRangeScope) return perfRangeRows;
    return performanceData.flatMap((h) => h.providers);
  }, [isRangeScope, perfRangeRows, performanceData]);

  const modelSummaries = useMemo(() => aggregatePerformanceByModel(flatRows), [flatRows]);
  const dailyByModel = useMemo(
    () => (isRangeScope ? aggregatePerformanceByDateAndModel(perfRangeRows) : []),
    [isRangeScope, perfRangeRows],
  );
  const dailyAgg = useMemo(
    () => (isRangeScope ? aggregatePerformanceByDate(perfRangeRows) : []),
    [isRangeScope, perfRangeRows],
  );

  const modelKeys = useMemo(() => {
    const providerCount = new Set(modelSummaries.map((m) => m.provider)).size;
    return modelSummaries.map((m) => ({
      provider: m.provider,
      model: m.model,
      label: providerCount > 1 ? `${m.provider} · ${m.model}` : m.model,
    }));
  }, [modelSummaries]);

  const totals = useMemo(() => {
    let requests = 0;
    let toolCalls = 0;
    let outputTokens = 0;
    let ttftSum = 0;
    let ttftW = 0;
    let ttftMin = 0;
    let ttftMax = 0;
    let ttftSamples = 0;
    let tpsSum = 0;
    let tpsW = 0;
    let tpsMin = 0;
    let tpsMax = 0;
    let tpsSamples = 0;
    for (const m of modelSummaries) {
      requests += m.requests;
      toolCalls += m.toolCalls;
      outputTokens += m.outputTokens;
      const tw = m.ttftSamples > 0 ? m.ttftSamples : m.ttftAvg > 0 ? 1 : 0;
      if (tw > 0) {
        ttftSum += m.ttftAvg * tw;
        ttftW += tw;
        ttftSamples += m.ttftSamples;
      }
      if (m.ttftMin > 0 && (ttftMin === 0 || m.ttftMin < ttftMin)) ttftMin = m.ttftMin;
      if (m.ttftMax > ttftMax) ttftMax = m.ttftMax;

      const pw = m.tpsSamples > 0 ? m.tpsSamples : m.tpsAvg > 0 ? 1 : 0;
      if (pw > 0) {
        tpsSum += m.tpsAvg * pw;
        tpsW += pw;
        tpsSamples += m.tpsSamples;
      }
      if (m.tpsMin > 0 && (tpsMin === 0 || m.tpsMin < tpsMin)) tpsMin = m.tpsMin;
      if (m.tpsMax > tpsMax) tpsMax = m.tpsMax;
    }
    let peakHourLabel = '—';
    let peakHourReqs = 0;
    for (const point of perfHourSeries) {
      const hourReqs = point.models.reduce((sum, m) => sum + (m.request_count || 0), 0);
      if (hourReqs > peakHourReqs) {
        peakHourReqs = hourReqs;
        peakHourLabel = `${String(point.hour).padStart(2, '0')}:00`;
      }
    }
    return {
      requests,
      toolCalls,
      outputTokens,
      ttftAvg: ttftW > 0 ? ttftSum / ttftW : 0,
      ttftMin,
      ttftMax,
      ttftSamples,
      tpsAvg: tpsW > 0 ? tpsSum / tpsW : 0,
      tpsMin,
      tpsMax,
      tpsSamples,
      peakHourLabel,
      peakHourReqs,
    };
  }, [modelSummaries, perfHourSeries]);

  const chartOption = useMemo<EChartsOption>(() => {
    const useDaily = isRangeScope && chartView === 'daily';
    const xLabels = useDaily
      ? dailyByModel.map((d) => d.date.slice(5))
      : perfHourSeries.map((h) => `${String(h.hour).padStart(2, '0')}:00`);
    const names = modelKeys.map((m) => m.label);

    const pickValue = (p: PerfHourModel): number =>
      metric === 'ttft' ? p.ttft_avg_ms : metric === 'tps' ? p.tps_avg : p.request_count;

    const matrix = modelKeys.map((mk) =>
      (useDaily ? dailyByModel : perfHourSeries).map((bucket) => {
        const found = bucket.models.find(
          (item) => item.provider === mk.provider && item.model === mk.model,
        );
        if (!found) return null;
        const val = pickValue(found);
        return val > 0 ? Number(val.toFixed(2)) : null;
      }),
    );

    const allNums = matrix.flat().filter((v): v is number => v !== null);
    const maxVal =
      metric === 'requests'
        ? niceMax(xLabels.map((_, idx) => matrix.reduce((sum, row) => sum + (row[idx] ?? 0), 0)))
        : niceMax(allNums);

    const yFormatter = metric === 'ttft' ? (v: number) => `${compactTick(v)} ms` : compactTick;

    if (metric === 'requests') {
      return {
        animationDuration: 500,
        grid: { left: 10, right: 16, top: 16, bottom: 44, containLabel: true },
        xAxis: { ...CATEGORY_AXIS_BASE, data: xLabels, axisLabel: { fontSize: 11 } },
        yAxis: {
          ...VALUE_AXIS_BASE,
          min: 0,
          max: maxVal,
          axisLabel: { fontSize: 11, formatter: yFormatter },
        },
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        legend: detailBottomLegend(names, axis.muted),
        series: modelKeys.map((mk, idx) => {
          const color = pickSeriesColor(ramp, idx);
          return {
            name: mk.label,
            type: 'bar' as const,
            stack: 'requests',
            barMaxWidth: 24,
            data: matrix[idx],
            itemStyle: { color: barFill(color) },
            emphasis: { focus: 'series' as const },
          };
        }),
      };
    }

    return {
      animationDuration: 500,
      grid: { left: 10, right: 16, top: 16, bottom: 44, containLabel: true },
      xAxis: { ...CATEGORY_AXIS_BASE, data: xLabels, axisLabel: { fontSize: 11 } },
      yAxis: {
        ...VALUE_AXIS_BASE,
        min: 0,
        max: maxVal,
        axisLabel: { fontSize: 11, formatter: yFormatter },
      },
      tooltip: { trigger: 'axis', axisPointer: { type: 'line', lineStyle: { type: 'dashed' } } },
      legend: detailBottomLegend(names, axis.muted),
      series: modelKeys.map((mk, idx) => {
        const color = pickSeriesColor(ramp, idx);
        return {
          name: mk.label,
          type: 'line' as const,
          smooth: 0.25,
          connectNulls: false,
          symbol: 'circle',
          symbolSize: 5,
          data: matrix[idx],
          lineStyle: { width: 2.2, cap: 'round' as const },
          itemStyle: { color },
          areaStyle: { color: softAreaFill(color) },
          emphasis: { focus: 'series' as const },
        };
      }),
    };
  }, [isRangeScope, chartView, dailyByModel, perfHourSeries, modelKeys, metric, ramp, axis.muted]);

  const title =
    metric === 'ttft'
      ? t('aiStatistics.ttft')
      : metric === 'tps'
        ? t('aiStatistics.tps')
        : t('aiStatistics.requestCount');
  const icon = metric === 'ttft' ? Clock : metric === 'tps' ? Zap : Gauge;

  const kpis =
    metric === 'ttft'
      ? [
          {
            label: t('aiStatistics.ttftAvg'),
            value: totals.ttftAvg > 0 ? `${totals.ttftAvg.toFixed(1)} ms` : '—',
            sub:
              totals.ttftSamples > 0
                ? t('aiStatistics.sampleCount', { count: totals.ttftSamples })
                : undefined,
          },
          {
            label: t('aiStatistics.ttftMin'),
            value: totals.ttftMin > 0 ? `${totals.ttftMin.toFixed(1)} ms` : '—',
          },
          {
            label: t('aiStatistics.ttftMax'),
            value: totals.ttftMax > 0 ? `${totals.ttftMax.toFixed(1)} ms` : '—',
          },
          {
            label: t('aiStatistics.requestCount'),
            value: totals.requests.toLocaleString(),
            sub: `${t('aiStatistics.modelCount')} ${modelSummaries.length}`,
          },
        ]
      : metric === 'tps'
        ? [
            {
              label: t('aiStatistics.tpsAvg'),
              value: totals.tpsAvg > 0 ? `${totals.tpsAvg.toFixed(1)} tok/s` : '—',
              sub:
                totals.tpsSamples > 0
                  ? t('aiStatistics.sampleCount', { count: totals.tpsSamples })
                  : undefined,
            },
            {
              label: t('aiStatistics.tpsMin'),
              value: totals.tpsMin > 0 ? `${totals.tpsMin.toFixed(1)}` : '—',
            },
            {
              label: t('aiStatistics.tpsMax'),
              value: totals.tpsMax > 0 ? `${totals.tpsMax.toFixed(1)}` : '—',
            },
            {
              label: t('aiStatistics.outputTokens'),
              value: formatCompactNumber(totals.outputTokens),
              sub: totals.outputTokens.toLocaleString(),
            },
          ]
        : [
            {
              label: t('aiStatistics.requestCount'),
              value: totals.requests.toLocaleString(),
              sub: `${t('aiStatistics.modelCount')} ${modelSummaries.length}`,
            },
            {
              label: t('aiStatistics.toolCalls'),
              value: totals.toolCalls.toLocaleString(),
              sub:
                totals.requests > 0
                  ? `${(totals.toolCalls / totals.requests).toFixed(2)} / req`
                  : undefined,
            },
            {
              label: t('aiStatistics.peakHour'),
              value: totals.peakHourLabel,
              sub: `${totals.peakHourReqs.toLocaleString()} ${t('aiStatistics.requestCount')}`,
            },
            {
              label: t('aiStatistics.outputTokens'),
              value: formatCompactNumber(totals.outputTokens),
            },
          ];

  const hasChartData =
    isRangeScope && chartView === 'daily' ? dailyByModel.length > 0 : perfHourSeries.length > 0;

  return (
    <DetailDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={t('aiStatistics.performanceDetailHint')}
      icon={icon}
      scopeBadge={scopeBadge}
      toolbar={
        isRangeScope ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TabButtonGroup
              options={[
                {
                  value: 'hourly',
                  label: t('aiStatistics.hourlyProfile'),
                  icon: <Clock className="h-4 w-4" />,
                },
                {
                  value: 'daily',
                  label: t('aiStatistics.dailyTrend'),
                  icon: <TrendingUp className="h-4 w-4" />,
                },
              ]}
              value={chartView}
              onValueChange={(v) => setChartView(v as 'hourly' | 'daily')}
            />
            {chartView === 'hourly' ? (
              <span className="text-xs text-muted-foreground">
                {t('aiStatistics.hourProfileRangeHint')}
              </span>
            ) : null}
          </div>
        ) : undefined
      }
    >
      {isRangeScope && perfRangeLoading ? (
        <Skeleton className="h-[340px] w-full" />
      ) : (
        <>
          <DetailKpiStrip items={kpis} />

          <DetailSection
            title={
              isRangeScope && chartView === 'daily'
                ? t('aiStatistics.dailyTrend')
                : t('aiStatistics.hourlyProfile')
            }
            icon={icon}
          >
            {hasChartData ? (
              <EChartsWrapper option={chartOption} height={320} notMerge />
            ) : (
              <DetailEmpty label={t('common.noData')} />
            )}
          </DetailSection>

          <DetailSection
            title={
              tableTab === 'models'
                ? t('aiStatistics.modelPerformanceSummary')
                : isRangeScope
                  ? t('aiStatistics.rangePerformanceDetail')
                  : t('aiStatistics.hourlyPerformance')
            }
            icon={Table2}
            extra={
              <TabButtonGroup
                options={[
                  {
                    value: 'models',
                    label: `${t('aiStatistics.byModel')} (${modelSummaries.length})`,
                  },
                  {
                    value: 'slots',
                    label: isRangeScope
                      ? `${t('aiStatistics.dailyDetail')} (${dailyAgg.length})`
                      : `${t('aiStatistics.hourlyPerformance')} (${flatRows.length})`,
                  },
                ]}
                value={tableTab}
                onValueChange={(v) => setTableTab(v as 'models' | 'slots')}
              />
            }
          >
            {tableTab === 'models' ? (
              <DetailTable
                emptyLabel={t('common.noData')}
                head={
                  <>
                    <th className={DETAIL_TH}>{t('aiStatistics.provider')}</th>
                    <th className={DETAIL_TH}>{t('aiStatistics.model')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.requestCount')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.share')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.ttftMin')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.ttftAvg')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.ttftMax')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.tpsMin')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.tpsAvg')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.tpsMax')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.toolCalls')}</th>
                  </>
                }
              >
                {modelSummaries.map((m) => (
                  <tr
                    key={`${m.provider}-${m.model}`}
                    className="transition-colors hover:bg-muted/25"
                  >
                    <td className={DETAIL_TD}>{m.provider}</td>
                    <td className={cn(DETAIL_TD, 'font-medium')}>{m.model}</td>
                    <td className={cn(DETAIL_TD_NUM, 'font-medium')}>
                      {m.requests.toLocaleString()}
                    </td>
                    <td className={DETAIL_TD_NUM}>{formatShare(m.requests, totals.requests)}</td>
                    <td className={DETAIL_TD_NUM}>
                      {m.ttftMin > 0 ? `${m.ttftMin.toFixed(1)} ms` : '—'}
                    </td>
                    <td className={cn(DETAIL_TD_NUM, metric === 'ttft' && 'font-semibold')}>
                      {m.ttftAvg > 0 ? `${m.ttftAvg.toFixed(1)} ms` : '—'}
                    </td>
                    <td className={DETAIL_TD_NUM}>
                      {m.ttftMax > 0 ? `${m.ttftMax.toFixed(1)} ms` : '—'}
                    </td>
                    <td className={DETAIL_TD_NUM}>{m.tpsMin > 0 ? m.tpsMin.toFixed(1) : '—'}</td>
                    <td className={cn(DETAIL_TD_NUM, metric === 'tps' && 'font-semibold')}>
                      {m.tpsAvg > 0 ? m.tpsAvg.toFixed(1) : '—'}
                    </td>
                    <td className={DETAIL_TD_NUM}>{m.tpsMax > 0 ? m.tpsMax.toFixed(1) : '—'}</td>
                    <td className={DETAIL_TD_NUM}>{m.toolCalls.toLocaleString()}</td>
                  </tr>
                ))}
              </DetailTable>
            ) : isRangeScope ? (
              <DetailTable
                emptyLabel={t('common.noData')}
                head={
                  <>
                    <th className={DETAIL_TH}>{t('aiStatistics.date')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.requestCount')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.ttftMin')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.ttftAvg')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.ttftMax')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.tpsMin')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.tpsAvg')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.tpsMax')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.toolCalls')}</th>
                  </>
                }
              >
                {dailyAgg.map((row) => (
                  <tr key={row.date} className="transition-colors hover:bg-muted/25">
                    <td className={cn(DETAIL_TD, 'font-mono text-xs')}>{row.date}</td>
                    <td className={DETAIL_TD_NUM}>{row.requests.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>
                      {row.ttftMin > 0 ? `${row.ttftMin.toFixed(1)} ms` : '—'}
                    </td>
                    <td className={DETAIL_TD_NUM}>
                      {row.ttftAvg > 0 ? `${row.ttftAvg.toFixed(1)} ms` : '—'}
                    </td>
                    <td className={DETAIL_TD_NUM}>
                      {row.ttftMax > 0 ? `${row.ttftMax.toFixed(1)} ms` : '—'}
                    </td>
                    <td className={DETAIL_TD_NUM}>
                      {row.tpsMin > 0 ? row.tpsMin.toFixed(1) : '—'}
                    </td>
                    <td className={DETAIL_TD_NUM}>
                      {row.tpsAvg > 0 ? row.tpsAvg.toFixed(1) : '—'}
                    </td>
                    <td className={DETAIL_TD_NUM}>
                      {row.tpsMax > 0 ? row.tpsMax.toFixed(1) : '—'}
                    </td>
                    <td className={DETAIL_TD_NUM}>{row.toolCalls.toLocaleString()}</td>
                  </tr>
                ))}
              </DetailTable>
            ) : (
              <DetailTable
                emptyLabel={t('common.noData')}
                head={
                  <>
                    <th className={DETAIL_TH}>{t('aiStatistics.hour')}</th>
                    <th className={DETAIL_TH}>{t('aiStatistics.provider')}</th>
                    <th className={DETAIL_TH}>{t('aiStatistics.model')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.requestCount')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.ttftMin')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.ttftAvg')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.ttftMax')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.tpsAvg')}</th>
                    <th className={DETAIL_TH_NUM}>{t('aiStatistics.toolCalls')}</th>
                  </>
                }
              >
                {performanceData.flatMap((hourItem) =>
                  hourItem.providers.map((p, idx) => (
                    <tr
                      key={`${hourItem.hour}-${p.provider}-${p.model}-${idx}`}
                      className="transition-colors hover:bg-muted/25"
                    >
                      <td className={cn(DETAIL_TD, 'font-mono text-xs')}>
                        {String(hourItem.hour).padStart(2, '0')}:00
                      </td>
                      <td className={DETAIL_TD}>{p.provider}</td>
                      <td className={cn(DETAIL_TD, 'font-medium')}>{p.model}</td>
                      <td className={DETAIL_TD_NUM}>{p.request_count.toLocaleString()}</td>
                      <td className={DETAIL_TD_NUM}>
                        {p.ttft_min_ms > 0 ? `${p.ttft_min_ms.toFixed(1)} ms` : '—'}
                      </td>
                      <td className={DETAIL_TD_NUM}>{p.ttft_avg_ms.toFixed(1)} ms</td>
                      <td className={DETAIL_TD_NUM}>
                        {p.ttft_max_ms > 0 ? `${p.ttft_max_ms.toFixed(1)} ms` : '—'}
                      </td>
                      <td className={DETAIL_TD_NUM}>{p.tps_avg.toFixed(1)}</td>
                      <td className={DETAIL_TD_NUM}>{p.tool_call_count.toLocaleString()}</td>
                    </tr>
                  )),
                )}
              </DetailTable>
            )}
          </DetailSection>
        </>
      )}
    </DetailDialogShell>
  );
}

// ============================================================================
// 2. 延迟详情弹窗（点击 StatStrip 中的「延迟」）
// ============================================================================

export function LatencyDetailDialog({
  open,
  onOpenChange,
  scopeBadge,
  isRangeScope,
  latencyAvg,
  latencyP95,
  latencySamples,
  latencyEstimated,
  dailyRows,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scopeBadge: string;
  isRangeScope: boolean;
  latencyAvg: number;
  latencyP95: number;
  latencySamples: number;
  latencyEstimated: boolean;
  dailyRows: TokenRangeDailyItem[];
}) {
  const { t } = useLanguage();
  const ramp = useSeriesRamp();
  const axis = useChartAxisColors();

  const hasDailyLatency = dailyRows.some(
    (d) => (d.avg_latency ?? 0) > 0 || (d.p95_latency ?? 0) > 0,
  );

  const option = useMemo<EChartsOption>(() => {
    const names = [
      t('aiStatistics.avgLatency'),
      t('aiStatistics.p95Latency'),
      t('aiStatistics.latencySamples'),
    ];
    const latMax = niceMax(dailyRows.map((d) => Math.max(d.avg_latency ?? 0, d.p95_latency ?? 0)));
    const sampleMax = niceMax(dailyRows.map((d) => d.latency_samples ?? 0));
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
          max: latMax,
          axisLabel: { fontSize: 11, color: axis.text, formatter: '{value}s' },
        },
        {
          ...VALUE_AXIS_BASE,
          min: 0,
          max: sampleMax,
          position: 'right',
          splitLine: { show: false },
          axisLabel: { fontSize: 11, color: axis.text, formatter: compactTick },
        },
      ],
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: detailBottomLegend(names, axis.muted),
      series: [
        {
          name: names[0],
          type: 'line',
          yAxisIndex: 0,
          smooth: 0.25,
          symbolSize: 5,
          lineStyle: { width: 2.2 },
          itemStyle: { color: ramp[0] },
          areaStyle: { color: softAreaFill(ramp[0]) },
          data: dailyRows.map((d) => Number((d.avg_latency ?? 0).toFixed(2))),
        },
        {
          name: names[1],
          type: 'line',
          yAxisIndex: 0,
          smooth: 0.25,
          symbolSize: 5,
          lineStyle: { width: 2, type: 'dashed' },
          itemStyle: { color: ramp[1] },
          data: dailyRows.map((d) => Number((d.p95_latency ?? 0).toFixed(2))),
        },
        {
          name: names[2],
          type: 'bar',
          yAxisIndex: 1,
          barMaxWidth: BAR_THICKNESS,
          itemStyle: { color: withAlpha(ramp[2], 0.45), borderRadius: BAR_RADIUS_TOP },
          data: dailyRows.map((d) => d.latency_samples ?? 0),
        },
      ],
    };
  }, [dailyRows, ramp, axis.text, axis.muted, t]);

  return (
    <DetailDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={t('aiStatistics.latency')}
      description={t('aiStatistics.latencyDetailHint')}
      icon={Clock}
      scopeBadge={scopeBadge}
    >
      <DetailKpiStrip
        items={[
          {
            label: t('aiStatistics.avgLatency'),
            value: `${latencyAvg.toFixed(2)}s`,
            sub: latencyEstimated ? t('aiStatistics.latencyEstimated') : undefined,
          },
          {
            label: isRangeScope ? t('aiStatistics.peakP95Latency') : t('aiStatistics.p95Latency'),
            value: `${latencyP95.toFixed(2)}s`,
          },
          {
            label: t('aiStatistics.tailSpread'),
            value: `+${Math.max(0, latencyP95 - latencyAvg).toFixed(2)}s`,
            sub: 'P95 - Avg',
          },
          {
            label: t('aiStatistics.latencySamples'),
            value: latencySamples > 0 ? latencySamples.toLocaleString() : '—',
          },
        ]}
      />

      <DetailSection title={t('aiStatistics.latencyTrend')} icon={TrendingUp}>
        {hasDailyLatency ? (
          <EChartsWrapper option={option} height={310} />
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
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.avgLatency')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.p95Latency')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.tailSpread')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.latencySamples')}</th>
            </>
          }
        >
          {dailyRows.map((d) => {
            const avg = d.avg_latency ?? 0;
            const p95 = d.p95_latency ?? 0;
            return (
              <tr key={d.date} className="transition-colors hover:bg-muted/25">
                <td className={cn(DETAIL_TD, 'font-mono text-xs')}>{d.date}</td>
                <td className={DETAIL_TD_NUM}>{avg > 0 ? `${avg.toFixed(2)}s` : '—'}</td>
                <td className={DETAIL_TD_NUM}>{p95 > 0 ? `${p95.toFixed(2)}s` : '—'}</td>
                <td className={DETAIL_TD_NUM}>
                  {p95 > 0 ? `+${Math.max(0, p95 - avg).toFixed(2)}s` : '—'}
                </td>
                <td className={DETAIL_TD_NUM}>
                  {(d.latency_samples ?? 0) > 0 ? (d.latency_samples ?? 0).toLocaleString() : '—'}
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
// 3. 性能详情弹窗（扁平化重构，去除卡片套卡片）
// ============================================================================

export function PerfDetailDialog({
  open,
  onOpenChange,
  scopeBadge,
  perfMode,
  onPerfModeChange,
  performanceData,
  perfRangeRows,
  perfRangeLoading,
  errorBreakdown,
  perfErrorTotal,
  scopeMark,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scopeBadge: string;
  perfMode: 'day' | 'range';
  onPerfModeChange: (mode: 'day' | 'range') => void;
  performanceData: HourlyPerformanceItem[];
  perfRangeRows: HourlyPerformanceRangeItem[];
  perfRangeLoading: boolean;
  errorBreakdown: Array<{ key: string; label: string; value: number }>;
  perfErrorTotal: number;
  scopeMark: string;
}) {
  const { t } = useLanguage();
  const ramp = useSeriesRamp();

  const perfRangeAggregated = useMemo(
    () => aggregatePerformanceByDate(perfRangeRows),
    [perfRangeRows],
  );
  const modelSummaries = useMemo(
    () =>
      aggregatePerformanceByModel(
        perfMode === 'range' ? perfRangeRows : performanceData.flatMap((h) => h.providers),
      ),
    [perfMode, perfRangeRows, performanceData],
  );

  const dayRowCount = useMemo(
    () => performanceData.reduce((sum, h) => sum + h.providers.length, 0),
    [performanceData],
  );

  return (
    <DetailDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={t('aiStatistics.performanceDetail')}
      description={t('aiStatistics.performanceDetailHint')}
      icon={Gauge}
      scopeBadge={scopeBadge}
      toolbar={
        <TabButtonGroup
          options={[
            {
              value: 'day',
              label: t('aiStatistics.singleDay'),
              icon: <Clock className="h-4 w-4" />,
            },
            {
              value: 'range',
              label: t('aiStatistics.dateRangePerformance'),
              icon: <CalendarDays className="h-4 w-4" />,
            },
          ]}
          value={perfMode}
          onValueChange={(v) => onPerfModeChange(v as 'day' | 'range')}
        />
      }
    >
      {modelSummaries.length > 0 ? (
        <DetailSection
          title={t('aiStatistics.modelPerformanceSummary')}
          icon={Layers}
          extra={
            <span className="text-xs tabular-nums text-muted-foreground">
              {t('aiStatistics.itemCount', { count: modelSummaries.length })}
            </span>
          }
        >
          <DetailTable
            emptyLabel={t('common.noData')}
            head={
              <>
                <th className={DETAIL_TH}>{t('aiStatistics.provider')}</th>
                <th className={DETAIL_TH}>{t('aiStatistics.model')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.requestCount')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.ttftMin')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.ttftAvg')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.ttftMax')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.tpsAvg')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.toolCalls')}</th>
              </>
            }
          >
            {modelSummaries.map((m) => (
              <tr key={`${m.provider}-${m.model}`} className="transition-colors hover:bg-muted/25">
                <td className={DETAIL_TD}>{m.provider}</td>
                <td className={cn(DETAIL_TD, 'font-medium')}>{m.model}</td>
                <td className={DETAIL_TD_NUM}>{m.requests.toLocaleString()}</td>
                <td className={DETAIL_TD_NUM}>
                  {m.ttftMin > 0 ? `${m.ttftMin.toFixed(1)} ms` : '—'}
                </td>
                <td className={DETAIL_TD_NUM}>
                  {m.ttftAvg > 0 ? `${m.ttftAvg.toFixed(1)} ms` : '—'}
                </td>
                <td className={DETAIL_TD_NUM}>
                  {m.ttftMax > 0 ? `${m.ttftMax.toFixed(1)} ms` : '—'}
                </td>
                <td className={DETAIL_TD_NUM}>{m.tpsAvg > 0 ? m.tpsAvg.toFixed(1) : '—'}</td>
                <td className={DETAIL_TD_NUM}>{m.toolCalls.toLocaleString()}</td>
              </tr>
            ))}
          </DetailTable>
        </DetailSection>
      ) : null}

      {perfMode === 'range' ? (
        perfRangeLoading ? (
          <Skeleton className="h-[240px] w-full" />
        ) : (
          <DetailSection
            title={t('aiStatistics.rangePerformanceDetail')}
            icon={Gauge}
            extra={
              <span className="text-xs tabular-nums text-muted-foreground">
                {t('aiStatistics.itemCount', { count: perfRangeAggregated.length })}
              </span>
            }
          >
            <DetailTable
              emptyLabel={t('common.noData')}
              head={
                <>
                  <th className={DETAIL_TH}>{t('aiStatistics.date')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.requestCount')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.ttftMin')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.ttftAvg')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.ttftMax')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.tpsAvg')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.toolCalls')}</th>
                </>
              }
            >
              {perfRangeAggregated.map((row) => (
                <tr key={row.date} className="transition-colors hover:bg-muted/25">
                  <td className={cn(DETAIL_TD, 'font-mono text-xs')}>{row.date}</td>
                  <td className={DETAIL_TD_NUM}>{row.requests.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>
                    {row.ttftMin > 0 ? `${row.ttftMin.toFixed(1)} ms` : '—'}
                  </td>
                  <td className={DETAIL_TD_NUM}>{row.ttftAvg.toFixed(1)} ms</td>
                  <td className={DETAIL_TD_NUM}>
                    {row.ttftMax > 0 ? `${row.ttftMax.toFixed(1)} ms` : '—'}
                  </td>
                  <td className={DETAIL_TD_NUM}>{row.tpsAvg.toFixed(1)}</td>
                  <td className={DETAIL_TD_NUM}>{row.toolCalls.toLocaleString()}</td>
                </tr>
              ))}
            </DetailTable>
          </DetailSection>
        )
      ) : (
        <DetailSection
          title={t('aiStatistics.hourlyPerformance')}
          icon={Gauge}
          extra={
            <span className="text-xs tabular-nums text-muted-foreground">
              {t('aiStatistics.itemCount', { count: dayRowCount })}
            </span>
          }
        >
          <DetailTable
            emptyLabel={t('common.noData')}
            head={
              <>
                <th className={DETAIL_TH}>{t('aiStatistics.hour')}</th>
                <th className={DETAIL_TH}>{t('aiStatistics.provider')}</th>
                <th className={DETAIL_TH}>{t('aiStatistics.model')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.requestCount')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.ttftAvg')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.tpsAvg')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.inputTokens')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.outputTokens')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheReadTokens')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.cacheWriteTokens')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.toolCalls')}</th>
              </>
            }
          >
            {performanceData.flatMap((hourItem) =>
              hourItem.providers.map((p, idx) => (
                <tr
                  key={`${hourItem.hour}-${p.provider}-${p.model}-${idx}`}
                  className="transition-colors hover:bg-muted/25"
                >
                  <td className={cn(DETAIL_TD, 'font-mono text-xs')}>
                    {String(hourItem.hour).padStart(2, '0')}:00
                  </td>
                  <td className={DETAIL_TD}>{p.provider}</td>
                  <td className={cn(DETAIL_TD, 'font-medium')}>{p.model}</td>
                  <td className={DETAIL_TD_NUM}>{p.request_count.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{p.ttft_avg_ms.toFixed(1)} ms</td>
                  <td className={DETAIL_TD_NUM}>{p.tps_avg.toFixed(1)}</td>
                  <td className={DETAIL_TD_NUM}>{p.input_tokens.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{p.output_tokens.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{p.cache_read_tokens.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{p.cache_write_tokens.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{p.tool_call_count.toLocaleString()}</td>
                </tr>
              )),
            )}
          </DetailTable>
        </DetailSection>
      )}

      {errorBreakdown.length > 0 ? (
        <DetailSection
          title={t('aiStatistics.errorStats')}
          icon={AlertTriangle}
          extra={
            <span className="text-xs tabular-nums text-muted-foreground">
              {scopeMark} · {t('aiStatistics.errorCount', { count: perfErrorTotal })}
            </span>
          }
        >
          <div className="space-y-3">
            <DetailSplitBar
              segments={errorBreakdown.map((item, idx) => ({
                label: item.label,
                value: item.value,
                color: pickSeriesColor(ramp, idx),
              }))}
            />
            <DetailTable
              emptyLabel={t('common.noData')}
              head={
                <>
                  <th className={DETAIL_TH}>{t('aiStatistics.errorType')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.requestCount')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.share')}</th>
                </>
              }
            >
              {errorBreakdown.map((item, idx) => (
                <tr key={item.key} className="transition-colors hover:bg-muted/25">
                  <td className={DETAIL_TD}>
                    <span className="flex items-center gap-1.5">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: pickSeriesColor(ramp, idx) }}
                      />
                      {item.label}
                    </span>
                  </td>
                  <td className={DETAIL_TD_NUM}>{item.value.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{formatShare(item.value, perfErrorTotal || 1)}</td>
                </tr>
              ))}
            </DetailTable>
          </div>
        </DetailSection>
      ) : null}
    </DetailDialogShell>
  );
}
