/**
 * AI 产出物面板 —— 合并页的「产出物」页签（原 /ai-artifacts）
 *
 * 后端：artifacts_api.py（`/api/ai/artifacts*`）
 * 页面壳（标题 / 页签 / 常驻筛选行）由 AIOutputsPage 负责，本文件只出内容：
 * - ArtifactsFilters：受控筛选行，挂到合并页 PinnedPage 的 toolbar
 * - ArtifactsPanel：列表卡片 + 详情 Dialog
 *
 * 筛选状态提升到合并页（筛选行在常驻区），列表加载仍留在本组件内；
 * 回车 / 刷新由合并页递增 refreshKey 触发，不跨组件传函数引用。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Code2, Copy, Download, Eye, FileText, RefreshCw, Trash2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import { toast } from 'sonner';

import { useLanguage } from '@/contexts/LanguageContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { InputWithDropdown } from '@/components/ui/input-with-dropdown';
import { PluginIcon } from '@/components/ui/plugin-icon';
import { Label } from '@/components/ui/label';
import { TruncatedText } from '@/components/ui/truncated-text';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { tabToolbarControlClass } from '@/components/ui/TabButtonGroup';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  aiArtifactsApi,
  getApiErrorMessage,
  type AIArtifactDetail,
  type AIArtifactItem,
} from '@/lib/api';
import { readmeSanitizeSchema } from '@/lib/githubAlerts';
import { cn, copyTextToClipboard, formatBytes } from '@/lib/utils';
import { sourceTriggerDisplay } from '@/pages/AIKanban/triggerMeta';
import {
  detailAsideClass,
  detailBodyClass,
  detailDialogClass,
  detailHeaderClass,
  detailMainClass,
} from './detailLayout';
import { MetaRow } from './shared';

const PAGE_SIZE = 50;

export interface ArtifactsPanelProps {
  rootTaskId: string;
  onRootTaskIdChange: (value: string) => void;
  /** true = 全局浏览；false = 按 root_task_id 过滤 */
  useAll: boolean;
  onUseAllChange: (value: boolean) => void;
  fromProfile: string;
  onFromProfileChange: (value: string) => void;
  /** 已出现过的产出代理，供 From 下拉补全 */
  fromProfiles: string[];
  /** from_profile → ICON 插件名；查不到节点的历史产出物留空，PluginIcon 走兜底图标 */
  profileIconPlugins: Record<string, string>;
  includeExpired: boolean;
  onIncludeExpiredChange: (value: boolean) => void;
  offset: number;
  onOffsetChange: (value: number) => void;
  /** 合并页每次点刷新 / 回车搜索 +1，面板内 effect 盯着它重新 load */
  refreshKey: number;
  onRefresh: () => void;
}

/** 常驻筛选行。控件高度对齐 TabButtonGroup 内钮（h-10），与页签行同一视觉节奏。 */
export function ArtifactsFilters(props: ArtifactsPanelProps) {
  const { t } = useLanguage();
  const {
    rootTaskId,
    onRootTaskIdChange,
    useAll,
    onUseAllChange,
    fromProfile,
    onFromProfileChange,
    fromProfiles,
    profileIconPlugins,
    includeExpired,
    onIncludeExpiredChange,
    onRefresh,
  } = props;

  return (
    // 一行放完：root 输入框 + From 下拉 + 「全部」切换 + 含已过期开关。
    // 窄屏整行铺满：两个输入控件 flex-1 吃掉剩余宽度；≥768 固定宽度、行右对齐。
    <div className="flex w-full min-w-0 flex-wrap items-center justify-start gap-2 md:w-auto md:min-w-auto md:justify-end">
      <Input
        className={cn(
          tabToolbarControlClass,
          // 内容等宽便于核对 ID；框内灰字是中文，placeholder 单独回正常字体
          'min-w-0 flex-1 font-mono placeholder:font-sans md:w-[280px] md:flex-initial',
        )}
        placeholder={t('aiArtifacts.toolbar.filterRoot')}
        value={rootTaskId}
        onChange={(e) => onRootTaskIdChange(e.target.value)}
        onKeyDown={(e) => {
          // rootTaskId 不进自动加载的依赖（否则每敲一个字都打一次接口），
          // 回车显式触发一次刷新。
          if (e.key === 'Enter') onRefresh();
        }}
        disabled={useAll}
      />
      <InputWithDropdown
        value={fromProfile}
        onChange={onFromProfileChange}
        options={fromProfiles}
        placeholder={t('aiArtifacts.toolbar.filterFromAll')}
        inputPlaceholder={t('aiArtifacts.toolbar.filterFrom')}
        renderOption={(raw) => (
          <span className="flex min-w-0 items-center gap-2">
            <PluginIcon pluginName={profileIconPlugins[raw] ?? ''} className="h-4 w-4" />
            <span className="truncate" title={raw}>
              {raw}
            </span>
          </span>
        )}
        className={cn(
          tabToolbarControlClass,
          'min-w-0 flex-1 font-mono md:w-[200px] md:flex-initial',
        )}
        popoverWidth="w-[var(--radix-popover-trigger-width)] min-w-[220px] max-w-[calc(100vw-1.5rem)]"
      />
      <Button
        variant={useAll ? 'default' : 'outline'}
        className={cn(tabToolbarControlClass, 'shrink-0')}
        onClick={() => onUseAllChange(!useAll)}
      >
        {t('aiArtifacts.toolbar.filterRootAll')}
      </Button>
      <div className="flex shrink-0 items-center gap-2 pl-1">
        <Switch checked={includeExpired} onCheckedChange={onIncludeExpiredChange} />
        <Label className="whitespace-nowrap cursor-pointer">
          {t('aiArtifacts.toolbar.includeExpired')}
        </Label>
      </div>
    </div>
  );
}

