import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Eraser,
  FolderArchive,
  HardDrive,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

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
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { GlassAlert } from '@/components/ui/glass-alert';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { TruncatedText } from '@/components/ui/truncated-text';
import {
  embeddingConfigApi,
  getApiErrorMessage,
  type EmbeddingCollectionInfo,
  type EmbeddingStorageEntry,
  type EmbeddingStorageReport,
} from '@/lib/api';
import { cn } from '@/lib/utils';

type StorageTab = 'entries' | 'collections';

type ConfirmState =
  | { kind: 'delete_entry'; entry: EmbeddingStorageEntry; force: boolean }
  | { kind: 'delete_collection'; collection: EmbeddingCollectionInfo; force: boolean }
  | { kind: 'clear_collection'; collection: EmbeddingCollectionInfo }
  | null;

interface EmbeddingStorageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value >= 100 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

function formatModifiedAt(iso: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function isNotFoundError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('404') || msg.toLowerCase().includes('not found');
}

export function EmbeddingStorageDialog({ open, onOpenChange, t }: EmbeddingStorageDialogProps) {
  const [activeTab, setActiveTab] = useState<StorageTab>('entries');
  const [report, setReport] = useState<EmbeddingStorageReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState('');
  const [legacyBackend, setLegacyBackend] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState>(null);
  const [markPendingOnClear, setMarkPendingOnClear] = useState(true);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadReport = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const data = await embeddingConfigApi.getStorage();
        if (!mountedRef.current) return;
        setReport(data);
        setLegacyBackend(false);
      } catch (err) {
        if (!mountedRef.current) return;
        if (isNotFoundError(err)) {
          console.warn('Embedding storage API not available on current backend:', err);
          setLegacyBackend(true);
        } else if (!silent) {
          toast.error(getApiErrorMessage(err, t('aiConfig.vectorDb.storage.loadFailed')));
        }
      } finally {
        if (mountedRef.current && !silent) setLoading(false);
      }
    },
    [t],
  );

  useEffect(() => {
    if (open) {
      void loadReport(false);
    } else {
      setConfirmState(null);
    }
  }, [open, loadReport]);

  useEffect(() => {
    if (!open || !report || report.pending_backfill.length === 0) return;
    const timer = window.setInterval(() => {
      void loadReport(true);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [open, report, loadReport]);

  const backfillCandidates = useMemo(() => {
    if (!report) return [];
    return report.collections.filter(
      (col) => col.can_backfill && (col.pending_backfill || col.underpopulated),
    );
  }, [report]);

  const collectionStats = useMemo(() => {
    if (!report) return { count: 0, points: 0, sizeBytes: 0 };
    let points = 0;
    let sizeBytes = 0;
    for (const col of report.collections) {
      points += col.points_count;
      sizeBytes += col.size_bytes ?? 0;
    }
    return { count: report.collections.length, points, sizeBytes };
  }, [report]);

  const hasSafeCleanup = useMemo(() => {
    if (!report) return false;
    return report.entries.some(
      (item) =>
        item.deletable &&
        (item.category === 'embedding_cache' ||
          item.category === 'orphan_lock' ||
          item.category === 'deprecated_collection' ||
          item.category === 'migration_backup'),
    );
  }, [report]);

  const handleCleanupSafe = async () => {
    setBusyKey('cleanup_safe');
    try {
      const res = await embeddingConfigApi.cleanupStorage({
        clean_stale_models: true,
        clean_deprecated_collections: true,
        clean_orphan_locks: true,
        clean_disabled_rerank: false,
        clean_unused_local_qdrant: false,
        clean_unknown_collections: false,
      });
      toast.success(
        t('aiConfig.vectorDb.storage.cleanupDone', {
          paths: res.removed_paths.length,
          cols: res.removed_collections.length,
          size: formatBytes(res.freed_bytes),
        }),
      );
      if (res.errors.length > 0) {
        toast.warning(
          t('aiConfig.vectorDb.storage.cleanupPartial', { error: res.errors.join('; ') }),
        );
      }
      await loadReport(false);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('aiConfig.vectorDb.storage.actionFailed')));
    } finally {
      setBusyKey('');
    }
  };

  const handleBackfill = async (targets: string[]) => {
    const key = targets.length === 1 ? `backfill:${targets[0]}` : 'backfill_all';
    setBusyKey(key);
    try {
      const res = await embeddingConfigApi.triggerBackfill(targets);
      if (res.queued.length > 0) {
        toast.success(
          t('aiConfig.vectorDb.storage.backfillQueued', { cols: res.queued.join(', ') }),
        );
      } else {
        toast.info(t('aiConfig.vectorDb.storage.backfillNone'));
      }
      await loadReport(false);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('aiConfig.vectorDb.storage.actionFailed')));
    } finally {
      setBusyKey('');
    }
  };

  const handleConfirmAction = async () => {
    const current = confirmState;
    if (!current) return;
    setConfirmState(null);
    if (current.kind === 'delete_entry') {
      setBusyKey(`entry:${current.entry.id}`);
      try {
        const res = await embeddingConfigApi.deleteStorageEntry(current.entry.id, current.force);
        toast.success(
          t('aiConfig.vectorDb.storage.deleteDone', {
            name: current.entry.model_name || current.entry.name,
            size: formatBytes(res.freed_bytes),
          }),
        );
        await loadReport(false);
      } catch (err) {
        toast.error(getApiErrorMessage(err, t('aiConfig.vectorDb.storage.actionFailed')));
      } finally {
        setBusyKey('');
      }
      return;
    }

    if (current.kind === 'delete_collection') {
      setBusyKey(`del_col:${current.collection.name}`);
      try {
        await embeddingConfigApi.deleteCollection(current.collection.name, current.force);
        toast.success(
          t('aiConfig.vectorDb.storage.deleteDone', {
            name: current.collection.name,
            size: '0 B',
          }),
        );
        await loadReport(false);
      } catch (err) {
        toast.error(getApiErrorMessage(err, t('aiConfig.vectorDb.storage.actionFailed')));
      } finally {
        setBusyKey('');
      }
      return;
    }

    setBusyKey(`clear_col:${current.collection.name}`);
    try {
      const res = await embeddingConfigApi.clearCollection(
        current.collection.name,
        current.collection.can_backfill && markPendingOnClear,
      );
      const removed = Math.max(0, res.points_before - res.points_after);
      toast.success(
        t('aiConfig.vectorDb.storage.clearDone', {
          name: current.collection.name,
          count: removed,
        }),
      );
      await loadReport(false);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('aiConfig.vectorDb.storage.actionFailed')));
    } finally {
      setBusyKey('');
    }
  };

  const renderCategoryLabel = (category: string) => t(`aiConfig.vectorDb.storage.cat.${category}`);

  const renderCollectionBadge = (col: EmbeddingCollectionInfo) => {
    if (col.category === 'deprecated_collection') {
      return (
        <Badge variant="destructive" className="text-[11px]">
          {t('aiConfig.vectorDb.storage.status.deprecated')}
        </Badge>
      );
    }
    if (col.category === 'unknown_collection') {
      return (
        <Badge variant="secondary" className="text-[11px]">
          {t('aiConfig.vectorDb.storage.status.unknown')}
        </Badge>
      );
    }
    if (col.dimension_mismatch) {
      return (
        <Badge variant="destructive" className="text-[11px]">
          {t('aiConfig.vectorDb.storage.status.dimMismatch')}
        </Badge>
      );
    }
    if (col.model_mismatch) {
      return (
        <Badge
          variant="outline"
          className="text-[11px] border-amber-500/50 text-amber-600 dark:text-amber-400"
        >
          {t('aiConfig.vectorDb.storage.status.modelMismatch')}
        </Badge>
      );
    }
    if (col.pending_backfill) {
      return (
        <Badge
          variant="outline"
          className="text-[11px] border-blue-500/50 text-blue-600 dark:text-blue-400"
        >
          {t('aiConfig.vectorDb.storage.status.backfilling')}
        </Badge>
      );
    }
    if (col.underpopulated) {
      return (
        <Badge
          variant="outline"
          className="text-[11px] border-amber-500/50 text-amber-600 dark:text-amber-400"
        >
          {t('aiConfig.vectorDb.storage.status.underpopulated')}
        </Badge>
      );
    }
    return (
      <Badge
        variant="outline"
        className="text-[11px] border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
      >
        {t('aiConfig.vectorDb.storage.status.healthy')}
      </Badge>
    );
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="w-[95vw] max-w-[95vw] h-[88dvh] max-h-[88dvh] lg:w-[75vw] lg:min-w-[min(94vw,1080px)] lg:max-w-[min(94vw,1800px)] lg:h-[75vh] lg:min-h-[min(86vh,680px)] flex flex-col gap-4 overflow-hidden">
          <DialogHeader className="shrink-0 pr-10">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <DialogTitle className="flex items-center gap-2">
                  <HardDrive className="w-5 h-5 text-primary" />
                  {t('aiConfig.vectorDb.storage.title')}
                </DialogTitle>
                <DialogDescription>{t('aiConfig.vectorDb.storage.description')}</DialogDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void loadReport(false)}
                disabled={loading}
                className="shrink-0 gap-1.5"
              >
                <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
                {t('aiConfig.vectorDb.storage.refresh')}
              </Button>
            </div>
          </DialogHeader>

          {legacyBackend ? (
            <GlassAlert tone="warning" icon={AlertTriangle}>
              {t('aiConfig.vectorDb.storage.legacyBackend')}
            </GlassAlert>
          ) : loading && !report ? (
            <div className="flex items-center justify-center py-12 text-sm text-muted-foreground gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>...</span>
            </div>
          ) : report ? (
            <div className="flex flex-col lg:grid lg:grid-cols-[296px_minmax(0,1fr)] gap-4 flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain lg:overflow-hidden">
              {/* 左侧：状态摘要、视图切换与全局操作 */}
              <aside className="flex flex-col gap-3 shrink-0 min-w-0 lg:h-full lg:min-h-0">
                <div className="rounded-lg border border-border/50 bg-background/40 p-3.5 space-y-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-[11px] text-muted-foreground">
                      {t('aiConfig.vectorDb.storage.activeModel')}
                    </p>
                    <p className="text-xs font-medium break-all leading-snug">
                      {report.active_model || report.active_provider}
                    </p>
                    {report.active_dimension > 0 && (
                      <Badge variant="secondary" className="text-[11px] font-normal">
                        {t('aiConfig.vectorDb.storage.dimTag', { dim: report.active_dimension })}
                      </Badge>
                    )}
                  </div>
                  <div className="h-px bg-border/40" />
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">
                        {t('aiConfig.vectorDb.storage.qdrantMode')}
                      </span>
                      <span className="font-mono font-medium">{report.qdrant_provider}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">
                        {t('aiConfig.vectorDb.storage.reclaimable')}
                      </span>
                      <span className="font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                        {formatBytes(report.total_reclaimable_bytes)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">
                        {t('aiConfig.vectorDb.storage.pendingBackfill')}
                      </span>
                      <span
                        className={cn(
                          'font-semibold tabular-nums',
                          report.pending_backfill.length > 0 && 'text-blue-600 dark:text-blue-400',
                        )}
                      >
                        {report.pending_backfill.length}
                      </span>
                    </div>
                  </div>
                </div>

                <nav className="flex flex-row lg:flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('entries')}
                    className={cn(
                      'flex-1 lg:flex-none flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors border',
                      activeTab === 'entries'
                        ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                        : 'bg-background/35 border-border/50 text-foreground hover:bg-background/60',
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0 truncate">
                      <FolderArchive className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{t('aiConfig.vectorDb.storage.tabEntries')}</span>
                    </span>
                    <span
                      className={cn(
                        'tabular-nums text-[11px] px-1.5 py-0.5 rounded-full',
                        activeTab === 'entries'
                          ? 'bg-primary-foreground/20 text-primary-foreground'
                          : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {report.entries.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('collections')}
                    className={cn(
                      'flex-1 lg:flex-none flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors border',
                      activeTab === 'collections'
                        ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                        : 'bg-background/35 border-border/50 text-foreground hover:bg-background/60',
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0 truncate">
                      <Database className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {t('aiConfig.vectorDb.storage.tabCollections')}
                      </span>
                    </span>
                    <span
                      className={cn(
                        'tabular-nums text-[11px] px-1.5 py-0.5 rounded-full',
                        activeTab === 'collections'
                          ? 'bg-primary-foreground/20 text-primary-foreground'
                          : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {report.collections.length}
                    </span>
                  </button>
                </nav>

                <div className="hidden lg:block rounded-lg border border-border/50 bg-background/40 p-3.5 space-y-2 text-xs">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    {t('aiConfig.vectorDb.storage.overviewTitle')}
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      {t('aiConfig.vectorDb.storage.tabCollections')}
                    </span>
                    <span className="font-medium tabular-nums">{collectionStats.count}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      {t('aiConfig.vectorDb.storage.totalPoints')}
                    </span>
                    <span className="font-medium tabular-nums">
                      {collectionStats.points.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      {t('aiConfig.vectorDb.storage.totalCollectionSize')}
                    </span>
                    <span className="font-medium tabular-nums">
                      {collectionStats.sizeBytes > 0 ? formatBytes(collectionStats.sizeBytes) : '—'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-row lg:flex-col gap-2 lg:mt-auto">
                  <Button
                    variant="default"
                    size="sm"
                    disabled={busyKey !== '' || !hasSafeCleanup}
                    onClick={() => void handleCleanupSafe()}
                    className="flex-1 lg:flex-none lg:w-full gap-1.5 justify-center"
                  >
                    {busyKey === 'cleanup_safe' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    {t('aiConfig.vectorDb.storage.cleanupSafe')}
                  </Button>
                  {backfillCandidates.length > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busyKey !== ''}
                      onClick={() => void handleBackfill([])}
                      className="flex-1 lg:flex-none lg:w-full gap-1.5 justify-center"
                    >
                      {busyKey === 'backfill_all' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      {t('aiConfig.vectorDb.storage.backfillAll')}
                    </Button>
                  )}
                </div>
              </aside>

              {/* 右侧：对齐表格列表（移动端不压缩，随外层单列整页滚动） */}
              <div className="shrink-0 lg:shrink min-w-0 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain rounded-lg border border-border/50 bg-background/30">
                {activeTab === 'entries' ? (
                  report.entries.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-14">
                      {t('aiConfig.vectorDb.storage.emptyEntries')}
                    </p>
                  ) : (
                    <div>
                      <div className="hidden md:grid grid-cols-[minmax(0,1fr)_88px_124px_104px] items-center gap-3 px-4 py-2 border-b border-border/50 bg-background/80 backdrop-blur-sm sticky top-0 z-10 text-[11px] font-medium text-muted-foreground">
                        <span>{t('aiConfig.vectorDb.storage.colEntry')}</span>
                        <span className="text-right">{t('aiConfig.vectorDb.storage.colSize')}</span>
                        <span className="text-right">
                          {t('aiConfig.vectorDb.storage.colUpdated')}
                        </span>
                        <span className="text-right">
                          {t('aiConfig.vectorDb.storage.colActions')}
                        </span>
                      </div>
                      <div className="divide-y divide-border/40">
                        {report.entries.map((entry) => {
                          const rowBusy = busyKey === `entry:${entry.id}`;
                          const canForceBackup =
                            !entry.deletable && entry.category === 'migration_backup';
                          return (
                            <div
                              key={entry.id}
                              className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_88px_124px_104px] items-center gap-2 md:gap-3 px-4 py-3 hover:bg-background/40 transition-colors"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-sm font-medium break-all">
                                    {entry.model_name || entry.name}
                                  </span>
                                  <Badge variant="secondary" className="text-[11px]">
                                    {renderCategoryLabel(entry.category)}
                                  </Badge>
                                  {entry.active && (
                                    <Badge
                                      variant="outline"
                                      className="text-[11px] border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                                    >
                                      {t('aiConfig.vectorDb.storage.activeTag')}
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-[11px] font-mono text-muted-foreground break-all">
                                  {entry.path}
                                </p>
                                <p className="text-[11px] text-muted-foreground">{entry.reason}</p>
                              </div>
                              <div className="text-xs tabular-nums md:text-right text-foreground/90">
                                {entry.size_bytes > 0 ? formatBytes(entry.size_bytes) : '—'}
                              </div>
                              <div className="text-[11px] tabular-nums md:text-right text-muted-foreground">
                                {formatModifiedAt(entry.modified_at)}
                              </div>
                              <div className="flex items-center md:justify-end gap-1.5">
                                {entry.deletable ? (
                                  <Button
                                    variant="destructive"
                                    size="sm"
                                    disabled={busyKey !== ''}
                                    onClick={() =>
                                      setConfirmState({ kind: 'delete_entry', entry, force: false })
                                    }
                                    className="h-8 gap-1 px-2.5 text-xs"
                                  >
                                    {rowBusy ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Trash2 className="w-3.5 h-3.5" />
                                    )}
                                    {t('aiConfig.vectorDb.storage.deleteBtn')}
                                  </Button>
                                ) : canForceBackup ? (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={busyKey !== ''}
                                    onClick={() =>
                                      setConfirmState({ kind: 'delete_entry', entry, force: true })
                                    }
                                    className="h-8 gap-1 px-2.5 text-xs text-destructive border-destructive/40"
                                  >
                                    {t('aiConfig.vectorDb.storage.forceDeleteBtn')}
                                  </Button>
                                ) : (
                                  <span className="text-[11px] text-muted-foreground">—</span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )
                ) : report.collections.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-14">
                    {t('aiConfig.vectorDb.storage.emptyCollections')}
                  </p>
                ) : (
                  <div>
                    <div className="hidden md:grid grid-cols-[minmax(144px,1fr)_120px_minmax(228px,1.35fr)_68px_104px_196px] items-center gap-3 px-4 py-2 border-b border-border/50 bg-background/80 backdrop-blur-sm sticky top-0 z-10 text-[11px] font-medium text-muted-foreground">
                      <span>{t('aiConfig.vectorDb.storage.colCollection')}</span>
                      <span>{t('aiConfig.vectorDb.storage.colTypeDim')}</span>
                      <span>{t('aiConfig.vectorDb.storage.colModel')}</span>
                      <span className="text-right">{t('aiConfig.vectorDb.storage.colSize')}</span>
                      <span className="text-right">{t('aiConfig.vectorDb.storage.colPoints')}</span>
                      <span className="text-right">
                        {t('aiConfig.vectorDb.storage.colActions')}
                      </span>
                    </div>
                    <div className="divide-y divide-border/40">
                      {report.collections.map((col) => {
                        const hasDense = Object.keys(col.vectors).length > 0;
                        const vectorEntries = Object.entries(col.vectors);
                        const showBackfill =
                          col.can_backfill && (col.pending_backfill || col.underpopulated);
                        const colSize = col.size_bytes ?? 0;
                        return (
                          <div
                            key={col.name}
                            className="grid grid-cols-1 md:grid-cols-[minmax(144px,1fr)_120px_minmax(228px,1.35fr)_68px_104px_196px] items-center gap-2 md:gap-3 px-4 py-2.5 hover:bg-background/40 transition-colors"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-sm font-mono font-medium truncate">
                                  {col.name}
                                </span>
                                {renderCollectionBadge(col)}
                              </div>
                              <TruncatedText
                                text={col.reason}
                                className="text-[11px] text-muted-foreground"
                              />
                            </div>
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1">
                                {hasDense && (
                                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                                    {t('aiConfig.vectorDb.storage.denseTag')}
                                  </Badge>
                                )}
                                {col.sparse_enabled && (
                                  <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                    {t('aiConfig.vectorDb.storage.sparseTag')}
                                  </Badge>
                                )}
                              </div>
                              {vectorEntries.length > 0 ? (
                                <div className="space-y-0.5 text-[11px] font-mono text-muted-foreground leading-tight">
                                  {vectorEntries.map(([vecName, dim]) => (
                                    <TruncatedText key={vecName} text={`${vecName}:${dim}`} />
                                  ))}
                                </div>
                              ) : (
                                <p className="text-[11px] font-mono text-muted-foreground">—</p>
                              )}
                            </div>
                            {col.recorded_fingerprint || col.recorded_model ? (
                              <Tooltip openOnClick={false}>
                                <TooltipTrigger asChild>
                                  <div className="text-[11px] font-mono text-muted-foreground break-words leading-snug">
                                    {col.recorded_model ||
                                      t('aiConfig.vectorDb.storage.unrecordedModel')}
                                  </div>
                                </TooltipTrigger>
                                <TooltipContent className="max-w-xs break-all">
                                  {col.recorded_fingerprint || col.recorded_model}
                                </TooltipContent>
                              </Tooltip>
                            ) : (
                              <div className="text-[11px] font-mono text-muted-foreground break-words leading-snug">
                                {t('aiConfig.vectorDb.storage.unrecordedModel')}
                              </div>
                            )}
                            <div className="text-xs tabular-nums md:text-right text-foreground/90">
                              {colSize > 0 ? formatBytes(colSize) : '—'}
                            </div>
                            <div className="text-xs tabular-nums md:text-right">
                              <span className="font-medium">
                                {col.points_count.toLocaleString()}
                              </span>
                              {col.sql_row_count != null && (
                                <span className="text-muted-foreground">
                                  {' '}
                                  / {col.sql_row_count.toLocaleString()}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center md:justify-end gap-1.5 whitespace-nowrap">
                              {showBackfill && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={busyKey !== ''}
                                  onClick={() => void handleBackfill([col.name])}
                                  className="h-7 gap-1 px-2 text-xs"
                                >
                                  {busyKey === `backfill:${col.name}` ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Sparkles className="w-3 h-3" />
                                  )}
                                  {t('aiConfig.vectorDb.storage.backfillBtn')}
                                </Button>
                              )}
                              {col.clearable && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={busyKey !== '' || col.points_count === 0}
                                  onClick={() => {
                                    setMarkPendingOnClear(col.can_backfill);
                                    setConfirmState({ kind: 'clear_collection', collection: col });
                                  }}
                                  className="h-7 gap-1 px-2 text-xs"
                                >
                                  <Eraser className="w-3 h-3" />
                                  {t('aiConfig.vectorDb.storage.clearBtn')}
                                </Button>
                              )}
                              <Button
                                variant={col.deletable ? 'destructive' : 'outline'}
                                size="sm"
                                disabled={busyKey !== ''}
                                onClick={() =>
                                  setConfirmState({
                                    kind: 'delete_collection',
                                    collection: col,
                                    force: !col.deletable,
                                  })
                                }
                                className={cn(
                                  'h-7 gap-1 px-2 text-xs',
                                  !col.deletable && 'text-destructive border-destructive/40',
                                )}
                              >
                                <Trash2 className="w-3 h-3" />
                                {col.deletable
                                  ? t('aiConfig.vectorDb.storage.deleteBtn')
                                  : t('aiConfig.vectorDb.storage.forceDeleteBtn')}
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={confirmState !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setConfirmState(null);
        }}
      >
        <AlertDialogContent className="max-w-[460px] glass-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
              {confirmState?.kind === 'delete_entry'
                ? t('aiConfig.vectorDb.storage.confirmDeleteEntryTitle')
                : confirmState?.kind === 'delete_collection'
                  ? t('aiConfig.vectorDb.storage.confirmDeleteColTitle')
                  : t('aiConfig.vectorDb.storage.confirmClearColTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                {confirmState?.kind === 'delete_entry' && (
                  <p>
                    {t('aiConfig.vectorDb.storage.confirmDeleteEntryDesc', {
                      name: confirmState.entry.model_name || confirmState.entry.name,
                      path: confirmState.entry.path,
                    })}
                  </p>
                )}
                {confirmState?.kind === 'delete_collection' && (
                  <p>
                    {confirmState.force
                      ? t('aiConfig.vectorDb.storage.confirmForceDeleteColDesc', {
                          name: confirmState.collection.name,
                        })
                      : t('aiConfig.vectorDb.storage.confirmDeleteColDesc', {
                          name: confirmState.collection.name,
                        })}
                  </p>
                )}
                {confirmState?.kind === 'clear_collection' && (
                  <>
                    <p>
                      {t('aiConfig.vectorDb.storage.confirmClearColDesc', {
                        name: confirmState.collection.name,
                        count: confirmState.collection.points_count,
                      })}
                    </p>
                    {confirmState.collection.can_backfill && (
                      <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer select-none">
                        <Checkbox
                          checked={markPendingOnClear}
                          onCheckedChange={(checked) => setMarkPendingOnClear(checked === true)}
                        />
                        <span>{t('aiConfig.vectorDb.storage.markPendingBackfill')}</span>
                      </label>
                    )}
                  </>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleConfirmAction()}>
              {t('aiConfig.vectorDb.storage.confirmAction')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
