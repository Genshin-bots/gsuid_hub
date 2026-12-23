import { useState, useEffect, useMemo, useCallback } from 'react';
import { useTheme } from '@/contexts/ThemeContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { GlassAlert } from '@/components/ui/glass-alert';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { tabToolbarControlClass, tabToolbarIconButtonClass } from '@/components/ui/TabButtonGroup';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { TruncatedText } from '@/components/ui/truncated-text';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import {
  Clock,
  Plus,
  Pause,
  Play,
  ArchiveX,
  Trash2,
  Edit,
  RefreshCw,
  AlertCircle,
  Timer,
  Calendar,
  CheckCircle,
  XCircle,
  Search,
  Filter,
} from 'lucide-react';
import { format } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import {
  aiScheduledTasksApi,
  type AIScheduledTask,
  type AIScheduledTaskStats,
  type CreateScheduledTaskRequest,
} from '@/lib/api';
import { toast } from 'sonner';
import { pageGapClass, pageStackClass } from '@/components/layout/PinnedPage';

// ============================================================================
// 组件定义
// ============================================================================

/** 面板暴露给宿主页面 toolbar 的操作：「新建任务」与页签同行，表单状态仍在面板内 */
export interface ScheduledTasksActions {
  openCreate: () => void;
}

