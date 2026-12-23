import * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { asHoverIcon, hoverIconGroupClass } from '@/components/layout/SidebarHoverIcon';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverTrigger, PopoverContent, PopoverAnchor } from '@/components/ui/popover';
import { SearchableMenuContent } from '@/components/ui/searchable-menu';
import { LiquidSegmentThumb } from '@/components/ui/LiquidSegmentThumb';
import { needsFullWidthWrapper, pickWidthTokens } from '@/components/ui/tabGroupWidth';

/** 下拉子项：用于某一主 Tab 的二级筛选 */
export interface TabButtonDropdownItem {
  value: string;
  label: string;
  /** 子项前缀图标（如插件 ICON） */
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface TabButtonOption {
  value: string;
  label: string;
  icon?: React.ReactNode;
  /**
   * 文案右侧的数量徽标。调用方自己配色。
   * 选中分段的文字会被主题强制成 primary-foreground，徽标底要能衬住浅色字。
   */
  badge?: React.ReactNode;
  disabled?: boolean;
  /**
   * 可选：将此按钮升级为「主 Tab + 下拉二级筛选」。
   * - 点击主按钮：选中该 Tab，并将二级筛选重置为「全部」（`allValue` 或首项）
   * - 点击右侧箭头：仅展开下拉，选中子项后才切换二级筛选
   * - 不传时保持普通分段按钮，既有调用方零改动
   */
  dropdown?: {
    items?: TabButtonDropdownItem[];
    value: string;
    onValueChange: (value: string) => void;
    /**
     * 点击主按钮时写入的二级值（表示「全部」）。
     * 默认取 `items[0].value`。
     */
    allValue?: string;
    align?: 'start' | 'center' | 'end';
    /** 下拉内容附加 class（如 max-h / min-w） */
    contentClassName?: string;
    /** 下拉宽度模式：'trigger'（与分段项等宽，默认）、'content'（按内容自适应）或 'panel'（宽面板） */
    width?: 'trigger' | 'content' | 'panel';
    /** 自定义下拉面板内容（如插件网格选择器），传入后替代默认的列表菜单 */
    renderContent?: (helpers: {
      open: boolean;
      close: () => void;
      select: (next: string) => void;
    }) => React.ReactNode;
  };
}

interface TabButtonGroupProps {
  options: TabButtonOption[];
  value: string;
  onValueChange: (value: string) => void;
  className?: string;
  buttonClassName?: string;
  disabled?: boolean;
  /**
   * 窄屏（&lt;768px）收成「当前项 + ▾」下拉，避免一长串分段撑破边距。
   * 形态对齐 /ai-capability-agents 的 DropdownMenu 列表（图标槽 + 文案）。
   * 桌面仍是分段按钮。有二级 `dropdown` 的项在收起态只切主 Tab。
   */
  collapseOnMobile?: boolean;
  /**
   * 窄屏（<768px）保持全部分段同行：等分铺满、隐藏图标、缩小字号、超长文案省略号。
   * 与 `collapseOnMobile` 互斥。用于「分区必须一眼可见、可直接点到」的场景
   * （/plugins 卡片头的 参数 / Plugin / SV 三分区）。
   * 调用方需同时传 `w-full`，窄屏用 grid 等分（2–6 段，超出范围退回 flex 自适应）。
   */
  singleRowOnMobile?: boolean;
  /**
   * 窄屏（&lt;768px）不分行、不折列，整条保持一行并可横向滑动。
   * 与 `singleRowOnMobile` 互斥：后者等分铺满，段数多时文案被压扁；
   * 这里保持每段原宽，超出部分横向滚动（滚动条隐藏）。
   * 用于「段数多、文案长，但不能换行占两行高度」的场景（输入框上方的模式页签）。
   */
  scrollOnMobile?: boolean;
  /**
   * `sm`：外壳 min-h-9，和同行的 h-9 输入框 / 按钮一致。
   * `line`：与默认等价（外壳 min-h-10）。仅为兼容旧调用方保留。
   * 默认外壳 min-h-10、整组单行 40px。不要用 className 把默认高度硬压矮。
   */
  size?: 'default' | 'sm' | 'line';
  /**
   * 分段在这个断点之前按文案长短撑满所在行（放不下再换行）。
   * 默认 `md`：侧栏出现前（&lt;768px）撑满。
   * 分组要到 `lg` / `xl` 才和别的控件并排时，把断点放到并排那一档。
   * `collapseOnMobile` / `singleRowOnMobile` 有自己的窄屏形态，忽略此参数。
   */
  fillUntil?: 'md' | 'lg' | 'xl';
}

/**
 * 页面上方操作区（标题栏按钮、分段、搜索、筛选）共用的控件高度。
 * 统一 h-10：与分段内钮、SearchableMenu / Select 字段触发器同高。
 * 同行 Input / Select / Button 用这个高度；纯图标按钮保持正方形。
 */
export const tabToolbarControlClass = 'toolbar-control h-10';
export const tabToolbarIconButtonClass = 'toolbar-control h-10 w-10';

/** 与 `tabToolbarControlClass` 同一高度。旧名保留，避免已引用外壳高度的页面分叉。 */
export const tabToolbarShellControlClass = tabToolbarControlClass;

/** `size="sm"` 的外壳高度，与 outline Button / Input 的 h-9 对齐。 */
export const tabSmShellClass = 'h-9';

/** 压掉 shadow-safe 竖直 bleed，便于与同行控件 items-center 齐平 */
export const tabToolbarGroupWrapClass =
  'flex shrink-0 items-center [&_.shadow-safe]:!my-0 [&_.shadow-safe]:!py-0';

/** 同 `tabToolbarGroupWrapClass`，但允许收缩：永不折行的操作行靠它让分段缩到 label 省略号。 */
export const tabToolbarGroupWrapShrinkClass =
  'flex min-w-0 shrink items-center [&_.shadow-safe]:!my-0 [&_.shadow-safe]:!py-0';

/** `singleRowOnMobile` 的等分列数。必须写成字面量类名，JIT 扫不到模板拼出来的类。 */
const GRID_COLS_CLASS: Record<number, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
  6: 'grid-cols-6',
};

