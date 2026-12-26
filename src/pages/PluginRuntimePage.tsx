import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpDown,
  Box,
  Boxes,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Loader2,
  Lock,
  MemoryStick,
  RefreshCw,
  RotateCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  getApiErrorMessage,
  pluginsApi,
  type PluginListItem,
  type PluginRuntimeInfo,
  type RuntimeMode,
  type WorkerStatusView,
} from '@/lib/api';
import { headerActionRowClass, pageGapClass, PinnedPage } from '@/components/layout/PinnedPage';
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
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { TabButtonGroup, tabToolbarControlClass } from '@/components/ui/TabButtonGroup';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import {
  evaluateIsolationGate,
  filterAndSortPluginRuntimes,
  formatMemoryMb,
  formatWorkerUptime,
  resolvePluginMemory,
  summarizePluginRuntimes,
  workerStateBadgeClass,
  type RuntimeFilterTab,
  type RuntimeSortKey,
} from '@/components/plugins/runtimeIsolationUtils';

export default function PluginRuntimePage() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'admin';

  const [plugins, setPlugins] = useState<PluginListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [filterTab, setFilterTab] = useState<RuntimeFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<RuntimeSortKey>('memory_desc');

  const [switchingMap, setSwitchingMap] = useState<Record<string, boolean>>({});
  const [restartingMap, setRestartingMap] = useState<Record<string, boolean>>({});

  // 待确认热切换为独立进程的插件
  const [pendingIsolatePlugin, setPendingIsolatePlugin] = useState<PluginListItem | null>(null);
  // 查看诊断详情的插件
  const [diagPlugin, setDiagPlugin] = useState<PluginListItem | null>(null);
  // 编辑独立进程参数的插件
  const [settingsPlugin, setSettingsPlugin] = useState<PluginListItem | null>(null);
  const [draftMaxMemoryMb, setDraftMaxMemoryMb] = useState(0);
  const [draftConcurrency, setDraftConcurrency] = useState(16);
  const [draftAutoRestart, setDraftAutoRestart] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  const fetchPlugins = useCallback(
    async (silent = false) => {
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      try {
        const list = await pluginsApi.getPluginList();
        setPlugins(Array.isArray(list) ? list : []);
      } catch (error) {
        toast.error(getApiErrorMessage(error, t('plugins.loadPluginListFailed')));
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [t],
  );

  useEffect(() => {
    void fetchPlugins(false);
  }, [fetchPlugins]);

  const summary = useMemo(() => summarizePluginRuntimes(plugins), [plugins]);
  const visiblePlugins = useMemo(
    () =>
      filterAndSortPluginRuntimes(plugins, {
        filter: filterTab,
        query: searchQuery,
        sortBy,
      }),
    [plugins, filterTab, searchQuery, sortBy],
  );

  const applyRuntimeUpdate = useCallback((pluginName: string, info: PluginRuntimeInfo) => {
    setPlugins((prev) =>
      prev.map((item) => (item.name === pluginName ? { ...item, ...info } : item)),
    );
  }, []);

  const applyWorkerStatusUpdate = useCallback((pluginName: string, status: WorkerStatusView) => {
    setPlugins((prev) =>
      prev.map((item) => (item.name === pluginName ? { ...item, worker_status: status } : item)),
    );
  }, []);

  const executeModeSwitch = async (
    plugin: PluginListItem,
    targetMode: RuntimeMode,
    override?: { max_memory_mb: number; auto_restart: boolean; concurrency: number },
  ) => {
    const gate = evaluateIsolationGate(plugin);
    if (targetMode === 'isolated' && !gate.allowed) {
      toast.error(gate.lockReason || t('plugins.runtimeNotSupported'));
      return;
    }

    const worker = plugin.worker_status;
    setSwitchingMap((prev) => ({ ...prev, [plugin.name]: true }));
    try {
      const resp = await pluginsApi.setRuntimeMode(plugin.name, {
        runtime_mode: targetMode,
        max_memory_mb: override?.max_memory_mb ?? worker?.max_memory_mb ?? 0,
        auto_restart: override?.auto_restart ?? worker?.auto_restart ?? true,
        concurrency: override?.concurrency ?? worker?.concurrency ?? 16,
      });
      if (resp.status !== 0) {
        toast.error(getApiErrorMessage(resp, t('plugins.runtimeSwitchFailed')));
        return;
      }
      if (resp.data && 'runtime_mode' in resp.data) {
        applyRuntimeUpdate(plugin.name, resp.data);
      } else {
        await fetchPlugins(true);
      }
      toast.success(resp.msg || t('plugins.runtimeSwitchSuccess'));
    } catch (error) {
      toast.error(getApiErrorMessage(error, t('plugins.runtimeSwitchFailed')));
    } finally {
      setSwitchingMap((prev) => {
        const next = { ...prev };
        delete next[plugin.name];
        return next;
      });
    }
  };

  const handleToggleMode = (plugin: PluginListItem, nextIsolated: boolean) => {
    if (!isAdmin || switchingMap[plugin.name]) return;
    if (nextIsolated) {
      const gate = evaluateIsolationGate(plugin);
      if (!gate.allowed) {
        toast.error(gate.lockReason || t('plugins.runtimeNotSupported'));
        return;
      }
      setPendingIsolatePlugin(plugin);
      return;
    }
    void executeModeSwitch(plugin, 'in_process');
  };

  const handleRestartWorker = async (plugin: PluginListItem) => {
    if (!isAdmin || restartingMap[plugin.name]) return;
    setRestartingMap((prev) => ({ ...prev, [plugin.name]: true }));
    try {
      const resp = await pluginsApi.restartWorker(plugin.name);
      if (resp.status !== 0) {
        toast.error(getApiErrorMessage(resp, t('plugins.workerRestartFailed')));
        return;
      }
      if (resp.data) {
        applyWorkerStatusUpdate(plugin.name, resp.data);
      }
      toast.success(resp.msg || t('plugins.workerRestartSuccess'));
    } catch (error) {
      toast.error(getApiErrorMessage(error, t('plugins.workerRestartFailed')));
    } finally {
      setRestartingMap((prev) => {
        const next = { ...prev };
        delete next[plugin.name];
        return next;
      });
    }
  };

  const openSettingsDialog = (plugin: PluginListItem) => {
    const worker = plugin.worker_status;
    setSettingsPlugin(plugin);
    setDraftMaxMemoryMb(worker?.max_memory_mb ?? 0);
    setDraftConcurrency(worker?.concurrency ?? 16);
    setDraftAutoRestart(worker?.auto_restart ?? true);
  };

  const handleSaveWorkerSettings = async () => {
    if (!settingsPlugin || savingSettings) return;
    setSavingSettings(true);
    try {
      await executeModeSwitch(settingsPlugin, 'isolated', {
        max_memory_mb: Math.max(0, Math.floor(draftMaxMemoryMb || 0)),
        auto_restart: draftAutoRestart,
        concurrency: Math.min(256, Math.max(1, Math.floor(draftConcurrency || 16))),
      });
      setSettingsPlugin(null);
    } finally {
      setSavingSettings(false);
    }
  };

  const pendingGate = useMemo(
    () => (pendingIsolatePlugin ? evaluateIsolationGate(pendingIsolatePlugin) : null),
    [pendingIsolatePlugin],
  );
  const diagGate = useMemo(
    () => (diagPlugin ? evaluateIsolationGate(diagPlugin) : null),
    [diagPlugin],
  );

  const tabOptions = useMemo(
    () => [
      {
        value: 'all',
        label: t('plugins.runtimeFilterAll'),
        badge: <span className="text-xs opacity-75">{summary.total}</span>,
      },
      {
        value: 'isolated',
        label: t('plugins.runtimeModeIsolated'),
        icon: <Box className="h-3.5 w-3.5" />,
        badge: <span className="text-xs opacity-75">{summary.isolatedCount}</span>,
      },
      {
        value: 'in_process',
        label: t('plugins.runtimeModeInProcess'),
        icon: <Cpu className="h-3.5 w-3.5" />,
        badge: <span className="text-xs opacity-75">{summary.inProcessCount}</span>,
      },
      {
        value: 'isolatable',
        label: t('plugins.runtimeFilterIsolatable'),
        icon: <ShieldCheck className="h-3.5 w-3.5" />,
        badge: <span className="text-xs opacity-75">{summary.isolatableCount}</span>,
      },
      {
        value: 'blocked',
        label: t('plugins.runtimeLockedBadge'),
        icon: <Lock className="h-3.5 w-3.5" />,
        badge: <span className="text-xs opacity-75">{summary.blockedCount}</span>,
      },
    ],
    [t, summary],
  );

  return (
    <PinnedPage
      header={
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="flex items-center gap-3 text-3xl font-bold sm:whitespace-nowrap">
              <Boxes className="h-8 w-8 shrink-0" />
              {t('plugins.runtimePageTitle')}
            </h1>
            <p className="mt-1 text-muted-foreground">{t('plugins.runtimePageDesc')}</p>
          </div>
          <div className={headerActionRowClass}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLoading || isRefreshing}
              onClick={() => void fetchPlugins(true)}
              className="gap-1.5"
            >
              <RefreshCw className={cn('h-4 w-4', isRefreshing && 'animate-spin')} />
              {t('common.refresh')}
            </Button>
          </div>
        </div>
      }
      toolbar={
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <TabButtonGroup
            className="w-full lg:w-max"
            options={tabOptions}
            value={filterTab}
            onValueChange={(v) => setFilterTab(v as RuntimeFilterTab)}
          />
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center lg:w-auto">
            <div className="relative flex-1 sm:w-56 lg:w-60">
              <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('plugins.searchPlugin')}
                className={cn(tabToolbarControlClass, 'pl-9')}
              />
            </div>
            <Select value={sortBy} onValueChange={(v) => setSortBy(v as RuntimeSortKey)}>
              <SelectTrigger className={cn(tabToolbarControlClass, 'w-full sm:w-44')}>
                <ArrowUpDown className="mr-1.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="memory_desc">{t('plugins.runtimeSortMemory')}</SelectItem>
                <SelectItem value="mode">{t('plugins.runtimeSortMode')}</SelectItem>
                <SelectItem value="name_asc">{t('plugins.runtimeSortName')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      }
    >
      {/* 顶部汇总统计卡 */}
      <div className={cn('glass-card-grid grid grid-cols-2 lg:grid-cols-4', pageGapClass)}>
        <Card className="glass-card">
          <CardContent className="p-3.5 sm:p-4">
            <div className="flex items-center gap-3">
              <Box className="h-7 w-7 shrink-0 text-sky-500" />
              <div className="min-w-0">
                <p className="text-2xl font-bold leading-tight">
                  {summary.isolatedCount}
                  <span className="ml-1 text-sm font-normal text-muted-foreground">
                    / {summary.total}
                  </span>
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {t('plugins.runtimeStatIsolated')}
                  {summary.crashedCount > 0
                    ? ` · ${t('plugins.runtimeStatCrashed').replace('{count}', String(summary.crashedCount))}`
                    : ''}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="glass-card">
          <CardContent className="p-3.5 sm:p-4">
            <div className="flex items-center gap-3">
              <MemoryStick className="h-7 w-7 shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="text-2xl font-bold font-mono leading-tight">
                  {summary.isolatedUssMb.toFixed(1)}
                  <span className="ml-1 text-xs font-normal text-muted-foreground">MB</span>
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {t('plugins.runtimeStatWorkerMem')} (RSS {summary.isolatedRssMb.toFixed(1)} MB)
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="glass-card">
          <CardContent className="p-3.5 sm:p-4">
            <div className="flex items-center gap-3">
              <Cpu className="h-7 w-7 shrink-0 text-amber-500" />
              <div className="min-w-0">
                <p className="text-2xl font-bold font-mono leading-tight">
                  {summary.inProcessImportMb.toFixed(1)}
                  <span className="ml-1 text-xs font-normal text-muted-foreground">MB</span>
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {t('plugins.runtimeStatHostMem')}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="glass-card">
          <CardContent className="p-3.5 sm:p-4">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-7 w-7 shrink-0 text-emerald-500" />
              <div className="min-w-0">
                <p className="text-2xl font-bold leading-tight">
                  {summary.isolatableCount}
                  <span className="ml-1 text-sm font-normal text-muted-foreground">
                    / {summary.blockedCount}
                  </span>
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {t('plugins.runtimeStatEligibility')}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 插件运行模式列表 */}
      <Card className="glass-card">
        <CardHeader className="p-3.5 pb-2 sm:p-4 sm:pb-3">
          <CardTitle className="flex items-center justify-between gap-2 text-base">
            <span className="flex items-center gap-2">
              <Boxes className="h-4 w-4" />
              {t('plugins.runtimeListTitle')}
              <Badge variant="secondary" className="font-mono text-xs">
                {visiblePlugins.length}
              </Badge>
            </span>
            <span className="hidden text-xs font-normal text-muted-foreground sm:inline">
              {t('plugins.runtimeMemHint')}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t('plugins.loadingPluginConfig')}
            </div>
          ) : visiblePlugins.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              {t('plugins.noMatchingPlugin')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <TooltipProvider delayDuration={200}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-[180px]">
                        {t('plugins.runtimeColPlugin')}
                      </TableHead>
                      <TableHead className="min-w-[180px]">
                        {t('plugins.runtimeColMemory')}
                      </TableHead>
                      <TableHead className="min-w-[220px]">
                        {t('plugins.runtimeColStatus')}
                      </TableHead>
                      <TableHead className="min-w-[150px]">
                        {t('plugins.runtimeColSwitch')}
                      </TableHead>
                      <TableHead className="w-[120px] text-right">
                        {t('plugins.runtimeColActions')}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visiblePlugins.map((plugin) => {
                      const gate = evaluateIsolationGate(plugin);
                      const activeMode: RuntimeMode =
                        plugin.active_runtime_mode ?? plugin.runtime_mode ?? 'in_process';
                      const configuredMode: RuntimeMode = plugin.runtime_mode ?? activeMode;
                      const isIsolated = configuredMode === 'isolated' || activeMode === 'isolated';
                      const worker = plugin.worker_status ?? null;
                      const mem = resolvePluginMemory(plugin);
                      const memPct =
                        mem.primaryMb !== null && summary.maxMemoryMb > 0
                          ? Math.min(100, Math.max(4, (mem.primaryMb / summary.maxMemoryMb) * 100))
                          : 0;
                      const isBusy = Boolean(switchingMap[plugin.name]);
                      const isRestarting = Boolean(restartingMap[plugin.name]);
                      const diagCount =
                        gate.forbiddenDiagnostics.length + gate.warnDiagnostics.length;

                      return (
                        <TableRow key={plugin.name} className="hover:bg-muted/40">
                          {/* 插件名 */}
                          <TableCell>
                            <div className="flex flex-col gap-0.5">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    navigate(`/plugins?plugin=${encodeURIComponent(plugin.id)}`)
                                  }
                                  className="group inline-flex items-center gap-1 font-medium text-left hover:text-primary hover:underline"
                                >
                                  <span>{plugin.name}</span>
                                  <ExternalLink className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-70" />
                                </button>
                                {plugin.kind === 'meta' && (
                                  <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                                    meta
                                  </Badge>
                                )}
                                {!plugin.enabled && (
                                  <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                                    {t('plugins.pluginDisabled')}
                                  </Badge>
                                )}
                              </div>
                              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                {plugin.version && (
                                  <span className="font-mono">v{plugin.version}</span>
                                )}
                                {plugin.commit && (
                                  <span className="font-mono opacity-75">{plugin.commit}</span>
                                )}
                              </div>
                            </div>
                          </TableCell>

                          {/* 内存占用 */}
                          <TableCell>
                            <div className="space-y-1.5">
                              <div className="flex items-baseline justify-between gap-2">
                                <span
                                  className={cn(
                                    'font-mono text-sm font-semibold',
                                    mem.source === 'worker'
                                      ? 'text-sky-600 dark:text-sky-400'
                                      : 'text-foreground',
                                  )}
                                >
                                  {formatMemoryMb(mem.primaryMb)}
                                </span>
                                <span className="text-[11px] text-muted-foreground">
                                  {mem.source === 'worker'
                                    ? mem.rssMb !== null
                                      ? `RSS ${mem.rssMb.toFixed(1)} MB`
                                      : t('plugins.runtimeMemLive')
                                    : mem.source === 'import'
                                      ? t('plugins.runtimeMemImport')
                                      : ''}
                                </span>
                              </div>
                              {mem.primaryMb !== null && summary.maxMemoryMb > 0 && (
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                  <div
                                    className={cn(
                                      'h-full rounded-full transition-all',
                                      mem.source === 'worker' ? 'bg-sky-500' : 'bg-amber-500/75',
                                    )}
                                    style={{ width: `${memPct}%` }}
                                  />
                                </div>
                              )}
                            </div>
                          </TableCell>

                          {/* 运行状态 / 预检结果 */}
                          <TableCell>
                            <div className="flex flex-col gap-1">
                              {isIsolated && worker ? (
                                <>
                                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        'font-normal',
                                        workerStateBadgeClass(worker.state),
                                      )}
                                    >
                                      {t(`plugins.workerStates.${worker.state}`) || worker.state}
                                    </Badge>
                                    {worker.pid !== null && (
                                      <span className="font-mono text-muted-foreground">
                                        PID {worker.pid}
                                      </span>
                                    )}
                                    <span className="font-mono text-muted-foreground">
                                      {formatWorkerUptime(worker.uptime_s)}
                                    </span>
                                    {worker.restart_count > 0 && (
                                      <span className="text-amber-600 dark:text-amber-400">
                                        {t('plugins.workerRestarts')} {worker.restart_count}
                                      </span>
                                    )}
                                  </div>
                                  {worker.last_error && (
                                    <button
                                      type="button"
                                      onClick={() => setDiagPlugin(plugin)}
                                      className="max-w-[260px] truncate text-left font-mono text-[11px] text-destructive hover:underline"
                                    >
                                      {worker.last_error}
                                    </button>
                                  )}
                                </>
                              ) : !gate.allowed ? (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setDiagPlugin(plugin)}
                                    className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-100/80 px-2 py-0.5 text-xs text-amber-900 transition-colors hover:bg-amber-200/80 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60"
                                  >
                                    <Lock className="h-3 w-3 shrink-0" />
                                    <span>{t('plugins.runtimeLockedBadge')}</span>
                                    {gate.forbiddenDiagnostics.length > 0 && (
                                      <span className="font-mono opacity-80">
                                        ({gate.forbiddenDiagnostics.length})
                                      </span>
                                    )}
                                  </button>
                                  <span className="max-w-[220px] truncate text-xs text-muted-foreground">
                                    {gate.lockReason}
                                  </span>
                                </div>
                              ) : (
                                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    {t('plugins.runtimeReadyBadge')}
                                  </span>
                                  {gate.warnDiagnostics.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => setDiagPlugin(plugin)}
                                      className="inline-flex items-center gap-1 rounded-md border border-amber-300/80 bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                                    >
                                      <AlertTriangle className="h-3 w-3" />
                                      <span>
                                        {t('plugins.runtimeWarnShort').replace(
                                          '{count}',
                                          String(gate.warnDiagnostics.length),
                                        )}
                                      </span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </TableCell>

                          {/* 独立进程开关 */}
                          <TableCell>
                            <div className="flex items-center gap-2.5">
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span className="inline-flex items-center">
                                    <Switch
                                      checked={configuredMode === 'isolated'}
                                      disabled={
                                        !isAdmin ||
                                        isBusy ||
                                        (!gate.allowed && configuredMode !== 'isolated')
                                      }
                                      onCheckedChange={(checked) =>
                                        handleToggleMode(plugin, checked)
                                      }
                                    />
                                  </span>
                                </TooltipTrigger>
                                {!gate.allowed && configuredMode !== 'isolated' && (
                                  <TooltipContent side="top" className="max-w-xs">
                                    <p className="text-xs">
                                      {gate.lockReason || t('plugins.runtimeNotSupported')}
                                    </p>
                                  </TooltipContent>
                                )}
                              </Tooltip>
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                              ) : (
                                <span
                                  className={cn(
                                    'text-xs font-medium',
                                    configuredMode === 'isolated'
                                      ? 'text-sky-600 dark:text-sky-400'
                                      : 'text-muted-foreground',
                                  )}
                                >
                                  {configuredMode === 'isolated'
                                    ? t('plugins.runtimeModeIsolated')
                                    : t('plugins.runtimeModeInProcess')}
                                </span>
                              )}
                            </div>
                          </TableCell>

                          {/* 操作 */}
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              {isIsolated && isAdmin && (
                                <>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <Button
                                        type="button"
                                        size="icon"
                                        variant="ghost"
                                        className="h-8 w-8"
                                        disabled={isRestarting || isBusy}
                                        onClick={() => void handleRestartWorker(plugin)}
                                      >
                                        <RotateCw
                                          className={cn('h-4 w-4', isRestarting && 'animate-spin')}
                                        />
                                      </Button>
                                    </TooltipTrigger>
                                    <TooltipContent>{t('plugins.workerRestartBtn')}</TooltipContent>
                                  </Tooltip>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <Button
                                        type="button"
                                        size="icon"
                                        variant="ghost"
                                        className="h-8 w-8"
                                        disabled={isBusy}
                                        onClick={() => openSettingsDialog(plugin)}
                                      >
                                        <SlidersHorizontal className="h-4 w-4" />
                                      </Button>
                                    </TooltipTrigger>
                                    <TooltipContent>
                                      {t('plugins.workerSettingsTitle')}
                                    </TooltipContent>
                                  </Tooltip>
                                </>
                              )}
                              {(diagCount > 0 || Boolean(worker?.last_error)) && (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="ghost"
                                      className="h-8 w-8"
                                      onClick={() => setDiagPlugin(plugin)}
                                    >
                                      <ShieldAlert
                                        className={cn(
                                          'h-4 w-4',
                                          !gate.allowed || worker?.last_error
                                            ? 'text-destructive'
                                            : 'text-amber-500',
                                        )}
                                      />
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    {t('plugins.runtimeViewDiagnostics')}
                                  </TooltipContent>
                                </Tooltip>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TooltipProvider>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 二次确认：切入独立进程 */}
      <AlertDialog
        open={pendingIsolatePlugin !== null}
        onOpenChange={(open) => {
          if (!open) setPendingIsolatePlugin(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('plugins.runtimeConfirmIsolateTitle')}
              {pendingIsolatePlugin ? ` (${pendingIsolatePlugin.name})` : ''}
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-2">
              <span className="block">{t('plugins.runtimeConfirmIsolateDesc')}</span>
              {pendingGate?.needsRestartAdvisory && (
                <span className="block rounded-md border border-amber-300/80 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  {t('plugins.runtimeConfirmRestartAdvisory')}
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const target = pendingIsolatePlugin;
                setPendingIsolatePlugin(null);
                if (target) {
                  void executeModeSwitch(target, 'isolated');
                }
              }}
            >
              {t('plugins.runtimeConfirmIsolateAction')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 诊断详情弹窗 */}
      <Dialog
        open={diagPlugin !== null}
        onOpenChange={(open) => {
          if (!open) setDiagPlugin(null);
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-destructive" />
              {diagPlugin?.name} · {t('plugins.runtimeDiagnosticsTitle')}
            </DialogTitle>
            <DialogDescription>
              {diagGate && !diagGate.allowed
                ? t('plugins.runtimeBlockedTitle')
                : t('plugins.runtimeWarnTitle')}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
            {diagPlugin?.worker_status?.last_error && (
              <Alert variant="destructive">
                <ShieldAlert className="h-4 w-4" />
                <AlertTitle className="text-xs font-medium">
                  {t('plugins.workerLastError')}
                </AlertTitle>
                <AlertDescription className="mt-1 break-all font-mono text-xs">
                  {diagPlugin.worker_status.last_error}
                </AlertDescription>
              </Alert>
            )}

            {diagGate && diagGate.forbiddenDiagnostics.length > 0 && (
              <Alert variant="destructive">
                <Lock className="h-4 w-4" />
                <AlertTitle className="text-xs font-medium">
                  {t('plugins.runtimeBlockedTitle')} ({diagGate.forbiddenDiagnostics.length})
                </AlertTitle>
                <AlertDescription className="mt-1.5 space-y-1.5 text-xs">
                  {diagGate.forbiddenDiagnostics.map((diag) => (
                    <div
                      key={`${diag.code}:${diag.location}:${diag.reason}`}
                      className="flex flex-wrap gap-x-2"
                    >
                      <span className="font-mono opacity-80">[{diag.code}]</span>
                      <span>{diag.reason}</span>
                      {diag.location && (
                        <span className="font-mono opacity-70">({diag.location})</span>
                      )}
                    </div>
                  ))}
                </AlertDescription>
              </Alert>
            )}

            {diagGate && diagGate.warnDiagnostics.length > 0 && (
              <Alert className="border-amber-300/80 bg-amber-50/70 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-100">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <AlertTitle className="text-xs font-medium">
                  {t('plugins.runtimeWarnTitle')} ({diagGate.warnDiagnostics.length})
                </AlertTitle>
                <AlertDescription className="mt-1.5 space-y-1.5 text-xs">
                  {diagGate.warnDiagnostics.map((diag) => (
                    <div
                      key={`${diag.code}:${diag.location}:${diag.reason}`}
                      className="flex flex-wrap gap-x-2"
                    >
                      <span className="font-mono opacity-80">[{diag.code}]</span>
                      <span>{diag.reason}</span>
                      {diag.location && (
                        <span className="font-mono opacity-70">({diag.location})</span>
                      )}
                    </div>
                  ))}
                </AlertDescription>
              </Alert>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* 独立子进程参数弹窗 */}
      <Dialog
        open={settingsPlugin !== null}
        onOpenChange={(open) => {
          if (!open) setSettingsPlugin(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4" />
              {settingsPlugin?.name} · {t('plugins.workerSettingsTitle')}
            </DialogTitle>
            <DialogDescription>
              {settingsPlugin?.worker_status
                ? `PID ${settingsPlugin.worker_status.pid ?? '-'} · IPC v${settingsPlugin.worker_status.protocol_version}`
                : t('plugins.runtimeIsolationDesc')}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">
                {t('plugins.workerMaxMemoryMb')}
              </Label>
              <Input
                type="number"
                min={0}
                max={65536}
                value={draftMaxMemoryMb}
                onChange={(e) =>
                  setDraftMaxMemoryMb(Math.max(0, Number.parseInt(e.target.value || '0', 10) || 0))
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">
                {t('plugins.workerConcurrency')}
              </Label>
              <Input
                type="number"
                min={1}
                max={256}
                value={draftConcurrency}
                onChange={(e) =>
                  setDraftConcurrency(
                    Math.min(256, Math.max(1, Number.parseInt(e.target.value || '16', 10) || 16)),
                  )
                }
              />
            </div>

            <div className="flex items-center justify-between rounded-md border border-border/60 px-3 py-2.5">
              <Label className="text-sm font-normal">{t('plugins.workerAutoRestart')}</Label>
              <Switch checked={draftAutoRestart} onCheckedChange={setDraftAutoRestart} />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={savingSettings}
              onClick={() => setSettingsPlugin(null)}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              disabled={savingSettings}
              onClick={() => void handleSaveWorkerSettings()}
              className="gap-1.5"
            >
              {savingSettings ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {t('plugins.workerSaveSettings')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PinnedPage>
  );
}
