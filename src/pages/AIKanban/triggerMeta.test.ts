import { describe, expect, it } from 'vitest';

import { isAutomatedTrigger, taskTriggerDisplay, triggerLabelKey } from './triggerMeta';

describe('triggerMeta', () => {
  it('空来源不出徽标（历史任务不臆造）', () => {
    expect(taskTriggerDisplay({ trigger_source: '' })).toBeNull();
    expect(taskTriggerDisplay({})).toBeNull();
  });

  it('周期模板优先展示周期，并带上 cron 原文', () => {
    const display = taskTriggerDisplay({
      trigger_source: 'chat',
      recurring_trigger: 'cron:0,30 9-14 * * 1-5',
    });
    expect(display?.labelKey).toBe('aiKanban.triggerSources.recurring');
    expect(display?.title).toBe('cron:0,30 9-14 * * 1-5');
    expect(display?.automated).toBe(true);
  });

  it('普通来源展示审计来源 + actor/ref 提示', () => {
    const display = taskTriggerDisplay({
      trigger_source: 'autonomy',
      trigger_actor: '早柚',
      trigger_ref: 'autonomy:zaoyou:abc',
    });
    expect(display?.labelKey).toBe('aiKanban.triggerSources.autonomy');
    expect(display?.title).toBe('autonomy · 早柚 · autonomy:zaoyou:abc');
    expect(display?.automated).toBe(true);
  });

  it('交互触发不算自动化', () => {
    expect(isAutomatedTrigger('chat')).toBe(false);
    expect(isAutomatedTrigger('webconsole')).toBe(false);
    expect(isAutomatedTrigger('proactive')).toBe(true);
    expect(isAutomatedTrigger('subagent')).toBe(true);
    expect(isAutomatedTrigger('scheduled_task')).toBe(true);
  });

  it('未知来源有兜底文案 key', () => {
    expect(triggerLabelKey('something-new')).toBe('aiKanban.triggerSources.other');
    expect(triggerLabelKey(null)).toBe('aiKanban.triggerSources.unknown');
  });
});