function tabSegmentClassName(isActive: boolean, isDisabled: boolean, buttonClassName?: string) {
  return cn(
    hoverIconGroupClass,
    // min-w-0：允许分段在窄屏被挤压（配合 label 的 truncate），
    // 否则 flex item 的 min-width:auto 会让它拒绝收缩，三个分段永远排不下一行。
    'relative min-w-0 text-sm font-medium transition-all duration-200 flex items-center justify-center gap-2 whitespace-nowrap',
    isActive
      ? 'bg-primary text-primary-foreground [&_svg]:text-current'
      : 'text-muted-foreground hover:text-foreground hover:bg-muted/80 [&_svg]:text-current',
    isDisabled &&
      'opacity-40 cursor-not-allowed pointer-events-none hover:text-muted-foreground hover:bg-transparent',
    buttonClassName,
  );
}

/** twMerge 不能用无前缀 `p-0` 覆盖 `sm:px-*`；拆分外层不能吃到调用方的 padding。 */
const PADDING_CLASS = /^(?:[\w-]+:)*!?p(?:[xyltrbse])?-/;

function omitPaddingClasses(className?: string) {
  if (!className) return className;
  return (
    className
      .split(/\s+/)
      .filter(Boolean)
      .filter((token) => !PADDING_CLASS.test(token))
      .join(' ') || undefined
  );
}

interface TabSegmentDropdownItemProps {
  option: TabButtonOption;
  isActive: boolean;
  isDisabled: boolean;
  isOptionDisabled?: boolean;
  buttonClassName?: string;
  segmentYClass: string;
  singleRowOnMobile?: boolean;
  scrollOnMobile?: boolean;
  fillUntil?: 'md' | 'lg' | 'xl';
  iconSlotClass: string;
  onValueChange: (value: string) => void;
}