export function ArtifactsPanel(props: ArtifactsPanelProps) {
  const { t } = useLanguage();
  const { useAll, rootTaskId, fromProfile, includeExpired, offset, onOffsetChange, refreshKey } =
    props;
  const [items, setItems] = useState<AIArtifactItem[]>([]);
  const [total, setTotal] = useState(0);
  // 旧后端不回 total。用本页长度当 total 会忽略 offset，反复拿到同一批。
  const [paging, setPaging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  /** 文本 payload 默认按 Markdown 渲染，可切回原文（pre） */
  const [showRawPayload, setShowRawPayload] = useState(false);
  const [detail, setDetail] = useState<{
    item: AIArtifactDetail;
    payloadPreview: string | null;
    payloadKind: 'text' | 'image' | string;
  } | null>(null);
  const [imageObjectUrl, setImageObjectUrl] = useState<string | null>(null);
  const imageObjectUrlRef = useRef<string | null>(null);
  const [payloadCopied, setPayloadCopied] = useState(false);
  const payloadCopyTimerRef = useRef<number | null>(null);

  const revokeImageUrl = () => {
    if (imageObjectUrlRef.current) {
      URL.revokeObjectURL(imageObjectUrlRef.current);
      imageObjectUrlRef.current = null;
    }
    setImageObjectUrl(null);
  };

  const load = useCallback(async () => {
    if (!useAll && !rootTaskId.trim()) {
      toast.error(t('aiArtifacts.messages.filterNeeded'));
      return;
    }
    setLoading(true);
    try {
      // 全局浏览必须显式传 scope=all，后端据此走「按 created_at 倒序分页」分支
      const res = useAll
        ? await aiArtifactsApi.listByRoot('', {
            includeExpired,
            limit: PAGE_SIZE,
            offset,
            scope: 'all',
            fromProfile: fromProfile.trim() || undefined,
          })
        : await aiArtifactsApi.listByRoot(rootTaskId.trim(), {
            includeExpired,
            limit: PAGE_SIZE,
            offset,
            fromProfile: fromProfile.trim() || undefined,
          });
      const pageItems = res.items ?? [];
      setItems(pageItems);
      if (typeof res.total === 'number') {
        setTotal(res.total);
        setPaging(true);
      } else {
        setTotal(pageItems.length);
        setPaging(false);
      }
    } catch (e) {
      setItems([]);
      setTotal(0);
      setPaging(false);
      // 全量浏览失败 → 降级为空列表并提示（旧版后端缺 scope=all）
      if (useAll) {
        console.warn('[AIArtifacts] global list unavailable, backend may need upgrade:', e);
      } else {
        toast.error(getApiErrorMessage(e, t('aiArtifacts.messages.loadFail')));
      }
    } finally {
      setLoading(false);
    }
  }, [useAll, rootTaskId, fromProfile, includeExpired, offset, t]);

  // load 跟着 rootTaskId 变。自动加载只看筛选、翻页和 refreshKey，
  // 所以用 ref 取最新实现，不把 load 放进 effect 依赖。
  const loadRef = useRef(load);
  loadRef.current = load;
  const rootTaskIdRef = useRef(rootTaskId);
  rootTaskIdRef.current = rootTaskId;

  useEffect(() => {
    // 「按 root_task_id 过滤」且输入框还空着时不自动拉：此时拉也只会弹「请提供 root_task_id」。
    // 合并页切页签会卸载本面板，切回来时若正停在「输入框为空」状态，
    // 原先靠 justToggled 判跳转过的写法会误弹 toast，改成直接判「现在能不能拉」。
    if (!useAll && !rootTaskIdRef.current.trim()) {
      setItems([]);
      setTotal(0);
      setPaging(false);
      return;
    }
    void loadRef.current();
  }, [useAll, fromProfile, includeExpired, offset, refreshKey]);

  const openDetail = async (id: string) => {
    setOpenId(id);
    revokeImageUrl();
    setDetail(null);
    try {
      const data = await aiArtifactsApi.getDetail(id);
      const kind = data.payload_kind || (data.mime?.startsWith('image/') ? 'image' : 'text');
      setDetail({
        item: data,
        payloadPreview: data.payload_preview ?? null,
        payloadKind: kind,
      });
      // 图片：鉴权拉 raw blob，勿把二进制当 UTF-8 塞进 <pre>
      if (kind === 'image' && data.has_payload_path) {
        try {
          const blob = await aiArtifactsApi.downloadRaw(id);
          const url = URL.createObjectURL(blob);
          imageObjectUrlRef.current = url;
          setImageObjectUrl(url);
        } catch (imgErr) {
          console.warn('[AIArtifacts] image preview failed', imgErr);
        }
      }
    } catch (e) {
      toast.error(getApiErrorMessage(e, t('aiArtifacts.messages.loadFail')));
      setDetail(null);
    }
  };

  // 切换 / 关闭 dialog 时重置视图、copied 反馈与图片 blob URL
  useEffect(() => {
    setShowRawPayload(false);
    if (!openId) {
      revokeImageUrl();
      if (payloadCopyTimerRef.current) {
        window.clearTimeout(payloadCopyTimerRef.current);
        payloadCopyTimerRef.current = null;
        setPayloadCopied(false);
      }
    }
    return () => {
      if (payloadCopyTimerRef.current) {
        window.clearTimeout(payloadCopyTimerRef.current);
      }
    };
  }, [openId]);

  const handleCopyPayload = async () => {
    const text = detail?.payloadPreview;
    if (!text) return;
    try {
      await copyTextToClipboard(text);
      setPayloadCopied(true);
      if (payloadCopyTimerRef.current) {
        window.clearTimeout(payloadCopyTimerRef.current);
      }
      payloadCopyTimerRef.current = window.setTimeout(() => setPayloadCopied(false), 1500);
    } catch {
      toast.error(t('aiArtifacts.detail.copyFailed'));
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm(t('aiArtifacts.confirmDelete', { id }))) return;
    try {
      await aiArtifactsApi.delete(id);
      toast.success(t('aiArtifacts.messages.deleted'));
      if (openId === id) setOpenId(null);
      // 本页删空后回到上一页，由 offset 变化触发加载，避免和这里再打一次。
      if (items.length <= 1 && offset > 0) {
        onOffsetChange(Math.max(0, offset - PAGE_SIZE));
      } else {
        void loadRef.current();
      }
    } catch (e) {
      toast.error(getApiErrorMessage(e, t('aiArtifacts.messages.deletedFail')));
    }
  };

  const extend = async (id: string, days: number) => {
    try {
      await aiArtifactsApi.extendTtl(id, days);
      toast.success(t('aiArtifacts.messages.extended'));
      void loadRef.current();
    } catch (e) {
      toast.error(getApiErrorMessage(e, t('aiArtifacts.messages.extendedFail')));
    }
  };

  const detailTrigger = detail ? sourceTriggerDisplay(detail.item) : null;

  const pageFrom = total === 0 ? 0 : offset + 1;
  const pageTo = Math.min(offset + items.length, total);
  const canPrev = offset > 0;
  const canNext = paging && offset + PAGE_SIZE < total;

  return (
    <>
      <Card className="glass-card">
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div className="min-w-0 space-y-1.5">
            <CardTitle>{t('aiArtifacts.title')}</CardTitle>
            <CardDescription>
              {useAll
                ? t('aiArtifacts.modeAll')
                : t('aiArtifacts.modeRoot', { root: rootTaskId || '—' })}
            </CardDescription>
          </div>
          <Button variant="outline" className="shrink-0" onClick={() => void loadRef.current()}>
            <RefreshCw className="w-4 h-4" />
            {t('aiArtifacts.toolbar.refresh')}
          </Button>
        </CardHeader>
        <CardContent className="space-y-3 md:space-y-4">
          {loading ? (
            <Skeleton className="h-32 w-full rounded-md" />
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              {t('aiArtifacts.table.noData')}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('aiArtifacts.table.kind')}</TableHead>
                  <TableHead>{t('aiArtifacts.table.summary')}</TableHead>
                  <TableHead>{t('aiArtifacts.table.profile')}</TableHead>
                  <TableHead>{t('aiArtifacts.table.size')}</TableHead>
                  <TableHead>{t('aiArtifacts.table.expiresAt')}</TableHead>
                  <TableHead className="text-right">{t('aiArtifacts.table.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((a) => (
                  <TableRow key={a.id} className="cursor-pointer" onClick={() => openDetail(a.id)}>
                    <TableCell>
                      <Badge>{a.artifact_kind}</Badge>
                    </TableCell>
                    <TableCell className="max-w-[300px]">
                      <TruncatedText text={a.summary} />
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      <TruncatedText text={a.from_profile} className="max-w-[20ch]" />
                    </TableCell>
                    <TableCell>{formatBytes(a.size_bytes)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {a.expires_at ?? '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDetail(a.id);
                          }}
                        >
                          <Eye className="w-4 h-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          onClick={async (e) => {
                            e.stopPropagation();
                            const blob = await aiArtifactsApi.downloadRaw(a.id);
                            const url = URL.createObjectURL(blob);
                            window.open(url, '_blank');
                          }}
                        >
                          <Download className="w-4 h-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          onClick={(e) => {
                            e.stopPropagation();
                            extend(a.id, 30);
                          }}
                        >
                          +30
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-destructive"
                          onClick={(e) => {
                            e.stopPropagation();
                            remove(a.id);
                          }}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {t('aiArtifacts.pagination.label', { from: pageFrom, to: pageTo, total })}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="h-9"
                disabled={!canPrev || loading}
                onClick={() => onOffsetChange(Math.max(0, offset - PAGE_SIZE))}
              >
                {t('aiArtifacts.pagination.prev')}
              </Button>
              <Button
                variant="outline"
                className="h-9"
                disabled={!canNext || loading}
                onClick={() => onOffsetChange(offset + PAGE_SIZE)}
              >
                {t('aiArtifacts.pagination.next')}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={!!openId}
        onOpenChange={(o) => {
          if (!o) {
            setOpenId(null);
            revokeImageUrl();
          }
        }}
      >
        {/* 双列骨架对齐记忆详情（AIMemoryPage）：左栏摘要 / 元数据，右栏 payload。
            宽度放开到 76rem，给 Markdown 表格 / 代码块留出可读列宽。 */}
        <DialogContent className={detailDialogClass}>
          <DialogHeader className={detailHeaderClass}>
            <DialogTitle className="font-mono text-base break-all">{openId ?? '—'}</DialogTitle>
            <DialogDescription className="text-xs">
              {detail
                ? `${detail.item.artifact_kind} · ${detail.item.from_profile}`
                : t('common.loading')}
            </DialogDescription>
          </DialogHeader>

          <div className={detailBodyClass}>
            <aside className={detailAsideClass}>
              {detail ? (
                <div className="space-y-4">
                  <section className="min-w-0">
                    <h4 className="text-xs font-medium text-muted-foreground">
                      {t('aiArtifacts.detail.summaryTitle')}
                    </h4>
                    <p className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-border/50 bg-muted/30 p-2.5 text-sm leading-relaxed">
                      {detail.item.summary || '…'}
                    </p>
                  </section>

                  <section className="min-w-0">
                    <h4 className="text-xs font-medium text-muted-foreground">
                      {t('aiArtifacts.detail.metadataTitle')}
                    </h4>
                    <dl className="mt-2 space-y-1.5 text-xs">
                      <MetaRow label="root_task_id" value={detail.item.root_task_id} mono />
                      <MetaRow label="task_id" value={detail.item.task_id} mono />
                      <MetaRow
                        label="parent_task_id"
                        value={detail.item.parent_task_id ?? '—'}
                        mono
                      />
                      <MetaRow label="created_at" value={detail.item.created_at ?? '—'} mono />
                      <MetaRow label="expires_at" value={detail.item.expires_at ?? '—'} mono />
                      <MetaRow label="size_bytes" value={formatBytes(detail.item.size_bytes)} />
                      <MetaRow label="mime" value={detail.item.mime || '—'} mono />
                      <MetaRow
                        label={t('aiKanban.fields.trigger')}
                        value={
                          detailTrigger
                            ? t(detailTrigger.labelKey)
                            : t('aiKanban.triggerSources.unknown')
                        }
                      />
                      {detail.item.trigger_actor && (
                        <MetaRow
                          label={t('aiKanban.fields.triggerActor')}
                          value={detail.item.trigger_actor}
                        />
                      )}
                      {detail.item.trigger_ref && (
                        <MetaRow
                          label={t('aiKanban.fields.triggerRef')}
                          value={detail.item.trigger_ref}
                          mono
                        />
                      )}
                      {detail.item.recurring_trigger && (
                        <MetaRow
                          label="recurring_trigger"
                          value={detail.item.recurring_trigger}
                          mono
                        />
                      )}
                      <MetaRow label="has_inline" value={detail.item.has_inline ? '✓' : '—'} />
                      <MetaRow
                        label="has_payload_path"
                        value={detail.item.has_payload_path ? '✓' : '—'}
                      />
                      <MetaRow label="payload_path" value={detail.item.payload_path ?? '—'} mono />
                    </dl>
                  </section>
                </div>
              ) : (
                <div className="space-y-3">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-20 w-full rounded-md" />
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-32 w-full rounded-md" />
                </div>
              )}
            </aside>

            <section className={detailMainClass}>
              <div className="flex min-w-0 items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-primary" />
                  <h4 className="truncate text-sm font-medium">
                    {detail?.payloadKind === 'image'
                      ? t('aiArtifacts.detail.imageTitle')
                      : t('aiArtifacts.detail.payloadTitle')}
                  </h4>
                </div>
                {detail && (
                  <div className="flex shrink-0 items-center gap-1">
                    {detail.payloadKind !== 'image' && detail.payloadPreview && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 gap-1 px-2 text-xs text-muted-foreground"
                        onClick={() => setShowRawPayload((value) => !value)}
                      >
                        {showRawPayload ? (
                          <FileText className="w-3.5 h-3.5" />
                        ) : (
                          <Code2 className="w-3.5 h-3.5" />
                        )}
                        {showRawPayload
                          ? t('aiArtifacts.detail.viewRendered')
                          : t('aiArtifacts.detail.viewRaw')}
                      </Button>
                    )}
                    {detail.payloadKind === 'image' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs"
                        onClick={async () => {
                          try {
                            const blob = await aiArtifactsApi.downloadRaw(detail.item.id);
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `${detail.item.id}.png`;
                            a.click();
                            URL.revokeObjectURL(url);
                          } catch (e) {
                            toast.error(getApiErrorMessage(e, t('aiArtifacts.messages.loadFail')));
                          }
                        }}
                      >
                        <Download className="w-3.5 h-3.5" />
                        {t('aiArtifacts.actions.download')}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs"
                        onClick={handleCopyPayload}
                        disabled={!detail.payloadPreview}
                      >
                        {payloadCopied ? (
                          <Check className="w-3.5 h-3.5 text-green-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {payloadCopied ? t('aiArtifacts.detail.copied') : t('common.copy')}
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {detail ? (
                <div className="min-w-0 rounded-xl border border-border bg-background shadow-sm">
                  <div className="p-3">
                    {detail.payloadKind === 'image' ? (
                      <div className="flex items-center justify-center rounded-md bg-muted/40 p-3">
                        {imageObjectUrl ? (
                          <img
                            src={imageObjectUrl}
                            alt={detail.item.summary || detail.item.id}
                            className="max-w-full max-h-[60vh] object-contain rounded-md shadow-sm"
                          />
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            {t('aiArtifacts.detail.imageLoading')}
                          </p>
                        )}
                      </div>
                    ) : detail.payloadPreview ? (
                      showRawPayload ? (
                        <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed">
                          {detail.payloadPreview}
                        </pre>
                      ) : (
                        <div className="prose prose-sm dark:prose-invert max-w-none break-words overflow-x-auto prose-headings:text-foreground prose-p:text-foreground/90 prose-strong:text-foreground prose-a:text-primary prose-code:rounded prose-code:bg-muted prose-code:px-1 prose-code:py-0.5 prose-code:text-foreground prose-pre:bg-muted prose-pre:p-3 prose-pre:rounded-lg prose-table:text-xs">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm, remarkBreaks]}
                            rehypePlugins={[rehypeRaw, [rehypeSanitize, readmeSanitizeSchema]]}
                          >
                            {detail.payloadPreview}
                          </ReactMarkdown>
                        </div>
                      )
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {t('aiArtifacts.detail.payloadEmpty')}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <Skeleton className="h-64 w-full rounded-md" />
              )}
            </section>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
