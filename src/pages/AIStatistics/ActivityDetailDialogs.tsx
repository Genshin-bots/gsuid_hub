import { useEffect, useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import {
  Activity,
  AlertTriangle,
  Brain,
  Database,
  GitBranch,
  Layers,
  Table2,
  Target,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import {
  BAR_RADIUS_RIGHT,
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
import { aiStatisticsApi } from '@/lib/api';
import type { AIErrorEvent, HeartbeatGroupItem, TokenRangeDailyItem } from '@/lib/api';
import { memoryIngestHealth } from '@/lib/featureUtils';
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
import type {
  DateRangeWindow,
  EfficiencyStats,
  HeartbeatStats,
  IntentDistribution,
  MemoryStats,
  RagDocument,
  RagStats,
  TriggerDistribution,
} from './types';

// ============================================================================
// 1. 效率趋势 & 运行构成 详情弹窗
// ============================================================================

export function EfficiencyDetailDialog({
  open,
  onOpenChange,
  scopeBadge,
  efficiency,
  dailyRows,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scopeBadge: string;
  efficiency: EfficiencyStats;
  dailyRows: TokenRangeDailyItem[];
}) {
  const { t } = useLanguage();
  const ramp = useSeriesRamp();
  const axis = useChartAxisColors();
  const [tab, setTab] = useState<'trend' | 'composition'>('trend');

  const trendOption = useMemo<EChartsOption>(() => {
    const names = [
      t('aiStatistics.avgTokensPerUserTurn'),
      t('aiStatistics.avgTokensPerAgentRun'),
      t('aiStatistics.userTurnCount'),
      t('aiStatistics.agentRunCount'),
    ];
    const tokenMax = niceMax(
      dailyRows.map((d) =>
        Math.max(d.avg_tokens_per_user_turn ?? 0, d.avg_tokens_per_agent_run ?? 0),
      ),
    );
    const countMax = niceMax(
      dailyRows.map((d) => Math.max(d.user_turn_count ?? 0, d.agent_run_count ?? 0)),
    );
    return {
      animationDuration: 500,
      grid: { left: 10, right: 16, top: 16, bottom: 44, containLabel: true },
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
          max: countMax,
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
          data: dailyRows.map((d) => Math.round(d.avg_tokens_per_user_turn ?? 0)),
        },
        {
          name: names[1],
          type: 'line',
          yAxisIndex: 0,
          smooth: 0.25,
          symbolSize: 5,
          lineStyle: { width: 2 },
          itemStyle: { color: ramp[1] },
          data: dailyRows.map((d) => Math.round(d.avg_tokens_per_agent_run ?? 0)),
        },
        {
          name: names[2],
          type: 'bar',
          yAxisIndex: 1,
          barMaxWidth: 14,
          itemStyle: { color: withAlpha(ramp[2], 0.7), borderRadius: BAR_RADIUS_TOP },
          data: dailyRows.map((d) => d.user_turn_count ?? 0),
        },
        {
          name: names[3],
          type: 'bar',
          yAxisIndex: 1,
          barMaxWidth: 14,
          itemStyle: { color: withAlpha(ramp[3], 0.55), borderRadius: BAR_RADIUS_TOP },
          data: dailyRows.map((d) => d.agent_run_count ?? 0),
        },
      ],
    };
  }, [dailyRows, ramp, axis.text, axis.muted, t]);

  const compositionOption = useMemo<EChartsOption>(() => {
    const names = [
      t('aiStatistics.rootAgentRuns'),
      t('aiStatistics.nestedAgentRuns'),
      t('aiStatistics.avgAgentRunsPerUserTurn'),
    ];
    const runMax = niceMax(dailyRows.map((d) => d.agent_run_count ?? 0));
    return {
      animationDuration: 500,
      grid: { left: 10, right: 16, top: 16, bottom: 44, containLabel: true },
      xAxis: {
        ...CATEGORY_AXIS_BASE,
        data: dailyRows.map((d) => d.date.slice(5)),
        axisLabel: { fontSize: 11 },
      },
      yAxis: [
        {
          ...VALUE_AXIS_BASE,
          min: 0,
          max: runMax,
          axisLabel: { fontSize: 11, color: axis.text, formatter: compactTick },
        },
        {
          ...VALUE_AXIS_BASE,
          min: 0,
          position: 'right',
          splitLine: { show: false },
          axisLabel: { fontSize: 11, color: axis.text },
        },
      ],
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: detailBottomLegend(names, axis.muted),
      series: [
        {
          name: names[0],
          type: 'bar',
          stack: 'runs',
          yAxisIndex: 0,
          barMaxWidth: 22,
          itemStyle: { color: ramp[0] },
          data: dailyRows.map((d) => d.root_agent_run_count ?? 0),
        },
        {
          name: names[1],
          type: 'bar',
          stack: 'runs',
          yAxisIndex: 0,
          barMaxWidth: 22,
          itemStyle: { color: ramp[1], borderRadius: BAR_RADIUS_TOP },
          data: dailyRows.map((d) => d.nested_agent_run_count ?? 0),
        },
        {
          name: names[2],
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.25,
          symbolSize: 5,
          lineStyle: { width: 2 },
          itemStyle: { color: ramp[2] },
          data: dailyRows.map((d) => Number((d.avg_agent_runs_per_user_turn ?? 0).toFixed(2))),
        },
      ],
    };
  }, [dailyRows, ramp, axis.text, axis.muted, t]);

  return (
    <DetailDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={t('aiStatistics.efficiencyTitle')}
      description={t('aiStatistics.efficiencyHint')}
      icon={Target}
      scopeBadge={scopeBadge}
      toolbar={
        <TabButtonGroup
          options={[
            {
              value: 'trend',
              label: t('aiStatistics.efficiencyTrend'),
              icon: <TrendingUp className="h-4 w-4" />,
            },
            {
              value: 'composition',
              label: t('aiStatistics.runComposition'),
              icon: <GitBranch className="h-4 w-4" />,
            },
          ]}
          value={tab}
          onValueChange={(v) => setTab(v as 'trend' | 'composition')}
        />
      }
    >
      <DetailKpiStrip
        items={[
          {
            label: t('aiStatistics.userTurnCount'),
            value: (efficiency.user_turn_count ?? 0).toLocaleString(),
            sub: `${t('aiStatistics.userTurnTokens')} ${formatCompactNumber(
              (efficiency.user_turn_input_tokens ?? 0) + (efficiency.user_turn_output_tokens ?? 0),
            )}`,
          },
          {
            label: t('aiStatistics.agentRunCount'),
            value: (efficiency.agent_run_count ?? 0).toLocaleString(),
            sub: `${t('aiStatistics.rootAgentRuns')} ${(efficiency.root_agent_run_count ?? 0).toLocaleString()} · ${t('aiStatistics.nestedAgentRuns')} ${(efficiency.nested_agent_run_count ?? 0).toLocaleString()}`,
          },
          {
            label: t('aiStatistics.avgTokensPerUserTurn'),
            value: formatCompactNumber(efficiency.avg_tokens_per_user_turn ?? 0),
            sub: `${t('aiStatistics.avgInputPerUserTurn')} ${formatCompactNumber(efficiency.avg_input_tokens_per_user_turn ?? 0)} · ${t('aiStatistics.avgOutputPerUserTurn')} ${formatCompactNumber(efficiency.avg_output_tokens_per_user_turn ?? 0)}`,
          },
          {
            label: t('aiStatistics.avgAgentRunsPerUserTurn'),
            value: (efficiency.avg_agent_runs_per_user_turn ?? 0).toFixed(2),
            sub: `${t('aiStatistics.avgTokensPerAgentRun')} ${formatCompactNumber(efficiency.avg_tokens_per_agent_run ?? 0)}`,
          },
        ]}
      />

      <DetailSection
        title={
          tab === 'trend' ? t('aiStatistics.efficiencyTrend') : t('aiStatistics.runComposition')
        }
        icon={tab === 'trend' ? Target : GitBranch}
      >
        {dailyRows.length > 0 ? (
          <EChartsWrapper
            option={tab === 'trend' ? trendOption : compositionOption}
            height={310}
            notMerge
          />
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
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.userTurnCount')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.agentRunCount')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.rootAgentRuns')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.nestedAgentRuns')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.avgTokensPerUserTurn')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.avgTokensPerAgentRun')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.avgAgentRunsPerUserTurn')}</th>
            </>
          }
        >
          {dailyRows.map((d) => (
            <tr key={d.date} className="transition-colors hover:bg-muted/25">
              <td className={cn(DETAIL_TD, 'font-mono text-xs')}>{d.date}</td>
              <td className={DETAIL_TD_NUM}>{(d.user_turn_count ?? 0).toLocaleString()}</td>
              <td className={DETAIL_TD_NUM}>{(d.agent_run_count ?? 0).toLocaleString()}</td>
              <td className={DETAIL_TD_NUM}>{(d.root_agent_run_count ?? 0).toLocaleString()}</td>
              <td className={DETAIL_TD_NUM}>{(d.nested_agent_run_count ?? 0).toLocaleString()}</td>
              <td className={DETAIL_TD_NUM}>
                {Math.round(d.avg_tokens_per_user_turn ?? 0).toLocaleString()}
              </td>
              <td className={DETAIL_TD_NUM}>
                {Math.round(d.avg_tokens_per_agent_run ?? 0).toLocaleString()}
              </td>
              <td className={DETAIL_TD_NUM}>{(d.avg_agent_runs_per_user_turn ?? 0).toFixed(2)}</td>
            </tr>
          ))}
        </DetailTable>
      </DetailSection>
    </DetailDialogShell>
  );
}