export function ScheduledTasksPanel({
  bindActions,
}: {
  bindActions?: (actions: ScheduledTasksActions) => void;
}) {
  const { style } = useTheme();
  const { t } = useLanguage();
  const _isGlass = style !== 'solid';

  // 状态
  const [tasks, setTasks] = useState<AIScheduledTask[]>([]);
  const [stats, setStats] = useState<AIScheduledTaskStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 筛选状态
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // 弹窗状态
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [detailDialogOpen, setDetailDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [hardDeleteDialogOpen, setHardDeleteDialogOpen] = useState(false);
  const [clearAllDialogOpen, setClearAllDialogOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<AIScheduledTask | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // 创建/编辑表单状态
  const [formData, setFormData] = useState<CreateScheduledTaskRequest>({
    task_type: 'interval',
    interval_type: 'minutes',
    interval_value: 30,
    task_prompt: '',
    max_executions: undefined,
    run_time: undefined,
  });

  // 加载任务列表
  const fetchTasks = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const params: { status?: string; task_type?: string } = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      if (typeFilter !== 'all') params.task_type = typeFilter;

      const data = await aiScheduledTasksApi.getTasks(params);
      setTasks(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('aiScheduledTasks.loadFailed'));
      toast.error(err instanceof Error ? err.message : t('aiScheduledTasks.loadFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  // 加载统计数据
  const fetchStats = async () => {
    try {
      const data = await aiScheduledTasksApi.getStats();
      setStats(data);
    } catch (err) {
      console.error('Failed to fetch stats:', err);
    }
  };

  useEffect(() => {
    fetchTasks();
    fetchStats();
  }, [statusFilter, typeFilter, t]);

  // 筛选后的任务列表
  const filteredTasks = useMemo(() => {
    return tasks.filter(
      (task) =>
        task.task_prompt.toLowerCase().includes(searchQuery.toLowerCase()) ||
        task.task_id.toLowerCase().includes(searchQuery.toLowerCase()),
    );
  }, [tasks, searchQuery]);

  // 获取状态徽章
  const getStatusBadge = (status: AIScheduledTask['status']) => {
    switch (status) {
      case 'pending':
        return (
          <Badge className="bg-blue-500/20 text-blue-500 border-blue-500/30">
            {t('aiScheduledTasks.statusPending')}
          </Badge>
        );
      case 'paused':
        return (
          <Badge className="bg-yellow-500/20 text-yellow-500 border-yellow-500/30">
            {t('aiScheduledTasks.statusPaused')}
          </Badge>
        );
      case 'executed':
        return (
          <Badge className="bg-green-500/20 text-green-500 border-green-500/30">
            {t('aiScheduledTasks.statusExecuted')}
          </Badge>
        );
      case 'failed':
        return (
          <Badge className="bg-destructive/20 text-destructive border-destructive/30">
            {t('aiScheduledTasks.statusFailed')}
          </Badge>
        );
      case 'cancelled':
        return (
          <Badge className="bg-gray-500/20 text-gray-500 border-gray-500/30">
            {t('aiScheduledTasks.statusCancelled')}
          </Badge>
        );
    }
  };

  // 格式化时间间隔
  const formatInterval = (seconds: number) => {
    if (seconds < 60)
      return `${seconds} ${t('aiScheduledTasks.intervalMinutes').replace('{minutes}', '')}`;
    if (seconds < 3600)
      return `${Math.floor(seconds / 60)} ${t('aiScheduledTasks.intervalMinutes').replace('{minutes}', '')}`;
    if (seconds < 86400)
      return `${Math.floor(seconds / 3600)} ${t('aiScheduledTasks.intervalHours').replace('{hours}', '')}`;
    return `${Math.floor(seconds / 86400)} ${t('aiScheduledTasks.intervalDays').replace('{days}', '')}`;
  };

  // 暂停任务
  const handlePause = async (task: AIScheduledTask) => {
    try {
      await aiScheduledTasksApi.pauseTask(task.task_id);
      toast.success(t('aiScheduledTasks.pauseSuccess'));
      fetchTasks();
      fetchStats();
    } catch (_err) {
      toast.error(t('aiScheduledTasks.pauseFailed'));
    }
  };

  // 恢复任务
  const handleResume = async (task: AIScheduledTask) => {
    try {
      await aiScheduledTasksApi.resumeTask(task.task_id);
      toast.success(t('aiScheduledTasks.resumeSuccess'));
      fetchTasks();
      fetchStats();
    } catch (_err) {
      toast.error(t('aiScheduledTasks.resumeFailed'));
    }
  };

  // 软删除任务（取消任务）
  const handleDelete = async () => {
    if (!selectedTask) return;
    try {
      await aiScheduledTasksApi.deleteTask(selectedTask.task_id);
      toast.success(t('aiScheduledTasks.deleteSuccess'));
      setDeleteDialogOpen(false);
      setSelectedTask(null);
      fetchTasks();
      fetchStats();
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : '';
      toast.error(
        errorMsg
          ? `${t('aiScheduledTasks.deleteFailed')}: ${errorMsg}`
          : t('aiScheduledTasks.deleteFailed'),
      );
    }
  };

  // 硬删除任务（彻底移除）
  const handleHardDelete = async () => {
    if (!selectedTask) return;
    try {
      await aiScheduledTasksApi.hardDeleteTask(selectedTask.task_id);
      toast.success(t('aiScheduledTasks.hardDeleteSuccess'));
      setHardDeleteDialogOpen(false);
      setSelectedTask(null);
      fetchTasks();
      fetchStats();
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : '';
      toast.error(
        errorMsg
          ? `${t('aiScheduledTasks.hardDeleteFailed')}: ${errorMsg}`
          : t('aiScheduledTasks.hardDeleteFailed'),
      );
    }
  };

  // 批量硬删除全部任务
  const handleClearAll = async () => {
    try {
      const result = await aiScheduledTasksApi.clearTasks({ confirm: true });
      toast.success(
        t('aiScheduledTasks.clearAllSuccess').replace('{count}', String(result.deleted)),
      );
      setClearAllDialogOpen(false);
      fetchTasks();
      fetchStats();
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : '';
      toast.error(
        errorMsg
          ? `${t('aiScheduledTasks.clearAllFailed')}: ${errorMsg}`
          : t('aiScheduledTasks.clearAllFailed'),
      );
    }
  };

  // 创建任务
  const handleCreate = async () => {
    try {
      setIsSaving(true);
      await aiScheduledTasksApi.createTask(formData);
      toast.success(t('aiScheduledTasks.createSuccess'));
      setCreateDialogOpen(false);
      resetForm();
      fetchTasks();
      fetchStats();
    } catch (_err) {
      toast.error(t('aiScheduledTasks.createFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  // 更新任务
  const handleUpdate = async () => {
    if (!selectedTask) return;
    try {
      setIsSaving(true);
      await aiScheduledTasksApi.updateTask(selectedTask.task_id, {
        task_prompt: formData.task_prompt,
        max_executions: formData.max_executions,
      });
      toast.success(t('aiScheduledTasks.updateSuccess'));
      setEditDialogOpen(false);
      setSelectedTask(null);
      resetForm();
      fetchTasks();
    } catch (_err) {
      toast.error(t('aiScheduledTasks.updateFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  // 重置表单
  const resetForm = () => {
    setFormData({
      task_type: 'interval',
      interval_type: 'minutes',
      interval_value: 30,
      task_prompt: '',
      max_executions: undefined,
      run_time: undefined,
    });
  };

  // 打开编辑弹窗
  const openEditDialog = (task: AIScheduledTask) => {
    setSelectedTask(task);
    setFormData({
      task_type: task.task_type,
      task_prompt: task.task_prompt,
      max_executions: task.max_executions,
      interval_type: 'minutes',
      interval_value: task.interval_seconds / 60,
    });
    setEditDialogOpen(true);
  };

  // 打开详情弹窗
  const openDetailDialog = (task: AIScheduledTask) => {
    setSelectedTask(task);
    setDetailDialogOpen(true);
  };

  const openCreate = useCallback(() => {
    resetForm();
    setCreateDialogOpen(true);
  }, []);

  // 「新建任务」渲染在 /ai-kanban 页签同行；actions 稳定，不会反复回绑父级
  const actions = useMemo<ScheduledTasksActions>(() => ({ openCreate }), [openCreate]);

  useEffect(() => {
    bindActions?.(actions);
  }, [bindActions, actions]);

  return (
    <div className={pageStackClass}>
      {/* 统计卡片 */}
      {stats && (
        <div
          className={cn(
            'glass-card-grid grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7',
            pageGapClass,
          )}
        >
          <Card className={cn('glass-card')}>
            <CardContent className="p-3">
              <div className="flex items-center gap-2.5">
                <Timer className="w-7 h-7 text-primary shrink-0" />
                <div>
                  <p className="text-xl font-bold">{stats.total}</p>
                  <p className="text-xs text-muted-foreground">
                    {t('aiScheduledTasks.totalTasks')}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className={cn('glass-card')}>
            <CardContent className="p-3">
              <div className="flex items-center gap-2.5">
                <Clock className="w-7 h-7 text-blue-500 shrink-0" />
                <div>
                  <p className="text-xl font-bold">{stats.pending}</p>
                  <p className="text-xs text-muted-foreground">
                    {t('aiScheduledTasks.pendingTasks')}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className={cn('glass-card')}>
            <CardContent className="p-3">
              <div className="flex items-center gap-2.5">
                <Pause className="w-7 h-7 text-yellow-500 shrink-0" />
                <div>
                  <p className="text-xl font-bold">{stats.paused}</p>
                  <p className="text-xs text-muted-foreground">
                    {t('aiScheduledTasks.pausedTasks')}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className={cn('glass-card')}>
            <CardContent className="p-3">
              <div className="flex items-center gap-2.5">
                <CheckCircle className="w-7 h-7 text-green-500 shrink-0" />
                <div>
                  <p className="text-xl font-bold">{stats.executed}</p>
                  <p className="text-xs text-muted-foreground">
                    {t('aiScheduledTasks.executedTasks')}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className={cn('glass-card')}>
            <CardContent className="p-3">
              <div className="flex items-center gap-2.5">
                <XCircle className="w-7 h-7 text-destructive shrink-0" />
                <div>
                  <p className="text-xl font-bold">{stats.failed}</p>
                  <p className="text-xs text-muted-foreground">
                    {t('aiScheduledTasks.failedTasks')}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className={cn('glass-card')}>
            <CardContent className="p-3">
              <div className="flex items-center gap-2.5">
                <RefreshCw className="w-7 h-7 text-purple-500 shrink-0" />
                <div>
                  <p className="text-xl font-bold">{stats.interval_count}</p>
                  <p className="text-xs text-muted-foreground">
                    {t('aiScheduledTasks.intervalTasks')}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className={cn('glass-card')}>
            <CardContent className="p-3">
              <div className="flex items-center gap-2.5">
                <Calendar className="w-7 h-7 text-orange-500 shrink-0" />
                <div>
                  <p className="text-xl font-bold">{stats.once_count}</p>
                  <p className="text-xs text-muted-foreground">{t('aiScheduledTasks.onceTasks')}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* 筛选栏 */}
      <Card className={cn('glass-card')}>
        <CardContent className="p-2.5 sm:p-3">
          <div className="flex flex-col md:flex-row gap-2.5 sm:gap-3">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder={t('aiScheduledTasks.taskPromptPlaceholder')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={cn(tabToolbarControlClass, 'pl-10')}
              />
            </div>
            <div className="flex flex-wrap gap-2 sm:flex-nowrap">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger
                  className={cn(
                    tabToolbarControlClass,
                    'w-full min-w-[140px] flex-1 sm:w-[160px] sm:flex-none',
                  )}
                >
                  <Filter className="w-4 h-4 mr-2" />
                  <SelectValue placeholder={t('aiScheduledTasks.filterByStatus')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('aiScheduledTasks.all')}</SelectItem>
                  <SelectItem value="pending">{t('aiScheduledTasks.statusPending')}</SelectItem>
                  <SelectItem value="paused">{t('aiScheduledTasks.statusPaused')}</SelectItem>
                  <SelectItem value="executed">{t('aiScheduledTasks.statusExecuted')}</SelectItem>
                  <SelectItem value="failed">{t('aiScheduledTasks.statusFailed')}</SelectItem>
                  <SelectItem value="cancelled">{t('aiScheduledTasks.statusCancelled')}</SelectItem>
                </SelectContent>
              </Select>
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger
                  className={cn(
                    tabToolbarControlClass,
                    'w-full min-w-[140px] flex-1 sm:w-[160px] sm:flex-none',
                  )}
                >
                  <Filter className="w-4 h-4 mr-2" />
                  <SelectValue placeholder={t('aiScheduledTasks.filterByType')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('aiScheduledTasks.all')}</SelectItem>
                  <SelectItem value="once">{t('aiScheduledTasks.taskTypeOnce')}</SelectItem>
                  <SelectItem value="interval">{t('aiScheduledTasks.taskTypeInterval')}</SelectItem>
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                size="icon"
                className={tabToolbarIconButtonClass}
                onClick={fetchTasks}
              >
                <RefreshCw className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 错误提示 */}
      {error && (
        <GlassAlert tone="danger" icon={AlertCircle}>
          {error}
        </GlassAlert>
      )}

      {/* 任务列表 */}
      {isLoading ? (
        <div className={pageStackClass}>
          {[1, 2, 3].map((i) => (
            <Card key={i} className={cn('glass-card')}>
              <CardContent className="p-4">
                <Skeleton className="h-20 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filteredTasks.length === 0 ? (
        <Card className={cn('glass-card')}>
          <CardContent className="flex flex-col items-center justify-center !p-8 text-center text-muted-foreground">
            <Clock className="w-12 h-12 mb-4 opacity-50" />
            <p className="text-lg font-medium">{t('aiScheduledTasks.noTasks')}</p>
            <p className="text-sm">{t('aiScheduledTasks.noTasksDescription')}</p>
          </CardContent>
        </Card>
      ) : (
        <Card className={cn('glass-card')}>
          <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0 p-3.5 sm:px-5 sm:py-2.5">
            <div>
              <CardTitle className="text-base sm:text-lg">
                {t('aiScheduledTasks.taskList')}
              </CardTitle>
              <CardDescription className="text-xs sm:text-sm">
                {t('aiScheduledTasks.taskListDescription')}
              </CardDescription>
            </div>
            <Button
              variant="destructive"
              size="sm"
              className="gap-2 whitespace-nowrap"
              onClick={() => setClearAllDialogOpen(true)}
            >
              <Trash2 className="w-4 h-4" />
              {t('aiScheduledTasks.clearAll')}
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="py-2 px-3 sm:py-2.5 sm:px-4">
                    {t('aiScheduledTasks.taskPrompt')}
                  </TableHead>
                  <TableHead className="hidden md:table-cell py-2 px-3 sm:py-2.5 sm:px-4">
                    {t('aiScheduledTasks.taskType')}
                  </TableHead>
                  <TableHead className="hidden lg:table-cell py-2 px-3 sm:py-2.5 sm:px-4">
                    {t('aiScheduledTasks.status')}
                  </TableHead>
                  <TableHead className="hidden lg:table-cell py-2 px-3 sm:py-2.5 sm:px-4">
                    {t('aiScheduledTasks.nextRunTime')}
                  </TableHead>
                  <TableHead className="text-right py-2 px-3 sm:py-2.5 sm:px-4">
                    {t('aiScheduledTasks.actions')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredTasks.map((task) => (
                  <TableRow
                    key={task.task_id}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => openDetailDialog(task)}
                  >
                    <TableCell className="py-2 px-3 sm:py-2.5 sm:px-4">
                      <div>
                        <div className="flex min-w-0 items-center gap-2">
                          {/* 状态列 lg 以下被隐藏，窄屏把徽章挪到描述前面 */}
                          <span className="shrink-0 lg:hidden">{getStatusBadge(task.status)}</span>
                          <TruncatedText
                            text={task.task_prompt}
                            className="max-w-[300px] font-medium"
                          />
                        </div>
                        <TruncatedText
                          text={task.task_id}
                          className="max-w-[36ch] font-mono text-xs text-muted-foreground"
                        />
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell py-2 px-3 sm:py-2.5 sm:px-4">
                      <Badge variant="outline">
                        {task.task_type === 'interval'
                          ? t('aiScheduledTasks.taskTypeInterval')
                          : t('aiScheduledTasks.taskTypeOnce')}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell py-2 px-3 sm:py-2.5 sm:px-4">
                      {getStatusBadge(task.status)}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell py-2 px-3 sm:py-2.5 sm:px-4">
                      <div className="text-sm">
                        {task.next_run_time
                          ? format(new Date(task.next_run_time), 'MM-dd HH:mm', { locale: zhCN })
                          : '-'}
                      </div>
                    </TableCell>
                    <TableCell
                      className="text-right py-2 px-3 sm:py-2.5 sm:px-4"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-end gap-1">
                        {task.status === 'pending' && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handlePause(task)}
                                aria-label={t('aiScheduledTasks.pause')}
                              >
                                <Pause className="w-4 h-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>{t('aiScheduledTasks.pause')}</TooltipContent>
                          </Tooltip>
                        )}
                        {task.status === 'paused' && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleResume(task)}
                                aria-label={t('aiScheduledTasks.resume')}
                              >
                                <Play className="w-4 h-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>{t('aiScheduledTasks.resume')}</TooltipContent>
                          </Tooltip>
                        )}
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => openEditDialog(task)}
                              aria-label={t('aiScheduledTasks.edit')}
                            >
                              <Edit className="w-4 h-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>{t('aiScheduledTasks.edit')}</TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => {
                                setSelectedTask(task);
                                setDeleteDialogOpen(true);
                              }}
                              aria-label={t('aiScheduledTasks.delete')}
                              className="text-orange-500 hover:text-orange-500"
                            >
                              <ArchiveX className="w-4 h-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>{t('aiScheduledTasks.delete')}</TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => {
                                setSelectedTask(task);
                                setHardDeleteDialogOpen(true);
                              }}
                              aria-label={t('aiScheduledTasks.hardDelete')}
                              className="text-destructive hover:text-destructive"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>{t('aiScheduledTasks.hardDelete')}</TooltipContent>
                        </Tooltip>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* 创建任务弹窗 */}
      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Plus className="w-5 h-5" />
              {t('aiScheduledTasks.createTask')}
            </DialogTitle>
            <DialogDescription>{t('aiScheduledTasks.description')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 md:space-y-4 py-4">
            <div className="space-y-2">
              <Label>{t('aiScheduledTasks.taskType')}</Label>
              <Select
                value={formData.task_type}
                onValueChange={(value: 'once' | 'interval') =>
                  setFormData({ ...formData, task_type: value })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="interval">{t('aiScheduledTasks.taskTypeInterval')}</SelectItem>
                  <SelectItem value="once">{t('aiScheduledTasks.taskTypeOnce')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {formData.task_type === 'interval' ? (
              <>
                <div className="space-y-2">
                  <Label>{t('aiScheduledTasks.interval')}</Label>
                  <div className="flex gap-2">
                    <Select
                      value={formData.interval_type}
                      onValueChange={(value: 'minutes' | 'hours' | 'days') =>
                        setFormData({ ...formData, interval_type: value })
                      }
                    >
                      <SelectTrigger className="w-[120px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="minutes">
                          {t('aiScheduledTasks.intervalMinutes').replace('{minutes}', '')}
                        </SelectItem>
                        <SelectItem value="hours">
                          {t('aiScheduledTasks.intervalHours').replace('{hours}', '')}
                        </SelectItem>
                        <SelectItem value="days">
                          {t('aiScheduledTasks.intervalDays').replace('{days}', '')}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      type="number"
                      min={1}
                      value={formData.interval_value}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          interval_value: parseInt(e.target.value, 10) || 1,
                        })
                      }
                      className="flex-1"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>{t('aiScheduledTasks.maxExecutions')}</Label>
                  <Input
                    type="number"
                    min={1}
                    placeholder={t('aiScheduledTasks.maxExecutionsPlaceholder')}
                    value={formData.max_executions || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        max_executions: e.target.value ? parseInt(e.target.value, 10) : undefined,
                      })
                    }
                  />
                </div>
              </>
            ) : (
              <div className="space-y-2">
                <Label>{t('aiScheduledTasks.runTime')}</Label>
                <Input
                  type="datetime-local"
                  value={formData.run_time?.replace(' ', 'T') || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      run_time: e.target.value
                        ? `${e.target.value.replace('T', ' ')}:00`
                        : undefined,
                    })
                  }
                />
              </div>
            )}

            <div className="space-y-2">
              <Label>{t('aiScheduledTasks.taskPrompt')}</Label>
              <Textarea
                placeholder={t('aiScheduledTasks.taskPromptPlaceholder')}
                value={formData.task_prompt}
                onChange={(e) => setFormData({ ...formData, task_prompt: e.target.value })}
                rows={4}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>
              {t('aiScheduledTasks.cancel')}
            </Button>
            <Button onClick={handleCreate} disabled={isSaving || !formData.task_prompt}>
              {isSaving ? t('aiScheduledTasks.saving') : t('aiScheduledTasks.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 编辑任务弹窗 */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Edit className="w-5 h-5" />
              {t('aiScheduledTasks.editTask')}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {t('aiScheduledTasks.editTaskAriaDesc')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 md:space-y-4 py-4">
            <div className="space-y-2">
              <Label>{t('aiScheduledTasks.taskPrompt')}</Label>
              <Textarea
                placeholder={t('aiScheduledTasks.taskPromptPlaceholder')}
                value={formData.task_prompt}
                onChange={(e) => setFormData({ ...formData, task_prompt: e.target.value })}
                rows={4}
              />
            </div>
            <div className="space-y-2">
              <Label>{t('aiScheduledTasks.maxExecutions')}</Label>
              <Input
                type="number"
                min={1}
                placeholder={t('aiScheduledTasks.maxExecutionsPlaceholder')}
                value={formData.max_executions || ''}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    max_executions: e.target.value ? parseInt(e.target.value, 10) : undefined,
                  })
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditDialogOpen(false)}>
              {t('aiScheduledTasks.cancel')}
            </Button>
            <Button onClick={handleUpdate} disabled={isSaving || !formData.task_prompt}>
              {isSaving ? t('aiScheduledTasks.saving') : t('aiScheduledTasks.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 任务详情弹窗 */}
      <Dialog open={detailDialogOpen} onOpenChange={setDetailDialogOpen}>
        <DialogContent className="sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Clock className="w-5 h-5" />
              {t('aiScheduledTasks.view')}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {t('aiScheduledTasks.taskDetailAriaDesc')}
            </DialogDescription>
          </DialogHeader>
          {selectedTask && (
            <div className="space-y-3 md:space-y-4">
              <div className="grid grid-cols-2 gap-3 md:gap-4">
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">{t('aiScheduledTasks.status')}</p>
                  {getStatusBadge(selectedTask.status)}
                </div>
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">{t('aiScheduledTasks.taskType')}</p>
                  <Badge variant="outline">
                    {selectedTask.task_type === 'interval'
                      ? t('aiScheduledTasks.taskTypeInterval')
                      : t('aiScheduledTasks.taskTypeOnce')}
                  </Badge>
                </div>
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">{t('aiScheduledTasks.createdAt')}</p>
                  <p className="text-sm">
                    {format(new Date(selectedTask.created_at), 'yyyy-MM-dd HH:mm:ss', {
                      locale: zhCN,
                    })}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">
                    {t('aiScheduledTasks.nextRunTime')}
                  </p>
                  <p className="text-sm">
                    {selectedTask.next_run_time
                      ? format(new Date(selectedTask.next_run_time), 'yyyy-MM-dd HH:mm:ss', {
                          locale: zhCN,
                        })
                      : '-'}
                  </p>
                </div>
                {selectedTask.task_type === 'interval' && (
                  <>
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">
                        {t('aiScheduledTasks.interval')}
                      </p>
                      <p className="text-sm">{formatInterval(selectedTask.interval_seconds)}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">
                        {t('aiScheduledTasks.maxExecutions')}
                      </p>
                      <p className="text-sm">
                        {selectedTask.max_executions > 0
                          ? `${selectedTask.current_executions} / ${selectedTask.max_executions}`
                          : `${selectedTask.current_executions} / ∞`}
                      </p>
                    </div>
                  </>
                )}
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">{t('aiScheduledTasks.persona')}</p>
                  <p className="text-sm">{selectedTask.persona_name}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">{t('aiScheduledTasks.session')}</p>
                  <p className="text-sm font-mono text-xs truncate">{selectedTask.session_id}</p>
                </div>
              </div>

              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">{t('aiScheduledTasks.taskPrompt')}</p>
                <div className="p-3 bg-muted/50 rounded-md text-sm">{selectedTask.task_prompt}</div>
              </div>

              {selectedTask.error_message && (
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">
                    {t('aiScheduledTasks.errorMessage')}
                  </p>
                  <GlassAlert tone="danger">{selectedTask.error_message}</GlassAlert>
                </div>
              )}

              {selectedTask.result && (
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">{t('aiScheduledTasks.result')}</p>
                  <div className="p-3 bg-muted/50 rounded-md text-sm">{selectedTask.result}</div>
                </div>
              )}

              <div className="flex gap-2 pt-4">
                {selectedTask.status === 'pending' && (
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => {
                      handlePause(selectedTask);
                      setDetailDialogOpen(false);
                    }}
                  >
                    <Pause className="w-4 h-4 mr-2" />
                    {t('aiScheduledTasks.pause')}
                  </Button>
                )}
                {selectedTask.status === 'paused' && (
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => {
                      handleResume(selectedTask);
                      setDetailDialogOpen(false);
                    }}
                  >
                    <Play className="w-4 h-4 mr-2" />
                    {t('aiScheduledTasks.resume')}
                  </Button>
                )}
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => {
                    setDetailDialogOpen(false);
                    openEditDialog(selectedTask);
                  }}
                >
                  <Edit className="w-4 h-4 mr-2" />
                  {t('aiScheduledTasks.edit')}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* 软删除确认弹窗 */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ArchiveX className="w-5 h-5" />
              {t('aiScheduledTasks.confirmDelete')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('aiScheduledTasks.confirmDeleteMessage')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('aiScheduledTasks.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-orange-500 text-white hover:bg-orange-600"
            >
              {t('aiScheduledTasks.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 硬删除确认弹窗 */}
      <AlertDialog open={hardDeleteDialogOpen} onOpenChange={setHardDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Trash2 className="w-5 h-5" />
              {t('aiScheduledTasks.confirmHardDelete')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('aiScheduledTasks.confirmHardDeleteMessage')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('aiScheduledTasks.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleHardDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t('aiScheduledTasks.hardDelete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 批量硬删除确认弹窗 */}
      <AlertDialog open={clearAllDialogOpen} onOpenChange={setClearAllDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Trash2 className="w-5 h-5" />
              {t('aiScheduledTasks.confirmClearAll')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('aiScheduledTasks.confirmClearAllMessage')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('aiScheduledTasks.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleClearAll}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t('aiScheduledTasks.clearAll')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
