/**
 * /ai-artifacts 三个详情弹窗（产出物 / 工具落盘 / 自主行动）共用的双列骨架。
 * 与记忆详情（AIMemoryPage）同一比例：桌面左栏 340/360px 自滚，右栏自适应自滚。
 */

export const detailDialogClass =
  'glass-card flex h-[88dvh] flex-col gap-0 overflow-hidden p-0 md:h-[min(86vh,54rem)] md:max-w-[min(96vw,76rem)]';

export const detailHeaderClass = 'shrink-0 border-b border-border/40 px-6 py-3 pr-12 space-y-1';

export const detailBodyClass =
  'flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden';

export const detailAsideClass =
  'min-w-0 border-b border-border/50 bg-muted/20 p-4 md:w-[340px] md:shrink-0 md:overflow-y-auto md:border-b-0 md:border-r lg:w-[360px]';

export const detailMainClass =
  'flex min-w-0 flex-col gap-3 bg-muted/20 p-4 md:min-h-0 md:flex-1 md:overflow-y-auto md:p-5';

export const detailSectionTitleClass = 'text-xs font-medium text-muted-foreground';
