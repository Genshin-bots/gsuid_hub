/**
 * AI 产出物面板 —— 合并页的「产出物」页签（原 /ai-artifacts）
 *
 * 后端：artifacts_api.py（`/api/ai/artifacts*`）
 * 页面壳（标题 / 页签 / 常驻筛选行）由 AIOutputsPage 负责，本文件只出内容：
 * - ArtifactsFilters：受控筛选行，挂到合并页 PinnedPage 的 toolbar
 * - ArtifactsPanel：列表卡片 + 详情 Dialog
 *
 * 筛选状态提升到合并页（筛选行在常驻区），列表加载仍留在本组件内；
 * 回车 / 查询 / 刷新由合并页递增 refreshKey 触发，不跨组件传函数引用。
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Check, Code2, Copy, Download, Eye, FileText, RefreshCw, Trash2, X } from 'lucide-react';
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
import { Label } from '@/components/ui/label';
import { PluginIcon } from '@/components/ui/plugin-icon';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { TruncatedText } from '@/components/ui/truncated-text';
import {
  aiArtifactsApi,
  getApiErrorMessage,
  type AIArtifactDetail,
  type AIArtifactItem,
  type AIOutputsIndexStatus,
} from '@/lib/api';
import { readmeSanitizeSchema } from '@/lib/githubAlerts';
import { cn, copyTextToClipboard, formatBytes } from '@/lib/utils';
import { sourceTriggerDisplay } from '@/pages/AIKanban/triggerMeta';
import {
  ARTIFACT_KIND_ALL,
  formatCompactTimestamp,
  getArtifactDownloadFilename,
} from './constants';
import { DateRangePicker } from './DateRangePicker';
import {
  detailAsideClass,
  detailBodyClass,
  detailDialogClass,
  detailHeaderClass,
  detailMainClass,
} from './detailLayout';
import {
  IndexProgressBadge,
  MatchSnippetsBox,
  MetaRow,
  OutputsPagination,
  SearchDegradedBadge,
} from './shared';
import { useOutputsIndexPolling } from './useOutputsIndexPolling';

const PAGE_SIZE = 50;

export interface ArtifactsPanelProps {
  /** 来自 ?root_task_id= 深链的精确任务树过滤（为空时走全局 scope=all） */
  rootTaskId: string;
  onClearRootTaskId: () => void;
  /** 已提交的检索关键词（回车 / 点「查询」写入） */
  keyword: string;
  keywordDraft: string;
  onKeywordDraftChange: (value: string) => void;
  onSearch: () => void;
  /** true = 同步检索落盘正文全文（FTS5） */
  searchBody: boolean;
  onSearchBodyChange: (value: boolean) => void;
  createdFrom: string;
  createdTo: string;
  onCreatedRangeChange: (range: { from: string; to: string }) => void;
  artifactKind: string;
  onArtifactKindChange: (value: string) => void;
  artifactKinds: string[];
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

