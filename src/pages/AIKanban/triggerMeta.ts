import {
  BellRing,
  Bot,
  CalendarClock,
  CircleHelp,
  GitBranch,
  Monitor,
  Repeat,
  UserRound,
  Workflow,
  type LucideIcon,
} from 'lucide-react';

/** 看板卡片与产出物详情共用的触发字段形状 */
export interface TriggerFieldShape {
  trigger_source?: string | null;
  trigger_actor?: string | null;
  trigger_ref?: string | null;
  recurring_trigger?: string | null;
}

/** 与 core `planning/trigger.py` 的枚举保持一致 */
export const TRIGGER_SOURCE_VALUES = [
  'chat',
  'autonomy',
  'proactive',
  'scheduled_task',
  'subagent',
  'kanban',
  'webconsole',
  'recurring',
  'other',
] as const;

const AUTOMATED_SOURCES = new Set([
  'autonomy',
  'proactive',
  'scheduled_task',
  'subagent',
  'kanban',
  'recurring',
]);

const ICON_BY_SOURCE: Record<string, LucideIcon> = {
  chat: UserRound,
  autonomy: Bot,
  proactive: BellRing,
  scheduled_task: CalendarClock,
  subagent: GitBranch,
  kanban: Workflow,
  webconsole: Monitor,
  recurring: Repeat,
  other: CircleHelp,
  unknown: CircleHelp,
};

export function triggerLabelKey(source?: string | null): string {
  if (!source) return 'aiKanban.triggerSources.unknown';
  if (!(TRIGGER_SOURCE_VALUES as readonly string[]).includes(source)) {
    return 'aiKanban.triggerSources.other';
  }
  return `aiKanban.triggerSources.${source}`;
}

export function triggerIcon(source?: string | null): LucideIcon {
  return ICON_BY_SOURCE[source || 'unknown'] ?? CircleHelp;
}

export function isAutomatedTrigger(source?: string | null): boolean {
  return Boolean(source && AUTOMATED_SOURCES.has(source));
}

export interface TaskTriggerDisplay {
  source: string;
  labelKey: string;
  icon: LucideIcon;
  title: string;
  automated: boolean;
}

/** 只按审计来源展示（不合并周期模板信息）。 */
export function sourceTriggerDisplay(task: TriggerFieldShape): TaskTriggerDisplay | null {
  const source = task.trigger_source?.trim();
  if (!source) return null;
  return {
    source,
    labelKey: triggerLabelKey(source),
    icon: triggerIcon(source),
    title: [source, task.trigger_actor, task.trigger_ref].filter(Boolean).join(' · '),
    automated: isAutomatedTrigger(source),
  };
}

/** 看板卡片统一口径：周期模板优先展示周期，其余展示审计来源。 */
export function taskTriggerDisplay(task: TriggerFieldShape): TaskTriggerDisplay | null {
  if (task.recurring_trigger) {
    return {
      source: 'recurring',
      labelKey: 'aiKanban.triggerSources.recurring',
      icon: Repeat,
      title: task.recurring_trigger,
      automated: true,
    };
  }
  return sourceTriggerDisplay(task);
}
