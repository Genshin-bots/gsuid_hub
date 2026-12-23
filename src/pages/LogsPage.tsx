import { useState, useEffect, useRef, useCallback, memo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Calendar as CalendarComponent } from '@/components/ui/calendar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import {
  Activity,
  Search,
  RefreshCw,
  Download,
  ChevronDown,
  AlertCircle,
  AlertTriangle,
  Info,
  Bug,
  FileText,
  Calendar,
  Eye,
  Globe,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  List,
} from 'lucide-react';
import {
  getApiErrorMessage,
  logsApi,
  type LogContextLog,
  type LogContextResponse,
} from '@/lib/api';
import { formatLogTimestamp } from '@/lib/featureUtils';
import LogsConfigDialog from '@/components/logs/LogsConfigDialog';
import ErrorReportsPanel from '@/components/logs/ErrorReportsPanel';
import { type LogsView, parseLogsTab } from '@/components/logs/traceUtils';
import {
  useHttpTracesController,
  useTracesController,
} from '@/components/logs/useTraceControllers';
import { TracesHeaderActions, TracesPanel } from '@/pages/TracesPage';
import { HttpTracesHeaderActions, HttpTracesPanel } from '@/pages/HttpTracesPage';
import {
  TabButtonGroup,
  tabToolbarControlClass,
  tabToolbarGroupWrapClass,
} from '@/components/ui/TabButtonGroup';
import { toast } from 'sonner';
import { StructuredDataViewer } from '@/components/StructuredDataViewer';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  headerActionRowWideClass,
  pageStackClass,
  PinnedPage,
} from '@/components/layout/PinnedPage';
import { GlassAlert } from '@/components/ui/glass-alert';

type LogLevel = 'info' | 'warn' | 'error' | 'debug' | 'all';
type DateMode = 'single' | 'range';

interface LogEntry {
  id?: number;
  log_id?: number;
  date?: string;
  level: string;
  source: string;
  message: string;
  timestamp: string;
  details?: { stack?: string };
}

const levelIcons = {
  info: Info,
  warn: AlertTriangle,
  error: AlertCircle,
  debug: Bug,
};

const levelColors = {
  info: 'bg-blue-500/20 text-blue-500 border-blue-500/30',
  warn: 'bg-yellow-500/20 text-yellow-500 border-yellow-500/30',
  error: 'bg-red-500/20 text-red-500 border-red-500/30',
  debug: 'bg-gray-500/20 text-gray-400 border-gray-500/30',
};

// 级别分段里的数量徽标，与插件商店 tab-segment-count 同款；error>0 时琥珀告警。
// <640px 分段转成竖排（label 在上徽标在下），徽标缩小一号塞进 5 等分列。
const logLevelBadge = (count: number, alert = false) => (
  <span
    className={cn(
      'tab-segment-count max-sm:h-4 max-sm:min-w-4 max-sm:px-1 max-sm:text-[10px]',
      alert && 'tab-segment-count-alert',
    )}
  >
    {count.toLocaleString()}
  </span>
);

// 日志条目组件 - 使用memo优化
const LogEntryItem = memo(function LogEntryItem({
  log,
  isExpanded,
  onToggle,
  onViewContext,
}: {
  log: LogEntry;
  isExpanded: boolean;
  onToggle: () => void;
  onViewContext: () => void;
}) {
  const Icon = levelIcons[log.level as keyof typeof levelIcons] || Info;
  const colorClass = levelColors[log.level as keyof typeof levelColors] || levelColors.info;

  return (
    <div className={cn('p-3 rounded-lg border mx-4 mb-2 transition-all', colorClass)}>
      <div className="flex items-start gap-3">
        <Icon className="w-4 h-4 mt-0.5 shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline" className="text-xs">
              {log.source || 'core'}
            </Badge>
            <span className="text-xs text-muted-foreground">
              {formatLogTimestamp(log.timestamp, log.date)}
            </span>
          </div>
          <div className="mt-1 text-sm break-all">
            <StructuredDataViewer data={log.message} />
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 sm:h-7 sm:w-7"
                aria-label="查看上下文"
                onClick={(e) => {
                  e.stopPropagation();
                  onViewContext();
                }}
              >
                <Eye className="w-3.5 h-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>查看上下文</TooltipContent>
          </Tooltip>
          {log.details && (
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 sm:h-7 sm:w-7"
              onClick={(e) => {
                e.stopPropagation();
                onToggle();
              }}
            >
              <ChevronDown
                className={cn('w-4 h-4 transition-transform', isExpanded && 'rotate-180')}
              />
            </Button>
          )}
        </div>
      </div>

      {log.details && isExpanded && (
        <div className="mt-3 pt-3 border-t border-current/20">
          <pre className="text-xs overflow-x-auto whitespace-pre-wrap font-mono bg-background/50 p-2 rounded">
            {log.details.stack}
          </pre>
        </div>
      )}
    </div>
  );
});