/** 常驻筛选行。所有控件高度统一为 tabToolbarControlClass（h-10）。 */
export function ArtifactsFilters(props: ArtifactsPanelProps) {
  const { t } = useLanguage();
  const expiredSwitchId = useId();
  const {
    keywordDraft,
    onKeywordDraftChange,
    onSearch,
    searchBody,
    onSearchBodyChange,
    createdFrom,
    createdTo,
    onCreatedRangeChange,
    artifactKind,
    onArtifactKindChange,
    artifactKinds,
    fromProfile,
    onFromProfileChange,
    fromProfiles,
    profileIconPlugins,
    includeExpired,
    onIncludeExpiredChange,
  } = props;

  return (
    <div className="grid w-full min-w-0 grid-cols-2 items-center gap-2 md:flex md:flex-wrap md:items-center">
      <Input
        className={cn(tabToolbarControlClass, 'col-span-2 min-w-0 md:min-w-[220px] md:flex-1')}
        placeholder={
          searchBody
            ? t('aiArtifacts.toolbar.keywordBodyPlaceholder')
            : t('aiArtifacts.toolbar.keywordPlaceholder')
        }
        value={keywordDraft}
        onChange={(e) => onKeywordDraftChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onSearch();
        }}
      />
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant={searchBody ? 'default' : 'outline'}
            className={cn(
              tabToolbarControlClass,
              'order-4 w-full gap-1.5 md:order-none md:w-auto md:shrink-0',
            )}
            onClick={() => onSearchBodyChange(!searchBody)}
          >
            <FileText className="h-4 w-4 shrink-0" />
            <span className="truncate">{t('aiOutputs.searchBody')}</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t('aiOutputs.searchBodyHint')}</TooltipContent>
      </Tooltip>
      <DateRangePicker
        from={createdFrom}
        to={createdTo}
        onChange={onCreatedRangeChange}
        className="order-1 min-w-0 w-full md:order-none md:w-[196px] md:flex-none"
      />
      <Select value={artifactKind} onValueChange={onArtifactKindChange}>
        <SelectTrigger
          className={cn(
            tabToolbarControlClass,
            'order-2 min-w-0 w-full md:order-none md:w-[136px] md:flex-none',
          )}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ARTIFACT_KIND_ALL}>
            {t('aiArtifacts.toolbar.filterKindAll')}
          </SelectItem>
          {artifactKinds.map((kind) => (
            <SelectItem key={kind} value={kind}>
              {kind}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <InputWithDropdown
        value={fromProfile}
        onChange={onFromProfileChange}
        options={fromProfiles}
        placeholder={t('aiArtifacts.toolbar.filterFromAll')}
        inputPlaceholder={t('aiArtifacts.toolbar.filterFrom')}
        renderOption={(raw) => (
          <span className="flex min-w-0 items-center gap-2">
            <PluginIcon pluginName={profileIconPlugins[raw] ?? ''} className="h-4 w-4" />
            <TruncatedText text={raw} />
          </span>
        )}
        className={cn(
          tabToolbarControlClass,
          'order-3 min-w-0 w-full font-mono md:order-none md:w-[190px] md:flex-none',
        )}
        popoverWidth="w-[var(--radix-popover-trigger-width)] min-w-[220px] max-w-[calc(100vw-1.5rem)]"
      />
      <Button
        type="button"
        className={cn(tabToolbarControlClass, 'order-5 w-full md:order-none md:w-auto md:shrink-0')}
        onClick={onSearch}
      >
        {t('aiArtifacts.toolbar.search')}
      </Button>
      <div className="order-6 flex h-10 items-center justify-center gap-2 md:order-none md:h-auto md:shrink-0 md:justify-start md:pl-1">
        <Switch
          id={expiredSwitchId}
          checked={includeExpired}
          onCheckedChange={onIncludeExpiredChange}
        />
        <Label htmlFor={expiredSwitchId} className="whitespace-nowrap cursor-pointer">
          {t('aiArtifacts.toolbar.includeExpired')}
        </Label>
      </div>
    </div>
  );
}

export function ArtifactsPanel(props: ArtifactsPanelProps) {
  const { t } = useLanguage();
  const {
    rootTaskId,
    onClearRootTaskId,
    keyword,
    searchBody,
    createdFrom,
    createdTo,
    artifactKind,
    fromProfile,
    includeExpired,
    offset,
    onOffsetChange,
    refreshKey,
  } = props;
  const [items, setItems] = useState<AIArtifactItem[]>([]);
  const [total, setTotal] = useState(0);
  const [indexStatus, setIndexStatus] = useState<AIOutputsIndexStatus | null>(null);
  const [searchEngine, setSearchEngine] = useState<string | null>(null);
  // 旧后端不回 total。用本页长度当 total 会忽略 offset，反复拿到同一批。
  const [paging, setPaging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  /** 文本 payload 默认按 Markdown 渲染，可切回原文（pre） */
  const [showRawPayload, setShowRawPayload] = useState(false);
  const [detail, setDetail] = useState<{
    item: AIArtifactDetail;
    payloadPreview: string | null;
    payloadKind: 'text' | 'image' | 'binary' | string;
  } | null>(null);
  const [imageObjectUrl, setImageObjectUrl] = useState<string | null>(null);
  const imageObjectUrlRef = useRef<string | null>(null);
  const [payloadCopied, setPayloadCopied] = useState(false);
  const payloadCopyTimerRef = useRef<number | null>(null);
  const loadReqIdRef = useRef(0);
  const detailReqIdRef = useRef(0);

  const revokeImageUrl = useCallback(() => {
    if (imageObjectUrlRef.current) {
      URL.revokeObjectURL(imageObjectUrlRef.current);
      imageObjectUrlRef.current = null;
    }
    setImageObjectUrl(null);
  }, []);

  useEffect(() => () => revokeImageUrl(), [revokeImageUrl]);

  const effectiveSearchBody = Boolean(keyword.trim() && searchBody);

  const load = useCallback(async () => {
    const reqId = ++loadReqIdRef.current;
    setLoading(true);
    try {
      const res = await aiArtifactsApi.listByRoot(rootTaskId, {
        scope: rootTaskId ? undefined : 'all',
        keyword: keyword.trim() || undefined,
        searchBody: effectiveSearchBody || undefined,
        createdFrom: createdFrom || undefined,
        createdTo: createdTo || undefined,
        artifactKind: artifactKind === ARTIFACT_KIND_ALL ? undefined : artifactKind,
        fromProfile: fromProfile.trim() || undefined,
        includeExpired,
        limit: PAGE_SIZE,
        offset,
      });
      if (reqId !== loadReqIdRef.current) return;
      setIndexStatus(res.index_status ?? null);
      setSearchEngine(res.search_engine ?? null);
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
      if (reqId !== loadReqIdRef.current) return;
      setItems([]);
      setTotal(0);
      setPaging(false);
      setSearchEngine(null);
      console.warn('[AIArtifacts] global list unavailable, backend may need upgrade:', e);
      toast.error(getApiErrorMessage(e, t('aiArtifacts.messages.loadFail')));
    } finally {
      if (reqId === loadReqIdRef.current) {
        setLoading(false);
      }
    }
  }, [
    rootTaskId,
    keyword,
    effectiveSearchBody,
    createdFrom,
    createdTo,
    artifactKind,
    fromProfile,
    includeExpired,
    offset,
    t,
  ]);

  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    void loadRef.current();
  }, [
    rootTaskId,
    keyword,
    effectiveSearchBody,
    createdFrom,
    createdTo,
    artifactKind,
    fromProfile,
    includeExpired,
    offset,
    refreshKey,
  ]);

  useOutputsIndexPolling(indexStatus, setIndexStatus, () => void loadRef.current());

  const openDetail = async (id: string) => {
    const reqId = ++detailReqIdRef.current;
    setOpenId(id);
    revokeImageUrl();
    setDetail(null);
    try {
      const data = await aiArtifactsApi.getDetail(id, keyword.trim() || undefined);
      if (reqId !== detailReqIdRef.current) return;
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
          if (reqId !== detailReqIdRef.current) return;
          revokeImageUrl();
          const url = URL.createObjectURL(blob);
          imageObjectUrlRef.current = url;
          setImageObjectUrl(url);
        } catch (imgErr) {
          if (reqId === detailReqIdRef.current) {
            console.warn('[AIArtifacts] image preview failed', imgErr);
          }
        }
      }
    } catch (e) {
      if (reqId !== detailReqIdRef.current) return;
      toast.error(getApiErrorMessage(e, t('aiArtifacts.messages.loadFail')));
      setDetail(null);
    }
  };

  // 切换 / 关闭 dialog 时使飞行中详情请求失效，并清理视图状态与 blob URL
  useEffect(() => {
    setShowRawPayload(false);
    if (!openId) {
      detailReqIdRef.current += 1;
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
  }, [openId, revokeImageUrl]);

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

  const downloadRow = async (id: string, mime?: string | null) => {
    try {
      const blob = await aiArtifactsApi.downloadRaw(id);
      const url = URL.createObjectURL(blob);
      const win = window.open(url, '_blank', 'noopener,noreferrer');
      if (!win) {
        const link = document.createElement('a');
        link.href = url;
        link.download = getArtifactDownloadFilename(id, mime ?? blob.type);
        link.rel = 'noopener noreferrer';
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      toast.error(getApiErrorMessage(e, t('aiArtifacts.messages.loadFail')));
    }
  };

  const detailTrigger = detail ? sourceTriggerDisplay(detail.item) : null;

  const pageFrom = total === 0 ? 0 : offset + 1;
  const pageTo = Math.min(offset + items.length, total);

  return (
    <>
      <Card className="glass-card">
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div className="min-w-0 space-y-1.5">
            <CardTitle>{t('aiArtifacts.title')}</CardTitle>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <CardDescription>
                {t('aiArtifacts.modeAll', { from: pageFrom, to: pageTo, total })}
              </CardDescription>
              {rootTaskId && (
                <Badge
                  variant="secondary"
                  className="inline-flex max-w-full items-center gap-1 font-mono text-xs font-normal"
                  title={rootTaskId}
                >
                  <span className="truncate">root_task_id: {rootTaskId}</span>
                  <button
                    type="button"
                    aria-label={t('aiArtifacts.rootFilterClear')}
                    className="ml-0.5 rounded-sm p-0.5 hover:bg-muted-foreground/20"
                    onClick={onClearRootTaskId}
                  >
                    <X className="h-3 w-3 shrink-0" />
                  </button>
                </Badge>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <SearchDegradedBadge
              show={effectiveSearchBody && searchEngine === 'sql' && !indexStatus?.indexing}
            />
            <IndexProgressBadge
              status={indexStatus}
              kind="artifact"
              onStatusChange={setIndexStatus}
            />
            <Button variant="outline" className="shrink-0" onClick={() => void loadRef.current()}>
              <RefreshCw className="w-4 h-4" />
              {t('aiArtifacts.toolbar.refresh')}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 md:space-y-4">
          {loading ? (
            <Skeleton className="h-32 w-full rounded-md" />
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              {t('aiArtifacts.table.noData')}
            </p>
          ) : (
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('aiArtifacts.table.kind')}</TableHead>
                    <TableHead>{t('aiArtifacts.table.summary')}</TableHead>
                    <TableHead>{t('aiArtifacts.table.profile')}</TableHead>
                    <TableHead>{t('aiArtifacts.table.size')}</TableHead>
                    <TableHead>{t('aiArtifacts.table.createdAt')}</TableHead>
                    <TableHead>{t('aiArtifacts.table.expiresAt')}</TableHead>
                    <TableHead className="text-right">{t('aiArtifacts.table.actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((a) => (
                    <TableRow
                      key={a.id}
                      className="cursor-pointer"
                      onClick={() => openDetail(a.id)}
                    >
                      <TableCell>
                        <Badge>{a.artifact_kind}</Badge>
                      </TableCell>
                      <TableCell className="max-w-[280px]">
                        <TruncatedText text={a.summary || a.id} />
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        <TruncatedText text={a.from_profile || '—'} className="max-w-[18ch]" />
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {formatBytes(a.size_bytes)}
                      </TableCell>
                      <TableCell
                        className="whitespace-nowrap text-xs text-muted-foreground tabular-nums"
                        title={a.created_at ?? undefined}
                      >
                        {formatCompactTimestamp(a.created_at)}
                      </TableCell>
                      <TableCell
                        className="whitespace-nowrap text-xs text-muted-foreground tabular-nums"
                        title={a.expires_at ?? undefined}
                      >
                        {formatCompactTimestamp(a.expires_at)}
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
                            disabled={!a.has_payload_path}
                            onClick={(e) => {
                              e.stopPropagation();
                              void downloadRow(a.id, a.mime);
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
            </div>
          )}

          {!loading && items.length > 0 && (
            <div className="md:hidden space-y-2">
              {items.map((a) => (
                <div key={a.id} className="rounded-lg border border-border/50 p-3 space-y-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge className="whitespace-normal max-w-full">{a.artifact_kind}</Badge>
                        {a.from_profile && (
                          <span className="truncate font-mono text-xs text-muted-foreground">
                            {a.from_profile}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm line-clamp-2 break-words">{a.summary || a.id}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="shrink-0 tabular-nums">{formatBytes(a.size_bytes)}</span>
                    <span aria-hidden>·</span>
                    <span className="truncate tabular-nums">
                      {formatCompactTimestamp(a.created_at)}
                    </span>
                    <div className="ml-auto flex shrink-0 gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-9 w-9"
                        aria-label={t('aiArtifacts.actions.open')}
                        onClick={() => openDetail(a.id)}
                      >
                        <Eye className="w-4 h-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-9 w-9"
                        disabled={!a.has_payload_path}
                        aria-label={t('aiArtifacts.actions.download')}
                        onClick={() => void downloadRow(a.id, a.mime)}
                      >
                        <Download className="w-4 h-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-9 w-9 text-xs"
                        aria-label={t('aiArtifacts.actions.extend30')}
                        onClick={() => extend(a.id, 30)}
                      >
                        +30
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-9 w-9 text-destructive"
                        aria-label={t('aiArtifacts.actions.delete')}
                        onClick={() => remove(a.id)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <OutputsPagination
            label={t('aiArtifacts.pagination.label', { from: pageFrom, to: pageTo, total })}
            offset={offset}
            pageSize={PAGE_SIZE}
            total={total}
            paging={paging}
            loading={loading}
            prevLabel={t('aiArtifacts.pagination.prev')}
            nextLabel={t('aiArtifacts.pagination.next')}
            onOffsetChange={onOffsetChange}
          />
        </CardContent>
      </Card>

      <Dialog
        open={!!openId}
        onOpenChange={(o) => {
          if (!o) {
            detailReqIdRef.current += 1;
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
                    {detail.payloadKind === 'image' ||
                    (detail.payloadKind === 'binary' && detail.item.has_payload_path) ? (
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
                            a.download = getArtifactDownloadFilename(
                              detail.item.id,
                              detail.item.mime || blob.type,
                              detail.payloadKind,
                            );
                            a.rel = 'noopener noreferrer';
                            document.body.appendChild(a);
                            a.click();
                            a.remove();
                            window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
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

              {detail && <MatchSnippetsBox snippets={detail.item.match_snippets} />}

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
                    ) : detail.payloadKind === 'binary' ? (
                      <p className="text-sm text-muted-foreground">
                        {t('aiArtifacts.detail.payloadBinary')}
                      </p>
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
