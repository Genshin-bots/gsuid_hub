import { describe, expect, it } from 'vitest';

import {
  buildSnippetKeys,
  clampPageNumber,
  computeDatePresetRange,
  formatCompactTimestamp,
  formatDateRangeLabel,
  getArtifactDownloadFilename,
  parseYmd,
  resolveDateRangeSelect,
} from './constants';

describe('AIOutputs pure helpers', () => {
  it('formats ISO timestamps without fractional seconds', () => {
    expect(formatCompactTimestamp('2026-12-24T14:08:14.022972')).toBe('2026-12-24 14:08:14');
    expect(formatCompactTimestamp('2026-12-24 09:05:00')).toBe('2026-12-24 09:05:00');
    expect(formatCompactTimestamp(null)).toBe('—');
    expect(formatCompactTimestamp('')).toBe('—');
  });

  it('computes inclusive date presets cleanly across month boundaries', () => {
    const anchor = new Date(2026, 2, 3); // 2026-03-03
    expect(computeDatePresetRange('today', anchor)).toEqual({
      from: '2026-03-03',
      to: '2026-03-03',
    });
    expect(computeDatePresetRange('7d', anchor)).toEqual({
      from: '2026-02-25',
      to: '2026-03-03',
    });
    expect(computeDatePresetRange('30d', anchor)).toEqual({
      from: '2026-02-02',
      to: '2026-03-03',
    });
  });

  it('formats range labels and parses valid YYYY-MM-DD strings only', () => {
    expect(formatDateRangeLabel('', '', '生成时间')).toBe('生成时间');
    expect(formatDateRangeLabel('2026-12-24', '2026-12-24', '生成时间')).toBe('2026-12-24');
    expect(formatDateRangeLabel('2026-12-20', '2026-12-24', '生成时间')).toBe('12-20 → 12-24');
    expect(parseYmd('2026-02-30')).toBeUndefined();
    expect(parseYmd('2026-12-24')?.getDate()).toBe(24);
  });

  it('clamps page jump input within [1, totalPages]', () => {
    expect(clampPageNumber('5', 200)).toBe(5);
    expect(clampPageNumber('0', 200)).toBe(1);
    expect(clampPageNumber('999', 200)).toBe(200);
    expect(clampPageNumber('abc', 200)).toBeNull();
  });

  it('builds unique stable React keys for duplicate snippet texts', () => {
    const keys = buildSnippetKeys(['same snippet text', 'same snippet text', 'other']);
    expect(new Set(keys).size).toBe(3);
  });

  it('resets a complete date range on first click instead of immediately committing', () => {
    const d18 = new Date(2026, 11, 18);
    const d20 = new Date(2026, 11, 20);
    const d22 = new Date(2026, 11, 22);
    const d24 = new Date(2026, 11, 24);

    // 已有完整区间（例如刚选了“近 7 天”），再次点击新日期应直接重开选区，不立即提交
    const restarted = resolveDateRangeSelect({ from: d18, to: d24 }, { from: d18, to: d20 }, d20);
    expect(restarted).toEqual({
      draft: { from: d20, to: undefined },
      committed: null,
    });

    // 第二次点击补齐结束日期时才提交
    const completed = resolveDateRangeSelect(restarted.draft, { from: d20, to: d22 }, d22);
    expect(completed).toEqual({
      draft: { from: d20, to: d22 },
      committed: { from: '2026-12-20', to: '2026-12-22' },
    });

    // 首次从空状态点击单日仅停留在草稿态
    const firstClick = resolveDateRangeSelect(undefined, { from: d20, to: undefined }, d20);
    expect(firstClick).toEqual({
      draft: { from: d20, to: undefined },
      committed: null,
    });
  });

  it('infers download filenames from mime type and payload kind', () => {
    expect(getArtifactDownloadFilename('res_1', 'image/jpeg', 'image')).toBe('res_1.jpg');
    expect(getArtifactDownloadFilename('res_2', 'image/webp; charset=binary', 'image')).toBe(
      'res_2.webp',
    );
    expect(getArtifactDownloadFilename('res_3', '', 'image')).toBe('res_3.png');
    expect(getArtifactDownloadFilename('res_4', 'application/pdf', 'binary')).toBe('res_4.pdf');
    expect(getArtifactDownloadFilename('res_5', 'application/octet-stream', 'binary')).toBe(
      'res_5',
    );
  });
});
