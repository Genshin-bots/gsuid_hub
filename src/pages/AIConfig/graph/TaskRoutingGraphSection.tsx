import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Compass,
  Copy,
  Eraser,
  Expand,
  FolderPlus,
  ListCollapse,
  ListTree,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  Plus,
  RefreshCw,
  Settings,
  Sparkles,
  SquareDashedMousePointer,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { GlassAlert } from '@/components/ui/glass-alert';
import { ModelBrandIcon, ProviderBrandIcon } from '@/components/ui/model-brand-icon';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SplitButton } from '@/components/ui/split-button';
import { TabButtonGroup } from '@/components/ui/TabButtonGroup';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { TruncatedText } from '@/components/ui/truncated-text';
import { useThemeMisc } from '@/contexts/ThemeContext';
import { getUiScaleFactor } from '@/lib/uiScale';
import { resolveKindTitle } from '@/lib/aiTaskKinds';
import type { AITaskGraphHubNode, AITaskGraphPos, AllConfigItem } from '@/lib/api';
import { getProviderBadgeClass, getProviderLabel } from '@/lib/providerBrand';
import { cn, formatTokens } from '@/lib/utils';
import type { UseTaskGraphConfigReturn } from '../hooks/useTaskGraphConfig';
import {
  HUB_CARD_HALF_H,
  HUB_CARD_HALF_H_WITH_USAGE,
  HUB_CARD_HALF_W,
  StarHubCard,
} from './StarHubCard';
import { SATELLITE_RING_OUTSET, StarSatelliteBubble } from './StarSatelliteBubble';
import {
  computeStarGraphLayout,
  formatUsageShare,
  resolveSatelliteAccentColor,
  type StarHubLayoutItem,
  type StarSatelliteItem,
  type StarUsageMetric,
} from './starGraphModel';

export interface TaskRoutingGraphSectionProps {
  t: (key: string, params?: Record<string, string | number>) => string;
  graphCtrl: UseTaskGraphConfigReturn;
  allConfigsList: readonly AllConfigItem[];
  /** 配置文件列表是否已加载完成（避免加载期间误标“配置文件不存在”） */
  hasLoadedConfigs: boolean;
  /** 保存校验拦截时用于外部触发镜头定位并打开对应配置节点弹窗 */
  focusHubRequest?: { hubId: string; seq: number } | null;
  onOpenCreateConfig: () => void;
  onOpenEditConfig: (configName: string, provider: string) => void;
  onOpenDeleteConfig: (configName: string, provider: string) => void;
  onOpenCopyConfig: (cfg: AllConfigItem) => void;
}

interface ActiveWireDrag {
  sourceTaskIds: string[];
  currX: number;
  currY: number;
  hoverHubId: string | null;
}

interface ActiveNodeDrag {
  kind: 'hub' | 'satellite';
  id: string;
  parentTaskId: string | null;
  wasAttachedChild: boolean;
  radius: number;
  startClientX: number;
  startClientY: number;
  originX: number;
  originY: number;
  currX: number;
  currY: number;
  /** 拖动配置星核时跟随一起移动的附属任务初始坐标；或多选整体拖拽时的各选中节点初始坐标 */
  companionOrigins: Record<string, AITaskGraphPos>;
  isBatchGroupDrag: boolean;
  needsProjectedCommit: boolean;
  moved: boolean;
}

interface ActiveMarquee {
  startLocalX: number;
  startLocalY: number;
  currLocalX: number;
  currLocalY: number;
  additive: boolean;
  baseSelection: ReadonlySet<string>;
}

const WIRE_SNAP_DIST = 155;

function hasSelectionModifier(e: {
  altKey: boolean;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}): boolean {
  return e.altKey || e.shiftKey || e.ctrlKey || e.metaKey;
}

function rectBoundaryPoint(
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  fromX: number,
  fromY: number,
): { x: number; y: number } {
  const dx = fromX - cx;
  const dy = fromY - cy;
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
    return { x: cx, y: cy - halfH };
  }
  const scaleX = halfW / Math.max(Math.abs(dx), 0.001);
  const scaleY = halfH / Math.max(Math.abs(dy), 0.001);
  const scale = Math.min(scaleX, scaleY);
  return { x: cx + dx * scale, y: dy * scale + cy };
}

function buildCurvedRayPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  bendRatio = 0.08,
): string {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const bend = Math.min(20, len * bendRatio);
  const nx = (-dy / len) * bend;
  const ny = (dx / len) * bend;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${(mx + nx).toFixed(1)} ${(my + ny).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

function pickNonOverlappingPopoverSide(
  sat: StarSatelliteItem,
  hubX: number,
  hubY: number,
): 'top' | 'bottom' | 'left' | 'right' {
  if (!sat.isExpandedParent || sat.childKinds.length === 0) {
    return 'bottom';
  }
  const fanAngle =
    sat.expandedFanAngle !== undefined && sat.expandedFanAngle !== null
      ? sat.expandedFanAngle
      : Math.atan2(sat.y - hubY, sat.x - hubX);
  const sinA = Math.sin(fanAngle);
  const cosA = Math.cos(fanAngle);
  // 只要下方扇区未被展开的子节点占据，默认保持弹出在节点正下方；若子节点在正下方则自动切向对侧
  if (sinA <= 0.28) {
    return 'bottom';
  }
  if (Math.abs(cosA) > 0.5) {
    return cosA > 0 ? 'left' : 'right';
  }
  return 'top';
}

export function TaskRoutingGraphSection({
  t,
  graphCtrl,
  allConfigsList,
  hasLoadedConfigs,
  focusHubRequest,
  onOpenCreateConfig,
  onOpenEditConfig,
  onOpenDeleteConfig,
  onOpenCopyConfig,
}: TaskRoutingGraphSectionProps) {
  const {
    draftGraph,
    kinds,
    isLoading,
    loadError,
    usageByStatKey,
    usageMetric,
    expandedParentIds,
    isGraphDirty,
    canUndo,
    unconfiguredHubIds,
    invalidConfigHubs,
    isGraphUnsupported,
    setUsageMetric,
    toggleExpandParent,
    collapseExpandedParents,
    reload,
    recordUndoCheckpoint,
    undo,
    addHubNode,
    assignHubPrimary,
    assignHubSecondary,
    clearMissingSecondaries,
    removeHubNode,
    connectTaskToHub,
    connectTasksBatchToHub,
    reattachChildToParent,
    moveHubWithFollowers,
    updateTaskPosition,
    clearTransientChildPosition,
    moveTasksBatch,
    commitProjectedLayout,
    rearrangeLayout,
    discardDraftChanges,
    markPendingBindHub,
  } = graphCtrl;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window !== 'undefined' ? Math.max(320, window.innerWidth - 64) : 980,
    height: 480,
  }));
  const [hasMeasuredViewport, setHasMeasuredViewport] = useState(false);
  const [fitRequestSeq, setFitRequestSeq] = useState(0);
  const [camera, setCamera] = useState({ x: 490, y: 240, zoom: 1 });
  const cameraInitializedRef = useRef(false);
  const pendingFitAfterResizeRef = useRef(false);
  const cameraTouchedRef = useRef(false);
  const prevViewportSizeRef = useRef<{ width: number; height: number } | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const isFullscreenRef = useRef(isFullscreen);
  isFullscreenRef.current = isFullscreen;
  const hasDraftGraph = Boolean(draftGraph);
  const requestFitCamera = useCallback(() => {
    setFitRequestSeq((seq) => seq + 1);
  }, []);
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [showAllChildren, setShowAllChildren] = useState(false);
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(() => new Set());
  const [marquee, setMarquee] = useState<ActiveMarquee | null>(null);

  const { borderRadius, uiScale } = useThemeMisc();
  const uiScaleFactor = getUiScaleFactor(uiScale);
  const isCompactToolbar = viewportSize.width < 960 * uiScaleFactor;
  const [addHubPopoverOpen, setAddHubPopoverOpen] = useState(false);
  const [selectedHubId, setSelectedHubId] = useState<string | null>(null);
  const [openHubPopoverId, setOpenHubPopoverId] = useState<string | null>(null);
  const [openSatPopoverId, setOpenSatPopoverId] = useState<string | null>(null);
  const [hoveredHubId, setHoveredHubId] = useState<string | null>(null);
  const [stripHoveredSatId, setStripHoveredSatId] = useState<string | null>(null);
  const [canvasHoveredSatId, setCanvasHoveredSatId] = useState<string | null>(null);
  const [removingHubState, setRemovingHubState] = useState<{
    node: AITaskGraphHubNode;
    connectedCount: number;
    migrateTargetId: string;
  } | null>(null);

  const [wireDrag, setWireDrag] = useState<ActiveWireDrag | null>(null);
  const [dropTargetHubId, setDropTargetHubId] = useState<string | null>(null);
  const [dropTargetParentId, setDropTargetParentId] = useState<string | null>(null);
  const [activeDraggingIds, setActiveDraggingIds] = useState<ReadonlySet<string>>(() => new Set());

  const nodeDragRef = useRef<ActiveNodeDrag | null>(null);
  const marqueeRef = useRef<ActiveMarquee | null>(null);
  const panDragRef = useRef<{
    startClientX: number;
    startClientY: number;
    originCamX: number;
    originCamY: number;
    moved: boolean;
  } | null>(null);
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    startDist: number;
    startZoom: number;
    worldMidX: number;
    worldMidY: number;
  } | null>(null);
  const contextMenuWorldPosRef = useRef<AITaskGraphPos | null>(null);
  const suppressNextClickRef = useRef(false);

  const tr = useCallback(
    (key: string, fallback: string, params?: Record<string, string | number>) => {
      const val = t(key, params);
      return val === key ? fallback : val;
    },
    [t],
  );

  const configByName = useMemo(() => {
    const map = new Map<string, AllConfigItem>();
    for (const item of allConfigsList) {
      map.set(item.name, item);
    }
    return map;
  }, [allConfigsList]);

  // 必须在 draftGraph 就绪（画布真正挂载）后再绑定 ResizeObserver，
  // 否则首次渲染 loading 态时 viewportRef.current 为 null 会导致观察器永久缺失、镜头偏心。
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !hasDraftGraph) return;
    const applySize = (width: number, height: number) => {
      if (width <= 0 || height <= 0) return;
      setViewportSize((prev) =>
        Math.abs(prev.width - width) < 0.5 && Math.abs(prev.height - height) < 0.5
          ? prev
          : { width, height },
      );
      setHasMeasuredViewport(true);
    };
    const rect = el.getBoundingClientRect();
    applySize(rect.width, rect.height);
    const ro = new ResizeObserver((entries) => {
      const nextRect = entries[0]?.contentRect;
      if (!nextRect) return;
      applySize(nextRect.width, nextRect.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasDraftGraph, isLoading]);

  // 窄屏判定（<720px 画布宽度对应移动端纵向星系布局，桌面端为横向星系布局）
  const isNarrow = viewportSize.width < 720;
  const prevNarrowRef = useRef(isNarrow);

  const layout = useMemo(() => {
    if (!draftGraph) {
      return {
        hubs: [],
        satellites: [],
        totalMetric: 0,
        maxSatelliteMetric: 0,
        bounds: { minX: -360, maxX: 360, minY: -240, maxY: 240 },
        isOrientationProjected: false,
      };
    }
    return computeStarGraphLayout({
      graph: draftGraph,
      kinds,
      usageByStatKey,
      metric: usageMetric,
      showAllLowFreq: showAllChildren,
      expandedParentIds,
      activeDraggingIds,
      isNarrow,
    });
  }, [
    draftGraph,
    kinds,
    usageByStatKey,
    usageMetric,
    showAllChildren,
    expandedParentIds,
    activeDraggingIds,
    isNarrow,
  ]);

  const hasAnyGraphUsage = layout.totalMetric > 0;
  const hubHalfH = hasAnyGraphUsage ? HUB_CARD_HALF_H_WITH_USAGE : HUB_CARD_HALF_H;

  const rankedActiveSatellites = useMemo(
    () =>
      layout.satellites
        .filter((s) => s.metricValue > 0)
        .sort((a, b) => b.metricValue - a.metricValue),
    [layout.satellites],
  );

  const fitCameraToBounds = useCallback(() => {
    const { minX, maxX, minY, maxY } = layout.bounds;
    const pad = isNarrow ? 48 : 80;
    const bottomInset = 44;
    const availH = Math.max(160, viewportSize.height - bottomInset);
    const contentW = Math.max(280, maxX - minX + pad);
    const contentH = Math.max(260, maxY - minY + pad);
    const scaleX = viewportSize.width / contentW;
    const scaleY = availH / contentH;
    const nextZoom = Math.min(1.15 * uiScaleFactor, Math.max(0.38, Math.min(scaleX, scaleY)));
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    cameraTouchedRef.current = false;
    setCamera({
      x: viewportSize.width / 2 - centerX * nextZoom,
      y: availH / 2 - centerY * nextZoom,
      zoom: Number(nextZoom.toFixed(3)),
    });
  }, [isNarrow, layout.bounds, uiScaleFactor, viewportSize.height, viewportSize.width]);

  const fitCameraToBoundsRef = useRef(fitCameraToBounds);
  fitCameraToBoundsRef.current = fitCameraToBounds;

  useEffect(() => {
    if (!hasMeasuredViewport || layout.hubs.length === 0) return;
    if (!cameraInitializedRef.current) {
      cameraInitializedRef.current = true;
      prevNarrowRef.current = isNarrow;
      fitCameraToBounds();
      return;
    }
    if (prevNarrowRef.current !== isNarrow) {
      prevNarrowRef.current = isNarrow;
      fitCameraToBounds();
    }
  }, [fitCameraToBounds, hasMeasuredViewport, isNarrow, layout.hubs.length]);

  // 布局重排 / 增删节点 / 展开收起后的适配：等新 bounds 提交后再以最新闭包居中
  useEffect(() => {
    if (fitRequestSeq === 0 || !hasMeasuredViewport || layout.hubs.length === 0) return;
    fitCameraToBoundsRef.current();
  }, [fitRequestSeq, hasMeasuredViewport, layout.hubs.length]);

  // 视口尺寸变化：未手工移动镜头时宽度变化自动重适配；否则只平移镜头，让原视口中心的世界点保持居中
  useEffect(() => {
    if (!hasMeasuredViewport || layout.hubs.length === 0) return;
    const prevSize = prevViewportSizeRef.current;
    const dw = prevSize ? viewportSize.width - prevSize.width : 0;
    const dh = prevSize ? viewportSize.height - prevSize.height : 0;
    prevViewportSizeRef.current = { width: viewportSize.width, height: viewportSize.height };
    if (!prevSize || !cameraInitializedRef.current) return;
    if (pendingFitAfterResizeRef.current) {
      pendingFitAfterResizeRef.current = false;
      fitCameraToBoundsRef.current();
      return;
    }
    if (Math.abs(dw) >= 1 && !cameraTouchedRef.current) {
      fitCameraToBoundsRef.current();
      return;
    }
    if (Math.abs(dw) >= 0.5 || Math.abs(dh) >= 0.5) {
      setCamera((prev) => ({ ...prev, x: prev.x + dw / 2, y: prev.y + dh / 2 }));
    }
  }, [hasMeasuredViewport, layout.hubs.length, viewportSize.height, viewportSize.width]);

  // 点击画布外部区域（排除弹窗与顶部占比条）时自动收回单独展开的子节点
  useEffect(() => {
    if (expandedParentIds.size === 0 || showAllChildren) return;
    const handleOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target) return;
      if (
        target.closest('[data-star-canvas="true"]') ||
        target.closest('[data-star-strip="true"]') ||
        target.closest('[data-radix-popper-content-wrapper]')
      ) {
        return;
      }
      collapseExpandedParents();
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown);
  }, [collapseExpandedParents, expandedParentIds.size, showAllChildren]);

  // 自动剔除因收起母节点而暂时不在可见列表中的已选子节点 ID
  useEffect(() => {
    setSelectedTaskIds((prev) => {
      if (prev.size === 0) return prev;
      const visibleIds = new Set(layout.satellites.map((s) => s.id));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (visibleIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [layout.satellites]);

  const clientToWorld = useCallback(
    (clientX: number, clientY: number): AITaskGraphPos => {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - camera.x) / camera.zoom,
        y: (clientY - rect.top - camera.y) / camera.zoom,
      };
    },
    [camera.x, camera.y, camera.zoom],
  );

  const localToWorld = useCallback(
    (localX: number, localY: number): AITaskGraphPos => ({
      x: (localX - camera.x) / camera.zoom,
      y: (localY - camera.y) / camera.zoom,
    }),
    [camera.x, camera.y, camera.zoom],
  );

  const findHubCardDropTarget = useCallback(
    (wx: number, wy: number, padX: number, padY: number, radialMax = 0): string | null => {
      let bestId: string | null = null;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const h of layout.hubs) {
        const inRect =
          Math.abs(wx - h.x) <= HUB_CARD_HALF_W + padX && Math.abs(wy - h.y) <= hubHalfH + padY;
        const d = Math.hypot(wx - h.x, wy - h.y);
        if ((inRect || (radialMax > 0 && d <= radialMax)) && d < bestDist) {
          bestDist = d;
          bestId = h.node.id;
        }
      }
      return bestId;
    },
    [hubHalfH, layout.hubs],
  );

  const satById = useMemo(() => {
    const map = new Map<string, StarSatelliteItem>();
    for (const s of layout.satellites) map.set(s.id, s);
    return map;
  }, [layout.satellites]);

  const hubById = useMemo(() => {
    const map = new Map<string, StarHubLayoutItem>();
    for (const h of layout.hubs) map.set(h.node.id, h);
    return map;
  }, [layout.hubs]);

  // 若当前激活的配置节点已被移除（如撤销 / 同步），自动清空选中态
  useEffect(() => {
    if (!selectedHubId) return;
    if (!draftGraph?.nodes.some((n) => n.id === selectedHubId)) {
      setSelectedHubId(null);
    }
  }, [draftGraph, selectedHubId]);

  const handleRequestRemoveHub = useCallback(
    (node: AITaskGraphHubNode, connectedCount: number) => {
      if (!draftGraph || draftGraph.nodes.length <= 1) return;
      if (connectedCount <= 0) {
        removeHubNode(node.id);
        setSelectedHubId((prev) => (prev === node.id ? null : prev));
        setOpenHubPopoverId((prev) => (prev === node.id ? null : prev));
        return;
      }
      const candidate = draftGraph.nodes.find((n) => n.id !== node.id)?.id ?? '';
      setRemovingHubState({
        node,
        connectedCount,
        migrateTargetId: candidate,
      });
    },
    [draftGraph, removeHubNode],
  );

  // Escape 键退出全屏、框选、关闭弹窗并收回已展开的子节点；Ctrl+Z / Cmd+Z 撤回；Delete / Backspace 移除当前激活的配置节点
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isFullscreenRef.current) {
          pendingFitAfterResizeRef.current = true;
          setIsFullscreen(false);
        }
        setSelectedTaskIds(new Set());
        setSelectedHubId(null);
        setIsSelectMode(false);
        setOpenSatPopoverId(null);
        setOpenHubPopoverId(null);
        if (!showAllChildren) {
          collapseExpandedParents();
        }
        return;
      }
      const target = e.target as HTMLElement | null;
      const isEditableTarget =
        Boolean(target) &&
        (target!.tagName === 'INPUT' ||
          target!.tagName === 'TEXTAREA' ||
          target!.tagName === 'SELECT' ||
          target!.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
        if (isEditableTarget) return;
        if (canUndo) {
          e.preventDefault();
          undo();
        }
        return;
      }
      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !isEditableTarget &&
        !removingHubState &&
        !document.querySelector('[role="alertdialog"], .dialog-content')
      ) {
        const focusedHubId = document.activeElement
          ?.closest('[data-hub-id]')
          ?.getAttribute('data-hub-id');
        const targetHubId = openHubPopoverId ?? selectedHubId ?? focusedHubId ?? null;
        if (!targetHubId) return;
        const hubItem = hubById.get(targetHubId);
        if (!hubItem || !draftGraph || draftGraph.nodes.length <= 1) return;
        e.preventDefault();
        setOpenHubPopoverId(null);
        handleRequestRemoveHub(hubItem.node, hubItem.connectedTaskCount);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    canUndo,
    collapseExpandedParents,
    draftGraph,
    handleRequestRemoveHub,
    hubById,
    openHubPopoverId,
    removingHubState,
    selectedHubId,
    showAllChildren,
    undo,
  ]);

  const hasExpandableParents = useMemo(
    () => layout.satellites.some((s) => s.childKinds.length > 0),
    [layout.satellites],
  );

  const commitCurrentProjectedSnapshot = useCallback(() => {
    const hubPos: Record<string, AITaskGraphPos> = {};
    for (const h of layout.hubs) {
      hubPos[h.node.id] = { x: h.x, y: h.y };
    }
    const satPos: Record<string, AITaskGraphPos> = {};
    for (const s of layout.satellites) {
      if (s.tier === 'core' || s.isDetachedChild || draftGraph?.task_positions[s.id]) {
        satPos[s.id] = { x: s.x, y: s.y };
      }
    }
    commitProjectedLayout(hubPos, satPos);
  }, [commitProjectedLayout, draftGraph?.task_positions, layout.hubs, layout.satellites]);

  const computeNonOverlappingHubParkPos = useCallback(
    (
      hubId: string,
      droppedX: number,
      droppedY: number,
      originX: number,
      originY: number,
      satRadius: number,
      movingIds: ReadonlySet<string>,
      alreadyParked: readonly AITaskGraphPos[] = [],
    ): AITaskGraphPos => {
      const hub = hubById.get(hubId);
      if (!hub) return { x: Math.round(droppedX), y: Math.round(droppedY) };
      const clearW = HUB_CARD_HALF_W + satRadius + 16;
      const clearH = hubHalfH + satRadius + 18;
      if (Math.abs(droppedX - hub.x) >= clearW || Math.abs(droppedY - hub.y) >= clearH) {
        return { x: Math.round(droppedX), y: Math.round(droppedY) };
      }
      const dx =
        Math.hypot(droppedX - hub.x, droppedY - hub.y) > 8 ? droppedX - hub.x : originX - hub.x;
      const dy =
        Math.hypot(droppedX - hub.x, droppedY - hub.y) > 8 ? droppedY - hub.y : originY - hub.y;
      let angle = Math.abs(dx) < 1 && Math.abs(dy) < 1 ? -Math.PI / 2 : Math.atan2(dy, dx);
      const parkDist = Math.max(HUB_CARD_HALF_W + satRadius + 28, isNarrow ? 142 : 156);

      for (let attempt = 0; attempt < 12; attempt += 1) {
        const tryAngle =
          angle +
          (attempt === 0 ? 0 : (attempt % 2 === 1 ? 1 : -1) * Math.ceil(attempt / 2) * 0.34);
        const px = Math.round(hub.x + Math.cos(tryAngle) * parkDist);
        const py = Math.round(hub.y + Math.sin(tryAngle) * parkDist);
        const collidesExisting = layout.satellites.some(
          (other) =>
            !movingIds.has(other.id) &&
            Math.hypot(other.x - px, other.y - py) < other.radius + satRadius + 12,
        );
        const collidesParked = alreadyParked.some(
          (p) => Math.hypot(p.x - px, p.y - py) < satRadius * 2 + 14,
        );
        if (!collidesExisting && !collidesParked) return { x: px, y: py };
      }
      angle += 0.3;
      return {
        x: Math.round(hub.x + Math.cos(angle) * parkDist),
        y: Math.round(hub.y + Math.sin(angle) * parkDist),
      };
    },
    [hubById, hubHalfH, isNarrow, layout.satellites],
  );

  // 全局指针移动与抬起：支持双指缩放、框选多节点、拖动星核带走全部附属节点、单选/多选拖拽改绑与拉线连接
  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && activeTouchesRef.current.has(e.pointerId)) {
        activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activeTouchesRef.current.size >= 2) {
          const pts = Array.from(activeTouchesRef.current.values());
          const p1 = pts[0];
          const p2 = pts[1];
          const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
          const rect = viewportRef.current?.getBoundingClientRect();
          if (rect && dist > 12) {
            const midX = (p1.x + p2.x) / 2 - rect.left;
            const midY = (p1.y + p2.y) / 2 - rect.top;
            if (!pinchStateRef.current) {
              panDragRef.current = null;
              nodeDragRef.current = null;
              setActiveDraggingIds(new Set());
              pinchStateRef.current = {
                startDist: dist,
                startZoom: camera.zoom,
                worldMidX: (midX - camera.x) / camera.zoom,
                worldMidY: (midY - camera.y) / camera.zoom,
              };
            } else {
              const ps = pinchStateRef.current;
              const nextZoom = Math.min(
                1.85,
                Math.max(0.36, ps.startZoom * (dist / Math.max(ps.startDist, 1))),
              );
              cameraTouchedRef.current = true;
              setCamera({
                x: midX - ps.worldMidX * nextZoom,
                y: midY - ps.worldMidY * nextZoom,
                zoom: Number(nextZoom.toFixed(3)),
              });
            }
          }
          return;
        }
      }

      const mq = marqueeRef.current;
      if (mq) {
        const rect = viewportRef.current?.getBoundingClientRect();
        if (!rect) return;
        const currLocalX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
        const currLocalY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
        const nextMq: ActiveMarquee = { ...mq, currLocalX, currLocalY };
        marqueeRef.current = nextMq;
        setMarquee(nextMq);

        const w1 = localToWorld(
          Math.min(mq.startLocalX, currLocalX),
          Math.min(mq.startLocalY, currLocalY),
        );
        const w2 = localToWorld(
          Math.max(mq.startLocalX, currLocalX),
          Math.max(mq.startLocalY, currLocalY),
        );
        const nextSelected = mq.additive ? new Set(mq.baseSelection) : new Set<string>();
        for (const sat of layout.satellites) {
          const pad = sat.radius * 0.55;
          if (
            sat.x + pad >= w1.x &&
            sat.x - pad <= w2.x &&
            sat.y + pad >= w1.y &&
            sat.y - pad <= w2.y
          ) {
            nextSelected.add(sat.id);
          }
        }
        setSelectedTaskIds(nextSelected);
        return;
      }

      if (panDragRef.current) {
        const dx = e.clientX - panDragRef.current.startClientX;
        const dy = e.clientY - panDragRef.current.startClientY;
        if (Math.hypot(dx, dy) >= 4) {
          panDragRef.current.moved = true;
          cameraTouchedRef.current = true;
        }
        setCamera((prev) => ({
          ...prev,
          x: panDragRef.current ? panDragRef.current.originCamX + dx : prev.x,
          y: panDragRef.current ? panDragRef.current.originCamY + dy : prev.y,
        }));
        return;
      }

      if (wireDrag) {
        const world = clientToWorld(e.clientX, e.clientY);
        const nearHub = findHubCardDropTarget(world.x, world.y, 28, 28, WIRE_SNAP_DIST);
        setDropTargetHubId(nearHub);
        setWireDrag((prev) =>
          prev
            ? {
                ...prev,
                currX: world.x,
                currY: world.y,
                hoverHubId: nearHub,
              }
            : null,
        );
        return;
      }

      const nd = nodeDragRef.current;
      if (nd) {
        const dx = (e.clientX - nd.startClientX) / camera.zoom;
        const dy = (e.clientY - nd.startClientY) / camera.zoom;
        if (!nd.moved && Math.hypot(dx, dy) < 4) return;
        if (!nd.moved) {
          nd.moved = true;
          // 整段拖拽只压入一次撤回快照，Ctrl+Z 一步回到起拖前状态
          recordUndoCheckpoint();
          if (nd.needsProjectedCommit) {
            commitCurrentProjectedSnapshot();
            nd.needsProjectedCommit = false;
          }
          const dragIds = new Set<string>([nd.id, ...Object.keys(nd.companionOrigins)]);
          if (nd.kind === 'hub') {
            for (const s of layout.satellites) {
              if (s.hubId === nd.id) dragIds.add(s.id);
            }
          }
          setActiveDraggingIds(dragIds);
        }
        suppressNextClickRef.current = true;
        const nextX = nd.originX + dx;
        const nextY = nd.originY + dy;
        nd.currX = nextX;
        nd.currY = nextY;

        if (nd.kind === 'hub') {
          const nextFollowers: Record<string, AITaskGraphPos> = {};
          for (const [fid, origin] of Object.entries(nd.companionOrigins)) {
            nextFollowers[fid] = { x: origin.x + dx, y: origin.y + dy };
          }
          moveHubWithFollowers(nd.id, { x: nextX, y: nextY }, nextFollowers);
        } else if (nd.isBatchGroupDrag) {
          const batchPos: Record<string, AITaskGraphPos> = {
            [nd.id]: { x: nextX, y: nextY },
          };
          for (const [cid, origin] of Object.entries(nd.companionOrigins)) {
            batchPos[cid] = { x: origin.x + dx, y: origin.y + dy };
          }
          moveTasksBatch(batchPos);
          const targetHub = findHubCardDropTarget(nextX, nextY, 28, 28);
          setDropTargetHubId(targetHub);
        } else {
          updateTaskPosition(nd.id, { x: nextX, y: nextY });
          const targetHub = findHubCardDropTarget(nextX, nextY, 26, 26);
          setDropTargetHubId(targetHub);
          if (!targetHub && nd.parentTaskId) {
            const parentSat = satById.get(nd.parentTaskId);
            if (
              parentSat &&
              Math.hypot(nextX - parentSat.x, nextY - parentSat.y) <= parentSat.radius + 24
            ) {
              setDropTargetParentId(parentSat.id);
            } else {
              setDropTargetParentId(null);
            }
          } else {
            setDropTargetParentId(null);
          }
        }
      }
    };

    const handleUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        activeTouchesRef.current.delete(e.pointerId);
        if (activeTouchesRef.current.size < 2) {
          pinchStateRef.current = null;
        }
      }

      if (marqueeRef.current) {
        marqueeRef.current = null;
        setMarquee(null);
        suppressNextClickRef.current = true;
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 40);
        return;
      }

      if (panDragRef.current) {
        if (!panDragRef.current.moved && !isSelectMode) {
          setSelectedTaskIds((prev) => (prev.size > 0 ? new Set() : prev));
          setSelectedHubId(null);
          if (!showAllChildren) {
            collapseExpandedParents();
          }
        }
        panDragRef.current = null;
      }

      if (wireDrag) {
        if (wireDrag.hoverHubId) {
          if (wireDrag.sourceTaskIds.length > 1) {
            connectTasksBatchToHub(wireDrag.sourceTaskIds, wireDrag.hoverHubId);
          } else if (wireDrag.sourceTaskIds.length === 1) {
            connectTaskToHub(wireDrag.sourceTaskIds[0], wireDrag.hoverHubId);
          }
        }
        setWireDrag(null);
        setDropTargetHubId(null);
      }

      const nd = nodeDragRef.current;
      if (nd) {
        if (nd.kind === 'satellite' && nd.moved) {
          const targetHub = findHubCardDropTarget(nd.currX, nd.currY, 28, 28);
          if (targetHub) {
            if (nd.isBatchGroupDrag) {
              const allIds = [nd.id, ...Object.keys(nd.companionOrigins)];
              const movingSet = new Set(allIds);
              const parkedRecord: Record<string, AITaskGraphPos> = {};
              const parkedList: AITaskGraphPos[] = [];
              const dx = nd.currX - nd.originX;
              const dy = nd.currY - nd.originY;
              for (const tid of allIds) {
                const sat = satById.get(tid);
                const orig =
                  tid === nd.id ? { x: nd.originX, y: nd.originY } : nd.companionOrigins[tid];
                if (!sat || !orig) continue;
                const curX = orig.x + dx;
                const curY = orig.y + dy;
                const p = computeNonOverlappingHubParkPos(
                  targetHub,
                  curX,
                  curY,
                  orig.x,
                  orig.y,
                  sat.radius,
                  movingSet,
                  parkedList,
                );
                parkedRecord[tid] = p;
                parkedList.push(p);
              }
              connectTasksBatchToHub(allIds, targetHub, parkedRecord, true);
            } else {
              const parked = computeNonOverlappingHubParkPos(
                targetHub,
                nd.currX,
                nd.currY,
                nd.originX,
                nd.originY,
                nd.radius,
                new Set([nd.id]),
              );
              connectTaskToHub(nd.id, targetHub, parked, true);
            }
          } else if (!nd.isBatchGroupDrag && nd.parentTaskId) {
            const parentSat = satById.get(nd.parentTaskId);
            if (
              parentSat &&
              Math.hypot(nd.currX - parentSat.x, nd.currY - parentSat.y) <= parentSat.radius + 24
            ) {
              reattachChildToParent(nd.id, true);
            } else if (nd.wasAttachedChild) {
              // 未独立到其它配置星核的附属子节点，松手后自动回到母节点侧边空位簇，不散落在外
              clearTransientChildPosition(nd.id);
            }
          }
        }
        nodeDragRef.current = null;
        setActiveDraggingIds(new Set());
        setDropTargetHubId(null);
        setDropTargetParentId(null);
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 40);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [
    camera.x,
    camera.y,
    camera.zoom,
    clientToWorld,
    clearTransientChildPosition,
    collapseExpandedParents,
    commitCurrentProjectedSnapshot,
    computeNonOverlappingHubParkPos,
    connectTaskToHub,
    connectTasksBatchToHub,
    findHubCardDropTarget,
    isSelectMode,
    layout.satellites,
    localToWorld,
    moveHubWithFollowers,
    moveTasksBatch,
    reattachChildToParent,
    recordUndoCheckpoint,
    satById,
    showAllChildren,
    updateTaskPosition,
    wireDrag,
  ]);

  // 画布内直接支持滚轮缩放；同时监听外层滚动容器，若页面刚刚处于连续滚动惯性期（280ms 内）
  // 则放行普通滚轮避免画布滑过鼠标下方时意外劫持页面滚动。全屏或按住 Ctrl/Cmd 始终直接缩放。
  const lastPageScrollAtRef = useRef(0);
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !hasDraftGraph) return;
    const scrollHost =
      (el.closest('.page-pinned-body') as HTMLElement | null) ??
      (el.closest('main') as HTMLElement | null);
    const markPageScrolled = () => {
      lastPageScrollAtRef.current = performance.now();
    };
    if (scrollHost) {
      scrollHost.addEventListener('scroll', markPageScrolled, { passive: true });
    }
    window.addEventListener('scroll', markPageScrolled, { passive: true });

    const onWheel = (e: WheelEvent) => {
      const target = e.target as Element | null;
      if (target?.closest?.('[data-radix-popper-content-wrapper]')) {
        return;
      }
      const inPageScrollMomentum =
        !isFullscreenRef.current &&
        !e.ctrlKey &&
        !e.metaKey &&
        performance.now() - lastPageScrollAtRef.current < 280;
      if (inPageScrollMomentum) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (Math.abs(e.deltaY) < 0.5 && Math.abs(e.deltaX) < 0.5) return;
      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;
      cameraTouchedRef.current = true;
      setCamera((prev) => {
        const clampedDelta = Math.max(-120, Math.min(120, e.deltaY));
        const factor = Math.exp(-clampedDelta * 0.0014);
        const nextZoom = Math.min(1.85, Math.max(0.36, prev.zoom * factor));
        const worldX = (cursorX - prev.x) / prev.zoom;
        const worldY = (cursorY - prev.y) / prev.zoom;
        return {
          x: cursorX - worldX * nextZoom,
          y: cursorY - worldY * nextZoom,
          zoom: Number(nextZoom.toFixed(3)),
        };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      if (scrollHost) {
        scrollHost.removeEventListener('scroll', markPageScrolled);
      }
      window.removeEventListener('scroll', markPageScrolled);
    };
  }, [hasDraftGraph, isLoading]);

  const handlePointerDownCanvas = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size >= 2) {
        return;
      }
    }
    if (e.button !== 0) return;
    setOpenHubPopoverId(null);
    setOpenSatPopoverId(null);

    if (hasSelectionModifier(e) || isSelectMode) {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect) return;
      const startLocalX = e.clientX - rect.left;
      const startLocalY = e.clientY - rect.top;
      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
      if (!additive) {
        setSelectedTaskIds(new Set());
      }
      const nextMq: ActiveMarquee = {
        startLocalX,
        startLocalY,
        currLocalX: startLocalX,
        currLocalY: startLocalY,
        additive,
        baseSelection: additive ? new Set(selectedTaskIds) : new Set(),
      };
      marqueeRef.current = nextMq;
      setMarquee(nextMq);
      return;
    }

    panDragRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      originCamX: camera.x,
      originCamY: camera.y,
      moved: false,
    };
  };

  const handlePointerDownHub = (e: React.PointerEvent<HTMLDivElement>, hubId: string) => {
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size >= 2) return;
    }
    if (e.button !== 0) return;
    e.stopPropagation();
    setSelectedHubId(hubId);
    const hub = hubById.get(hubId);
    if (!hub) return;

    // 收集该配置星核下全部附属节点初始位置，拖动配置节点时整片星系联动跟随
    const companionOrigins: Record<string, AITaskGraphPos> = {};
    for (const sat of layout.satellites) {
      if (sat.hubId !== hubId) continue;
      if (sat.tier === 'core' || sat.isDetachedChild || draftGraph?.task_positions[sat.id]) {
        companionOrigins[sat.id] = { x: sat.x, y: sat.y };
      }
    }

    nodeDragRef.current = {
      kind: 'hub',
      id: hubId,
      parentTaskId: null,
      wasAttachedChild: false,
      radius: 0,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: hub.x,
      originY: hub.y,
      currX: hub.x,
      currY: hub.y,
      companionOrigins,
      isBatchGroupDrag: false,
      needsProjectedCommit: Boolean(layout.isOrientationProjected),
      moved: false,
    };
  };

  const handlePointerDownSatellite = (
    e: React.PointerEvent<HTMLDivElement>,
    satelliteId: string,
  ) => {
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size >= 2) return;
    }
    if (e.button !== 0) return;
    e.stopPropagation();
    if (hasSelectionModifier(e) || isSelectMode) {
      // 修饰键/多选模式下留给 onClick 做多选切换，不发起单节点拖拽
      return;
    }
    const sat = satById.get(satelliteId);
    if (!sat) return;
    setOpenHubPopoverId(null);
    if (openSatPopoverId && openSatPopoverId !== satelliteId) {
      setOpenSatPopoverId(null);
    }

    const isGroupDrag = selectedTaskIds.has(satelliteId) && selectedTaskIds.size > 1;
    const companionOrigins: Record<string, AITaskGraphPos> = {};
    if (isGroupDrag) {
      for (const sid of selectedTaskIds) {
        if (sid === satelliteId) continue;
        const peer = satById.get(sid);
        if (peer) {
          companionOrigins[sid] = { x: peer.x, y: peer.y };
        }
      }
    }

    nodeDragRef.current = {
      kind: 'satellite',
      id: satelliteId,
      parentTaskId: sat.parentTaskId,
      wasAttachedChild: sat.tier === 'child' && !sat.isDetachedChild,
      radius: sat.radius,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: sat.x,
      originY: sat.y,
      currX: sat.x,
      currY: sat.y,
      companionOrigins,
      isBatchGroupDrag: isGroupDrag,
      needsProjectedCommit: Boolean(layout.isOrientationProjected),
      moved: false,
    };
  };

  const handlePointerDownWireHandle = (
    e: React.PointerEvent<HTMLButtonElement>,
    sat: StarSatelliteItem,
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    setOpenSatPopoverId(null);
    const sourceTaskIds =
      selectedTaskIds.has(sat.id) && selectedTaskIds.size > 1
        ? Array.from(selectedTaskIds)
        : [sat.kind.id];
    setWireDrag({
      sourceTaskIds,
      currX: sat.x,
      currY: sat.y,
      hoverHubId: null,
    });
  };

  const handleSelectSatellite = useCallback(
    (sat: StarSatelliteItem, e: React.MouseEvent | React.KeyboardEvent) => {
      if (suppressNextClickRef.current) return;
      setOpenHubPopoverId(null);

      if (hasSelectionModifier(e) || isSelectMode) {
        setOpenSatPopoverId(null);
        setSelectedTaskIds((prev) => {
          const next = new Set(prev);
          if (next.has(sat.id)) {
            next.delete(sat.id);
          } else {
            next.add(sat.id);
          }
          return next;
        });
        return;
      }

      const isAlreadyOpen = openSatPopoverId === sat.id;
      if (sat.childKinds.length > 0) {
        if (!sat.isExpandedParent) {
          if (!showAllChildren) collapseExpandedParents(sat.id);
          toggleExpandParent(sat.id, true);
          setOpenSatPopoverId(sat.id);
          return;
        }
        if (isAlreadyOpen) {
          setOpenSatPopoverId(null);
          if (!showAllChildren) {
            toggleExpandParent(sat.id, false);
          }
          return;
        }
        if (!showAllChildren) collapseExpandedParents(sat.id);
        setOpenSatPopoverId(sat.id);
        return;
      }

      if (!showAllChildren) {
        // 点击展开中的子节点时保留其所属母节点展开，点击其它无关节点则收回已展开的母节点
        collapseExpandedParents(sat.parentTaskId);
      }
      setOpenSatPopoverId(isAlreadyOpen ? null : sat.id);
    },
    [collapseExpandedParents, isSelectMode, openSatPopoverId, showAllChildren, toggleExpandParent],
  );

  const handleFocusSatelliteFromStrip = useCallback(
    (sat: StarSatelliteItem) => {
      setOpenHubPopoverId(null);
      if (!showAllChildren) {
        collapseExpandedParents(sat.parentTaskId ?? (sat.isExpandedParent ? sat.id : null));
      }
      setOpenSatPopoverId(sat.id);
      const sx = sat.x * camera.zoom + camera.x;
      const sy = sat.y * camera.zoom + camera.y;
      const margin = 72;
      if (
        sx < margin ||
        sx > viewportSize.width - margin ||
        sy < margin ||
        sy > viewportSize.height - margin
      ) {
        cameraTouchedRef.current = true;
        setCamera((prev) => ({
          ...prev,
          x: viewportSize.width / 2 - sat.x * prev.zoom,
          y: viewportSize.height / 2 - sat.y * prev.zoom,
        }));
      }
    },
    [
      camera.x,
      camera.y,
      camera.zoom,
      collapseExpandedParents,
      showAllChildren,
      viewportSize.height,
      viewportSize.width,
    ],
  );

  const focusHubById = useCallback(
    (hubId: string, openPopover = true) => {
      const hub = hubById.get(hubId);
      if (!hub) return;
      setOpenSatPopoverId(null);
      if (!showAllChildren) collapseExpandedParents();
      cameraTouchedRef.current = true;
      setCamera((prev) => {
        const targetZoom = Math.max(prev.zoom, 0.85);
        return {
          x: viewportSize.width / 2 - hub.x * targetZoom,
          y: viewportSize.height / 2 - hub.y * targetZoom,
          zoom: Number(targetZoom.toFixed(3)),
        };
      });
      if (openPopover) {
        setOpenHubPopoverId(hubId);
      }
    },
    [collapseExpandedParents, hubById, showAllChildren, viewportSize.height, viewportSize.width],
  );

  const focusHubByIdRef = useRef(focusHubById);
  focusHubByIdRef.current = focusHubById;

  useEffect(() => {
    if (!focusHubRequest) return;
    focusHubByIdRef.current(focusHubRequest.hubId, true);
  }, [focusHubRequest]);

  const usedPrimarySet = useMemo(
    () => new Set((draftGraph?.nodes ?? []).map((n) => n.primary).filter(Boolean)),
    [draftGraph?.nodes],
  );

  // 实际高低档默认槽位由 chat / turn_router 连向的星核决定（与后端保存语义一致），
  // 而不是节点 role 标签；连线目标缺失时按 role 兜底，对齐后端 fallback
  const { highDefaultHubId, lowDefaultHubId } = useMemo(() => {
    if (!draftGraph) return { highDefaultHubId: '', lowDefaultHubId: '' };
    const nodeIds = new Set(draftGraph.nodes.map((n) => n.id));
    const roleHighId = draftGraph.nodes.find((n) => n.role === 'high')?.id ?? '';
    const roleLowId = draftGraph.nodes.find((n) => n.role === 'low')?.id ?? '';
    const chatTarget = draftGraph.edges.chat;
    const routerTarget = draftGraph.edges.turn_router;
    return {
      highDefaultHubId: chatTarget && nodeIds.has(chatTarget) ? chatTarget : roleHighId,
      lowDefaultHubId: routerTarget && nodeIds.has(routerTarget) ? routerTarget : roleLowId,
    };
  }, [draftGraph]);

  const handleRequestCreateForHub = (hubId: string) => {
    // 拖拽占位星核松手时 click 必然命中卡片本体，本条路径不走 popover 的 suppress 检查，需自行拦截
    if (suppressNextClickRef.current) return;
    markPendingBindHub(hubId);
    onOpenCreateConfig();
  };

  const takeContextMenuWorldPos = (): AITaskGraphPos | null => {
    const pos = contextMenuWorldPosRef.current;
    contextMenuWorldPosRef.current = null;
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return null;
    return { x: Math.round(pos.x), y: Math.round(pos.y) };
  };

  const handleCreateConfigFromContextMenu = () => {
    const pos = takeContextMenuWorldPos();
    if (pos && layout.isOrientationProjected) {
      commitCurrentProjectedSnapshot();
    }
    const newId = addHubNode('', pos);
    markPendingBindHub(newId);
    onOpenCreateConfig();
    if (!pos) {
      requestFitCamera();
    }
  };

  const handleAddExistingFromContextMenu = (configName: string) => {
    const pos = takeContextMenuWorldPos();
    if (pos && layout.isOrientationProjected) {
      commitCurrentProjectedSnapshot();
    }
    addHubNode(configName, pos);
    if (!pos) {
      requestFitCamera();
    }
  };

  const hubLabel = (node: AITaskGraphHubNode): string => {
    if (!node.primary) {
      return node.role === 'high'
        ? t('aiConfig.starGraph.placeholderHigh')
        : node.role === 'low'
          ? t('aiConfig.starGraph.placeholderLow')
          : t('aiConfig.starGraph.placeholderCustom');
    }
    return configByName.get(node.primary)?.config_name ?? node.primary;
  };

  if (isLoading && !draftGraph) {
    return (
      <div className="glass-card rounded-2xl md:flex md:min-h-80 md:flex-1 md:flex-col">
        <div className="flex min-h-80 flex-1 items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  if (loadError && !draftGraph) {
    return (
      <GlassAlert tone="danger" icon={AlertTriangle}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs sm:text-sm">
            {t('aiConfig.taskModels.loadFailed')}: {loadError}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={() => void reload()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t('aiConfig.taskModels.retry')}
          </Button>
        </div>
      </GlassAlert>
    );
  }

  if (!draftGraph) return null;

  const draggingSatList = Array.from(activeDraggingIds)
    .map((id) => satById.get(id))
    .filter((s): s is StarSatelliteItem => Boolean(s));
  const draggingHoverHub =
    dropTargetHubId && nodeDragRef.current?.kind === 'satellite'
      ? hubById.get(dropTargetHubId)
      : undefined;

  const marqueeRect = marquee
    ? {
        left: Math.min(marquee.startLocalX, marquee.currLocalX),
        top: Math.min(marquee.startLocalY, marquee.currLocalY),
        width: Math.abs(marquee.currLocalX - marquee.startLocalX),
        height: Math.abs(marquee.currLocalY - marquee.startLocalY),
      }
    : null;

  const handleToggleShowAllChildren = () => {
    setShowAllChildren((prev) => {
      const next = !prev;
      if (!next) {
        collapseExpandedParents();
      }
      return next;
    });
    requestFitCamera();
  };

  const graphBody = (
    <div
      className={cn(
        'glass-card rounded-2xl',
        isFullscreen
          ? 'fixed inset-2 sm:inset-4 z-50 flex flex-col shadow-2xl'
          : 'flex flex-col md:flex-1 md:min-h-0',
      )}
    >
      <div
        className={cn(
          'flex min-h-0 flex-1 flex-col overflow-hidden rounded-[inherit]',
          isFullscreen && 'bg-background/95 backdrop-blur-md',
        )}
      >
        {/* 顶栏操作区（兼容桌面横向与移动端两列折行） */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 px-3 sm:px-4 py-2.5 sm:py-3">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
            <Popover open={addHubPopoverOpen} onOpenChange={setAddHubPopoverOpen}>
              <PopoverTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5 text-xs">
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t('aiConfig.starGraph.addConfigHub')}</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent
                className="w-[26rem] max-w-[calc(100vw-1.5rem)] p-2.5 space-y-2 glass-card"
                align="start"
                sideOffset={6}
                onWheel={(e) => e.stopPropagation()}
              >
                <div className="max-h-[min(28rem,calc(var(--radix-popover-content-available-height)-4.5rem))] overflow-y-auto space-y-1">
                  {allConfigsList.length === 0 ? (
                    <p className="py-3 text-center text-xs text-muted-foreground">
                      {t('aiConfig.taskConfig.emptyHint')}
                    </p>
                  ) : (
                    allConfigsList.map((cfg) => {
                      const inGraph = usedPrimarySet.has(cfg.name);
                      return (
                        <div
                          key={cfg.name}
                          className="flex items-center gap-1 rounded-md pr-1 transition-colors hover:bg-muted/60"
                        >
                          <button
                            type="button"
                            disabled={inGraph}
                            onClick={() => {
                              addHubNode(cfg.name);
                              setAddHubPopoverOpen(false);
                              requestFitCamera();
                            }}
                            className={cn(
                              'flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left',
                              inGraph ? 'cursor-not-allowed opacity-55' : 'cursor-pointer',
                            )}
                          >
                            <ModelBrandIcon
                              modelName={cfg.model_name}
                              provider={cfg.provider}
                              size={16}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium truncate">{cfg.config_name}</p>
                              <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    'h-4 gap-1 px-1.5 text-[10px] shrink-0',
                                    getProviderBadgeClass(cfg.provider),
                                  )}
                                >
                                  <ProviderBrandIcon
                                    provider={cfg.provider}
                                    size={10}
                                    className="shrink-0"
                                  />
                                  {getProviderLabel(cfg.provider)}
                                </Badge>
                                <span className="truncate text-[10px] text-muted-foreground">
                                  {cfg.model_name}
                                </span>
                              </div>
                            </div>
                            {inGraph && (
                              <Badge variant="outline" className="h-4 px-1 text-[10px] shrink-0">
                                {t('aiConfig.starGraph.alreadyInGraph')}
                              </Badge>
                            )}
                          </button>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  aria-label={t('aiConfig.copyConfig')}
                                  onClick={() => {
                                    setAddHubPopoverOpen(false);
                                    onOpenCopyConfig(cfg);
                                  }}
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent side="top">{t('aiConfig.copyConfig')}</TooltipContent>
                            </Tooltip>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  aria-label={t('common.edit')}
                                  onClick={() => {
                                    setAddHubPopoverOpen(false);
                                    onOpenEditConfig(cfg.config_name, cfg.provider);
                                  }}
                                >
                                  <Settings className="h-3.5 w-3.5" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent side="top">{t('common.edit')}</TooltipContent>
                            </Tooltip>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-destructive hover:text-destructive"
                                  aria-label={t('common.delete')}
                                  onClick={() => {
                                    setAddHubPopoverOpen(false);
                                    onOpenDeleteConfig(cfg.config_name, cfg.provider);
                                  }}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent side="top">{t('common.delete')}</TooltipContent>
                            </Tooltip>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
                <div className="border-t border-border/40 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 w-full gap-1.5 text-xs"
                    onClick={() => {
                      setAddHubPopoverOpen(false);
                      const newId = addHubNode('');
                      markPendingBindHub(newId);
                      onOpenCreateConfig();
                    }}
                  >
                    <Plus className="h-3.5 w-3.5 shrink-0" />
                    {t('aiConfig.openaiConfig.createNew')}
                  </Button>
                </div>
              </PopoverContent>
            </Popover>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant={isSelectMode ? 'default' : 'outline'}
                  size={isCompactToolbar ? 'icon' : 'sm'}
                  className={cn('h-9 text-xs', isCompactToolbar ? 'w-9 shrink-0' : 'gap-1.5')}
                  aria-label={t('aiConfig.starGraph.boxSelectBtn')}
                  onClick={() => setIsSelectMode((v) => !v)}
                >
                  <SquareDashedMousePointer className="h-3.5 w-3.5 shrink-0" />
                  {!isCompactToolbar && (
                    <span className="truncate">{t('aiConfig.starGraph.boxSelectBtn')}</span>
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{t('aiConfig.starGraph.boxSelectHint')}</TooltipContent>
            </Tooltip>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
            <TabButtonGroup
              size="sm"
              singleRowOnMobile
              value={usageMetric}
              onValueChange={(v) => setUsageMetric(v as StarUsageMetric)}
              options={[
                { value: 'tokens', label: t('aiConfig.starGraph.metricTokens') },
                { value: 'requests', label: t('aiConfig.starGraph.metricRequests') },
              ]}
            />

            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={!canUndo}
                    aria-label={t('aiConfig.starGraph.undoShortcutHint')}
                    className="h-9 w-9 shrink-0"
                    onClick={() => undo()}
                  >
                    <Undo2 className="h-3.5 w-3.5 shrink-0" />
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {t('aiConfig.starGraph.undoShortcutHint')}
              </TooltipContent>
            </Tooltip>

            {hasExpandableParents ? (
              <SplitButton
                variant="outline"
                size="sm"
                primaryActive={showAllChildren}
                matchTriggerWidth={!isCompactToolbar}
                primaryClassName={isCompactToolbar ? 'px-2.5' : undefined}
                primaryTooltip={
                  showAllChildren
                    ? t('aiConfig.starGraph.collapseLowFreq')
                    : t('aiConfig.starGraph.expandAllTasks')
                }
                primaryAriaLabel={
                  showAllChildren
                    ? t('aiConfig.starGraph.collapseLowFreq')
                    : t('aiConfig.starGraph.expandAllTasks')
                }
                menuLabel={t('aiConfig.starGraph.layoutActionsMenu')}
                onClick={handleToggleShowAllChildren}
                menuContent={
                  <>
                    <DropdownMenuItem onSelect={handleToggleShowAllChildren}>
                      {showAllChildren ? (
                        <ListCollapse className="mr-2 h-4 w-4 shrink-0" />
                      ) : (
                        <ListTree className="mr-2 h-4 w-4 shrink-0" />
                      )}
                      <span className="truncate">
                        {showAllChildren
                          ? t('aiConfig.starGraph.collapseLowFreq')
                          : t('aiConfig.starGraph.expandAllTasks')}
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        rearrangeLayout(isNarrow);
                        requestFitCamera();
                      }}
                    >
                      <Sparkles className="mr-2 h-4 w-4 shrink-0" />
                      <span className="truncate">{t('aiConfig.starGraph.rearrangeLayout')}</span>
                    </DropdownMenuItem>
                  </>
                }
              >
                {showAllChildren ? (
                  <ListCollapse className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <ListTree className="h-3.5 w-3.5 shrink-0" />
                )}
                {!isCompactToolbar && (
                  <span className="truncate">
                    {showAllChildren
                      ? t('aiConfig.starGraph.collapseLowFreq')
                      : t('aiConfig.starGraph.expandAllTasks')}
                  </span>
                )}
              </SplitButton>
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size={isCompactToolbar ? 'icon' : 'sm'}
                    className={cn('h-9 text-xs', isCompactToolbar ? 'w-9 shrink-0' : 'gap-1.5')}
                    aria-label={t('aiConfig.starGraph.rearrangeLayout')}
                    onClick={() => {
                      rearrangeLayout(isNarrow);
                      requestFitCamera();
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    {!isCompactToolbar && (
                      <span className="truncate">{t('aiConfig.starGraph.rearrangeLayout')}</span>
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">{t('aiConfig.starGraph.autoLayout')}</TooltipContent>
              </Tooltip>
            )}

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  aria-label={
                    isFullscreen
                      ? t('aiConfig.starGraph.exitFullscreen')
                      : t('aiConfig.starGraph.fullscreen')
                  }
                  onClick={() => {
                    pendingFitAfterResizeRef.current = true;
                    setIsFullscreen((v) => !v);
                  }}
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-4 w-4" />
                  ) : (
                    <Maximize2 className="h-4 w-4" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {isFullscreen
                  ? t('aiConfig.starGraph.exitFullscreen')
                  : t('aiConfig.starGraph.fullscreen')}
              </TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* 旧版 Core 不支持图谱保存的降级提示（P-17：识别缺失字段后 UI 降级而非保存时才报错） */}
        {isGraphUnsupported && (
          <div className="flex items-center gap-1.5 border-b border-border/30 bg-amber-500/10 px-3 sm:px-4 py-1.5 text-xs text-amber-600 dark:text-amber-400">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0">{t('aiConfig.starGraph.unsupportedBackendHint')}</span>
          </div>
        )}

        {/* 主配置缺失告警（存在已删除的配置文件引用，须重新选择或移除节点） */}
        {invalidConfigHubs.missingPrimary.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/30 bg-destructive/10 px-3 sm:px-4 py-1.5 text-xs text-destructive">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <Tooltip openOnClick={false}>
                <TooltipTrigger asChild>
                  <span className="truncate">
                    {t('aiConfig.starGraph.missingPrimaryBanner', {
                      names: invalidConfigHubs.missingPrimary
                        .map((item) => item.primary)
                        .join('、'),
                    })}
                  </span>
                </TooltipTrigger>
                <TooltipContent className="max-w-sm break-words">
                  {invalidConfigHubs.missingPrimary.map((item) => item.primary).join(', ')}
                </TooltipContent>
              </Tooltip>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 border-destructive/40 px-2 text-[11px] text-destructive hover:bg-destructive/10"
                onClick={() => focusHubById(invalidConfigHubs.missingPrimary[0].nodeId)}
              >
                {t('aiConfig.starGraph.locateHubBtn')}
              </Button>
              {invalidConfigHubs.missingPrimary[0].connectedTaskCount === 0 &&
                draftGraph.nodes.length > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 border-destructive/40 px-2 text-[11px] text-destructive hover:bg-destructive/10"
                    onClick={() => {
                      removeHubNode(invalidConfigHubs.missingPrimary[0].nodeId);
                      requestFitCamera();
                    }}
                  >
                    {t('aiConfig.starGraph.removeInvalidHubBtn')}
                  </Button>
                )}
            </div>
          </div>
        )}

        {/* 备用配置缺失告警（运行时已忽略，保存时也会自动剥离；同时提供定位与一键清理） */}
        {invalidConfigHubs.missingSecondary.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/30 bg-amber-500/10 px-3 sm:px-4 py-1.5 text-xs text-amber-700 dark:text-amber-300">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <Tooltip openOnClick={false}>
                <TooltipTrigger asChild>
                  <span className="truncate">
                    {t('aiConfig.starGraph.missingSecondaryBanner', {
                      names: invalidConfigHubs.missingSecondary
                        .map((item) => item.secondary)
                        .join('、'),
                    })}
                  </span>
                </TooltipTrigger>
                <TooltipContent className="max-w-sm break-words">
                  {invalidConfigHubs.missingSecondary.map((item) => item.secondary).join(', ')}
                </TooltipContent>
              </Tooltip>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 border-amber-500/40 px-2 text-[11px] text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
                onClick={() => focusHubById(invalidConfigHubs.missingSecondary[0].nodeId)}
              >
                {t('aiConfig.starGraph.locateHubBtn')}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 border-amber-500/40 px-2 text-[11px] text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
                onClick={() => {
                  clearMissingSecondaries();
                }}
              >
                {t('aiConfig.starGraph.cleanInvalidSecondaryBtn')}
              </Button>
            </div>
          </div>
        )}

        {/* 未配置 '+' 星核提示条 / 未保存提示条 */}
        {(unconfiguredHubIds.length > 0 || isGraphDirty) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 bg-amber-500/10 px-3 sm:px-4 py-1.5 text-xs text-amber-700 dark:text-amber-300">
            {unconfiguredHubIds.length > 0 ? (
              <>
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t('aiConfig.starGraph.unconfiguredHubBlocked')}</span>
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 border-amber-500/40 px-2 text-[11px] shrink-0 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
                    onClick={() => focusHubById(unconfiguredHubIds[0])}
                  >
                    {t('aiConfig.starGraph.locateHubBtn')}
                  </Button>
                  {isGraphDirty && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 border-amber-500/40 px-2 text-[11px] shrink-0 gap-1 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
                      onClick={() => discardDraftChanges()}
                    >
                      <Eraser className="h-3 w-3 shrink-0" />
                      {t('aiConfig.starGraph.discardDraft')}
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 font-medium min-w-0">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t('aiConfig.starGraph.unsavedDraftHint')}</span>
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-6 border-amber-500/40 px-2 text-[11px] shrink-0 gap-1 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
                  onClick={() => discardDraftChanges()}
                >
                  <Eraser className="h-3 w-3 shrink-0" />
                  {t('aiConfig.starGraph.discardDraft')}
                </Button>
              </>
            )}
          </div>
        )}

        {/* 全局用量相对占比分布条（仅存在非零统计时展示，悬停/点击联动对应任务节点） */}
        {hasAnyGraphUsage && rankedActiveSatellites.length > 0 && (
          <div
            data-star-strip="true"
            className="border-b border-border/30 bg-muted/15 px-3 sm:px-4 py-2 space-y-1.5"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex items-center gap-1.5 shrink-0 text-[11px]">
                <span className="text-muted-foreground">
                  {t('aiConfig.starGraph.usageShareTitle')}
                </span>
                <span className="font-semibold tabular-nums text-foreground">
                  {usageMetric === 'tokens'
                    ? `${formatTokens(layout.totalMetric)} tok`
                    : t('aiConfig.starGraph.requestsShort', {
                        count: layout.totalMetric.toLocaleString(),
                      })}
                </span>
              </div>

              <div className="flex h-2.5 flex-1 min-w-0 items-stretch gap-[2px] overflow-hidden rounded-full bg-foreground/10 p-[1.5px]">
                {rankedActiveSatellites.map((sat) => {
                  const title = resolveKindTitle(sat.kind, tr);
                  const valLabel =
                    usageMetric === 'tokens'
                      ? formatTokens(sat.tokens)
                      : t('aiConfig.starGraph.requestsShort', {
                          count: sat.requests.toLocaleString(),
                        });
                  const shareStr = formatUsageShare(sat.usageShare);
                  const color = resolveSatelliteAccentColor(sat.kind, sat.isDetachedChild);
                  const activeFocusId = stripHoveredSatId ?? canvasHoveredSatId;
                  const isActive = activeFocusId === sat.id;
                  const isOtherDimmed = Boolean(activeFocusId && activeFocusId !== sat.id);
                  return (
                    <Tooltip key={`bar-${sat.id}`} delayDuration={120}>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-label={`${title} ${valLabel} ${shareStr}`}
                          style={{
                            flexGrow: sat.usageShare,
                            flexBasis: 0,
                            minWidth: 5,
                            backgroundColor: color,
                          }}
                          onMouseEnter={() => setStripHoveredSatId(sat.id)}
                          onMouseLeave={() => setStripHoveredSatId(null)}
                          onFocus={() => setStripHoveredSatId(sat.id)}
                          onBlur={() => setStripHoveredSatId(null)}
                          onClick={() => handleFocusSatelliteFromStrip(sat)}
                          className={cn(
                            'h-full rounded-full transition-opacity duration-150 cursor-pointer focus:outline-none',
                            isOtherDimmed ? 'opacity-35' : 'opacity-95 hover:opacity-100',
                            isActive && 'opacity-100 brightness-110',
                          )}
                        />
                      </TooltipTrigger>
                      <TooltipContent side="bottom" className="text-xs tabular-nums">
                        {title} · {valLabel} ({shareStr})
                      </TooltipContent>
                    </Tooltip>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1 min-w-0">
              {rankedActiveSatellites.slice(0, 5).map((sat) => {
                const title = resolveKindTitle(sat.kind, tr);
                const valLabel =
                  usageMetric === 'tokens'
                    ? formatTokens(sat.tokens)
                    : t('aiConfig.starGraph.requestsShort', {
                        count: sat.requests.toLocaleString(),
                      });
                const shareStr = formatUsageShare(sat.usageShare);
                const color = resolveSatelliteAccentColor(sat.kind, sat.isDetachedChild);
                const activeFocusId = stripHoveredSatId ?? canvasHoveredSatId;
                const isActive = activeFocusId === sat.id || openSatPopoverId === sat.id;
                return (
                  <Tooltip key={`chip-${sat.id}`} delayDuration={120}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onMouseEnter={() => setStripHoveredSatId(sat.id)}
                        onMouseLeave={() => setStripHoveredSatId(null)}
                        onClick={() => handleFocusSatelliteFromStrip(sat)}
                        className={cn(
                          'inline-flex max-w-[180px] items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[11px] transition-colors cursor-pointer',
                          isActive
                            ? 'border-primary/55 bg-primary/10 text-foreground'
                            : 'border-transparent bg-foreground/[0.04] text-muted-foreground hover:bg-foreground/[0.08] hover:text-foreground',
                        )}
                      >
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: color }}
                        />
                        <span className="truncate text-foreground/90">{title}</span>
                        <span className="font-semibold tabular-nums text-foreground shrink-0">
                          {shareStr}
                        </span>
                        <span className="hidden sm:inline text-[10px] tabular-nums text-muted-foreground shrink-0">
                          {valLabel}
                        </span>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="text-xs tabular-nums">
                      {title} · {valLabel} ({shareStr})
                    </TooltipContent>
                  </Tooltip>
                );
              })}
              {rankedActiveSatellites.length > 5 && (
                <span className="px-1.5 text-[10px] text-muted-foreground shrink-0">
                  {t('aiConfig.starGraph.usageShareOthers', {
                    count: rankedActiveSatellites.length - 5,
                  })}
                </span>
              )}
            </div>
          </div>
        )}

        {/* 星型交互画布视口 */}
        <div
          ref={viewportRef}
          data-star-canvas="true"
          onPointerDown={handlePointerDownCanvas}
          style={{
            backgroundImage:
              'radial-gradient(hsl(var(--muted-foreground) / 0.18) 1px, transparent 1px)',
            backgroundSize: `${Math.max(12, Math.round(22 * camera.zoom))}px ${Math.max(12, Math.round(22 * camera.zoom))}px`,
            backgroundPosition: `${Math.round(camera.x)}px ${Math.round(camera.y)}px`,
          }}
          className={cn(
            'relative w-full select-none overflow-hidden',
            isSelectMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing',
            isFullscreen
              ? 'flex-1 min-h-0 overscroll-contain touch-none'
              : 'h-[380px] md:h-auto md:flex-1 md:min-h-[360px] touch-pan-y',
          )}
        >
          {/* 画布空白区右键选单：作为底层兄弟元素挂载，不拦截节点/浮层/缩放栏事件 */}
          <ContextMenu
            onOpenChange={(next) => {
              if (next) {
                setOpenHubPopoverId(null);
                setOpenSatPopoverId(null);
                setAddHubPopoverOpen(false);
              }
            }}
          >
            <ContextMenuTrigger asChild>
              <div
                className="absolute inset-0"
                onContextMenu={(e) => {
                  contextMenuWorldPosRef.current = clientToWorld(e.clientX, e.clientY);
                }}
                onPointerDown={(e) => {
                  if (e.pointerType !== 'mouse' && activeTouchesRef.current.size === 0) {
                    contextMenuWorldPosRef.current = clientToWorld(e.clientX, e.clientY);
                  }
                }}
              />
            </ContextMenuTrigger>
            <ContextMenuContent className="w-52">
              <ContextMenuItem onSelect={handleCreateConfigFromContextMenu}>
                <Plus className="mr-2 h-4 w-4 shrink-0" />
                <span className="truncate">{t('aiConfig.openaiConfig.createNew')}</span>
              </ContextMenuItem>
              <ContextMenuSub>
                <ContextMenuSubTrigger>
                  <FolderPlus className="mr-2 h-4 w-4 shrink-0" />
                  <span className="truncate">{t('aiConfig.starGraph.addExistingConfig')}</span>
                </ContextMenuSubTrigger>
                <ContextMenuSubContent
                  sideOffset={6}
                  collisionPadding={12}
                  className="w-72 max-w-[min(19rem,calc(100vw-2rem))]"
                  onWheel={(e) => e.stopPropagation()}
                >
                  <div className="max-h-72 overflow-y-auto space-y-0.5">
                    {allConfigsList.length === 0 ? (
                      <ContextMenuItem disabled className="text-xs text-muted-foreground">
                        {t('aiConfig.taskConfig.emptyHint')}
                      </ContextMenuItem>
                    ) : (
                      allConfigsList.map((cfg) => {
                        const inGraph = usedPrimarySet.has(cfg.name);
                        return (
                          <ContextMenuItem
                            key={cfg.name}
                            disabled={inGraph}
                            onSelect={() => handleAddExistingFromContextMenu(cfg.name)}
                            className="flex items-center gap-2 py-1.5"
                          >
                            <ModelBrandIcon
                              modelName={cfg.model_name}
                              provider={cfg.provider}
                              size={16}
                            />
                            <div className="min-w-0 flex-1">
                              <TruncatedText
                                text={cfg.config_name}
                                className="text-sm font-medium"
                              />
                              <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                                <span className="inline-flex shrink-0 items-center gap-1 text-[10px] text-muted-foreground">
                                  <ProviderBrandIcon
                                    provider={cfg.provider}
                                    size={10}
                                    className="shrink-0"
                                  />
                                  {getProviderLabel(cfg.provider)}
                                </span>
                                <TruncatedText
                                  text={cfg.model_name}
                                  className="text-[10px] text-muted-foreground"
                                />
                              </div>
                            </div>
                            {inGraph && (
                              <Badge
                                variant="outline"
                                className="h-4 shrink-0 px-1 text-[10px] font-normal"
                              >
                                {t('aiConfig.starGraph.alreadyInGraph')}
                              </Badge>
                            )}
                          </ContextMenuItem>
                        );
                      })
                    )}
                  </div>
                </ContextMenuSubContent>
              </ContextMenuSub>
            </ContextMenuContent>
          </ContextMenu>

          {/* 批量选中快捷连接悬浮条 */}
          {selectedTaskIds.size > 0 && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute left-3 right-3 top-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:max-w-[92%] z-30 flex flex-wrap items-center gap-1.5 rounded-xl border border-primary/45 bg-background/90 px-3 py-2 shadow-lg backdrop-blur-md"
            >
              <Badge className="h-5 px-1.5 text-[11px] shrink-0">
                {t('aiConfig.starGraph.batchSelectedCount', { count: selectedTaskIds.size })}
              </Badge>
              <span className="text-xs text-muted-foreground shrink-0">
                {t('aiConfig.starGraph.batchConnectTo')}
              </span>
              <div className="flex flex-wrap items-center gap-1 min-w-0">
                {draftGraph.nodes.map((hub) => {
                  const cfg = hub.primary ? configByName.get(hub.primary) : undefined;
                  return (
                    <button
                      key={hub.id}
                      type="button"
                      onClick={() => {
                        connectTasksBatchToHub(Array.from(selectedTaskIds), hub.id);
                        setSelectedTaskIds(new Set());
                        setIsSelectMode(false);
                      }}
                      className="inline-flex max-w-[150px] items-center gap-1.5 rounded-lg border border-border/60 bg-muted/40 px-2 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary hover:bg-primary/10"
                    >
                      {cfg ? (
                        <ModelBrandIcon
                          modelName={cfg.model_name}
                          provider={cfg.provider}
                          size={14}
                        />
                      ) : (
                        <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border border-dashed border-primary/60 text-[10px] text-primary">
                          +
                        </span>
                      )}
                      <span className="truncate">{hubLabel(hub)}</span>
                    </button>
                  );
                })}
              </div>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={t('common.cancel')}
                    onClick={() => {
                      setSelectedTaskIds(new Set());
                      setIsSelectMode(false);
                    }}
                    className="ml-auto inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom">{t('common.cancel')}</TooltipContent>
              </Tooltip>
            </div>
          )}

          {/* SVG 连线层 */}
          <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
            <g transform={`translate(${camera.x}, ${camera.y}) scale(${camera.zoom})`}>
              {/* 拖拽节点或拉线接近配置星核时的感应光晕 */}
              {(wireDrag || draggingHoverHub || nodeDragRef.current?.kind === 'satellite') &&
                layout.hubs.map((hub) => {
                  const isTarget = dropTargetHubId === hub.node.id;
                  return (
                    <rect
                      key={`drop-halo-${hub.node.id}`}
                      x={hub.x - HUB_CARD_HALF_W - 18}
                      y={hub.y - hubHalfH - 18}
                      width={(HUB_CARD_HALF_W + 18) * 2}
                      height={(hubHalfH + 18) * 2}
                      rx={24}
                      fill={isTarget ? 'hsl(var(--primary) / 0.08)' : 'none'}
                      stroke={isTarget ? 'hsl(var(--primary) / 0.65)' : 'hsl(var(--border) / 0.35)'}
                      strokeWidth={isTarget ? 2 : 1}
                      strokeDasharray="6 5"
                    />
                  );
                })}

              {/* 1) 一级核心任务 & 已独立改绑子节点 ──▶ 中心配置星核 */}
              {layout.satellites.map((sat) => {
                if (sat.visualParentTaskId) return null;
                const hub = hubById.get(sat.hubId);
                if (!hub) return null;
                const angle = Math.atan2(hub.y - sat.y, hub.x - sat.x);
                const ringR = sat.radius + SATELLITE_RING_OUTSET;
                const sx = sat.x + Math.cos(angle) * ringR;
                const sy = sat.y + Math.sin(angle) * ringR;
                const targetPt = rectBoundaryPoint(
                  hub.x,
                  hub.y,
                  HUB_CARD_HALF_W,
                  hubHalfH,
                  sat.x,
                  sat.y,
                );
                const isMainChat = sat.kind.id === 'chat';
                const isAutonomy = sat.kind.id === 'autonomy';
                const isPlaceholderHub = !hub.node.primary;
                const isFocus =
                  hoveredHubId === hub.node.id ||
                  openHubPopoverId === hub.node.id ||
                  openSatPopoverId === sat.id ||
                  stripHoveredSatId === sat.id ||
                  selectedTaskIds.has(sat.id);
                const isDim =
                  Boolean(hoveredHubId && hoveredHubId !== hub.node.id) ||
                  Boolean(stripHoveredSatId && stripHoveredSatId !== sat.id) ||
                  Boolean(wireDrag && !wireDrag.sourceTaskIds.includes(sat.id));

                const accentStroke = resolveSatelliteAccentColor(sat.kind, sat.isDetachedChild);
                const strokeColor = isMainChat
                  ? 'hsl(var(--primary))'
                  : isAutonomy
                    ? '#f59e0b'
                    : sat.isDetachedChild
                      ? 'hsl(199 89% 48% / 0.78)'
                      : isFocus
                        ? accentStroke
                        : sat.usageShare >= 0.05
                          ? accentStroke
                          : 'hsl(var(--muted-foreground) / 0.42)';

                const usageWeightedWidth =
                  sat.usageShare > 0 ? 1.45 + Math.sqrt(sat.usageShare) * 1.65 : 1.3;
                const finalStrokeWidth = isFocus
                  ? Math.max(2.2, usageWeightedWidth + 0.35)
                  : isMainChat || isAutonomy
                    ? Math.max(2, usageWeightedWidth)
                    : usageWeightedWidth;

                return (
                  <path
                    key={`edge-hub-${sat.id}-${hub.node.id}`}
                    d={buildCurvedRayPath(sx, sy, targetPt.x, targetPt.y)}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={finalStrokeWidth}
                    strokeDasharray={isPlaceholderHub ? '5 5' : undefined}
                    opacity={
                      isDim
                        ? 0.18
                        : sat.usageShare >= 0.05 || isFocus || isMainChat || isAutonomy
                          ? 0.92
                          : 0.72
                    }
                  />
                );
              })}

              {/* 2) 二级跟随子节点 ──▶ 所属一级母节点 */}
              {layout.satellites.map((sat) => {
                if (!sat.visualParentTaskId) return null;
                const parentSat = satById.get(sat.visualParentTaskId);
                if (!parentSat) return null;
                const angle = Math.atan2(parentSat.y - sat.y, parentSat.x - sat.x);
                const sx = sat.x + Math.cos(angle) * (sat.radius + SATELLITE_RING_OUTSET);
                const sy = sat.y + Math.sin(angle) * (sat.radius + SATELLITE_RING_OUTSET);
                const px =
                  parentSat.x - Math.cos(angle) * (parentSat.radius + SATELLITE_RING_OUTSET);
                const py =
                  parentSat.y - Math.sin(angle) * (parentSat.radius + SATELLITE_RING_OUTSET);
                const isFocus =
                  openSatPopoverId === sat.id ||
                  openSatPopoverId === parentSat.id ||
                  stripHoveredSatId === sat.id ||
                  hoveredHubId === sat.hubId ||
                  selectedTaskIds.has(sat.id);
                const isDim =
                  Boolean(hoveredHubId && hoveredHubId !== sat.hubId) ||
                  Boolean(stripHoveredSatId && stripHoveredSatId !== sat.id);

                return (
                  <path
                    key={`edge-parent-${sat.id}-${parentSat.id}`}
                    d={buildCurvedRayPath(sx, sy, px, py, 0.05)}
                    fill="none"
                    stroke={
                      isFocus ? 'hsl(var(--primary) / 0.75)' : 'hsl(var(--muted-foreground) / 0.42)'
                    }
                    strokeWidth={isFocus ? 1.8 : 1.35}
                    strokeDasharray="4 4"
                    opacity={isDim ? 0.18 : 1}
                  />
                );
              })}

              {/* 单选/多选拉线或节点拖向配置星核时的实时批量预览连线 */}
              {wireDrag?.sourceTaskIds.map((srcId) => {
                const srcSat = satById.get(srcId);
                if (!srcSat) return null;
                return (
                  <path
                    key={`wire-preview-${srcId}`}
                    d={buildCurvedRayPath(srcSat.x, srcSat.y, wireDrag.currX, wireDrag.currY)}
                    fill="none"
                    stroke="hsl(var(--primary))"
                    strokeWidth={2.4}
                    strokeDasharray="6 4"
                  />
                );
              })}
              {draggingHoverHub &&
                draggingSatList.map((srcSat) => (
                  <path
                    key={`drop-preview-${srcSat.id}`}
                    d={buildCurvedRayPath(
                      srcSat.x,
                      srcSat.y,
                      draggingHoverHub.x,
                      draggingHoverHub.y,
                    )}
                    fill="none"
                    stroke="hsl(var(--primary))"
                    strokeWidth={2.3}
                    strokeDasharray="6 4"
                  />
                ))}
            </g>
          </svg>

          {/* HTML 节点层 */}
          <div
            style={{
              transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`,
              transformOrigin: '0 0',
            }}
            className="absolute left-0 top-0 h-0 w-0"
          >
            {layout.hubs.map((hub) => (
              <div
                key={hub.node.id}
                onMouseEnter={() => setHoveredHubId(hub.node.id)}
                onMouseLeave={() => setHoveredHubId(null)}
              >
                <StarHubCard
                  t={t}
                  item={hub}
                  allConfigsList={allConfigsList}
                  configByName={configByName}
                  hasLoadedConfigs={hasLoadedConfigs}
                  metric={usageMetric}
                  hasAnyGraphUsage={hasAnyGraphUsage}
                  halfHeight={hubHalfH}
                  isHighDefault={hub.node.id === highDefaultHubId}
                  isLowDefault={hub.node.id === lowDefaultHubId}
                  isHighlighted={
                    hoveredHubId === hub.node.id ||
                    openHubPopoverId === hub.node.id ||
                    selectedHubId === hub.node.id ||
                    Boolean(
                      stripHoveredSatId && satById.get(stripHoveredSatId)?.hubId === hub.node.id,
                    )
                  }
                  isDropTarget={dropTargetHubId === hub.node.id}
                  isUnconfiguredBlocked={unconfiguredHubIds.includes(hub.node.id)}
                  isDragging={activeDraggingIds.has(hub.node.id)}
                  canRemove={draftGraph.nodes.length > 1}
                  popoverOpen={openHubPopoverId === hub.node.id}
                  onActivateHub={(hubId) => setSelectedHubId(hubId)}
                  onPopoverOpenChange={(next) => {
                    if (suppressNextClickRef.current) return;
                    setOpenHubPopoverId(next ? hub.node.id : null);
                    if (next) {
                      setSelectedHubId(hub.node.id);
                      setOpenSatPopoverId(null);
                      if (!showAllChildren) collapseExpandedParents();
                    }
                  }}
                  onPointerDownHub={handlePointerDownHub}
                  onSelectPrimary={assignHubPrimary}
                  onSelectSecondary={assignHubSecondary}
                  onRequestCreateForHub={handleRequestCreateForHub}
                  onOpenEditConfig={onOpenEditConfig}
                  onRequestRemoveHub={handleRequestRemoveHub}
                />
              </div>
            ))}

            {layout.satellites.map((sat) => {
              const hub = hubById.get(sat.hubId);
              if (!hub) return null;
              const visualParent = sat.visualParentTaskId
                ? satById.get(sat.visualParentTaskId)
                : undefined;
              const logicalParent = sat.parentTaskId ? satById.get(sat.parentTaskId) : undefined;
              const anchorX = visualParent ? visualParent.x : hub.x;
              const anchorY = visualParent ? visualParent.y : hub.y;

              return (
                <StarSatelliteBubble
                  key={sat.id}
                  t={t}
                  tr={tr}
                  satellite={sat}
                  anchorX={anchorX}
                  anchorY={anchorY}
                  parentTitle={logicalParent ? resolveKindTitle(logicalParent.kind, tr) : undefined}
                  preferredPopoverSide={pickNonOverlappingPopoverSide(sat, hub.x, hub.y)}
                  hubNodes={draftGraph.nodes}
                  configByName={configByName}
                  metric={usageMetric}
                  borderRadius={borderRadius}
                  hasAnyGraphUsage={hasAnyGraphUsage}
                  isHighlighted={openSatPopoverId === sat.id}
                  isStripFocused={stripHoveredSatId === sat.id}
                  isBatchSelected={selectedTaskIds.has(sat.id)}
                  isParentDropTarget={dropTargetParentId === sat.id}
                  isDimmed={
                    Boolean(hoveredHubId && hoveredHubId !== sat.hubId) ||
                    Boolean(stripHoveredSatId && stripHoveredSatId !== sat.id)
                  }
                  isDragging={activeDraggingIds.has(sat.id)}
                  popoverOpen={openSatPopoverId === sat.id}
                  onHoverChange={setCanvasHoveredSatId}
                  onSelectSatellite={handleSelectSatellite}
                  onToggleExpandParent={toggleExpandParent}
                  onPopoverOpenChange={(next) => {
                    if (suppressNextClickRef.current) return;
                    setOpenSatPopoverId(next ? sat.id : null);
                    if (next) {
                      setOpenHubPopoverId(null);
                      setSelectedHubId(null);
                    }
                  }}
                  onPointerDownSatellite={handlePointerDownSatellite}
                  onPointerDownWireHandle={handlePointerDownWireHandle}
                  onConnectToHub={connectTaskToHub}
                  onReattachToParent={reattachChildToParent}
                />
              );
            })}
          </div>

          {/* Alt / Shift / Ctrl 框选矩形遮罩 */}
          {marqueeRect && (
            <div
              style={{
                left: marqueeRect.left,
                top: marqueeRect.top,
                width: marqueeRect.width,
                height: marqueeRect.height,
              }}
              className="pointer-events-none absolute z-40 rounded-md border border-primary bg-primary/12"
            />
          )}

          {/* 左下角图例（移动端紧凑宽度避免碰撞右下缩放栏） */}
          <div className="pointer-events-none absolute bottom-3 left-3 max-w-[calc(100%-156px)] flex flex-wrap items-center gap-2 rounded-xl border border-border/50 bg-background/75 px-2.5 sm:px-3 py-1.5 text-[11px] text-muted-foreground backdrop-blur-md">
            <span className="inline-flex items-center gap-1 text-primary font-medium truncate">
              <MessageSquare className="h-3 w-3 shrink-0" />
              <span className="truncate">{t('aiConfig.starGraph.legendMainChat')}</span>
            </span>
            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium truncate">
              <Compass className="h-3 w-3 shrink-0" />
              <span className="truncate">{t('aiConfig.starGraph.legendAutonomy')}</span>
            </span>
            {viewportSize.width >= 760 * uiScaleFactor && (
              <span className="truncate opacity-80">
                · {t('aiConfig.starGraph.legendSizeHint')}
              </span>
            )}
            {viewportSize.width >= 1040 * uiScaleFactor && (
              <span className="truncate opacity-75">
                ·{' '}
                {isFullscreen
                  ? t('aiConfig.starGraph.legendWheelFullscreenHint')
                  : t('aiConfig.starGraph.legendWheelInlineHint')}
              </span>
            )}
          </div>

          {/* 右下角缩放胶囊 */}
          <div
            className="absolute bottom-3 right-3 flex items-center gap-0.5 rounded-xl border border-border/50 bg-background/80 p-1 backdrop-blur-md"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => {
                cameraTouchedRef.current = true;
                setCamera((c) => ({
                  ...c,
                  zoom: Math.max(0.36, Number((c.zoom - 0.12).toFixed(2))),
                }));
              }}
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </Button>
            <Tooltip delayDuration={200}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={fitCameraToBounds}
                  className="min-w-[42px] px-1 text-center text-[11px] tabular-nums text-muted-foreground hover:text-foreground"
                >
                  {Math.round(camera.zoom * 100)}%
                </button>
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs">
                {isFullscreen
                  ? t('aiConfig.starGraph.legendWheelFullscreenHint')
                  : t('aiConfig.starGraph.legendWheelInlineHint')}
              </TooltipContent>
            </Tooltip>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => {
                cameraTouchedRef.current = true;
                setCamera((c) => ({
                  ...c,
                  zoom: Math.min(1.85, Number((c.zoom + 0.12).toFixed(2))),
                }));
              }}
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </Button>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label={t('aiConfig.starGraph.fitView')}
                  onClick={fitCameraToBounds}
                >
                  <Expand className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top">{t('aiConfig.starGraph.fitView')}</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {graphBody}

      {/* 移除仍挂有任务的星核：迁移目标选择 Dialog */}
      <Dialog
        open={removingHubState !== null}
        onOpenChange={(open) => {
          if (!open) setRemovingHubState(null);
        }}
      >
        <DialogContent className="sm:max-w-[440px] glass-card">
          <DialogHeader>
            <DialogTitle>{t('aiConfig.starGraph.removeHubTitle')}</DialogTitle>
            <DialogDescription>
              {t('aiConfig.starGraph.removeHubDesc', {
                name: removingHubState ? hubLabel(removingHubState.node) : '',
                count: removingHubState?.connectedCount ?? 0,
              })}
            </DialogDescription>
          </DialogHeader>
          {removingHubState && (
            <div className="space-y-2 py-1">
              <p className="text-xs font-medium text-muted-foreground">
                {t('aiConfig.starGraph.migrateTargetLabel')}
              </p>
              <Select
                value={removingHubState.migrateTargetId}
                onValueChange={(val) =>
                  setRemovingHubState((prev) => (prev ? { ...prev, migrateTargetId: val } : null))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {draftGraph.nodes
                    .filter((n) => n.id !== removingHubState.node.id)
                    .map((n) => (
                      <SelectItem key={n.id} value={n.id}>
                        {hubLabel(n)}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemovingHubState(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (removingHubState) {
                  removeHubNode(removingHubState.node.id, removingHubState.migrateTargetId);
                  setSelectedHubId((prev) => (prev === removingHubState.node.id ? null : prev));
                  setOpenHubPopoverId((prev) => (prev === removingHubState.node.id ? null : prev));
                  setRemovingHubState(null);
                  requestFitCamera();
                }
              }}
            >
              {t('aiConfig.starGraph.confirmMigrateAndRemove')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
