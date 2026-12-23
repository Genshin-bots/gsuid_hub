import {
  useState,
  useMemo,
  useEffect,
  useLayoutEffect,
  useCallback,
  useRef,
  type ChangeEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  TabButtonGroup,
  tabToolbarControlClass,
  tabToolbarIconButtonClass,
} from '@/components/ui/TabButtonGroup';
import { SearchableMenu } from '@/components/ui/searchable-menu';
import { PluginUsageBar } from '@/components/plugins/PluginUsageBar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { TruncatedText } from '@/components/ui/truncated-text';
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  Filter,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Database,
  X,
  PlusCircle,
  Download,
  Upload,
  FileSpreadsheet,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  databaseApi,
  getApiErrorMessage,
  type PluginDatabaseInfo,
  type DatabaseTableInfo,
  type PaginatedData,
} from '@/lib/api';
import { cn } from '@/lib/utils';
import { getDatabaseTableIcon } from '@/lib/databaseTableIcon';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { PinnedPage } from '@/components/layout/PinnedPage';

/** 表名放得下一行就用分段；会换行就收成和插件选择器一样的搜索列表。 */
function DatabaseTableNav({
  tables,
  value,
  onValueChange,
}: {
  tables: DatabaseTableInfo[];
  value: string;
  onValueChange: (value: string) => void;
}) {
  const { t } = useLanguage();
  const hostRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  const labelsKey = tables.map((table) => `${table.table_name}\0${table.label}`).join('\n');

  useLayoutEffect(() => {
    const host = hostRef.current;
    const probe = probeRef.current;
    if (!host || !probe) return;

    const measure = () => {
      const available = host.clientWidth;
      if (available <= 0) return;
      // 探针比真分段窄约 1px，提前两像素收起，避免差一像素又折行。
      setCollapsed(probe.scrollWidth > available - 2);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, [labelsKey]);

  return (
    <div ref={hostRef} className="relative col-span-2 min-w-0 w-full md:flex-1">
      {/* 外层 overflow-hidden 截断探针，避免未折叠态宽度的 w-max 撑出宿主，
          触发 .page-pinned-toolbar 的横向滚动条盖在下方表格顶部 */}
      <div
        aria-hidden
        className="pointer-events-none invisible absolute inset-x-0 top-0 overflow-hidden"
      >
        <div
          ref={probeRef}
          className="flex h-10 w-max flex-nowrap items-stretch gap-1 rounded-lg border px-0.5"
        >
          {tables.map((table) => {
            const TableIcon = getDatabaseTableIcon(table);
            return (
              <span
                key={table.table_name}
                className="inline-flex h-full items-center gap-2 whitespace-nowrap px-2.5 text-sm font-medium sm:px-4"
              >
                <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center">
                  <TableIcon className="h-4 w-4" />
                </span>
                {table.label}
              </span>
            );
          })}
        </div>
      </div>
      {collapsed ? (
        <SearchableMenu
          appearance="outline"
          width="trigger"
          align="start"
          className="w-full max-w-full sm:w-[16rem]"
          placeholder={t('database.selectTable')}
          placeholderIcon={<Database className="h-4 w-4" />}
          searchPlaceholder={t('database.searchTable')}
          emptyText={t('database.noMatchingTable')}
          value={value}
          onValueChange={onValueChange}
          items={tables.map((table) => {
            const TableIcon = getDatabaseTableIcon(table);
            return {
              value: table.table_name,
              label: table.label,
              keywords: [table.label, table.table_name],
              icon: <TableIcon className="h-4 w-4" />,
            };
          })}
        />
      ) : (
        <TabButtonGroup
          options={tables.map((table) => {
            const TableIcon = getDatabaseTableIcon(table);
            return {
              value: table.table_name,
              label: table.label,
              icon: <TableIcon className="w-4 h-4" />,
            };
          })}
          value={value}
          onValueChange={onValueChange}
        />
      )}
    </div>
  );
}

export default function DatabasePage() {
  const { t } = useLanguage();
  const [plugins, setPlugins] = useState<PluginDatabaseInfo[]>([]);
  const [selectedPluginId, setSelectedPluginId] = useState<string>('');
  const [activeTable, setActiveTable] = useState<string>('');
  const [tableMetadata, setTableMetadata] = useState<DatabaseTableInfo | null>(null);
  const [data, setData] = useState<PaginatedData | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterColumn, setFilterColumn] = useState<string>('');
  const [filterValue, setFilterValue] = useState('');
  const [filters, setFilters] = useState<{ column: string; value: string }[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [editingItem, setEditingItem] = useState<Record<string, unknown> | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [importStep, setImportStep] = useState<0 | 1 | 2 | 3 | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [confirmName, setConfirmName] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, _setPerPage] = useState(20);
  // 移动端卡片行展开态，key 为主键值
  const [expandedRowKeys, setExpandedRowKeys] = useState<Set<string>>(new Set());

  // 上次真正发给后端的查询。翻页 / 刷新 / 增删改必须复用它，
  // 不能读搜索框的即时值（用户可能改了字但还没点搜索）。
  const appliedQueryRef = useRef<{
    search?: string;
    filterColumns?: string[];
    filterValues?: string[];
  }>({});

  // Floating horizontal scrollbar refs and state
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const floatingScrollbarRef = useRef<HTMLDivElement>(null);
  const floatingThumbRef = useRef<HTMLDivElement>(null);
  const thumbDragRef = useRef<{ startX: number; startLeft: number } | null>(null);
  const [showFloatingBar, setShowFloatingBar] = useState(false);
  const [floatingBarStyle, setFloatingBarStyle] = useState<React.CSSProperties>({});
  // 右侧是否还有隐藏列（scrollLeft < maxScroll）：此时有内容滑在固定操作列下方，
  // 固定列左侧的渐变遮罩 + 分层阴影据此一并切换，提示用户「这边还有更多列」；
  // 有溢出时初始 scrollLeft=0 也为 true——正是最需要提示的时刻，滚到最右后自动退场
  const [hasMoreRight, setHasMoreRight] = useState(false);

  const selectedPlugin = useMemo(() => {
    return plugins.find((p) => p.plugin_id === selectedPluginId);
  }, [plugins, selectedPluginId]);

  const fetchPlugins = useCallback(async () => {
    try {
      setIsLoading(true);
      const pluginData = await databaseApi.getPlugins();
      setPlugins(pluginData);
      if (pluginData.length > 0) {
        setSelectedPluginId(pluginData[0].plugin_id);
      }
    } catch (error) {
      console.error('Failed to fetch plugins:', error);
      toast.error(t('database.loadPluginsFailed') || 'Unable to load plugin list');
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchPlugins();
  }, [fetchPlugins]);

  useEffect(() => {
    if (selectedPlugin && selectedPlugin.tables.length > 0) {
      setActiveTable(selectedPlugin.tables[0].table_name);
    } else {
      setActiveTable('');
    }
  }, [selectedPlugin]);

  useEffect(() => {
    if (activeTable) {
      // 切换表时重置搜索和筛选状态
      setSearchTerm('');
      setFilterColumn('');
      setFilterValue('');
      setFilters([]);
      setCurrentPage(1);
      setImportStep(null);
      setImportFile(null);
      setConfirmName('');
      setImportMode('merge');
      setExpandedRowKeys(new Set());
      appliedQueryRef.current = {};

      fetchTableMetadata(activeTable);
      fetchTableData(activeTable, 1, perPage);
    }
  }, [activeTable]);

  // 浮动条不是原生滚动容器：只有表格真正滚动，滑块位置单向跟随 scrollLeft。
  // 两个原生滚动容器互相回写时，滞后的 scroll 事件会把拖动中的滑块拽回，导致跳变
  const syncFloatingThumb = useCallback(() => {
    const el = tableContainerRef.current;
    const track = floatingScrollbarRef.current;
    const thumb = floatingThumbRef.current;
    if (!el || !track || !thumb) return;
    const trackW = track.clientWidth;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const thumbW = Math.max(24, (trackW * el.clientWidth) / el.scrollWidth);
    const ratio = maxScroll > 0 ? el.scrollLeft / maxScroll : 0;
    thumb.style.width = `${thumbW}px`;
    thumb.style.transform = `translateX(${ratio * (trackW - thumbW)}px)`;
  }, []);

  // 拖动距离按「表格可滚距离 / 滑块可移动距离」换算成 scrollLeft
  const scrollPerThumbPx = useCallback(() => {
    const el = tableContainerRef.current;
    const track = floatingScrollbarRef.current;
    const thumb = floatingThumbRef.current;
    if (!el || !track || !thumb) return 0;
    const free = track.clientWidth - thumb.offsetWidth;
    return free > 0 ? (el.scrollWidth - el.clientWidth) / free : 0;
  }, []);

  const handleThumbPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const el = tableContainerRef.current;
    if (!el || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    thumbDragRef.current = { startX: e.clientX, startLeft: el.scrollLeft };
  }, []);

  const handleThumbPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = thumbDragRef.current;
      const el = tableContainerRef.current;
      if (!drag || !el) return;
      el.scrollLeft = drag.startLeft + (e.clientX - drag.startX) * scrollPerThumbPx();
    },
    [scrollPerThumbPx],
  );

  const handleThumbPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    thumbDragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }, []);

  // 点轨道空白处：让滑块中心跳到点击位置
  const handleTrackPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const el = tableContainerRef.current;
      const thumb = floatingThumbRef.current;
      if (!el || !thumb || e.button !== 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const target = e.clientX - rect.left - e.currentTarget.clientLeft - thumb.offsetWidth / 2;
      el.scrollLeft = target * scrollPerThumbPx();
    },
    [scrollPerThumbPx],
  );

  const handleFloatingWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    const el = tableContainerRef.current;
    if (el) el.scrollLeft += e.deltaX || e.deltaY;
  }, []);

  const handleTableScroll = useCallback(() => {
    const el = tableContainerRef.current;
    if (!el) return;
    syncFloatingThumb();
    // 同步「右侧还有隐藏列」状态（同值 setState 会被 React 跳过，不会造成额外重渲染；
    // 1px 容差消化缩放/HiDPI 的亚像素舍入）
    const canRight = el.scrollLeft < el.scrollWidth - el.clientWidth - 1;
    setHasMoreRight((prev) => (prev === canRight ? prev : canRight));
  }, [syncFloatingThumb]);

  // Measure table dimensions, detect horizontal scroll need, and update fixed bar position
  useEffect(() => {
    let rafId = 0;

    const measure = () => {
      const el = tableContainerRef.current;
      if (!el) return;

      const hasOverflow = el.scrollWidth > el.clientWidth;
      const rect = el.getBoundingClientRect();
      const inViewport = rect.bottom > 0 && rect.top < window.innerHeight;

      // 切表 / 数据刷新 / 窗口缩放后 scrollLeft 可能被浏览器重置或截断，
      // 在这里同步固定列的遮罩/阴影状态，避免残留（无溢出时 canRight 恒为 false）
      const canRight = el.scrollLeft < el.scrollWidth - el.clientWidth - 1;
      setHasMoreRight((prev) => (prev === canRight ? prev : canRight));

      // Whether the floating bar should be shown right now.
      const shouldShow = hasOverflow && inViewport;
      setShowFloatingBar(shouldShow);

      if (shouldShow) {
        setFloatingBarStyle({
          position: 'fixed',
          left: Math.max(rect.left, 0),
          width: rect.width,
          bottom: 12,
          zIndex: 9999,
        });
      }
    };

    const schedule = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        measure();
      });
    };

    measure();

    const observer = new ResizeObserver(schedule);
    if (tableContainerRef.current) {
      observer.observe(tableContainerRef.current);
    }

    const mainEl = tableContainerRef.current?.closest('main');
    mainEl?.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer.disconnect();
      mainEl?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [activeTable, data]);

  useLayoutEffect(() => {
    if (showFloatingBar) syncFloatingThumb();
  }, [showFloatingBar, floatingBarStyle, syncFloatingThumb]);

  const fetchTableMetadata = async (tableName: string) => {
    try {
      const metadata = await databaseApi.getTableMetadata(tableName);
      setTableMetadata(metadata);
    } catch (error) {
      console.error('Failed to fetch table metadata:', error);
    }
  };

  const collectQuery = () => {
    const filterCols: string[] = [];
    const filterVals: string[] = [];
    if (filterColumn && filterValue) {
      filterCols.push(filterColumn);
      filterVals.push(filterValue);
    }
    filters.forEach((f) => {
      filterCols.push(f.column);
      filterVals.push(f.value);
    });
    return {
      search: searchTerm || undefined,
      filterColumns: filterCols.length > 0 ? filterCols : undefined,
      filterValues: filterVals.length > 0 ? filterVals : undefined,
    };
  };

  const fetchTableData = async (
    tableName: string,
    page: number = 1,
    pageSize: number = perPage,
    query: {
      search?: string;
      filterColumns?: string[];
      filterValues?: string[];
    } = appliedQueryRef.current,
  ) => {
    try {
      setIsSearching(true);
      const result = await databaseApi.getTableData(
        tableName,
        page,
        pageSize,
        query.search,
        undefined,
        query.filterColumns,
        query.filterValues,
      );
      setData(result);
      setCurrentPage(page);
    } catch (error) {
      console.error('Failed to fetch table data:', error);
      toast.error(t('database.loadDataFailed'));
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearch = () => {
    if (!activeTable) return;
    appliedQueryRef.current = collectQuery();
    fetchTableData(activeTable, 1, perPage);
  };

  const addFilter = () => {
    if (filterColumn && filterValue) {
      // 检查是否已存在相同列的筛选
      const existingIndex = filters.findIndex((f) => f.column === filterColumn);
      if (existingIndex >= 0) {
        // 更新已存在的筛选
        const newFilters = [...filters];
        newFilters[existingIndex] = { column: filterColumn, value: filterValue };
        setFilters(newFilters);
      } else {
        // 添加新的筛选
        setFilters([...filters, { column: filterColumn, value: filterValue }]);
      }
      // 清空当前输入
      setFilterColumn('');
      setFilterValue('');
    }
  };

  const removeFilter = (index: number) => {
    setFilters(filters.filter((_, i) => i !== index));
  };

  const columns = tableMetadata?.columns || [];
  const tableRows = data?.items ?? [];
  const totalPages = data ? Math.ceil(data.total / perPage) : 0;
  const pkName = tableMetadata?.pk_name || 'id';

  const toggleMobileRow = (rowKey: string) => {
    setExpandedRowKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  const handlePageChange = (newPage: number) => {
    if (activeTable && newPage >= 1 && newPage <= totalPages) {
      fetchTableData(activeTable, newPage, perPage);
    }
  };

  const handleExportCsv = async () => {
    if (!activeTable) return;
    try {
      setIsExporting(true);
      const query = appliedQueryRef.current;
      const blob = await databaseApi.exportCsv(
        activeTable,
        query.search,
        query.filterColumns,
        query.filterValues,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeTable}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(t('database.exportCsvSuccess'));
    } catch (error) {
      toast.error(getApiErrorMessage(error, t('database.exportCsvFailed')));
    } finally {
      setIsExporting(false);
    }
  };

  const closeImport = () => {
    if (isImporting) return;
    setImportStep(null);
  };

  const openImport = () => {
    setImportMode('merge');
    setImportFile(null);
    setConfirmName('');
    setImportStep(0);
    if (importInputRef.current) importInputRef.current.value = '';
  };

  const onImportFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setImportFile(file);
    event.target.value = '';
  };

  const startImportConfirm = () => {
    if (!importFile) {
      toast.error(t('database.importNoFile'));
      return;
    }
    if (importFile.size <= 0) {
      toast.error(t('database.importEmptyFile'));
      return;
    }
    if (importFile.size > 32 * 1024 * 1024) {
      toast.error(t('database.importFileTooLarge'));
      return;
    }
    setConfirmName('');
    setImportStep(1);
  };

  const backImport = () => {
    if (importStep === 1) setImportStep(0);
    else if (importStep === 2) setImportStep(1);
    else if (importStep === 3) setImportStep(2);
  };

  const submitImport = async () => {
    if (!activeTable || !importFile || confirmName !== activeTable || isImporting) return;
    try {
      setIsImporting(true);
      const result = await databaseApi.importCsv(activeTable, importFile, importMode);
      toast.success(
        t('database.importSuccess')
          .replace('{inserted}', String(result.inserted))
          .replace('{updated}', String(result.updated))
          .replace('{deleted}', String(result.deleted)),
      );
      setImportStep(null);
      setImportFile(null);
      fetchTableData(activeTable, currentPage, perPage);
    } catch (error) {
      toast.error(getApiErrorMessage(error, t('database.importFailed')));
    } finally {
      setIsImporting(false);
    }
  };

  const advanceImport = () => {
    if (importStep === 0) startImportConfirm();
    else if (importStep === 1) setImportStep(2);
    else if (importStep === 2) {
      setConfirmName('');
      setImportStep(3);
    } else if (importStep === 3) void submitImport();
  };

  const importModeLabel =
    importMode === 'merge' ? t('database.importModeMerge') : t('database.importModeReplace');
  const importPrimaryDisabled =
    isImporting ||
    (importStep === 0 && !importFile) ||
    (importStep === 3 && confirmName !== activeTable);
  const importPrimaryLabel = isImporting
    ? t('database.importing')
    : importStep === 0
      ? t('database.importNext')
      : importStep === 1
        ? t('database.importContinue').replace('{step}', '1')
        : importStep === 2
          ? t('database.importContinue').replace('{step}', '2')
          : t('database.importStart');

  const handleCreate = () => {
    const emptyItem: Record<string, unknown> = {};
    columns.forEach((col) => {
      emptyItem[col.name] =
        col.default ?? (col.type === 'int' ? 0 : col.type === 'bool' ? false : '');
    });
    setEditingItem(emptyItem);
    setIsCreating(true);
    setIsDialogOpen(true);
  };

  const handleEdit = (item: Record<string, unknown>) => {
    setEditingItem({ ...item });
    setIsCreating(false);
    setIsDialogOpen(true);
  };

  const handleSave = async () => {
    if (!editingItem || !activeTable) return;

    try {
      if (isCreating) {
        await databaseApi.createRecord(activeTable, editingItem);
        toast.success(t('database.recordCreated'));
      } else {
        const recordId = editingItem[pkName];
        await databaseApi.updateRecord(activeTable, recordId as string | number, editingItem);
        toast.success(t('database.recordUpdated'));
      }
      fetchTableData(activeTable, currentPage, perPage);
      setIsDialogOpen(false);
      setEditingItem(null);
      setIsCreating(false);
    } catch (error) {
      console.error('Failed to save record:', error);
      toast.error(t('database.saveRecordFailed'));
    }
  };

  const handleDelete = async (item: Record<string, unknown>) => {
    if (!activeTable || !tableMetadata) return;

    try {
      const recordId = item[pkName];
      await databaseApi.deleteRecord(activeTable, recordId as string | number);
      toast.success(t('database.recordDeleted'));
      fetchTableData(activeTable, currentPage, perPage);
    } catch (error) {
      console.error('Failed to delete record:', error);
      const errorMsg = error instanceof Error ? error.message : '';
      toast.error(
        errorMsg
          ? `${t('database.deleteRecordFailed')}: ${errorMsg}`
          : t('database.deleteRecordFailed'),
      );
    }
  };

  const handleInputChange = (field: string, value: unknown) => {
    setEditingItem((prev) => (prev ? { ...prev, [field]: value } : null));
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <>
      <PinnedPage
        header={
          <div>
            <h1 className="text-3xl font-bold flex items-center gap-3">
              <Database className="w-8 h-8" />
              {t('database.title')}
            </h1>
            <p className="text-muted-foreground mt-1">{t('database.description')}</p>
          </div>
        }
        toolbar={
          /* 单行操作区：插件 + 表分段 + 搜索/筛选 + CSV/刷新/新增，nav flex-1
             吃掉中段空白，一行放不下时 flex-wrap 自然折行。窄屏 grid-cols-2
             两列铺满；md:contents 让格子在桌面消失、子控件直接成为 flex 项。
             导出/导入合并进 CSV 下拉，省出一个按钮位。 */
          <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center md:gap-3">
            <div className="col-span-2 w-full min-w-0 shrink-0 md:w-auto">
              <PluginUsageBar
                align="start"
                className="w-full md:w-auto md:max-w-[20rem]"
                plugins={plugins.map((plugin) => ({
                  id: plugin.plugin_id,
                  name: plugin.plugin_name,
                  iconName: plugin.plugin_name === '核心功能' ? 'gsuid_core' : plugin.plugin_name,
                }))}
                value={selectedPluginId}
                onValueChange={setSelectedPluginId}
              />
            </div>

            {selectedPlugin && selectedPlugin.tables.length > 0 && (
              <DatabaseTableNav
                tables={selectedPlugin.tables}
                value={activeTable}
                onValueChange={setActiveTable}
              />
            )}

            {activeTable && tableMetadata && (
              <>
                {/* 筛选 + 搜索合成一格：没选列时 [筛选列|搜索框|🔍] 一行；
                    选了列后 flex-wrap 折成 [筛选列|筛选值|+] / [搜索框|🔍] 两行，
                    多出的控件紧跟筛选本身、不掉到远处。桌面 md:contents 全部摊平。 */}
                <div className="col-span-2 flex flex-wrap gap-2 md:contents">
                  <Select value={filterColumn} onValueChange={setFilterColumn}>
                    <SelectTrigger
                      className={cn(
                        tabToolbarControlClass,
                        /* trigger 自带 justify-between，会让图标/文案/箭头三者散开；
                           值 span flex-1 占住中段，文案贴住图标、箭头仍在最右 */
                        'min-w-0 flex-1 gap-2 md:w-[150px] md:flex-none [&>span]:flex-1',
                      )}
                    >
                      <Filter className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <SelectValue placeholder={t('database.filterColumn')} />
                    </SelectTrigger>
                    <SelectContent>
                      {columns.map((col) => (
                        <SelectItem key={col.name} value={col.name}>
                          {col.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {filterColumn && (
                    <div className="flex min-w-0 flex-1 gap-2 md:contents">
                      <Input
                        placeholder={t('database.filterValue')}
                        value={filterValue}
                        onChange={(e) => setFilterValue(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && addFilter()}
                        className={cn(
                          tabToolbarControlClass,
                          'min-w-0 flex-1 md:w-[150px] md:flex-none',
                        )}
                      />
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="outline"
                            onClick={addFilter}
                            aria-label={t('database.addFilter')}
                            className={cn(tabToolbarIconButtonClass, 'shrink-0')}
                          >
                            <PlusCircle className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>{t('database.addFilter')}</TooltipContent>
                      </Tooltip>
                    </div>
                  )}
                  <div
                    className={cn(
                      'flex min-w-0 gap-2 md:contents',
                      filterColumn ? 'w-full' : 'flex-1',
                    )}
                  >
                    <div className="relative min-w-0 flex-1 md:w-[200px] md:flex-none">
                      <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        placeholder={t('database.search')}
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                        className={cn(tabToolbarControlClass, 'w-full pl-9')}
                      />
                    </div>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="inline-flex shrink-0">
                          <Button
                            onClick={handleSearch}
                            disabled={isSearching}
                            aria-label={t('database.search')}
                            className={cn(tabToolbarIconButtonClass, 'md:w-auto md:px-3')}
                          >
                            {isSearching ? (
                              <RefreshCw className="h-4 w-4 animate-spin" />
                            ) : (
                              <Search className="h-4 w-4" />
                            )}
                            <span className="hidden md:ml-1 md:inline">{t('database.search')}</span>
                          </Button>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>{t('database.search')}</TooltipContent>
                    </Tooltip>
                  </div>
                </div>

                {/* 已添加的筛选条件 */}
                {filters.length > 0 && (
                  <div className="col-span-2 flex flex-wrap items-center gap-2">
                    {filters.map((filter, index) => {
                      const col = columns.find((c) => c.name === filter.column);
                      return (
                        <Badge
                          key={index}
                          variant="secondary"
                          className="flex items-center gap-1 px-2 py-1"
                        >
                          {col?.title || filter.column}: {filter.value}
                          <button
                            onClick={() => removeFilter(index)}
                            className="ml-1 hover:text-destructive"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </Badge>
                      );
                    })}
                  </div>
                )}

                {/* CSV / 刷新 / 新增：窄屏三等分一行，桌面摊平随行 */}
                <div className="col-span-2 grid grid-cols-3 gap-2 md:contents">
                  <DropdownMenu>
                    <Tooltip openOnClick={false}>
                      <TooltipTrigger asChild>
                        <span className="inline-flex w-full md:w-auto">
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="outline"
                              className={cn(tabToolbarControlClass, 'w-full md:w-auto')}
                              disabled={isExporting || isImporting}
                            >
                              {isExporting || isImporting ? (
                                <RefreshCw className="h-4 w-4 mr-1 animate-spin" />
                              ) : (
                                <FileSpreadsheet className="h-4 w-4 mr-1" />
                              )}
                              CSV
                              <ChevronDown className="h-4 w-4 ml-1" />
                            </Button>
                          </DropdownMenuTrigger>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>{t('database.exportCsvHint')}</TooltipContent>
                    </Tooltip>
                    <DropdownMenuContent
                      align="end"
                      className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-max"
                    >
                      <DropdownMenuItem onClick={() => void handleExportCsv()}>
                        <Download className="h-4 w-4 mr-2" />
                        {t('database.exportCsv')}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={openImport}>
                        <Upload className="h-4 w-4 mr-2" />
                        {t('database.importCsv')}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Button
                    onClick={() => fetchTableData(activeTable, currentPage, perPage)}
                    variant="outline"
                    className={cn(tabToolbarControlClass, 'w-full md:w-auto')}
                  >
                    <RefreshCw className="h-4 w-4 mr-1" />
                    {t('database.refresh')}
                  </Button>
                  <Button
                    onClick={handleCreate}
                    className={cn(tabToolbarControlClass, 'w-full md:w-auto')}
                  >
                    <Plus className="h-4 w-4 mr-1" />
                    {t('database.addNew')}
                  </Button>
                </div>
              </>
            )}
          </div>
        }
      >
        {activeTable && tableMetadata && (
          <Card className="glass-card">
            <CardContent className="pt-6">
              {/* 桌面端横向滚动表格（窄屏改用下方卡片列表，二三十列横滚不可用） */}
              <div className="relative hidden md:block">
                <Table
                  wrapperRef={tableContainerRef}
                  wrapperClassName="scrollbar-hide"
                  onWrapperScroll={handleTableScroll}
                >
                  <TableHeader>
                    <TableRow>
                      {columns.map((col) => (
                        <TableHead key={col.name} className="whitespace-nowrap">
                          {col.title.length > 10 ? (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span>{col.title.slice(0, 10)}...</span>
                              </TooltipTrigger>
                              <TooltipContent>{col.title}</TooltipContent>
                            </Tooltip>
                          ) : (
                            col.title
                          )}
                        </TableHead>
                      ))}
                      {/* 操作列固定在表格右缘，不随横向滚动（.table-sticky-right 见 index.css）；
                          右侧还有隐藏列时加渐变遮罩 + 分层阴影，提示「还有更多列」 */}
                      <TableHead
                        className={cn(
                          /* 窄屏取消右缘固定：表体只有 ~311px，固定列自身 min-content
                             就有 ~108px，再加上 2rem 渐隐遮罩，数据列只剩一两列可见。
                             改为随行滚动，操作列改用下方加高的滚动条够到。 */
                          'w-[100px] whitespace-nowrap table-sticky-right !static sm:!sticky',
                          hasMoreRight && 'table-sticky-fade table-sticky-shadow',
                        )}
                      >
                        {t('database.actions')}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {tableRows.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={columns.length + 1}
                          className="text-center text-muted-foreground"
                        >
                          {t('database.noData')}
                        </TableCell>
                      </TableRow>
                    ) : (
                      tableRows.map((item, index) => (
                        <TableRow key={index}>
                          {columns.map((col) => (
                            <TableCell key={col.name} className="whitespace-nowrap">
                              {typeof item[col.name] === 'boolean' ? (
                                <Badge variant={item[col.name] ? 'default' : 'secondary'}>
                                  {item[col.name] ? t('database.yes') : t('database.no')}
                                </Badge>
                              ) : (
                                <TruncatedText
                                  text={String(item[col.name] ?? '')}
                                  className="max-w-[24ch]"
                                />
                              )}
                            </TableCell>
                          ))}
                          <TableCell
                            className={cn(
                              'table-sticky-right !static sm:!sticky',
                              hasMoreRight && 'table-sticky-fade table-sticky-shadow',
                            )}
                          >
                            <div className="flex gap-1">
                              <Button variant="ghost" size="icon" onClick={() => handleEdit(item)}>
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDelete(item)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>

              {/* 移动端卡片列表：首列（一般是主键）当卡片头，其余字段两列网格，
                  超过 4 个字段先折叠、按需展开；编辑/删除常驻卡片头右侧 */}
              <div className="md:hidden space-y-3">
                {tableRows.length === 0 ? (
                  <div className="py-6 text-center text-sm text-muted-foreground">
                    {t('database.noData')}
                  </div>
                ) : (
                  tableRows.map((item, index) => {
                    const rowKey = String(item[pkName] ?? index);
                    const isRowExpanded = expandedRowKeys.has(rowKey);
                    const headerCol = columns.find((col) => col.name === pkName) ?? columns[0];
                    const fieldCols = columns.filter((col) => col !== headerCol);
                    const visibleCols = isRowExpanded ? fieldCols : fieldCols.slice(0, 4);
                    const hiddenCount = fieldCols.length - visibleCols.length;
                    return (
                      <div key={rowKey} className="rounded-lg border border-border/50 p-3">
                        <div className="flex items-center justify-between gap-2">
                          {headerCol && (
                            <div className="min-w-0 flex-1">
                              <TruncatedText
                                text={headerCol.title}
                                className="text-xs text-muted-foreground"
                              />
                              <TruncatedText
                                text={String(item[headerCol.name] ?? '')}
                                className="text-sm font-medium"
                              />
                            </div>
                          )}
                          <div className="flex shrink-0 gap-1">
                            <Button variant="ghost" size="icon" onClick={() => handleEdit(item)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="icon" onClick={() => handleDelete(item)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                        {visibleCols.length > 0 && (
                          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-border/40 pt-2">
                            {visibleCols.map((col) => {
                              const cellValue = item[col.name];
                              const isBool = typeof cellValue === 'boolean';
                              return (
                                <div key={col.name} className="min-w-0">
                                  <TruncatedText
                                    text={col.title}
                                    className="text-xs text-muted-foreground"
                                  />
                                  {isBool ? (
                                    <Badge variant={cellValue ? 'default' : 'secondary'}>
                                      {cellValue ? t('database.yes') : t('database.no')}
                                    </Badge>
                                  ) : (
                                    <TruncatedText
                                      text={String(cellValue ?? '')}
                                      className="text-sm"
                                    />
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        {fieldCols.length > 4 && (
                          <button
                            type="button"
                            onClick={() => toggleMobileRow(rowKey)}
                            className="mt-2 flex w-full items-center justify-center gap-1 text-xs text-muted-foreground"
                          >
                            {isRowExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                            {isRowExpanded
                              ? t('database.collapseFields')
                              : t('database.expandFields', { count: hiddenCount })}
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {data && data.total > 0 && (
                <div className="flex items-center justify-between mt-4">
                  <div className="text-sm text-muted-foreground">
                    {t('database.paginationInfo')
                      .replace('{total}', String(data.total))
                      .replace('{current}', String(currentPage))
                      .replace('{totalPages}', String(totalPages))}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handlePageChange(currentPage - 1)}
                      disabled={currentPage <= 1}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handlePageChange(currentPage + 1)}
                      disabled={currentPage >= totalPages}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          {/* 三段式 flex：header / 可滚动字段区 / footer——长表单只滚中间，
            取消/保存按钮常驻可见（此前 overflow-y-auto 挂在 DialogContent 上，按钮会被滚走） */}
          <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col overflow-hidden">
            <DialogHeader>
              <DialogTitle>
                {isCreating ? t('database.addRecord') : t('database.editRecord')}
              </DialogTitle>
              {/* Radix 无障碍要求 DialogTitle + DialogDescription 成对（P-16/P-18）；
                顺带展示「哪张表 / 哪条记录」的上下文 */}
              <DialogDescription>
                {isCreating
                  ? t('database.addRecordDescription').replace(
                      '{table}',
                      tableMetadata?.label || activeTable,
                    )
                  : t('database.editRecordDescription')
                      .replace('{table}', tableMetadata?.label || activeTable)
                      .replace('{pk}', pkName)
                      .replace('{id}', String(editingItem?.[pkName] ?? ''))}
              </DialogDescription>
            </DialogHeader>

            <div className="grow min-h-0 overflow-y-auto py-2">
              {/* 字段名置于输入框上方（旧版 25% 右对齐标签列会把长字段名挤成竖条）；
                标签区预留两行高并底对齐（min-h-10 + justify-end）：同行字段一长一短时，
                下方输入框仍水平对齐，多出的空隙留在标签上方、不挤压输入框；
                line-clamp-2 兜底超长标签（全文悬停 title 可见），杜绝三行破对齐；
                两列铺满压缩表单高度；bool 字段内联 Switch，高度与 Input 对齐 */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-5">
                {columns.map((col) => {
                  const isNumber = col.type === 'int' || col.type === 'float';
                  // 编辑时主键只读：handleSave 用 editingItem[pk] 定位记录，
                  // 若允许改主键，保存会指向一条不存在的记录
                  const pkLocked = !isCreating && col.name === (tableMetadata?.pk_name || 'id');
                  return (
                    <div key={col.name} className="flex flex-col gap-2">
                      <div className="flex flex-col justify-end min-h-10">
                        <Label
                          htmlFor={col.name}
                          title={col.title}
                          className="text-muted-foreground leading-snug line-clamp-2"
                        >
                          {col.title}
                        </Label>
                      </div>
                      {col.type === 'bool' ? (
                        <div className="flex items-center h-10 px-3 rounded-md border border-border/60">
                          <Switch
                            id={col.name}
                            checked={Boolean(editingItem?.[col.name])}
                            onCheckedChange={(checked) => handleInputChange(col.name, checked)}
                          />
                        </div>
                      ) : (
                        <Input
                          id={col.name}
                          type={isNumber ? 'number' : 'text'}
                          value={String(editingItem?.[col.name] ?? '')}
                          onChange={(e) =>
                            handleInputChange(
                              col.name,
                              isNumber
                                ? col.type === 'int'
                                  ? parseInt(e.target.value, 10) || 0
                                  : parseFloat(e.target.value) || 0
                                : e.target.value,
                            )
                          }
                          readOnly={pkLocked}
                          title={pkLocked ? t('database.pkEditHint') : undefined}
                          className={pkLocked ? 'bg-muted/40 cursor-not-allowed' : undefined}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button onClick={handleSave}>{t('common.save')}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={importStep !== null}
          onOpenChange={(open) => {
            if (!open) closeImport();
          }}
        >
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>
                {importStep === 0
                  ? t('database.importTitle')
                  : t('database.importConfirmTitle').replace('{step}', String(importStep ?? 1))}
              </DialogTitle>
              <DialogDescription>
                {importStep === 0 &&
                  t('database.importDescription').replace(
                    '{table}',
                    tableMetadata?.label || activeTable,
                  )}
                {importStep === 1 &&
                  t('database.importConfirm1')
                    .replace('{file}', importFile?.name || '')
                    .replace('{table}', activeTable)
                    .replace('{mode}', importModeLabel)}
                {importStep === 2 && importMode === 'merge' && t('database.importConfirm2Merge')}
                {importStep === 2 &&
                  importMode === 'replace' &&
                  t('database.importConfirm2Replace').replace('{table}', activeTable)}
                {importStep === 3 && t('database.importConfirm3').replace('{table}', activeTable)}
              </DialogDescription>
            </DialogHeader>

            {importStep !== null && importStep > 0 && (
              <div className="flex gap-1.5" aria-hidden>
                {[1, 2, 3].map((step) => (
                  <div
                    key={step}
                    className={cn(
                      'h-1.5 flex-1 rounded-full',
                      importStep >= step
                        ? importMode === 'replace'
                          ? 'bg-destructive'
                          : 'bg-primary'
                        : 'bg-muted',
                    )}
                  />
                ))}
              </div>
            )}

            {importStep === 0 && (
              <div className="space-y-3 md:space-y-4">
                <div className="flex items-center gap-3 min-w-0">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => importInputRef.current?.click()}
                  >
                    <Upload className="h-4 w-4 mr-1" />
                    {t('database.importPickFile')}
                  </Button>
                  <span className="text-sm text-muted-foreground truncate">
                    {importFile
                      ? t('database.importFileSelected').replace('{name}', importFile.name)
                      : t('database.importNoFileYet')}
                  </span>
                </div>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={onImportFile}
                />
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    aria-pressed={importMode === 'merge'}
                    onClick={() => setImportMode('merge')}
                    className={cn(
                      'rounded-lg border p-3 text-left transition-colors',
                      importMode === 'merge'
                        ? 'border-primary bg-primary/10'
                        : 'border-border hover:bg-accent/40',
                    )}
                  >
                    <div className="font-medium">{t('database.importModeMerge')}</div>
                    <p className="text-sm text-muted-foreground mt-1">
                      {t('database.importModeMergeDesc')}
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-pressed={importMode === 'replace'}
                    onClick={() => setImportMode('replace')}
                    className={cn(
                      'rounded-lg border p-3 text-left transition-colors',
                      importMode === 'replace'
                        ? 'border-destructive bg-destructive/10'
                        : 'border-border hover:bg-accent/40',
                    )}
                  >
                    <div className="font-medium">{t('database.importModeReplace')}</div>
                    <p className="text-sm text-muted-foreground mt-1">
                      {t('database.importModeReplaceDesc')}
                    </p>
                  </button>
                </div>
                <p className="text-sm text-muted-foreground">{t('database.importWillConfirm')}</p>
              </div>
            )}

            {importStep === 3 && (
              <div className="space-y-2">
                {tableMetadata && tableMetadata.label !== activeTable && (
                  <p className="text-sm text-muted-foreground">
                    {t('database.importTableLabel').replace('{label}', tableMetadata.label)}
                  </p>
                )}
                <Label htmlFor="import-confirm-name">
                  {t('database.importConfirmPlaceholder')}
                </Label>
                <Input
                  id="import-confirm-name"
                  value={confirmName}
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={t('database.importConfirmPlaceholder')}
                  onChange={(event) => setConfirmName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && confirmName === activeTable) {
                      event.preventDefault();
                      void submitImport();
                    }
                  }}
                />
              </div>
            )}

            <DialogFooter className="gap-2 sm:gap-2">
              <Button type="button" variant="outline" onClick={closeImport} disabled={isImporting}>
                {t('common.cancel')}
              </Button>
              {importStep !== null && importStep > 0 && (
                <Button type="button" variant="outline" onClick={backImport} disabled={isImporting}>
                  {t('database.importBack')}
                </Button>
              )}
              <Button
                type="button"
                variant={
                  importMode === 'replace' && importStep !== null && importStep > 0
                    ? 'destructive'
                    : 'default'
                }
                onClick={advanceImport}
                disabled={importPrimaryDisabled}
              >
                {isImporting && <RefreshCw className="h-4 w-4 mr-1 animate-spin" />}
                {importPrimaryLabel}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PinnedPage>
      {/* Floating horizontal scrollbar rendered via Portal to body,
        so position:fixed works correctly regardless of ancestor transforms */}
      {showFloatingBar &&
        createPortal(
          <div
            ref={floatingScrollbarRef}
            className="h-5 sm:h-3 bg-background/80 border border-border/60 shadow-md backdrop-blur-sm rounded-full overflow-hidden touch-none select-none"
            onPointerDown={handleTrackPointerDown}
            onWheel={handleFloatingWheel}
            style={floatingBarStyle}
          >
            <div
              ref={floatingThumbRef}
              className="h-full rounded-full bg-muted-foreground/40 hover:bg-muted-foreground/60 active:bg-muted-foreground/70 cursor-grab active:cursor-grabbing"
              onPointerDown={handleThumbPointerDown}
              onPointerMove={handleThumbPointerMove}
              onPointerUp={handleThumbPointerUp}
              onPointerCancel={handleThumbPointerUp}
            />
          </div>,
          document.body,
        )}
    </>
  );
}