// ============================================================================
// 2. 意图分布详情弹窗
// ============================================================================

export function IntentDetailDialog({
  open,
  onOpenChange,
  scopeBadge,
  intentDistribution,
  dailyRows,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scopeBadge: string;
  intentDistribution: IntentDistribution;
  dailyRows: TokenRangeDailyItem[];
}) {
  const { t } = useLanguage();
  const ramp = useSeriesRamp();
  const axis = useChartAxisColors();

  const items = useMemo(
    () =>
      Object.entries(intentDistribution)
        .map(([name, d]) => ({ name, count: d?.count ?? 0 }))
        .sort((a, b) => b.count - a.count),
    [intentDistribution],
  );
  const total = items.reduce((sum, i) => sum + i.count, 0);
  const hasDaily = dailyRows.some(
    (d) => (d.intent_chat ?? 0) + (d.intent_tool ?? 0) + (d.intent_qa ?? 0) > 0,
  );

  const dailyOption = useMemo<EChartsOption>(() => {
    const names = ['chat', 'tool', 'qa'];
    return {
      animationDuration: 500,
      grid: { left: 10, right: 16, top: 16, bottom: 42, containLabel: true },
      xAxis: {
        ...CATEGORY_AXIS_BASE,
        data: dailyRows.map((d) => d.date.slice(5)),
        axisLabel: { fontSize: 11 },
      },
      yAxis: { ...VALUE_AXIS_BASE, min: 0, axisLabel: { fontSize: 11, formatter: compactTick } },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: detailBottomLegend(names, axis.muted),
      series: [
        {
          name: 'chat',
          type: 'bar',
          stack: 'intent',
          barMaxWidth: 22,
          itemStyle: { color: ramp[0] },
          data: dailyRows.map((d) => d.intent_chat ?? 0),
        },
        {
          name: 'tool',
          type: 'bar',
          stack: 'intent',
          barMaxWidth: 22,
          itemStyle: { color: ramp[1] },
          data: dailyRows.map((d) => d.intent_tool ?? 0),
        },
        {
          name: 'qa',
          type: 'bar',
          stack: 'intent',
          barMaxWidth: 22,
          itemStyle: { color: ramp[2], borderRadius: BAR_RADIUS_TOP },
          data: dailyRows.map((d) => d.intent_qa ?? 0),
        },
      ],
    };
  }, [dailyRows, ramp, axis.muted]);

  return (
    <DetailDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={t('aiStatistics.intentDistribution')}
      description={t('aiStatistics.intentDetailHint')}
      icon={Brain}
      scopeBadge={scopeBadge}
    >
      <DetailKpiStrip
        items={[
          { label: t('aiStatistics.summaryTotal'), value: total.toLocaleString() },
          ...items.slice(0, 3).map((item) => ({
            label: item.name,
            value: item.count.toLocaleString(),
            sub: formatShare(item.count, total),
          })),
        ]}
      />

      <DetailSection title={t('aiStatistics.compositionOverview')} icon={Brain}>
        <DetailSplitBar
          segments={items.map((item, idx) => ({
            label: item.name,
            value: item.count,
            color: pickSeriesColor(ramp, idx),
          }))}
        />
        <DetailTable
          emptyLabel={t('common.noData')}
          head={
            <>
              <th className={DETAIL_TH}>{t('aiStatistics.type')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.requestCount')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.share')}</th>
            </>
          }
        >
          {items.map((item, idx) => (
            <tr key={item.name} className="transition-colors hover:bg-muted/25">
              <td className={DETAIL_TD}>
                <span className="flex items-center gap-2">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: pickSeriesColor(ramp, idx) }}
                  />
                  <span className="font-medium">{item.name}</span>
                </span>
              </td>
              <td className={DETAIL_TD_NUM}>{item.count.toLocaleString()}</td>
              <td className={DETAIL_TD_NUM}>{formatShare(item.count, total)}</td>
            </tr>
          ))}
        </DetailTable>
      </DetailSection>

      {hasDaily ? (
        <>
          <DetailSection title={t('aiStatistics.dailyTrend')} icon={TrendingUp}>
            <EChartsWrapper option={dailyOption} height={280} />
          </DetailSection>
          <DetailSection title={t('aiStatistics.dailyDetail')} icon={Table2}>
            <DetailTable
              emptyLabel={t('aiStatistics.noDataInRange')}
              head={
                <>
                  <th className={DETAIL_TH}>{t('aiStatistics.date')}</th>
                  <th className={DETAIL_TH_NUM}>chat</th>
                  <th className={DETAIL_TH_NUM}>tool</th>
                  <th className={DETAIL_TH_NUM}>qa</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.summaryTotal')}</th>
                </>
              }
            >
              {dailyRows.map((d) => {
                const c = d.intent_chat ?? 0;
                const tl = d.intent_tool ?? 0;
                const q = d.intent_qa ?? 0;
                return (
                  <tr key={d.date} className="transition-colors hover:bg-muted/25">
                    <td className={cn(DETAIL_TD, 'font-mono text-xs')}>{d.date}</td>
                    <td className={DETAIL_TD_NUM}>{c.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{tl.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{q.toLocaleString()}</td>
                    <td className={cn(DETAIL_TD_NUM, 'font-medium')}>
                      {(c + tl + q).toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </DetailTable>
          </DetailSection>
        </>
      ) : null}
    </DetailDialogShell>
  );
}

// ============================================================================
// 3. 触发方式详情弹窗
// ============================================================================

export function TriggerDetailDialog({
  open,
  onOpenChange,
  scopeBadge,
  triggerDistribution,
  dailyRows,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scopeBadge: string;
  triggerDistribution: TriggerDistribution;
  dailyRows: TokenRangeDailyItem[];
}) {
  const { t } = useLanguage();
  const ramp = useSeriesRamp();
  const axis = useChartAxisColors();

  const items = useMemo(
    () =>
      Object.entries(triggerDistribution)
        .map(([name, data]) => ({
          name,
          count: typeof data === 'number' ? data : (data?.count ?? 0),
        }))
        .sort((a, b) => b.count - a.count),
    [triggerDistribution],
  );
  const total = items.reduce((sum, i) => sum + i.count, 0);
  const hasDaily = dailyRows.some(
    (d) =>
      (d.trigger_mention ?? 0) +
        (d.trigger_keyword ?? 0) +
        (d.trigger_heartbeat ?? 0) +
        (d.trigger_scheduled ?? 0) >
      0,
  );

  const dailyOption = useMemo<EChartsOption>(() => {
    const names = ['mention', 'keyword', 'heartbeat', 'scheduled'];
    return {
      animationDuration: 500,
      grid: { left: 10, right: 16, top: 16, bottom: 42, containLabel: true },
      xAxis: {
        ...CATEGORY_AXIS_BASE,
        data: dailyRows.map((d) => d.date.slice(5)),
        axisLabel: { fontSize: 11 },
      },
      yAxis: { ...VALUE_AXIS_BASE, min: 0, axisLabel: { fontSize: 11, formatter: compactTick } },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: detailBottomLegend(names, axis.muted),
      series: [
        {
          name: 'mention',
          type: 'bar',
          stack: 'trigger',
          barMaxWidth: 22,
          itemStyle: { color: ramp[0] },
          data: dailyRows.map((d) => d.trigger_mention ?? 0),
        },
        {
          name: 'keyword',
          type: 'bar',
          stack: 'trigger',
          barMaxWidth: 22,
          itemStyle: { color: ramp[1] },
          data: dailyRows.map((d) => d.trigger_keyword ?? 0),
        },
        {
          name: 'heartbeat',
          type: 'bar',
          stack: 'trigger',
          barMaxWidth: 22,
          itemStyle: { color: ramp[2] },
          data: dailyRows.map((d) => d.trigger_heartbeat ?? 0),
        },
        {
          name: 'scheduled',
          type: 'bar',
          stack: 'trigger',
          barMaxWidth: 22,
          itemStyle: { color: ramp[3], borderRadius: BAR_RADIUS_TOP },
          data: dailyRows.map((d) => d.trigger_scheduled ?? 0),
        },
      ],
    };
  }, [dailyRows, ramp, axis.muted]);

  return (
    <DetailDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={t('aiStatistics.triggerDistribution')}
      description={t('aiStatistics.triggerDetailHint')}
      icon={Zap}
      scopeBadge={scopeBadge}
    >
      <DetailKpiStrip
        items={[
          { label: t('aiStatistics.summaryTotal'), value: total.toLocaleString() },
          ...items.slice(0, 3).map((item) => ({
            label: item.name,
            value: item.count.toLocaleString(),
            sub: formatShare(item.count, total),
          })),
        ]}
      />

      <DetailSection title={t('aiStatistics.compositionOverview')} icon={Zap}>
        <DetailSplitBar
          segments={items.map((item, idx) => ({
            label: item.name,
            value: item.count,
            color: pickSeriesColor(ramp, idx),
          }))}
        />
        <DetailTable
          emptyLabel={t('common.noData')}
          head={
            <>
              <th className={DETAIL_TH}>{t('aiStatistics.triggerDistribution')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.requestCount')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.share')}</th>
            </>
          }
        >
          {items.map((item, idx) => (
            <tr key={item.name} className="transition-colors hover:bg-muted/25">
              <td className={DETAIL_TD}>
                <span className="flex items-center gap-2">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: pickSeriesColor(ramp, idx) }}
                  />
                  <span className="font-medium">{item.name}</span>
                </span>
              </td>
              <td className={DETAIL_TD_NUM}>{item.count.toLocaleString()}</td>
              <td className={DETAIL_TD_NUM}>{formatShare(item.count, total)}</td>
            </tr>
          ))}
        </DetailTable>
      </DetailSection>

      {hasDaily ? (
        <>
          <DetailSection title={t('aiStatistics.dailyTrend')} icon={TrendingUp}>
            <EChartsWrapper option={dailyOption} height={280} />
          </DetailSection>
          <DetailSection title={t('aiStatistics.dailyDetail')} icon={Table2}>
            <DetailTable
              emptyLabel={t('aiStatistics.noDataInRange')}
              head={
                <>
                  <th className={DETAIL_TH}>{t('aiStatistics.date')}</th>
                  <th className={DETAIL_TH_NUM}>mention</th>
                  <th className={DETAIL_TH_NUM}>keyword</th>
                  <th className={DETAIL_TH_NUM}>heartbeat</th>
                  <th className={DETAIL_TH_NUM}>scheduled</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.summaryTotal')}</th>
                </>
              }
            >
              {dailyRows.map((d) => {
                const m = d.trigger_mention ?? 0;
                const k = d.trigger_keyword ?? 0;
                const h = d.trigger_heartbeat ?? 0;
                const s = d.trigger_scheduled ?? 0;
                return (
                  <tr key={d.date} className="transition-colors hover:bg-muted/25">
                    <td className={cn(DETAIL_TD, 'font-mono text-xs')}>{d.date}</td>
                    <td className={DETAIL_TD_NUM}>{m.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{k.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{h.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{s.toLocaleString()}</td>
                    <td className={cn(DETAIL_TD_NUM, 'font-medium')}>
                      {(m + k + h + s).toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </DetailTable>
          </DetailSection>
        </>
      ) : null}
    </DetailDialogShell>
  );
}

// ============================================================================
// 4. RAG 效果详情弹窗
// ============================================================================

export function RagDetailDialog({
  open,
  onOpenChange,
  scopeBadge,
  rag,
  dailyRows,
  ragDocuments,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scopeBadge: string;
  rag: RagStats;
  dailyRows: TokenRangeDailyItem[];
  ragDocuments: RagDocument[];
}) {
  const { t } = useLanguage();
  const ramp = useSeriesRamp();
  const axis = useChartAxisColors();
  const [tab, setTab] = useState<'trend' | 'documents'>('trend');

  const sortedDocs = useMemo(
    () =>
      [...ragDocuments]
        .filter((d) => (d?.hit_count ?? 0) > 0)
        .sort((a, b) => (b.hit_count ?? 0) - (a.hit_count ?? 0)),
    [ragDocuments],
  );
  const topDocs = sortedDocs.slice(0, 15);
  const totalDocHits = sortedDocs.reduce((sum, d) => sum + (d.hit_count ?? 0), 0);

  const trendOption = useMemo<EChartsOption>(() => {
    const names = [t('aiStatistics.hit'), t('aiStatistics.miss'), t('aiStatistics.hitRate')];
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
          stack: 'rag',
          yAxisIndex: 0,
          barMaxWidth: 22,
          itemStyle: { color: ramp[0] },
          data: dailyRows.map((d) => d.rag_hit_count ?? 0),
        },
        {
          name: names[1],
          type: 'bar',
          stack: 'rag',
          yAxisIndex: 0,
          barMaxWidth: 22,
          itemStyle: { color: withAlpha(ramp[3], 0.45), borderRadius: BAR_RADIUS_TOP },
          data: dailyRows.map((d) => d.rag_miss_count ?? 0),
        },
        {
          name: names[2],
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.25,
          symbolSize: 5,
          lineStyle: { width: 2.2 },
          itemStyle: { color: ramp[1] },
          data: dailyRows.map((d) => {
            const h = d.rag_hit_count ?? 0;
            const tot = h + (d.rag_miss_count ?? 0);
            return tot > 0 ? Number(((h / tot) * 100).toFixed(1)) : 0;
          }),
        },
      ],
    };
  }, [dailyRows, ramp, axis.text, axis.muted, t]);

  const docsBarOption = useMemo<EChartsOption>(
    () => ({
      animationDuration: 500,
      grid: { left: 8, right: 32, top: 8, bottom: 12, containLabel: true },
      xAxis: { ...VALUE_AXIS_BASE, axisLabel: { fontSize: 11, formatter: compactTick } },
      yAxis: {
        ...CATEGORY_AXIS_BASE,
        data: topDocs.map((d) => d.document_name || '-'),
        inverse: true,
        axisLabel: { fontSize: 11, width: 220, overflow: 'truncate' },
      },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: { show: false },
      series: [
        {
          type: 'bar',
          barMaxWidth: BAR_THICKNESS,
          itemStyle: { color: barFill(ramp[0]), borderRadius: BAR_RADIUS_RIGHT },
          label: { show: true, position: 'right', fontSize: 11, color: axis.muted },
          data: topDocs.map((d) => d.hit_count),
        },
      ],
    }),
    [topDocs, ramp, axis.muted],
  );

  const ragTotal = (rag.hit_count ?? 0) + (rag.miss_count ?? 0);

  return (
    <DetailDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={t('aiStatistics.ragEffect')}
      description={t('aiStatistics.ragDetailHint')}
      icon={Database}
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
              value: 'documents',
              label: `${t('aiStatistics.ragDocumentDetail')} (${sortedDocs.length})`,
              icon: <Layers className="h-4 w-4" />,
            },
          ]}
          value={tab}
          onValueChange={(v) => setTab(v as 'trend' | 'documents')}
        />
      }
    >
      <DetailKpiStrip
        items={[
          { label: t('aiStatistics.hitRate'), value: `${(rag.hit_rate ?? 0).toFixed(1)}%` },
          { label: t('aiStatistics.hit'), value: (rag.hit_count ?? 0).toLocaleString() },
          { label: t('aiStatistics.miss'), value: (rag.miss_count ?? 0).toLocaleString() },
          {
            label: t('aiStatistics.ragDocuments'),
            value: String(sortedDocs.length),
            sub: `${t('aiStatistics.summaryTotal')} ${ragTotal.toLocaleString()}`,
          },
        ]}
      />

      {tab === 'trend' ? (
        <>
          <DetailSection title={t('aiStatistics.dailyTrend')} icon={TrendingUp}>
            {dailyRows.length > 0 ? (
              <EChartsWrapper option={trendOption} height={300} />
            ) : (
              <DetailEmpty label={t('aiStatistics.noDataInRange')} />
            )}
          </DetailSection>

          <DetailSection title={t('aiStatistics.dailyDetail')} icon={Table2}>
            <DetailTable
              emptyLabel={t('aiStatistics.noDataInRange')}
              head={
                <>
                  <th className={DETAIL_TH}>{t('aiStatistics.date')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.hit')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.miss')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.summaryTotal')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.hitRate')}</th>
                </>
              }
            >
              {dailyRows.map((d) => {
                const h = d.rag_hit_count ?? 0;
                const m = d.rag_miss_count ?? 0;
                return (
                  <tr key={d.date} className="transition-colors hover:bg-muted/25">
                    <td className={cn(DETAIL_TD, 'font-mono text-xs')}>{d.date}</td>
                    <td className={DETAIL_TD_NUM}>{h.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{m.toLocaleString()}</td>
                    <td className={DETAIL_TD_NUM}>{(h + m).toLocaleString()}</td>
                    <td className={cn(DETAIL_TD_NUM, 'font-medium')}>{formatShare(h, h + m)}</td>
                  </tr>
                );
              })}
            </DetailTable>
          </DetailSection>
        </>
      ) : (
        <>
          {topDocs.length > 0 ? (
            <DetailSection title={t('aiStatistics.ragDocuments')} icon={Database}>
              <EChartsWrapper
                option={docsBarOption}
                height={Math.min(Math.max(topDocs.length * 28 + 36, 160), 440)}
              />
            </DetailSection>
          ) : null}
          <DetailSection title={t('aiStatistics.ragDocumentDetail')} icon={Table2}>
            <DetailTable
              emptyLabel={t('common.noData')}
              head={
                <>
                  <th className={DETAIL_TH}>{t('aiStatistics.documentName')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.hitCount')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.share')}</th>
                </>
              }
            >
              {sortedDocs.map((doc, idx) => (
                <tr
                  key={`${doc.document_name}-${idx}`}
                  className="transition-colors hover:bg-muted/25"
                >
                  <td className={cn(DETAIL_TD, 'font-medium')}>{doc.document_name || '-'}</td>
                  <td className={DETAIL_TD_NUM}>{(doc.hit_count ?? 0).toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{formatShare(doc.hit_count ?? 0, totalDocHits)}</td>
                </tr>
              ))}
            </DetailTable>
          </DetailSection>
        </>
      )}
    </DetailDialogShell>
  );
}

// ============================================================================
// 5. Heartbeat 巡检详情弹窗（每日趋势 + 按需加载按群组明细）
// ============================================================================

export function HeartbeatDetailDialog({
  open,
  onOpenChange,
  scopeBadge,
  dateWindow,
  heartbeat,
  dailyRows,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scopeBadge: string;
  dateWindow: DateRangeWindow;
  heartbeat: HeartbeatStats;
  dailyRows: TokenRangeDailyItem[];
}) {
  const { t } = useLanguage();
  const ramp = useSeriesRamp();
  const axis = useChartAxisColors();
  const [tab, setTab] = useState<'groups' | 'daily'>('groups');
  const [groups, setGroups] = useState<HeartbeatGroupItem[] | null>(null);
  const [groupsLoading, setGroupsLoading] = useState(false);

  const rangeKey = `${dateWindow.start_date ?? ''}|${dateWindow.end_date ?? ''}`;

  useEffect(() => {
    setGroups(null);
  }, [rangeKey]);

  useEffect(() => {
    if (!open || groups !== null) return;
    let cancelled = false;
    setGroupsLoading(true);
    aiStatisticsApi
      .getHeartbeatGroups(dateWindow.start_date, dateWindow.end_date)
      .then((rows) => {
        if (!cancelled) setGroups(rows ?? []);
      })
      .catch((err) => {
        console.warn('[AIStatistics] /api/ai/statistics/heartbeat/groups 不可用', err);
        if (!cancelled) setGroups([]);
      })
      .finally(() => {
        if (!cancelled) setGroupsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, groups, dateWindow.start_date, dateWindow.end_date]);

  const trendOption = useMemo<EChartsOption>(() => {
    const names = [
      t('aiStatistics.shouldSpeak'),
      t('aiStatistics.shouldNotSpeak'),
      t('aiStatistics.conversionRate'),
    ];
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
          stack: 'hb',
          yAxisIndex: 0,
          barMaxWidth: 22,
          itemStyle: { color: ramp[0] },
          data: dailyRows.map((d) => d.heartbeat_should_speak_true ?? 0),
        },
        {
          name: names[1],
          type: 'bar',
          stack: 'hb',
          yAxisIndex: 0,
          barMaxWidth: 22,
          itemStyle: { color: withAlpha(ramp[3], 0.45), borderRadius: BAR_RADIUS_TOP },
          data: dailyRows.map((d) => d.heartbeat_should_speak_false ?? 0),
        },
        {
          name: names[2],
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.25,
          symbolSize: 5,
          lineStyle: { width: 2.2 },
          itemStyle: { color: ramp[1] },
          data: dailyRows.map((d) => {
            const s = d.heartbeat_should_speak_true ?? 0;
            const tot = s + (d.heartbeat_should_speak_false ?? 0);
            return tot > 0 ? Number(((s / tot) * 100).toFixed(1)) : 0;
          }),
        },
      ],
    };
  }, [dailyRows, ramp, axis.text, axis.muted, t]);

  const totalHb = (heartbeat.should_speak_true ?? 0) + (heartbeat.should_speak_false ?? 0);

  return (
    <DetailDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={t('aiStatistics.heartbeat')}
      description={t('aiStatistics.heartbeatDetailHint')}
      icon={Activity}
      scopeBadge={scopeBadge}
    >
      <DetailKpiStrip
        items={[
          { label: t('aiStatistics.summaryTotal'), value: totalHb.toLocaleString() },
          {
            label: t('aiStatistics.shouldSpeak'),
            value: (heartbeat.should_speak_true ?? 0).toLocaleString(),
          },
          {
            label: t('aiStatistics.shouldNotSpeak'),
            value: (heartbeat.should_speak_false ?? 0).toLocaleString(),
          },
          {
            label: t('aiStatistics.conversionRate'),
            value: `${(heartbeat.conversion_rate ?? 0).toFixed(1)}%`,
          },
        ]}
      />

      {dailyRows.length > 0 ? (
        <DetailSection title={t('aiStatistics.dailyTrend')} icon={TrendingUp}>
          <EChartsWrapper option={trendOption} height={280} />
        </DetailSection>
      ) : null}

      <DetailSection
        title={
          tab === 'groups' ? t('aiStatistics.heartbeatGroupDetail') : t('aiStatistics.dailyDetail')
        }
        icon={tab === 'groups' ? Users : Table2}
        extra={
          <TabButtonGroup
            options={[
              {
                value: 'groups',
                label: `${t('aiStatistics.byGroup')} (${groups?.length ?? 0})`,
              },
              {
                value: 'daily',
                label: `${t('aiStatistics.dailyDetail')} (${dailyRows.length})`,
              },
            ]}
            value={tab}
            onValueChange={(v) => setTab(v as 'groups' | 'daily')}
          />
        }
      >
        {tab === 'groups' ? (
          groupsLoading ? (
            <Skeleton className="h-44 w-full" />
          ) : (
            <DetailTable
              emptyLabel={t('common.noData')}
              head={
                <>
                  <th className={DETAIL_TH}>{t('aiStatistics.groupId')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.shouldSpeak')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.shouldNotSpeak')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.summaryTotal')}</th>
                  <th className={DETAIL_TH_NUM}>{t('aiStatistics.conversionRate')}</th>
                </>
              }
            >
              {(groups ?? []).map((g) => (
                <tr key={g.group_id} className="transition-colors hover:bg-muted/25">
                  <td className={cn(DETAIL_TD, 'font-mono text-xs font-medium')}>
                    {g.group_id || '-'}
                  </td>
                  <td className={DETAIL_TD_NUM}>{g.should_speak_true.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{g.should_speak_false.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{g.total.toLocaleString()}</td>
                  <td className={cn(DETAIL_TD_NUM, 'font-medium')}>
                    {g.conversion_rate.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </DetailTable>
          )
        ) : (
          <DetailTable
            emptyLabel={t('aiStatistics.noDataInRange')}
            head={
              <>
                <th className={DETAIL_TH}>{t('aiStatistics.date')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.shouldSpeak')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.shouldNotSpeak')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.summaryTotal')}</th>
                <th className={DETAIL_TH_NUM}>{t('aiStatistics.conversionRate')}</th>
              </>
            }
          >
            {dailyRows.map((d) => {
              const s = d.heartbeat_should_speak_true ?? 0;
              const ns = d.heartbeat_should_speak_false ?? 0;
              return (
                <tr key={d.date} className="transition-colors hover:bg-muted/25">
                  <td className={cn(DETAIL_TD, 'font-mono text-xs')}>{d.date}</td>
                  <td className={DETAIL_TD_NUM}>{s.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{ns.toLocaleString()}</td>
                  <td className={DETAIL_TD_NUM}>{(s + ns).toLocaleString()}</td>
                  <td className={cn(DETAIL_TD_NUM, 'font-medium')}>{formatShare(s, s + ns)}</td>
                </tr>
              );
            })}
          </DetailTable>
        )}
      </DetailSection>
    </DetailDialogShell>
  );
}

// ============================================================================
// 6. 记忆管道详情弹窗
// ============================================================================

export function MemoryDetailDialog({
  open,
  onOpenChange,
  scopeBadge,
  memory,
  dailyRows,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scopeBadge: string;
  memory: MemoryStats;
  dailyRows: TokenRangeDailyItem[];
}) {
  const { t } = useLanguage();
  const ramp = useSeriesRamp();
  const axis = useChartAxisColors();
  const [chartTab, setChartTab] = useState<'pipeline' | 'graph'>('pipeline');

  const health = useMemo(() => memoryIngestHealth(memory), [memory]);

  const pipelineOption = useMemo<EChartsOption>(() => {
    const names = [
      t('aiStatistics.observations'),
      t('aiStatistics.ingestions'),
      t('aiStatistics.retrievals'),
      t('aiStatistics.ingestionErrors'),
    ];
    return {
      animationDuration: 500,
      grid: { left: 10, right: 16, top: 16, bottom: 42, containLabel: true },
      xAxis: {
        ...CATEGORY_AXIS_BASE,
        data: dailyRows.map((d) => d.date.slice(5)),
        axisLabel: { fontSize: 11 },
      },
      yAxis: { ...VALUE_AXIS_BASE, min: 0, axisLabel: { fontSize: 11, formatter: compactTick } },
      tooltip: { trigger: 'axis', axisPointer: { type: 'line', lineStyle: { type: 'dashed' } } },
      legend: detailBottomLegend(names, axis.muted),
      series: [
        {
          name: names[0],
          type: 'line',
          smooth: 0.25,
          symbolSize: 5,
          lineStyle: { width: 2 },
          itemStyle: { color: ramp[0] },
          areaStyle: { color: softAreaFill(ramp[0]) },
          data: dailyRows.map((d) => d.memory_observations ?? 0),
        },
        {
          name: names[1],
          type: 'line',
          smooth: 0.25,
          symbolSize: 5,
          lineStyle: { width: 2 },
          itemStyle: { color: ramp[1] },
          data: dailyRows.map((d) => d.memory_ingestions ?? 0),
        },
        {
          name: names[2],
          type: 'line',
          smooth: 0.25,
          symbolSize: 5,
          lineStyle: { width: 2 },
          itemStyle: { color: ramp[2] },
          data: dailyRows.map((d) => d.memory_retrievals ?? 0),
        },
        {
          name: names[3],
          type: 'bar',
          barMaxWidth: 14,
          itemStyle: { color: '#ef4444', borderRadius: BAR_RADIUS_TOP },
          data: dailyRows.map((d) => d.memory_ingestion_errors ?? 0),
        },
      ],
    };
  }, [dailyRows, ramp, axis.muted, t]);

  const graphOption = useMemo<EChartsOption>(() => {
    const names = [
      t('aiStatistics.entitiesCreated'),
      t('aiStatistics.edgesCreated'),
      t('aiStatistics.episodesCreated'),
    ];
    return {
      animationDuration: 500,
      grid: { left: 10, right: 16, top: 16, bottom: 42, containLabel: true },
      xAxis: {
        ...CATEGORY_AXIS_BASE,
        data: dailyRows.map((d) => d.date.slice(5)),
        axisLabel: { fontSize: 11 },
      },
      yAxis: { ...VALUE_AXIS_BASE, min: 0, axisLabel: { fontSize: 11, formatter: compactTick } },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: detailBottomLegend(names, axis.muted),
      series: [
        {
          name: names[0],
          type: 'bar',
          stack: 'graph',
          barMaxWidth: 22,
          itemStyle: { color: ramp[0] },
          data: dailyRows.map((d) => d.memory_entities_created ?? 0),
        },
        {
          name: names[1],
          type: 'bar',
          stack: 'graph',
          barMaxWidth: 22,
          itemStyle: { color: ramp[1] },
          data: dailyRows.map((d) => d.memory_edges_created ?? 0),
        },
        {
          name: names[2],
          type: 'bar',
          stack: 'graph',
          barMaxWidth: 22,
          itemStyle: { color: ramp[2], borderRadius: BAR_RADIUS_TOP },
          data: dailyRows.map((d) => d.memory_episodes_created ?? 0),
        },
      ],
    };
  }, [dailyRows, ramp, axis.muted, t]);

  return (
    <DetailDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={t('aiStatistics.memoryPipeline')}
      description={t('aiStatistics.memoryDetailHint')}
      icon={Brain}
      scopeBadge={scopeBadge}
      toolbar={
        <TabButtonGroup
          options={[
            {
              value: 'pipeline',
              label: t('aiStatistics.memoryPipeline'),
              icon: <Activity className="h-4 w-4" />,
            },
            {
              value: 'graph',
              label: t('aiStatistics.memoryGraphCreations'),
              icon: <GitBranch className="h-4 w-4" />,
            },
          ]}
          value={chartTab}
          onValueChange={(v) => setChartTab(v as 'pipeline' | 'graph')}
        />
      }
    >
      <DetailKpiStrip
        items={[
          {
            label: t('aiStatistics.memoryHealth'),
            value: t(`aiStatistics.${health.label}`),
            sub: `${t('aiStatistics.ingestionErrors')} ${(memory.ingestion_errors ?? 0).toLocaleString()}`,
            accentClass:
              health.label === 'healthy'
                ? 'text-emerald-500'
                : health.label === 'degraded'
                  ? 'text-amber-500'
                  : undefined,
          },
          {
            label: t('aiStatistics.observations'),
            value: formatCompactNumber(memory.observations ?? 0),
            sub: `${t('aiStatistics.ingestions')} ${formatCompactNumber(memory.ingestions ?? 0)}`,
          },
          {
            label: t('aiStatistics.retrievals'),
            value: formatCompactNumber(memory.retrievals ?? 0),
          },
          {
            label: t('aiStatistics.memoryGraphCreations'),
            value: formatCompactNumber(
              (memory.entities_created ?? 0) +
                (memory.edges_created ?? 0) +
                (memory.episodes_created ?? 0),
            ),
            sub: `${memory.entities_created ?? 0} / ${memory.edges_created ?? 0} / ${memory.episodes_created ?? 0}`,
          },
        ]}
      />

      <DetailSection
        title={
          chartTab === 'pipeline'
            ? t('aiStatistics.memoryPipeline')
            : t('aiStatistics.memoryGraphCreations')
        }
        icon={Brain}
      >
        {dailyRows.length > 0 ? (
          <EChartsWrapper
            option={chartTab === 'pipeline' ? pipelineOption : graphOption}
            height={300}
            notMerge
          />
        ) : (
          <DetailEmpty label={t('aiStatistics.noDataInRange')} />
        )}
      </DetailSection>

      <DetailSection title={t('aiStatistics.dailyDetail')} icon={Table2}>
        <DetailTable
          emptyLabel={t('aiStatistics.noDataInRange')}
          head={
            <>
              <th className={DETAIL_TH}>{t('aiStatistics.date')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.observations')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.ingestions')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.ingestionErrors')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.retrievals')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.entitiesCreated')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.edgesCreated')}</th>
              <th className={DETAIL_TH_NUM}>{t('aiStatistics.episodesCreated')}</th>
            </>
          }
        >
          {dailyRows.map((d) => (
            <tr key={d.date} className="transition-colors hover:bg-muted/25">
              <td className={cn(DETAIL_TD, 'font-mono text-xs')}>{d.date}</td>
              <td className={DETAIL_TD_NUM}>{(d.memory_observations ?? 0).toLocaleString()}</td>
              <td className={DETAIL_TD_NUM}>{(d.memory_ingestions ?? 0).toLocaleString()}</td>
              <td
                className={cn(
                  DETAIL_TD_NUM,
                  (d.memory_ingestion_errors ?? 0) > 0 && 'font-medium text-destructive',
                )}
              >
                {(d.memory_ingestion_errors ?? 0).toLocaleString()}
              </td>
              <td className={DETAIL_TD_NUM}>{(d.memory_retrievals ?? 0).toLocaleString()}</td>
              <td className={DETAIL_TD_NUM}>{(d.memory_entities_created ?? 0).toLocaleString()}</td>
              <td className={DETAIL_TD_NUM}>{(d.memory_edges_created ?? 0).toLocaleString()}</td>
              <td className={DETAIL_TD_NUM}>{(d.memory_episodes_created ?? 0).toLocaleString()}</td>
            </tr>
          ))}
        </DetailTable>
      </DetailSection>
    </DetailDialogShell>
  );
}

// ============================================================================
// 7. 错误明细弹窗（扁平化重构：无嵌套玻璃卡，补每日错误柱图 + 分类汇总）
// ============================================================================

export function ErrorDetailDialog({
  open,
  onOpenChange,
  scopeBadge,
  errorRate,
  perfErrorTotal,
  errorEvents,
  errorEventsFallback,
  errorBreakdown,
  dailyRows,
  errorTypeLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scopeBadge: string;
  errorRate: number | null;
  perfErrorTotal: number;
  errorEvents: AIErrorEvent[] | null;
  errorEventsFallback: boolean;
  errorBreakdown: Array<{ key: string; label: string; value: number }>;
  dailyRows: TokenRangeDailyItem[];
  errorTypeLabel: (raw: string) => string;
}) {
  const { t } = useLanguage();
  const ramp = useSeriesRamp();
  const [tab, setTab] = useState<'events' | 'summary'>('events');

  const hasDailyErrors = dailyRows.some((d) => (d.error_total ?? 0) > 0);
  const dailyErrorOption = useMemo<EChartsOption>(
    () => ({
      animationDuration: 500,
      grid: { left: 10, right: 16, top: 14, bottom: 26, containLabel: true },
      xAxis: {
        ...CATEGORY_AXIS_BASE,
        data: dailyRows.map((d) => d.date.slice(5)),
        axisLabel: { fontSize: 11 },
      },
      yAxis: { ...VALUE_AXIS_BASE, min: 0, axisLabel: { fontSize: 11, formatter: compactTick } },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: { show: false },
      series: [
        {
          name: t('aiStatistics.errors'),
          type: 'bar',
          barMaxWidth: 22,
          itemStyle: { color: barFill(ramp[3]), borderRadius: BAR_RADIUS_TOP },
          data: dailyRows.map((d) => d.error_total ?? 0),
        },
      ],
    }),
    [dailyRows, ramp, t],
  );

  return (
    <DetailDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={t('aiStatistics.errorEventsTitle')}
      description={t('aiStatistics.errorEventsHint')}
      icon={AlertTriangle}
      scopeBadge={scopeBadge}
      maxWidthClass="max-w-5xl"
      toolbar={
        <TabButtonGroup
          options={[
            {
              value: 'events',
              label: `${t('aiStatistics.errorEventsTitle')} (${errorEvents?.length ?? 0})`,
              icon: <AlertTriangle className="h-4 w-4" />,
            },
            {
              value: 'summary',
              label: `${t('aiStatistics.errorStats')} (${errorBreakdown.length})`,
              icon: <TrendingUp className="h-4 w-4" />,
            },
          ]}
          value={tab}
          onValueChange={(v) => setTab(v as 'events' | 'summary')}
        />
      }
    >
      <DetailKpiStrip
        items={[
          {
            label: t('aiStatistics.errors'),
            value: perfErrorTotal.toLocaleString(),
          },
          {
            label: t('aiStatistics.errorRate'),
            value: errorRate !== null ? `${errorRate.toFixed(2)}%` : '—',
          },
          {
            label: t('aiStatistics.errorType'),
            value: String(errorBreakdown.length),
          },
          {
            label: t('aiStatistics.errorEventsRecorded'),
            value: errorEvents !== null ? errorEvents.length.toLocaleString() : '—',
          },
        ]}
      />

      {tab === 'events' ? (
        errorEvents === null ? (
          <Skeleton className="h-48 w-full" />
        ) : errorEvents.length > 0 ? (
          <div className="divide-y divide-border/35 border-y border-border/40">
            {errorEvents.map((event, idx) => (
              <div key={`${event.date}-${event.time}-${idx}`} className="py-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-mono tabular-nums">
                    {event.date} {event.time}
                  </span>
                  <span className="font-medium text-foreground">
                    {errorTypeLabel(event.error_type)}
                  </span>
                  <span className="rounded bg-muted/60 px-1.5 py-0.5 font-mono text-[11px] text-primary">
                    {event.error_type}
                  </span>
                </div>
                {event.message ? (
                  <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-foreground/90">
                    {event.message}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {errorEventsFallback ? (
              <p className="text-sm text-muted-foreground">
                {t('aiStatistics.errorEventsUnavailable')}
              </p>
            ) : null}
            {errorBreakdown.length === 0 ? (
              <DetailEmpty label={t('aiStatistics.noDataInRange')} />
            ) : (
              <DetailTable
                emptyLabel={t('aiStatistics.noDataInRange')}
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
                    <td className={DETAIL_TD_NUM}>
                      {formatShare(item.value, perfErrorTotal || 1)}
                    </td>
                  </tr>
                ))}
              </DetailTable>
            )}
          </div>
        )
      ) : (
        <>
          {hasDailyErrors ? (
            <DetailSection title={t('aiStatistics.dailyErrorTrend')} icon={TrendingUp}>
              <EChartsWrapper option={dailyErrorOption} height={240} />
            </DetailSection>
          ) : null}
          <DetailSection title={t('aiStatistics.errorStats')} icon={AlertTriangle}>
            {errorBreakdown.length > 0 ? (
              <div className="space-y-3">
                <DetailSplitBar
                  segments={errorBreakdown.map((item, idx) => ({
                    label: item.label,
                    value: item.value,
                    color: pickSeriesColor(ramp, idx),
                  }))}
                />
                <DetailTable
                  emptyLabel={t('aiStatistics.noDataInRange')}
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
                      <td className={DETAIL_TD_NUM}>
                        {formatShare(item.value, perfErrorTotal || 1)}
                      </td>
                    </tr>
                  ))}
                </DetailTable>
              </div>
            ) : (
              <DetailEmpty label={t('aiStatistics.noDataInRange')} />
            )}
          </DetailSection>
        </>
      )}
    </DetailDialogShell>
  );
}