function TabSegmentDropdownItem({
  option,
  isActive,
  isDisabled,
  isOptionDisabled = isDisabled,
  buttonClassName,
  segmentYClass,
  singleRowOnMobile,
  scrollOnMobile,
  fillUntil = 'md',
  iconSlotClass,
  onValueChange,
}: TabSegmentDropdownItemProps) {
  const [open, setOpen] = React.useState(false);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const dropdown = option.dropdown!;
  const allValue = dropdown.allValue ?? dropdown.items?.[0]?.value;
  const dividerClass = isActive ? 'bg-primary-foreground/25' : 'bg-border/70';
  const widthMode = dropdown.width ?? 'trigger';
  // ▾ 槽位在 fill 断点以下绝对定位、不占内容宽度：拆分段和纯按钮段 basis 相同，
  // 与上下叠放的分段组分界线对齐（/ai-knowledge 插件知识行），label 也不被挤窄。
  // 断点以上 contents 回到流内，桌面形态不变。singleRowOnMobile 的窄屏档是 sm。
  const chevronFlowClass = singleRowOnMobile
    ? 'sm:contents'
    : fillUntil === 'xl'
      ? 'xl:contents'
      : fillUntil === 'lg'
        ? 'lg:contents'
        : 'md:contents';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div
          data-segment-active={isActive ? 'true' : undefined}
          className={cn(
            tabSegmentClassName(isActive, isOptionDisabled, omitPaddingClasses(buttonClassName)),
            // 外层只负责底色/对齐；padding 由内层主区 / ▾ 自己带。
            // 必须写在 buttonClassName 之后：无前缀 p-0 盖不住 sm:px-*。
            'inline-flex min-w-0 items-stretch justify-center overflow-hidden rounded-md gap-0 p-0',
            singleRowOnMobile && 'flex-1 text-xs sm:flex-none sm:text-sm',
            scrollOnMobile && 'max-md:shrink-0',
          )}
        >
          {/* 主按钮：选中该 Tab + 二级筛选回到「全部」。
              窄屏 flex:1 撑满分段格（见 tab-segment-fill 规则），▾ 叠在右缘 padding 区。 */}
          <button
            type="button"
            disabled={isDisabled}
            onClick={() => {
              if (isDisabled) return;
              onValueChange(option.value);
              if (allValue !== undefined) {
                dropdown.onValueChange(allValue);
              }
              setOpen(false);
            }}
            className={cn(
              'flex min-w-0 items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 rounded-none bg-transparent',
              segmentYClass,
              'hover:bg-transparent focus-visible:outline-none',
              singleRowOnMobile && 'flex-1 justify-center px-2 sm:flex-none sm:justify-start',
              isDisabled && 'cursor-not-allowed',
            )}
          >
            {option.icon != null && (
              <span
                className={cn(
                  'flex shrink-0 items-center justify-center',
                  iconSlotClass,
                  singleRowOnMobile && 'hidden sm:flex',
                )}
              >
                {asHoverIcon(option.icon)}
              </span>
            )}
            <span className="min-w-0 truncate">{option.label}</span>
            {option.badge}
          </button>

          {/* ▾ 槽位绝对定位，不占内容宽度 */}
          <div className={cn('absolute inset-y-0 right-0 flex items-stretch', chevronFlowClass)}>
            <span className={cn('my-1.5 w-px shrink-0 self-stretch', dividerClass)} aria-hidden />

            {/* 仅箭头触发下拉 */}
            <PopoverTrigger asChild disabled={isDisabled}>
              <button
                type="button"
                disabled={isDisabled}
                aria-label="Open filter menu"
                className={cn(
                  'group flex items-center justify-center rounded-none border-0 bg-transparent px-2.5',
                  segmentYClass,
                  singleRowOnMobile && 'px-1.5 sm:px-2.5',
                  'hover:bg-black/5 dark:hover:bg-white/10 focus-visible:outline-none',
                  'data-[state=open]:bg-black/5 dark:data-[state=open]:bg-white/10',
                  isDisabled && 'cursor-not-allowed',
                )}
              >
                <ChevronDown
                  className={cn(
                    'h-3.5 w-3.5 shrink-0 opacity-70 transition-transform duration-200',
                    open && 'rotate-180',
                  )}
                />
              </button>
            </PopoverTrigger>
          </div>
        </div>
      </PopoverAnchor>

      <PopoverContent
        ref={panelRef}
        side="bottom"
        align={dropdown.align ?? 'start'}
        sideOffset={4}
        collisionPadding={8}
        className={cn(
          'glass-float searchable-menu-panel box-border overflow-hidden bg-transparent p-0 shadow-none flex flex-col',
          widthMode === 'trigger'
            ? 'w-[var(--radix-popover-trigger-width)] min-w-[var(--radix-popover-trigger-width)]'
            : widthMode === 'panel'
              ? 'w-[min(560px,calc(100vw-2rem))]'
              : 'w-max min-w-[14rem] max-w-[24rem]',
          dropdown.contentClassName,
        )}
        style={{
          maxHeight: 'var(--radix-popper-available-height)',
          ...(widthMode === 'trigger' ? { width: 'var(--radix-popover-trigger-width)' } : {}),
        }}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          requestAnimationFrame(() => panelRef.current?.querySelector('input')?.focus());
        }}
        onWheel={(event) => event.stopPropagation()}
      >
        {dropdown.renderContent ? (
          dropdown.renderContent({
            open,
            close: () => setOpen(false),
            select: (next) => {
              onValueChange(option.value);
              dropdown.onValueChange(next);
              setOpen(false);
            },
          })
        ) : (
          <SearchableMenuContent
            items={dropdown.items ?? []}
            value={dropdown.value}
            onSelect={(next) => {
              onValueChange(option.value);
              dropdown.onValueChange(next);
              setOpen(false);
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

export function TabButtonGroup({
  options,
  value,
  onValueChange,
  className,
  buttonClassName,
  disabled = false,
  collapseOnMobile = false,
  singleRowOnMobile = false,
  scrollOnMobile = false,
  size = 'default',
  fillUntil = 'md',
}: TabButtonGroupProps) {
  const rowRef = React.useRef<HTMLDivElement>(null);
  const sm = size === 'sm';
  // 外壳最小高度 = 操作区控件高度（含边框）：默认 40px、sm 36px。
  // 内钮显式给外壳内高（扣掉上下 1px 边框）：38px / 34px，单行时整组与同行
  // tabToolbarControlClass 控件顶底对齐；窄屏折成两列的分段组照常撑高，不裁第二行。
  const iconSlotClass = sm ? 'h-4 w-4' : 'h-[22px] w-[22px]';
  const segmentYClass = sm ? 'h-[calc(2.25rem-2px)] py-0' : 'h-[calc(2.5rem-2px)] py-0';
  const shellClass = sm
    ? 'min-h-9 items-stretch px-0.5 py-0'
    : 'min-h-10 items-stretch overflow-hidden px-0.5 py-0';
  // className 作用在按钮容器（内层）上——调用方会传 grid/w-full 等布局类改写整条布局。
  // 外壳跟主题底色/描边，阴影由 .tab-segment-row 统一跟随 --shadow-strength 阴影强度配置。
  const fullWidth = needsFullWidthWrapper(className);
  const noShrink = typeof className === 'string' && /\bshrink-0\b/.test(className);
  // 外壳宽度必须跟着调用方的宽度类一起换挡。
  // 只认「有没有 w-full」会让外壳永久通栏：`w-full sm:w-max` 的本意是窄屏铺满、桌面自适应，
  // 外壳却钉死在 w-full → 它在 flex-wrap 容器里占满整行，兄弟元素被挤到下一行
  // （/plugins 卡片头的「插件自带页面」按钮就是这么掉到第二行的）。
  const widthTokens = pickWidthTokens(className);
  const current = options.find((option) => option.value === value) ?? options[0];
  const fillClass =
    collapseOnMobile || singleRowOnMobile || scrollOnMobile
      ? undefined
      : fillUntil === 'xl'
        ? 'tab-segment-fill tab-segment-fill-xl'
        : fillUntil === 'lg'
          ? 'tab-segment-fill tab-segment-fill-lg'
          : 'tab-segment-fill';

  const expanded = (
    <div
      className={cn(
        fullWidth ? 'flex w-full' : 'inline-flex',
        widthTokens,
        noShrink && 'shrink-0',
        // min-w-0：作为 flex item 时允许缩到内容 min-content 以下，永不折行的
        // 操作行靠它把分段压成 label 省略号（否则默认 min-width:auto 拒绝收缩）
        'min-w-0 max-w-full',
        collapseOnMobile && 'hidden md:inline-flex',
        scrollOnMobile && 'scrollbar-hide max-md:w-full max-md:overflow-x-auto',
        fillClass,
      )}
    >
      <div
        ref={rowRef}
        className={cn(
          'tab-segment-row inline-flex min-w-0 flex-wrap gap-1 rounded-lg glass-card-flat',
          shellClass,
          // 窄屏等分成 N 列不换行，好过收成下拉丢掉「分区一眼可见」。
          // 用 grid 而非 flex：flex 下「主区 + ▾」拆分按钮里的 nowrap 文本会把整段
          // 撑到 min-content，flex-1 等分直接失效（实测 82/98/98，grid 才是 93/93/93）。
          singleRowOnMobile &&
            cn('tab-segment-single-row grid sm:inline-flex', GRID_COLS_CLASS[options.length]),
          // 横向滚动形态：不换行，宽度跟内容走；内容不足时铺满整行，超出时由外层滚动
          scrollOnMobile && 'max-md:w-max max-md:min-w-full max-md:flex-nowrap',
          // 整组禁用时统一降透明（含 LiquidSegmentThumb），避免滑块黑底压灰字
          disabled && 'opacity-50 cursor-not-allowed pointer-events-none',
          className,
        )}
      >
        <LiquidSegmentThumb containerRef={rowRef} activeSelector="[data-segment-active='true']" />
        {options.map((option) => {
          const isActive = value === option.value;
          const isOptionDisabled = !!option.disabled;
          const isDisabled = disabled || isOptionDisabled;
          const dropdown = option.dropdown;

          if (
            dropdown &&
            (dropdown.renderContent || (dropdown.items && dropdown.items.length > 0))
          ) {
            return (
              <TabSegmentDropdownItem
                key={option.value}
                option={option}
                isActive={isActive}
                isDisabled={isDisabled}
                isOptionDisabled={isOptionDisabled}
                buttonClassName={buttonClassName}
                segmentYClass={segmentYClass}
                singleRowOnMobile={singleRowOnMobile}
                scrollOnMobile={scrollOnMobile}
                fillUntil={fillUntil}
                iconSlotClass={iconSlotClass}
                onValueChange={onValueChange}
              />
            );
          }

          return (
            <button
              key={option.value}
              type="button"
              data-segment-active={isActive ? 'true' : undefined}
              onClick={() => onValueChange(option.value)}
              disabled={isDisabled}
              className={cn(
                tabSegmentClassName(isActive, isOptionDisabled, buttonClassName),
                'rounded-md px-2.5 sm:px-4',
                segmentYClass,
                singleRowOnMobile &&
                  'min-w-0 flex-1 justify-center px-2 text-xs sm:flex-none sm:px-4 sm:text-sm',
                scrollOnMobile && 'max-md:shrink-0',
              )}
            >
              {option.icon != null && (
                <span
                  className={cn(
                    'flex shrink-0 items-center justify-center',
                    iconSlotClass,
                    singleRowOnMobile && 'hidden sm:flex',
                  )}
                >
                  {asHoverIcon(option.icon)}
                </span>
              )}
              <span className={cn('min-w-0 truncate')}>{option.label}</span>
              {option.badge}
            </button>
          );
        })}
      </div>
    </div>
  );

  if (!collapseOnMobile) return expanded;

  /* 图标槽只为对齐图标存在：整份菜单都没图标时（如 /ai-statistics 预设区间）
     每行会多出 ~30px 空白，标签还和触发器对不齐。 */
  const collapsedHasIcons = options.some(
    (option) => option.icon != null || option.dropdown?.items?.some((item) => item.icon != null),
  );

  return (
    <>
      {/*
        窄屏折叠态：整行铺满（原来只占内容宽度，右侧留一大片空白），
        触发器用前景色文字而不是 bg-primary 选中态 ——
        折叠行里没有滑动胶囊，选中态样式会把底色抹成透明、字又强制成
        primary-foreground（亮色主题近白），结果白字压在浅色玻璃上读不出来。
      */}
      <div className="flex w-full min-w-0 md:hidden">
        <div
          className={cn(
            'tab-segment-row tab-segment-collapsed flex w-full min-w-0 max-w-full gap-1 rounded-lg glass-card-flat',
            shellClass,
          )}
        >
          <DropdownMenu>
            <DropdownMenuTrigger asChild disabled={disabled}>
              <button
                type="button"
                disabled={disabled}
                className={cn(
                  hoverIconGroupClass,
                  'relative flex w-full min-w-0 items-center gap-2 whitespace-nowrap rounded-md px-3 text-sm font-medium text-foreground transition-all duration-200',
                  'hover:bg-black/5 dark:hover:bg-white/10',
                  disabled && 'cursor-not-allowed opacity-40',
                  buttonClassName,
                  segmentYClass,
                )}
              >
                {current?.icon != null && (
                  <span className={cn('flex shrink-0 items-center justify-center', iconSlotClass)}>
                    {asHoverIcon(current.icon)}
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate text-left">{current?.label}</span>
                {current?.badge}
                <ChevronDown className="ml-1 h-3.5 w-3.5 shrink-0 opacity-70" />
              </button>
            </DropdownMenuTrigger>
            {/* 菜单宽度跟触发器一致：触发器在窄屏是通栏的，菜单却只有内容宽，
                看起来像两个宽度不同的控件 */}
            <DropdownMenuContent
              align="start"
              className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-[12rem] max-h-72 overflow-y-auto"
            >
              {options.map((option) => {
                const selected = value === option.value;
                const isDisabled = disabled || !!option.disabled;
                const dropdown = option.dropdown;
                const dropdownItems = dropdown?.items ?? [];
                const hasSubItems = dropdownItems.length > 0;
                return (
                  <React.Fragment key={option.value}>
                    <DropdownMenuItem
                      disabled={isDisabled}
                      data-active={selected ? 'true' : undefined}
                      onSelect={() => {
                        onValueChange(option.value);
                        if (dropdown) {
                          const fallbackAll = dropdown.allValue ?? dropdownItems[0]?.value;
                          if (fallbackAll !== undefined) {
                            dropdown.onValueChange(fallbackAll);
                          }
                        }
                      }}
                      className="cursor-pointer gap-2"
                    >
                      {collapsedHasIcons && (
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center [&>img]:h-4 [&>img]:w-4 [&>svg]:h-4 [&>svg]:w-4">
                          {option.icon ?? null}
                        </span>
                      )}
                      <span className="flex min-w-0 flex-1 items-center gap-1.5">
                        <span className="min-w-0 truncate">{option.label}</span>
                        {option.badge}
                      </span>
                    </DropdownMenuItem>
                    {/* 二级筛选摊平进同一张菜单：收起态只有一个菜单可点，
                        不摊平会让带 dropdown 的主 Tab 在窄屏丢掉切换能力 */}
                    {hasSubItems &&
                      dropdown &&
                      dropdownItems.map((item) => {
                        const subSelected = dropdown.value === item.value;
                        return (
                          <DropdownMenuItem
                            key={`${option.value}:${item.value}`}
                            disabled={item.disabled}
                            data-active={subSelected ? 'true' : undefined}
                            onSelect={() => {
                              onValueChange(option.value);
                              dropdown.onValueChange(item.value);
                            }}
                            className="cursor-pointer gap-2 pl-8"
                          >
                            {collapsedHasIcons && (
                              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center [&>img]:h-4 [&>img]:w-4 [&>svg]:h-4 [&>svg]:w-4">
                                {item.icon ?? null}
                              </span>
                            )}
                            <span className="min-w-0 flex-1 truncate">{item.label}</span>
                          </DropdownMenuItem>
                        );
                      })}
                  </React.Fragment>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {expanded}
    </>
  );
}