// 上下文日志条目组件
const ContextLogItem = memo(function ContextLogItem({
  log,
  isTarget,
}: {
  log: LogContextLog;
  isTarget?: boolean;
}) {
  const Icon = levelIcons[log.level as keyof typeof levelIcons] || Info;
  const colorClass = levelColors[log.level as keyof typeof levelColors] || levelColors.info;

  return (
    <div
      className={cn(
        'p-2.5 rounded-lg border-2 transition-all text-sm',
        colorClass,
        isTarget && 'border-primary shadow-[0_0_0_2px_hsl(var(--primary))]',
      )}
    >
      <div className="flex items-start gap-2">
        <Icon className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline" className="text-xs py-0">
              {log.source || 'core'}
            </Badge>
            <span className="text-xs text-muted-foreground">
              {formatLogTimestamp(log.timestamp, log.date)}
            </span>
            {isTarget && (
              <Badge variant="default" className="text-xs py-0">
                目标
              </Badge>
            )}
          </div>
          <div className="mt-0.5 text-sm break-all">
            <StructuredDataViewer data={log.message} />
          </div>
        </div>
      </div>
    </div>
  );
});

export default function LogsPage() {
  const { t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const view = parseLogsTab(searchParams.get('tab'));
  const [visited, setVisited] = useState<Record<LogsView, boolean>>(() => ({
    traces: view === 'traces',
    errors: view === 'errors',
    runtime: view === 'runtime',
    'http-traces': view === 'http-traces',
  }));
  const tracesController = useTracesController(visited.traces);
  const httpTracesController = useHttpTracesController({
    enabled: visited['http-traces'],
    active: view === 'http-traces',
  });
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage] = useState(100);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
  const [levelFilter, setLevelFilter] = useState<LogLevel>('all');
  const [logsConfigOpen, setLogsConfigOpen] = useState(false);
  const [dateMode, setDateMode] = useState<DateMode>('single');
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [startDate, setStartDate] = useState<Date | undefined>(undefined);
  const [endDate, setEndDate] = useState<Date | undefined>(undefined);
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  const availableDatesFetchedRef = useRef(false);
  const [expandedLogs, setExpandedLogs] = useState<Set<number>>(new Set());
  const [isLoading, setIsLoading] = useState(false);
  const [infoCount, setInfoCount] = useState(0);
  const [warnCount, setWarnCount] = useState(0);
  const [errorCount, setErrorCount] = useState(0);
  const [debugCount, setDebugCount] = useState(0);

  // 增量更新相关状态
  const [_lastLogId, setLastLogId] = useState<number | null>(null);
  const [hasNewLogs, setHasNewLogs] = useState(false);

  // 上下文查看相关状态
  const [contextOpen, setContextOpen] = useState(false);
  const [contextData, setContextData] = useState<LogContextResponse | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const contextScrollRef = useRef<HTMLDivElement>(null);

  const handleViewChange = useCallback(
    (next: string) => {
      const parsed = parseLogsTab(next);
      if (parsed === 'traces') {
        setSearchParams({}, { replace: true });
        return;
      }
      setSearchParams({ tab: parsed }, { replace: true });
    },
    [setSearchParams],
  );

  // 获取当前日期字符串（根据模式）
  const getDateParams = useCallback(() => {
    if (dateMode === 'range' && startDate && endDate) {
      return {
        start_date: startDate.toISOString().split('T')[0],
        end_date: endDate.toISOString().split('T')[0],
      };
    }
    const dateStr = selectedDate.toISOString().split('T')[0];
    return { date: dateStr };
  }, [dateMode, selectedDate, startDate, endDate]);

  // Fetch logs and stats from API
  const fetchLogs = useCallback(async () => {
    setIsLoading(true);
    const dateParams = getDateParams();
    try {
      // Fetch stats first
      const statsData = await logsApi.getStats({
        ...dateParams,
        level: levelFilter === 'all' ? undefined : levelFilter,
        search: debouncedSearchTerm || undefined,
        per_page: perPage,
      });
      setTotalCount(statsData.total);
      setTotalPages(statsData.total_pages);
      if (statsData.info_count !== undefined) setInfoCount(statsData.info_count);
      if (statsData.warn_count !== undefined) setWarnCount(statsData.warn_count);
      if (statsData.error_count !== undefined) setErrorCount(statsData.error_count);
      if (statsData.debug_count !== undefined) setDebugCount(statsData.debug_count);

      // Then fetch logs
      const data = await logsApi.getLogs({
        ...dateParams,
        level: levelFilter === 'all' ? undefined : levelFilter,
        search: debouncedSearchTerm || undefined,
        page: currentPage,
        per_page: perPage,
      });

      // 后端 timestamp 只返回 "MM-DD HH:mm:ss"，需要补全年份才能正确解析
      // 优先使用后端返回的 date 字段中的年份，否则从请求参数中提取
      setLogs(
        data.rows.map((row) => {
          const year = row.date
            ? row.date.split('-')[0]
            : dateParams.date
              ? dateParams.date.split('-')[0]
              : new Date().getFullYear().toString();
          return {
            ...row,
            timestamp:
              row.timestamp && !row.timestamp.includes(year)
                ? `${year}-${row.timestamp}`
                : row.timestamp,
          };
        }),
      );

      // 记录最后一条日志的ID用于增量更新
      if (data.rows.length > 0 && data.rows[0].id) {
        setLastLogId(data.rows[0].id);
      }
      setHasNewLogs(false);
    } catch (error) {
      console.error('Failed to fetch logs:', error);
      toast.error(getApiErrorMessage(error, t('common.loadFailed')));
    } finally {
      setIsLoading(false);
    }
  }, [getDateParams, levelFilter, currentPage, perPage, debouncedSearchTerm, t]);

  // 增量获取新日志 - 只获取比lastLogId更新的日志
  const fetchIncrementalLogs = useCallback(async () => {
    // 只在第一页且没有搜索条件且单日期模式时进行增量更新
    if (currentPage !== 1 || debouncedSearchTerm || dateMode !== 'single') return;

    const dateParams = getDateParams();
    try {
      // 获取最新统计
      const statsData = await logsApi.getStats({
        ...dateParams,
        level: levelFilter === 'all' ? undefined : levelFilter,
        per_page: perPage,
      });

      // 检查是否有新日志
      if (statsData.total > totalCount) {
        setHasNewLogs(true);
        setTotalCount(statsData.total);
        if (statsData.info_count !== undefined) setInfoCount(statsData.info_count);
        if (statsData.warn_count !== undefined) setWarnCount(statsData.warn_count);
        if (statsData.error_count !== undefined) setErrorCount(statsData.error_count);
        if (statsData.debug_count !== undefined) setDebugCount(statsData.debug_count);
      }
    } catch (error) {
      console.error('Failed to fetch incremental logs:', error);
    }
  }, [getDateParams, levelFilter, perPage, currentPage, debouncedSearchTerm, dateMode, totalCount]);

  useEffect(() => {
    setVisited((prev) => (prev[view] ? prev : { ...prev, [view]: true }));
  }, [view]);

  // 防抖搜索（不随切页签重复触发）
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearchTerm((prev) => {
        if (prev !== searchTerm) {
          setCurrentPage(1);
        }
        return searchTerm;
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  // 首次进入「历史日志」页签及筛选条件变化时拉取日志
  useEffect(() => {
    if (!visited.runtime) return;
    void fetchLogs();
  }, [fetchLogs, visited.runtime]);

  // Auto-refresh every 60 seconds - 仅在激活「历史日志」页签时轮询
  useEffect(() => {
    if (view !== 'runtime') return;
    const interval = setInterval(() => {
      void fetchIncrementalLogs();
    }, 60000);
    return () => clearInterval(interval);
  }, [fetchIncrementalLogs, view]);

  // Fetch available dates when runtime tab is first visited
  useEffect(() => {
    if (!visited.runtime || availableDatesFetchedRef.current) return;
    availableDatesFetchedRef.current = true;

    const fetchAvailableDates = async () => {
      try {
        const dates = await logsApi.getAvailableDates();
        setAvailableDates(dates);

        if (dates.length > 0) {
          const selectedDateStr = selectedDate.toISOString().split('T')[0];
          if (!dates.includes(selectedDateStr)) {
            const mostRecentDate = new Date(dates[0]);
            setSelectedDate(mostRecentDate);
          }
        }
      } catch (error) {
        console.error('Failed to fetch available dates:', error);
      }
    };

    void fetchAvailableDates();
  }, [selectedDate, visited.runtime]);

  const handleRefresh = () => {
    fetchLogs();
    toast.success(t('logs.refreshSuccess') || 'Logs updated');
  };

  const handleExport = () => {
    const logText = logs
      .map(
        (log) => `[${log.timestamp}] [${log.level.toUpperCase()}] [${log.source}] ${log.message}`,
      )
      .join('\n');

    const blob = new Blob([logText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `logs_${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);

    toast.success(t('logs.exportSuccess').replace('{count}', String(logs.length)));
  };

  const toggleExpand = (id: number) => {
    setExpandedLogs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // 查看日志上下文
  const handleViewContext = async (log: LogEntry) => {
    if (!log.log_id || !log.date) {
      toast.error(t('logs.contextNotAvailable') || 'Context not available for this log');
      return;
    }

    setContextOpen(true);
    setContextLoading(true);
    setContextData(null);

    try {
      const data = await logsApi.getContext({
        log_id: log.log_id!,
        date: log.date!,
        before: 10,
        after: 10,
      });
      setContextData(data);
    } catch (error) {
      console.error('Failed to fetch log context:', error);
      toast.error(t('logs.contextLoadFailed') || 'Failed to load log context');
      setContextOpen(false);
    } finally {
      setContextLoading(false);
    }
  };

  // 加载更多上下文（前/后）
  const handleLoadMoreContext = async (direction: 'before' | 'after') => {
    if (!contextData) return;

    try {
      if (direction === 'before' && contextData.has_more_before) {
        const firstLogId = contextData.before_logs[0]?.log_id;
        if (firstLogId === undefined) return;
        const data = await logsApi.getContext({
          log_id: firstLogId,
          date: contextData.target.date,
          before: 10,
          after: 0,
        });
        setContextData((prev) =>
          prev
            ? {
                ...prev,
                before_logs: [...data.before_logs, ...prev.before_logs],
                has_more_before: data.has_more_before,
                before_count: prev.before_count + data.before_count,
              }
            : null,
        );
      } else if (direction === 'after' && contextData.has_more_after) {
        const lastLogId = contextData.after_logs[contextData.after_logs.length - 1]?.log_id;
        if (lastLogId === undefined) return;
        const data = await logsApi.getContext({
          log_id: lastLogId,
          date: contextData.target.date,
          before: 0,
          after: 10,
        });
        setContextData((prev) =>
          prev
            ? {
                ...prev,
                after_logs: [...prev.after_logs, ...data.after_logs],
                has_more_after: data.has_more_after,
                after_count: prev.after_count + data.after_count,
              }
            : null,
        );
      }
    } catch (error) {
      console.error('Failed to load more context:', error);
      toast.error(t('logs.contextLoadFailed') || 'Failed to load more context');
    }
  };

  // 切换日期模式时重置分页
  const handleDateModeChange = (mode: DateMode) => {
    setDateMode(mode);
    setCurrentPage(1);
    if (mode === 'range' && !startDate) {
      setStartDate(selectedDate);
    }
  };

  return (
    <PinnedPage
      header={
        /* Header */
        <div className="min-w-0 sm:overflow-x-auto">
          <h1 className="sm:whitespace-nowrap text-3xl font-bold flex items-center gap-3">
            <FileText className="w-8 h-8 shrink-0" />
            {t('logs.title')}
          </h1>
          <p className="sm:whitespace-nowrap text-muted-foreground mt-1">{t('logs.description')}</p>
        </div>
      }
      toolbar={
        <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className={cn(tabToolbarGroupWrapClass, 'max-w-full')}>
            <TabButtonGroup
              className="shrink-0"
              options={[
                {
                  value: 'traces',
                  label: t('logs.viewTraces'),
                  icon: <Activity className="w-4 h-4" />,
                },
                {
                  value: 'errors',
                  label: t('logs.viewErrorReports'),
                  icon: <AlertCircle className="w-4 h-4" />,
                },
                {
                  value: 'runtime',
                  label: t('logs.viewRuntime'),
                  icon: <FileText className="w-4 h-4" />,
                },
                {
                  value: 'http-traces',
                  label: t('logs.viewHttpTraces'),
                  icon: <Globe className="w-4 h-4" />,
                },
              ]}
              value={view}
              onValueChange={handleViewChange}
            />
          </div>

          {view === 'traces' ? (
            <TracesHeaderActions
              controller={tracesController}
              className={headerActionRowWideClass}
            />
          ) : null}
          {view === 'http-traces' ? (
            <HttpTracesHeaderActions
              controller={httpTracesController}
              className={headerActionRowWideClass}
            />
          ) : null}
          {view === 'runtime' ? (
            <div className={headerActionRowWideClass}>
              <Button
                variant="outline"
                onClick={handleRefresh}
                disabled={isLoading}
                className={cn(tabToolbarControlClass, 'whitespace-nowrap max-sm:!flex-1')}
              >
                <RefreshCw className={cn('w-4 h-4 mr-2', isLoading && 'animate-spin')} />
                {t('logs.refresh')}
              </Button>
              <Button
                variant="outline"
                onClick={handleExport}
                className={cn(tabToolbarControlClass, 'whitespace-nowrap max-sm:!flex-1')}
              >
                <Download className="w-4 h-4 mr-2" />
                {t('logs.export')}
              </Button>
              <Button
                variant="outline"
                onClick={() => setLogsConfigOpen(true)}
                className={cn(tabToolbarControlClass, 'whitespace-nowrap max-sm:!flex-1')}
              >
                <FileText className="w-4 h-4 mr-2" />
                {t('logsConfig.toolbar')}
              </Button>
            </div>
          ) : null}
        </div>
      }
    >
      <LogsConfigDialog open={logsConfigOpen} onOpenChange={setLogsConfigOpen} />
      {visited.traces ? (
        <div className={view === 'traces' ? pageStackClass : 'hidden'}>
          <TracesPanel controller={tracesController} />
        </div>
      ) : null}
      {visited.errors ? (
        <div className={view === 'errors' ? undefined : 'hidden'}>
          <ErrorReportsPanel />
        </div>
      ) : null}
      {visited.runtime ? (
        <div className={cn(pageStackClass, view !== 'runtime' && 'hidden')}>
          {hasNewLogs && (
            <GlassAlert
              tone="primary"
              icon={RefreshCw}
              role="button"
              tabIndex={0}
              className="shrink-0 cursor-pointer items-center"
              onClick={handleRefresh}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  handleRefresh();
                }
              }}
            >
              {t('logs.newLogsAvailable') || '有新日志可用，点击刷新查看'}
            </GlassAlert>
          )}

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {/* Date Mode Toggle */}
            <TabButtonGroup
              value={dateMode}
              onValueChange={(v) => handleDateModeChange(v as DateMode)}
              options={[
                { value: 'single', label: t('logs.singleDate') || '单日期' },
                { value: 'range', label: t('logs.dateRange') || '日期范围' },
              ]}
            />

            {/* Date Picker(s) */}
            {dateMode === 'single' ? (
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      tabToolbarControlClass,
                      'min-w-[140px] flex-1 sm:w-[180px] sm:flex-none justify-start text-left font-normal',
                      !selectedDate && 'text-muted-foreground',
                    )}
                  >
                    <Calendar className="mr-2 h-4 w-4" />
                    {selectedDate ? format(selectedDate, 'yyyy-MM-dd') : t('logs.selectDate')}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start" side="bottom" sideOffset={8}>
                  <CalendarComponent
                    mode="single"
                    selected={selectedDate}
                    onSelect={(date) => {
                      if (date) {
                        setSelectedDate(date);
                        setCurrentPage(1);
                      }
                    }}
                    defaultMonth={selectedDate}
                    initialFocus
                    className="pointer-events-auto"
                    disabled={(date) => {
                      const dateStr = date.toISOString().split('T')[0];
                      return availableDates.length > 0 && !availableDates.includes(dateStr);
                    }}
                  />
                </PopoverContent>
              </Popover>
            ) : (
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className={cn(
                        tabToolbarControlClass,
                        'flex-1 sm:w-[150px] sm:flex-none justify-start text-left font-normal',
                        !startDate && 'text-muted-foreground',
                      )}
                    >
                      <Calendar className="mr-2 h-4 w-4" />
                      {startDate
                        ? format(startDate, 'yyyy-MM-dd')
                        : t('logs.startDate') || '开始日期'}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start" side="bottom" sideOffset={8}>
                    <CalendarComponent
                      mode="single"
                      selected={startDate}
                      onSelect={(date) => {
                        if (date) {
                          setStartDate(date);
                          setCurrentPage(1);
                        }
                      }}
                      defaultMonth={startDate}
                      initialFocus
                      className="pointer-events-auto"
                    />
                  </PopoverContent>
                </Popover>
                <span className="text-muted-foreground">~</span>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className={cn(
                        tabToolbarControlClass,
                        'flex-1 sm:w-[150px] sm:flex-none justify-start text-left font-normal',
                        !endDate && 'text-muted-foreground',
                      )}
                    >
                      <Calendar className="mr-2 h-4 w-4" />
                      {endDate ? format(endDate, 'yyyy-MM-dd') : t('logs.endDate') || '结束日期'}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start" side="bottom" sideOffset={8}>
                    <CalendarComponent
                      mode="single"
                      selected={endDate}
                      onSelect={(date) => {
                        if (date) {
                          setEndDate(date);
                          setCurrentPage(1);
                        }
                      }}
                      defaultMonth={endDate || startDate}
                      initialFocus
                      className="pointer-events-auto"
                    />
                  </PopoverContent>
                </Popover>
              </div>
            )}

            <div className="relative min-w-[120px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder={t('logs.searchLogs')}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className={cn(tabToolbarControlClass, 'pl-10')}
              />
            </div>

            {/* 级别筛选 + 各级数量徽标（原统计条并入分段，插件商店同款 tab-segment-count）。
              w-full sm:w-auto：窄屏独占一行（singleRowOnMobile 5 等分竖排：文字在上、
              徽标缩到下方），桌面自然宽度、剩余空间交给搜索框。 */}
            <TabButtonGroup
              className="w-full sm:w-auto"
              buttonClassName="max-sm:h-auto max-sm:flex-col max-sm:gap-0.5 max-sm:py-1"
              singleRowOnMobile
              value={levelFilter}
              onValueChange={(v) => setLevelFilter(v as LogLevel)}
              options={[
                {
                  value: 'all',
                  label: t('logs.all'),
                  icon: <List className="w-4 h-4" />,
                  badge: logLevelBadge(totalCount),
                },
                {
                  value: 'error',
                  label: t('logs.errorLog'),
                  icon: <AlertCircle className="w-4 h-4" />,
                  badge: logLevelBadge(errorCount, errorCount > 0),
                },
                {
                  value: 'warn',
                  label: t('logs.warn'),
                  icon: <AlertTriangle className="w-4 h-4" />,
                  badge: logLevelBadge(warnCount),
                },
                {
                  value: 'info',
                  label: t('logs.info'),
                  icon: <Info className="w-4 h-4" />,
                  badge: logLevelBadge(infoCount),
                },
                {
                  value: 'debug',
                  label: t('logs.debug'),
                  icon: <Bug className="w-4 h-4" />,
                  badge: logLevelBadge(debugCount),
                },
              ]}
            />
          </div>

          {/* Log List */}
          <Card className="glass-card">
            <CardHeader className="py-3">
              <CardTitle className="text-base">
                {t('logs.logList').replace('{count}', String(logs.length))}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {logs.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  {t('logs.noMatchingLogs')}
                </div>
              ) : (
                logs.map((log) => (
                  <LogEntryItem
                    key={log.id ?? log.log_id ?? Math.random()}
                    log={log}
                    isExpanded={expandedLogs.has(log.id ?? 0)}
                    onToggle={() => log.details && toggleExpand(log.id ?? 0)}
                    onViewContext={() => handleViewContext(log)}
                  />
                ))
              )}
            </CardContent>
          </Card>

          {/* Pagination - 固定高度 */}
          <Card className="glass-card shrink-0">
            <CardContent className="p-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-sm text-muted-foreground">
                  {t('common.pageInfo')
                    .replace('{current}', currentPage.toString())
                    .replace('{total}', totalPages.toString())}{' '}
                  ({t('common.totalRecords').replace('{total}', totalCount.toLocaleString())})
                </div>
                <div className="flex items-center justify-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(1)}
                    disabled={currentPage === 1}
                  >
                    {t('common.firstPage')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage >= totalPages}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(totalPages)}
                    disabled={currentPage >= totalPages}
                  >
                    {t('common.lastPage')}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Log Context Dialog */}
          <Dialog open={contextOpen} onOpenChange={setContextOpen}>
            <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Eye className="w-5 h-5" />
                  {t('logs.contextTitle') || '日志上下文'}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  {t('logs.contextAriaDesc')}
                </DialogDescription>
              </DialogHeader>

              {contextLoading ? (
                <div className="flex items-center justify-center py-12">
                  <RefreshCw className="w-6 h-6 animate-spin text-muted-foreground" />
                  <span className="ml-2 text-muted-foreground">{t('common.loading')}</span>
                </div>
              ) : contextData ? (
                <div ref={contextScrollRef} className="flex-1 overflow-auto space-y-2 px-2 py-1">
                  {/* Load More Before */}
                  {contextData.has_more_before && (
                    <div className="flex justify-center py-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleLoadMoreContext('before')}
                        className="text-xs text-muted-foreground"
                      >
                        <ChevronUp className="w-3 h-3 mr-1" />
                        {t('logs.loadMoreBefore') || '加载更早的日志'}
                      </Button>
                    </div>
                  )}

                  {/* Before Logs */}
                  {contextData.before_logs.map((log) => (
                    <ContextLogItem key={`before-${log.log_id}`} log={log} />
                  ))}

                  {/* Target Log */}
                  <ContextLogItem log={contextData.target} isTarget />

                  {/* After Logs */}
                  {contextData.after_logs.map((log) => (
                    <ContextLogItem key={`after-${log.log_id}`} log={log} />
                  ))}

                  {/* Load More After */}
                  {contextData.has_more_after && (
                    <div className="flex justify-center py-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleLoadMoreContext('after')}
                        className="text-xs text-muted-foreground"
                      >
                        <ChevronDown className="w-3 h-3 mr-1" />
                        {t('logs.loadMoreAfter') || '加载更晚的日志'}
                      </Button>
                    </div>
                  )}

                  {/* Context Info */}
                  <div className="text-xs text-muted-foreground text-center pt-2 border-t">
                    {(
                      t('logs.contextInfo') ||
                      '当天共 {total} 条日志，当前显示前 {before} 条 + 后 {after} 条'
                    )
                      .replace('{total}', String(contextData.total_in_date))
                      .replace('{before}', String(contextData.before_count))
                      .replace('{after}', String(contextData.after_count))}
                  </div>
                </div>
              ) : null}
            </DialogContent>
          </Dialog>
        </div>
      ) : null}
      {visited['http-traces'] ? (
        <div className={view === 'http-traces' ? pageStackClass : 'hidden'}>
          <HttpTracesPanel controller={httpTracesController} />
        </div>
      ) : null}
    </PinnedPage>
  );
}
