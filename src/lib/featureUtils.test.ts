import { describe, expect, it } from 'vitest';
import {
  aggregatePerformanceByDate,
  aggregatePerformanceByDateAndModel,
  aggregatePerformanceByHour,
  aggregatePerformanceByModel,
  perfHourTotals,
  toPerfHourSeries,
  asPercent,
  botConnectionSummary,
  buildBatchPushImagePlaceholder,
  buildBatchPushImageTag,
  collectCommandKeysFromTriggerRows,
  collectImageFilesFromDataTransfer,
  configValuesEqual,
  expandBatchPushBody,
  formatCompactMetric,
  getCommandColor,
  hashCommandName,
  latestDateWithMetric,
  sparkHeadline,
  unwrapSettledRows,
  stripExceptionGroupGutters,
  composeLogTimestamp,
  formatLogTimestamp,
  normalizeBatchPushBodyImages,
  pruneBatchPushImageAssets,
  countToolDiagnostics,
  dateRangeLastDays,
  diagnoseTool,
  downloadJsonFilename,
  extractHistoryTokenSeries,
  filterToolsByDiagnostic,
  formatLocalDate,
  GROUP_PROFILE_STATE_SCOPE,
  insertTextAt,
  isEmptyToolDescription,
  isGroupProfileScope,
  isImageFile,
  isPluginAiContent,
  memoryIngestHealth,
  multimodalHealthLevel,
  normalizeGroupProfile,
  oocHitLabel,
  entityIndexPageRange,
  formatStarCount,
  parseGitHubRepo,
  reanchorMemeStorePage,
  resolveEntityIndexEntries,
  resolveMemeStoreColumns,
  resolveMemeStorePageSize,
  resolvePluginStoreGroups,
  resolvePluginStoreSearchView,
  resolvePluginStoreView,
  resolveSchedulerJobsView,
  resolveToolsListView,
  sessionIdleBucket,
  summarizeTriggerReplay,
  validateMemorySearchInput,
  validateSnapshotImport,
} from './featureUtils';

describe('tool diagnostics', () => {
  it('flags empty descriptions', () => {
    expect(isEmptyToolDescription('')).toBe(true);
    expect(isEmptyToolDescription('  ')).toBe(true);
    expect(isEmptyToolDescription(null)).toBe(true);
    expect(isEmptyToolDescription('search knowledge')).toBe(false);
  });

  it('diagnoses levels', () => {
    expect(diagnoseTool({ name: 'a', description: '' }).level).toBe('error');
    expect(diagnoseTool({ name: 'find_tools', description: 'x', category: 'meta' }).level).toBe(
      'warn',
    );
    expect(diagnoseTool({ name: 'ok', description: 'doc' }).level).toBe('ok');
  });

  it('counts diagnostics', () => {
    const c = countToolDiagnostics([
      { name: 'a', description: '' },
      { name: 'b', description: 'ok' },
      { name: 'c', description: 'm', category: 'meta' },
    ]);
    expect(c).toEqual({ total: 3, emptyDescription: 1, meta: 1, ok: 1 });
  });

  it('filters by diagnostic mode', () => {
    const tools = [
      { name: 'a', description: '' },
      { name: 'b', description: 'ok' },
    ];
    expect(filterToolsByDiagnostic(tools, 'empty_description')).toHaveLength(1);
    expect(filterToolsByDiagnostic(tools, 'issues')).toHaveLength(1);
    expect(filterToolsByDiagnostic(tools, 'all')).toHaveLength(2);
  });
});

describe('memory search validation', () => {
  it('requires query and group', () => {
    expect(validateMemorySearchInput({ query: '', groupId: 'g' }).ok).toBe(false);
    expect(validateMemorySearchInput({ query: 'hi', groupId: '' }).ok).toBe(false);
    expect(validateMemorySearchInput({ query: 'hi', groupId: 'g', topK: 10 }).ok).toBe(true);
    expect(validateMemorySearchInput({ query: 'hi', groupId: 'g', topK: 0 }).ok).toBe(false);
  });
});

describe('dates and stats', () => {
  it('formats local date', () => {
    expect(formatLocalDate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('builds last-N-days range inclusive', () => {
    const now = new Date(2026, 6, 23);
    const r = dateRangeLastDays(7, now);
    expect(r.end).toBe('2026-07-23');
    expect(r.start).toBe('2026-07-17');
  });

  it('memory ingest health', () => {
    expect(memoryIngestHealth(null).label).toBe('empty');
    expect(memoryIngestHealth({ observations: 10, ingestions: 9, ingestion_errors: 0 }).label).toBe(
      'healthy',
    );
    expect(memoryIngestHealth({ observations: 10, ingestions: 2, ingestion_errors: 0 }).label).toBe(
      'degraded',
    );
    expect(memoryIngestHealth({ observations: 5, ingestions: 5, ingestion_errors: 1 }).label).toBe(
      'degraded',
    );
  });

  it('extracts history token series', () => {
    const series = extractHistoryTokenSeries([
      {
        date: '2026-07-01',
        data: { token_usage: { total_input_tokens: 1, total_output_tokens: 2 } },
      },
      { date: '2026-07-02', data: {} },
    ]);
    expect(series[0]).toMatchObject({
      date: '2026-07-01',
      input: 1,
      output: 2,
      total: 3,
      userTurns: 0,
    });
    expect(series[1].total).toBe(0);
  });

  it('aggregates performance by date', () => {
    const rows = aggregatePerformanceByDate([
      { date: '2026-07-01', request_count: 2, ttft_avg_ms: 100, tps_avg: 10 },
      { date: '2026-07-01', request_count: 3, ttft_avg_ms: 200, tps_avg: 20 },
      { date: '2026-07-02', request_count: 1, ttft_avg_ms: 50, tps_avg: 5 },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0].requests).toBe(5);
    expect(rows[0].ttftAvg).toBe(150);
  });
});

describe('performance hour profile', () => {
  const rows = [
    { hour: 9, provider: 'openai', model: 'gpt', request_count: 4, ttft_avg_ms: 100, tps_avg: 10 },
    { hour: 9, provider: 'openai', model: 'gpt', request_count: 6, ttft_avg_ms: 200, tps_avg: 20 },
    {
      hour: 9,
      provider: 'anthropic',
      model: 'haiku',
      request_count: 2,
      ttft_avg_ms: 50,
      tps_avg: 5,
    },
    { hour: 10, provider: 'openai', model: 'gpt', request_count: 1, ttft_avg_ms: 80, tps_avg: 8 },
  ];

  it('merges the same hour across days into one point', () => {
    const series = aggregatePerformanceByHour(rows);
    expect(series.map((p) => p.hour)).toEqual([9, 10]);
    expect(series[0].models).toHaveLength(2);
  });

  it('sums requests per model but averages ttft/tps', () => {
    const series = aggregatePerformanceByHour(rows);
    const gpt = series[0].models.find((m) => m.model === 'gpt')!;
    expect(gpt.request_count).toBe(10);
    expect(gpt.ttft_avg_ms).toBe(150);
    expect(gpt.tps_avg).toBe(15);
  });

  it('summarises the whole profile for the chart headers', () => {
    const totals = perfHourTotals(aggregatePerformanceByHour(rows));
    expect(totals.requests).toBe(13);
    expect(totals.models).toBe(2);
    /* 均值是对「聚合后的小时点」求的：9 点那两个 gpt 行先折成 150，再和 haiku 的 50、
       10 点的 80 一起除以 3。拿原始行直接除以 4 会把「同小时跨天」当成两份权重。 */
    expect(totals.ttft).toBeCloseTo((150 + 50 + 80) / 3);
    expect(totals.tps).toBeCloseTo((15 + 5 + 8) / 3);
  });

  it('returns empty totals for an empty profile', () => {
    expect(perfHourTotals([])).toEqual({ requests: 0, ttft: 0, tps: 0, models: 0 });
  });

  it('flattens the nested single-day payload into the same shape', () => {
    const series = toPerfHourSeries([
      {
        hour: 0,
        providers: [
          { provider: 'openai', model: 'gpt', request_count: 3, ttft_avg_ms: 90, tps_avg: 9 },
        ],
      },
    ]);
    expect(series[0].models[0].request_count).toBe(3);
  });

  it('weights ttft/tps by sample counts and summarizes by model and date', () => {
    const rangeRows = [
      {
        date: '2026-11-01',
        hour: 9,
        provider: 'openai',
        model: 'm1',
        request_count: 10,
        ttft_min_ms: 100,
        ttft_max_ms: 300,
        ttft_avg_ms: 200,
        ttft_sample_count: 10,
        tps_min: 20,
        tps_max: 60,
        tps_avg: 40,
        tps_sample_count: 10,
        input_tokens: 1000,
        output_tokens: 400,
        tool_call_count: 3,
      },
      {
        date: '2026-11-02',
        hour: 9,
        provider: 'openai',
        model: 'm1',
        request_count: 2,
        ttft_min_ms: 500,
        ttft_max_ms: 700,
        ttft_avg_ms: 600,
        ttft_sample_count: 2,
        tps_min: 10,
        tps_max: 20,
        tps_avg: 16,
        tps_sample_count: 2,
        input_tokens: 200,
        output_tokens: 80,
        tool_call_count: 1,
      },
    ];
    const byHour = aggregatePerformanceByHour(rangeRows);
    expect(byHour[0].models[0].ttft_avg_ms).toBeCloseTo((200 * 10 + 600 * 2) / 12);
    expect(byHour[0].models[0].ttft_min_ms).toBe(100);
    expect(byHour[0].models[0].ttft_max_ms).toBe(700);

    const byModel = aggregatePerformanceByModel(rangeRows);
    expect(byModel).toHaveLength(1);
    expect(byModel[0].requests).toBe(12);
    expect(byModel[0].toolCalls).toBe(4);
    expect(byModel[0].ttftAvg).toBeCloseTo((200 * 10 + 600 * 2) / 12);
    expect(byModel[0].tpsMin).toBe(10);
    expect(byModel[0].tpsMax).toBe(60);

    const byDateModel = aggregatePerformanceByDateAndModel(rangeRows);
    expect(byDateModel.map((d) => d.date)).toEqual(['2026-11-01', '2026-11-02']);
    expect(byDateModel[1].models[0].ttft_avg_ms).toBe(600);
  });
});

describe('group profile', () => {
  it('recognizes reserved scope', () => {
    expect(isGroupProfileScope(GROUP_PROFILE_STATE_SCOPE)).toBe(true);
    expect(isGroupProfileScope('group:1')).toBe(false);
  });

  it('normalizes raw profile', () => {
    const p = normalizeGroupProfile(
      {
        tag_counts: { game: 3 },
        term_mappings: { 大班: '妮可' },
        member_alias_ids: { 老板: ['1', '2'] },
        last_updated: '2026-07-01',
      },
      'group:9',
    );
    expect(p.term_mappings.大班).toBe('妮可');
    expect(p.member_alias_ids.老板).toEqual(['1', '2']);
    expect(normalizeGroupProfile(null, 'group:x').scope_key).toBe('group:x');
  });
});

describe('ops diagnostics helpers', () => {
  it('summarizes trigger replay', () => {
    const s = summarizeTriggerReplay({
      outcome: 'blocked',
      steps: [
        { step: 'enable_ai', pass: true },
        { step: 'blacklist', pass: false },
      ],
    });
    expect(s.failedStep).toBe('blacklist');
    expect(s.passedSteps).toBe(1);
    expect(s.labelKey).toBe('blocked');
  });

  it('multimodal health levels', () => {
    expect(multimodalHealthLevel(0.1, true)).toBe('ok');
    expect(multimodalHealthLevel(0.6, true)).toBe('warn');
    expect(multimodalHealthLevel(0.9, true)).toBe('critical');
    expect(multimodalHealthLevel(0, false)).toBe('warn');
    expect(multimodalHealthLevel(0.2, false)).toBe('critical');
  });

  it('bot connection summary', () => {
    const s = botConnectionSummary([{ connected: true }, { connected: false }]);
    expect(s).toEqual({ total: 2, connected: 1, offline: 1, allOnline: false });
  });

  it('validates snapshot import', () => {
    expect(validateSnapshotImport(null).ok).toBe(false);
    expect(validateSnapshotImport({ version: 1, ai_config: {} }).ok).toBe(true);
    expect(validateSnapshotImport({ foo: 1 }).ok).toBe(false);
  });

  it('download filename + ooc label + idle bucket', () => {
    expect(downloadJsonFilename('snap', new Date(2026, 6, 24))).toBe('snap-20260724.json');
    expect(oocHitLabel(null)).toBe('clean');
    expect(oocHitLabel({ category: 'ai_selfref', matched: ['AI自指'] })).toContain('ai_selfref');
    expect(sessionIdleBucket(10, 1800)).toBe('active');
    expect(sessionIdleBucket(2000, 1800)).toBe('idle');
    expect(sessionIdleBucket(null)).toBe('unknown');
  });
});

describe('batch push image helpers', () => {
  it('detects image files', () => {
    expect(isImageFile(new File([], 'a.png', { type: 'image/png' }))).toBe(true);
    expect(isImageFile(new File([], 'a.txt', { type: 'text/plain' }))).toBe(false);
    expect(isImageFile(null)).toBe(false);
  });

  it('builds img tag for backend BatchPush', () => {
    const tag = buildBatchPushImageTag('data:image/png;base64,AAA', 120.6, 80.2);
    expect(tag).toBe('<img src="data:image/png;base64,AAA" width="121" height="80" />');
    // bare base64 gets data URL prefix so split(",")[-1] still works
    expect(buildBatchPushImageTag('AAA', 1, 1)).toContain('data:image/png;base64,AAA');
  });

  it('keeps editor placeholders free of base64', () => {
    const ph = buildBatchPushImagePlaceholder('bp_x1', 800, 600);
    expect(ph).toBe('<img data-bp-id="bp_x1" width="800" height="600" alt="image" />');
    expect(ph).not.toContain('base64');
    expect(ph.length).toBeLessThan(80);
  });

  it('expands placeholders for submit', () => {
    const assets = {
      bp_a: { dataUrl: 'data:image/png;base64,AAA', width: 10, height: 20 },
    };
    const body = '<p>hi</p>\n<img data-bp-id="bp_a" width="10" height="20" alt="image" />\n';
    expect(expandBatchPushBody(body, assets)).toContain(
      '<img src="data:image/png;base64,AAA" width="10" height="20" />',
    );
    expect(expandBatchPushBody(body, assets)).not.toContain('data-bp-id');
  });

  it('normalizes pasted data-URL imgs into placeholders', () => {
    const raw = '<p>x</p><img src="data:image/png;base64,AAAA" width="100" height="50" />';
    const { text, assets, extracted } = normalizeBatchPushBodyImages(raw);
    expect(extracted).toBe(1);
    expect(text).not.toContain('base64');
    expect(text).toMatch(/data-bp-id="/);
    const id = /data-bp-id="([^"]+)"/.exec(text)?.[1] ?? '';
    expect(assets[id]?.dataUrl).toBe('data:image/png;base64,AAAA');
    expect(expandBatchPushBody(text, assets)).toContain('data:image/png;base64,AAAA');
  });

  it('prunes unused image assets', () => {
    const assets = {
      keep: { dataUrl: 'data:image/png;base64,A', width: 1, height: 1 },
      drop: { dataUrl: 'data:image/png;base64,B', width: 1, height: 1 },
    };
    const text = '<img data-bp-id="keep" width="1" height="1" alt="image" />';
    expect(pruneBatchPushImageAssets(text, assets)).toEqual({ keep: assets.keep });
  });

  it('inserts at selection', () => {
    expect(insertTextAt('hello', 'X', 2, 2)).toEqual({ next: 'heXllo', caret: 3 });
    expect(insertTextAt('hello', 'X', 1, 4)).toEqual({ next: 'hXo', caret: 2 });
  });

  it('collects images from DataTransfer-like files list', () => {
    const img = new File([new Uint8Array([1])], 'a.png', { type: 'image/png' });
    const txt = new File([new Uint8Array([1])], 'a.txt', { type: 'text/plain' });
    const dt = {
      files: {
        length: 2,
        item: (i: number) => (i === 0 ? img : txt),
      },
      items: null,
    } as unknown as DataTransfer;
    expect(collectImageFilesFromDataTransfer(dt)).toEqual([img]);
    expect(collectImageFilesFromDataTransfer(null)).toEqual([]);
  });
});

describe('dashboard command colors', () => {
  it('returns stable non-gray colors for arbitrary command names', () => {
    const a = getCommandColor('genshin_uid_查询');
    const b = getCommandColor('genshin_uid_查询');
    const c = getCommandColor('help');
    expect(a).toBe(b);
    expect(a).toMatch(/^#[0-9a-f]{6}$/i);
    expect(a.toLowerCase()).not.toBe('#6b7280');
    // different names usually differ (not guaranteed if hash collides; help vs 查询 are far apart)
    expect(hashCommandName('genshin_uid_查询')).not.toBe(hashCommandName('help'));
    expect(typeof c).toBe('string');
  });

  it('keeps legacy override for known mock names', () => {
    expect(getCommandColor('全天候')).toBe('#3b82f6');
    expect(getCommandColor('mr')).toBe('#8b5cf6');
  });

  it('collects command keys from trigger rows', () => {
    const rows = [
      { group: 'A', help: 1, start: 2 },
      { group: 'B', help: 0, ping: 3 },
    ];
    expect(collectCommandKeysFromTriggerRows(rows)).toEqual(['help', 'ping', 'start']);
  });

  it('formats compact metrics for calendar cells', () => {
    expect(formatCompactMetric(42)).toBe('42');
    expect(formatCompactMetric(1200)).toBe('1.2k');
    expect(formatCompactMetric(3_000_000)).toBe('3M');
    expect(formatCompactMetric(0)).toBe('0');
  });

  it('picks latest date with positive metric', () => {
    expect(latestDateWithMetric({ '2026-01-01': 0, '2026-01-03': 10, '2026-01-02': 5 })).toBe(
      '2026-01-03',
    );
    expect(latestDateWithMetric({ a: 0 })).toBeNull();
  });
});

describe('asPercent', () => {
  it('appends the unit the backend stripped off', () => {
    expect(asPercent('20.78')).toBe('20.78%');
    expect(asPercent('47.71')).toBe('47.71%');
    expect(asPercent(0)).toBe('0%');
  });

  it('does not double the unit or decorate an empty value', () => {
    expect(asPercent('20.78%')).toBe('20.78%');
    expect(asPercent('')).toBe('0%');
  });
});

describe('sparkHeadline', () => {
  it('shows today value', () => {
    expect(sparkHeadline(['10-13', '10-14'], [1200, 183], '10-14')).toBe('183');
  });

  it('falls back to last non-zero day when today is 0 (old backend excluded today)', () => {
    expect(sparkHeadline(['10-12', '10-13', '10-14'], [900, 1200, 0], '10-14')).toBe('1,200');
  });

  it('keeps a real 0 when the last day is not today', () => {
    expect(sparkHeadline(['10-12', '10-13'], [900, 0], '10-14')).toBe('0');
  });

  it('skips trailing zeros when picking the fallback day', () => {
    expect(sparkHeadline(['10-12', '10-13', '10-14'], [900, 0, 0], '10-14')).toBe('900');
  });

  it('reports 0 when the whole series is empty', () => {
    expect(sparkHeadline(['10-13', '10-14'], [0, 0], '10-14')).toBe('0');
  });

  it('handles an empty series without throwing', () => {
    expect(sparkHeadline([], [], '10-14')).toBe('0');
  });
});

describe('stripExceptionGroupGutters', () => {
  it('removes ExceptionGroup pipe gutters and keeps traceback text', () => {
    const raw = [
      '  |   File "stdio.py", line 158, in stdout_reader',
      '  |     await read_stream_writer.send(exc)',
      '  | anyio.BrokenResourceError',
      '    +------------------------------------',
    ].join('\n');
    const cleaned = stripExceptionGroupGutters(raw);
    expect(cleaned).not.toContain('|');
    expect(cleaned).toContain('File "stdio.py", line 158, in stdout_reader');
    expect(cleaned).toContain('await read_stream_writer.send(exc)');
    expect(cleaned).toContain('+------------------------------------');
  });

  it('leaves ordinary traceback lines unchanged', () => {
    const raw = 'Traceback (most recent call last):\n  File "a.py", line 1, in <module>';
    expect(stripExceptionGroupGutters(raw)).toBe(raw);
  });
});

describe('composeLogTimestamp', () => {
  it('prefixes MM-DD time with the log file year', () => {
    expect(composeLogTimestamp('09-13 00:00:09', '2026-09-13')).toBe('2026-09-13 00:00:09');
  });

  it('does not double-prefix when year is already present', () => {
    expect(composeLogTimestamp('2026-09-13 00:00:09', '2026-09-13')).toBe('2026-09-13 00:00:09');
  });

  it('formatLogTimestamp does not fall back to year 2001', () => {
    const text = formatLogTimestamp('09-13 00:00:09', '2026-09-13', 'en-US');
    expect(text).toContain('2026');
    expect(text).not.toContain('2001');
  });
});

// ── Dashboard 三接口并发降级（issue #282）───────────────────────────
describe('unwrapSettledRows', () => {
  it('returns rows when the request fulfilled', () => {
    const rows = [{ group: 'g1' }];
    expect(unwrapSettledRows({ status: 'fulfilled', value: rows })).toEqual(rows);
  });

  it('degrades a rejected request to empty rows and reports the reason', () => {
    const errors: unknown[] = [];
    const result = unwrapSettledRows(
      { status: 'rejected', reason: new Error('db down') },
      (reason) => errors.push(reason),
    );
    expect(result).toEqual([]);
    expect(errors).toHaveLength(1);
  });

  it('keeps sibling data when only one of the concurrent requests fails', async () => {
    const errs: unknown[] = [];
    const settled = await Promise.allSettled([
      Promise.resolve([{ command: 'test' }]),
      Promise.reject(new Error('timeout')),
      Promise.resolve([{ user: 'u1' }]),
    ]);
    const [commands, groups, users] = settled.map((s) =>
      unwrapSettledRows(s as PromiseSettledResult<Record<string, unknown>[]>, (e) => errs.push(e)),
    );
    expect(commands).toEqual([{ command: 'test' }]);
    expect(groups).toEqual([]);
    expect(users).toEqual([{ user: 'u1' }]);
    expect(errs).toHaveLength(1);
  });

  it('tolerates a fulfilled undefined payload', () => {
    const result = unwrapSettledRows({
      status: 'fulfilled',
      value: undefined as unknown as Record<string, unknown>[],
    });
    expect(result).toEqual([]);
  });

  it('works without an onError callback', () => {
    expect(unwrapSettledRows({ status: 'rejected', reason: 'x' })).toEqual([]);
  });
});

describe('entity index entries', () => {
  const all = [
    { surface: 'xuanlingyangyang', plugins: ['ww'], ambiguous: false },
    { surface: '秧秧', plugins: ['ww'], ambiguous: false },
    { surface: '刻晴', plugins: ['gs', 'other'], ambiguous: true },
    { surface: '刻晴子', plugins: ['other'], ambiguous: false },
  ];

  it('returns the server page untouched when the backend paginates', () => {
    const page = [all[2]];
    const resolved = resolveEntityIndexEntries({ items: page }, { search: '', conflictOnly: true });
    // 服务端已按提交条件过滤，前端不能再筛一遍
    expect(resolved).toEqual(page);
  });

  it('keeps an empty server page empty instead of falling back to the full list', () => {
    const resolved = resolveEntityIndexEntries(
      { items: [], entries: all },
      { search: '', conflictOnly: false },
    );
    expect(resolved).toEqual([]);
  });

  it('filters conflicts only on the legacy full-list response', () => {
    const resolved = resolveEntityIndexEntries(
      { entries: all },
      { search: '', conflictOnly: true },
    );
    expect(resolved.map((e) => e.surface)).toEqual(['刻晴']);
  });

  it('matches the legacy full list by surface and by plugin name', () => {
    const bySurface = resolveEntityIndexEntries(
      { entries: all },
      { search: '刻晴子', conflictOnly: false },
    );
    expect(bySurface.map((e) => e.surface)).toEqual(['刻晴子']);

    const byPlugin = resolveEntityIndexEntries(
      { entries: all },
      { search: 'gs', conflictOnly: false },
    );
    expect(byPlugin.map((e) => e.surface)).toEqual(['刻晴']);
  });

  it('is case insensitive for ascii surfaces and plugins', () => {
    const resolved = resolveEntityIndexEntries(
      { entries: all },
      { search: 'XuanLing', conflictOnly: false },
    );
    expect(resolved.map((e) => e.surface)).toEqual(['xuanlingyangyang']);
  });

  it('returns nothing for a missing response', () => {
    expect(resolveEntityIndexEntries(null, { search: '', conflictOnly: true })).toEqual([]);
  });

  it('reports the visible range of the current page', () => {
    expect(entityIndexPageRange(50, 50, 120)).toEqual({ from: 51, to: 100 });
    expect(entityIndexPageRange(100, 20, 120)).toEqual({ from: 101, to: 120 });
  });

  it('reports a zero range for an empty result set', () => {
    expect(entityIndexPageRange(0, 0, 0)).toEqual({ from: 0, to: 0 });
    expect(entityIndexPageRange(50, 0, 120)).toEqual({ from: 0, to: 0 });
  });
});

describe('tools list view', () => {
  const noFilter = { category: 'all', plugin: 'all', search: '', diagnostic: 'all' as const };

  const serverPayload = {
    tools: [{ name: 'alpha', description: '甲', plugin: 'P1', category: 'self' }],
    count: 250,
    category_counts: { self: 10, default: 240 },
    plugin_counts: { P1: 20, P2: 230 },
    diagnostic_counts: { total: 250, empty_description: 3, meta: 1, ok: 246 },
  };

  it('uses the server page as is', () => {
    const view = resolveToolsListView(serverPayload, noFilter, 1, 100);
    // 服务端已过滤并切片，前端再筛一遍会让第二页变空
    expect(view.items).toEqual(serverPayload.tools);
    expect(view.total).toBe(250);
    expect(view.totalPages).toBe(3);
  });

  it('adds an all key to the facet counts', () => {
    const view = resolveToolsListView(serverPayload, noFilter, 1, 100);
    expect(view.categoryCounts.all).toBe(250);
    expect(view.pluginCounts.all).toBe(250);
    expect(view.categoryCounts.self).toBe(10);
    expect(view.pluginCounts.P1).toBe(20);
  });

  it('keeps the facet counts identical across pages', () => {
    const first = resolveToolsListView(serverPayload, noFilter, 1, 100);
    const last = resolveToolsListView(serverPayload, noFilter, 3, 100);
    expect(first.pluginCounts).toEqual(last.pluginCounts);
    expect(first.categoryCounts).toEqual(last.categoryCounts);
    expect(first.diagnosticCounts).toEqual(last.diagnosticCounts);
  });

  it('maps the diagnostic overview', () => {
    const view = resolveToolsListView(serverPayload, noFilter, 1, 100);
    expect(view.diagnosticCounts).toEqual({
      total: 250,
      emptyDescription: 3,
      meta: 1,
      ok: 246,
    });
  });

  const oldPayload = {
    tools: [
      { name: 'alpha', description: '甲', plugin: 'P1', category: 'self' },
      { name: 'beta', description: '', plugin: 'P2', category: 'default' },
      { name: 'gamma', description: '丙', plugin: 'P1', category: 'default' },
    ],
    by_category: {
      self: [{ name: 'alpha', description: '甲', plugin: 'P1', category: 'self' }],
      default: [
        { name: 'beta', description: '', plugin: 'P2', category: 'default' },
        { name: 'gamma', description: '丙', plugin: 'P1', category: 'default' },
      ],
    },
  };

  it('falls back to client filtering and paging for an old backend', () => {
    const view = resolveToolsListView(oldPayload, { ...noFilter, search: 'alpha' }, 1, 10);
    expect(view.items.map((t) => t.name)).toEqual(['alpha']);
    expect(view.total).toBe(1);
    expect(view.totalPages).toBe(1);
  });

  it('still slices pages for an old backend', () => {
    const view = resolveToolsListView(oldPayload, noFilter, 2, 2);
    expect(view.items.map((t) => t.name)).toEqual(['gamma']);
    expect(view.total).toBe(3);
    expect(view.totalPages).toBe(2);
  });

  it('computes facet totals for an old backend', () => {
    const view = resolveToolsListView(oldPayload, noFilter, 1, 10);
    expect(view.categoryCounts).toEqual({ self: 1, default: 2, all: 3 });
    expect(view.pluginCounts).toEqual({ P1: 2, P2: 1, all: 3 });
    expect(view.diagnosticCounts).toEqual({
      total: 3,
      emptyDescription: 1,
      meta: 0,
      ok: 2,
    });
  });

  it('applies the diagnostic filter on the old backend path', () => {
    const view = resolveToolsListView(oldPayload, { ...noFilter, diagnostic: 'issues' }, 1, 10);
    expect(view.items.map((t) => t.name)).toEqual(['beta']);
  });

  it('returns an empty view for a missing response', () => {
    const view = resolveToolsListView(null, noFilter, 1, 10);
    expect(view.items).toEqual([]);
    expect(view.total).toBe(0);
    expect(view.totalPages).toBe(1);
  });
});

describe('plugin store view', () => {
  const deprecatedText = '停止维护';
  const all = [
    { id: 'a', description: '甲插件', tags: ['x'], installed: true, hasUpdate: false },
    { id: 'b', description: '乙插件', tags: ['y'], installed: false, hasUpdate: false },
    {
      id: 'old',
      description: '老插件',
      tags: [],
      installed: false,
      hasUpdate: false,
      type: 'danger',
      content: deprecatedText,
    },
  ];

  it('uses the server page untouched', () => {
    const payload = {
      plugins: [all[0]],
      count: 64,
      counts: { all: 64, installed: 3, updates: 0, fun: 2, tool: 1 },
    };
    const view = resolvePluginStoreView(payload, { tab: 'all', search: '' }, 1, 32, deprecatedText);
    expect(view.items).toEqual([all[0]]);
    expect(view.total).toBe(64);
    expect(view.totalPages).toBe(2);
    expect(view.counts.all).toBe(64);
  });

  it('keeps the tab counts identical across pages', () => {
    const payload = {
      plugins: [all[0]],
      count: 64,
      counts: { all: 64, installed: 3, updates: 0, fun: 2, tool: 1 },
    };
    const first = resolvePluginStoreView(
      payload,
      { tab: 'all', search: '' },
      1,
      32,
      deprecatedText,
    );
    const last = resolvePluginStoreView(payload, { tab: 'all', search: '' }, 2, 32, deprecatedText);
    expect(first.counts).toEqual(last.counts);
  });

  it('falls back to client filtering and paging for an old backend', () => {
    const view = resolvePluginStoreView(
      { plugins: all },
      { tab: 'all', search: '乙' },
      1,
      10,
      deprecatedText,
    );
    expect(view.items.map((p) => p.id)).toEqual(['b']);
    expect(view.total).toBe(1);
  });

  it('still slices pages for an old backend', () => {
    const view = resolvePluginStoreView(
      { plugins: all },
      { tab: 'all', search: '' },
      2,
      2,
      deprecatedText,
    );
    expect(view.items.map((p) => p.id)).toEqual(['old']);
    expect(view.total).toBe(3);
    expect(view.totalPages).toBe(2);
  });

  it('sorts deprecated plugins last on the old backend path', () => {
    const view = resolvePluginStoreView(
      { plugins: all },
      { tab: 'all', search: '' },
      1,
      10,
      deprecatedText,
    );
    expect(view.items.map((p) => p.id)).toEqual(['a', 'b', 'old']);
  });

  it('filters by tab on the old backend path', () => {
    const installed = resolvePluginStoreView(
      { plugins: all },
      { tab: 'installed', search: '' },
      1,
      10,
      deprecatedText,
    );
    expect(installed.items.map((p) => p.id)).toEqual(['a']);
  });

  it('computes tab counts for an old backend', () => {
    const view = resolvePluginStoreView(
      { plugins: all },
      { tab: 'all', search: '' },
      1,
      10,
      deprecatedText,
    );
    expect(view.counts).toEqual({
      all: 3,
      installed: 1,
      updates: 0,
      fun: 0,
      tool: 0,
      adapter: 0,
      meta: 0,
    });
  });

  it('treats meta plugins as exclusive of all/tool but present in meta/installed', () => {
    const withMeta = [
      all[0],
      {
        id: 'meta1',
        description: '元插件',
        tags: [],
        installed: true,
        hasUpdate: false,
        kind: 'meta',
        isTool: true,
      },
    ];
    const tabOf = (tab: string) =>
      resolvePluginStoreView({ plugins: withMeta }, { tab, search: '' }, 1, 10, deprecatedText);
    expect(tabOf('all').items.map((p) => p.id)).toEqual(['a']);
    expect(tabOf('tool').items).toEqual([]);
    expect(tabOf('meta').items.map((p) => p.id)).toEqual(['meta1']);
    expect(tabOf('installed').items.map((p) => p.id)).toEqual(['a', 'meta1']);
    const counts = tabOf('all').counts;
    expect(counts.all).toBe(1);
    expect(counts.tool).toBe(0);
    expect(counts.meta).toBe(1);
    expect(counts.installed).toBe(2);
  });

  it('returns an empty list for the meta tab when the backend predates meta counts', () => {
    const payload = {
      plugins: all,
      count: 3,
      // 旧后端的 counts 没有 meta 键，也认不出 tab=meta → 返回的是全量
      counts: { all: 3, installed: 1, updates: 0, fun: 0, tool: 0, adapter: 0 },
    };
    const view = resolvePluginStoreView(
      payload,
      { tab: 'meta', search: '' },
      1,
      10,
      deprecatedText,
    );
    expect(view.items).toEqual([]);
    expect(view.total).toBe(0);
    expect(view.counts.meta).toBe(0);
  });

  it('filters the adapter tab and counts adapters on the old backend path', () => {
    const withAdapter = [
      all[0],
      { ...all[1], isAdapter: true },
      {
        id: 'adp',
        description: '适配器',
        tags: [],
        installed: false,
        hasUpdate: false,
        isAdapter: true,
      },
    ];
    const view = resolvePluginStoreView(
      { plugins: withAdapter },
      { tab: 'adapter', search: '' },
      1,
      10,
      deprecatedText,
    );
    expect(view.items.map((p) => p.id)).toEqual(['b', 'adp']);
    expect(view.counts.adapter).toBe(2);
    expect(view.counts.all).toBe(3);
  });

  it('returns an empty list for the adapter tab when the backend predates adapters', () => {
    const payload = {
      plugins: all,
      count: 3,
      // 旧后端的 counts 没有 adapter 键，也认不出 tab=adapter → 返回的是全量
      counts: { all: 3, installed: 1, updates: 0, fun: 0, tool: 0 },
    };
    const view = resolvePluginStoreView(
      payload,
      { tab: 'adapter', search: '' },
      1,
      10,
      deprecatedText,
    );
    expect(view.items).toEqual([]);
    expect(view.total).toBe(0);
    expect(view.counts.adapter).toBe(0);
  });

  it('normalizes a missing adapter count to zero on the new backend path', () => {
    const payload = {
      plugins: [all[0]],
      count: 1,
      counts: { all: 3, installed: 1, updates: 0, fun: 0, tool: 0, adapter: undefined },
    };
    const view = resolvePluginStoreView(payload, { tab: 'all', search: '' }, 1, 10, deprecatedText);
    expect(view.counts.adapter).toBe(0);
  });

  it('survives a malformed plugins field without throwing', () => {
    // 远端 JSON 变更（如 plugins 变成 dict）时视图必须降级为空，绝不能抛错炸页面
    const view = resolvePluginStoreView(
      { plugins: { a: { info: 'x' } } as never },
      { tab: 'all', search: 'a' },
      1,
      10,
      deprecatedText,
    );
    expect(view.items).toEqual([]);
    expect(view.total).toBe(0);
  });

  it('survives items with missing id/description/tags during search', () => {
    const broken = [{ installed: false, hasUpdate: false }, all[0]] as (typeof all)[number][];
    const view = resolvePluginStoreView(
      { plugins: broken },
      { tab: 'all', search: '甲' },
      1,
      10,
      deprecatedText,
    );
    expect(view.items.map((p) => p.id)).toEqual(['a']);
  });

  it('matches plugins by author with a fuzzy substring in the search view', () => {
    const withAuthors = [
      { ...all[0], author: 'KimigaiiWuyi' },
      { ...all[1], author: 'x151258' },
      { ...all[0], id: 'c', author: '151_lab' },
    ];
    const view = resolvePluginStoreSearchView(
      { plugins: withAuthors },
      { tab: 'all', search: '151' },
      1,
      10,
      deprecatedText,
    );
    expect(view.items.map((p) => p.id)).toEqual(['b', 'c']);
    expect(view.total).toBe(2);
  });

  it('keeps server counts and paginates author results on the search view', () => {
    const withAuthors = Array.from({ length: 5 }, (_, index) => ({
      ...all[0],
      id: `p${index}`,
      author: '151',
    }));
    const payload = {
      plugins: withAuthors,
      counts: { all: 9, installed: 2, updates: 0, fun: 0, tool: 0, adapter: 1 },
    };
    const first = resolvePluginStoreSearchView(
      payload,
      { tab: 'all', search: '151' },
      1,
      2,
      deprecatedText,
    );
    expect(first.items.map((p) => p.id)).toEqual(['p0', 'p1']);
    expect(first.total).toBe(5);
    expect(first.totalPages).toBe(3);
    expect(first.counts.all).toBe(9);
    expect(first.counts.adapter).toBe(1);
  });

  it('matches plugin aliases in the search view', () => {
    const payload = { plugins: [{ ...all[0], alias: ['ShuiJing'] }] };
    const view = resolvePluginStoreSearchView(
      payload,
      { tab: 'all', search: 'shuij' },
      1,
      10,
      deprecatedText,
    );
    expect(view.items.map((p) => p.id)).toEqual(['a']);
  });

  it('returns an empty view for a missing response', () => {
    const view = resolvePluginStoreView(null, { tab: 'all', search: '' }, 1, 10, deprecatedText);
    expect(view.items).toEqual([]);
    expect(view.total).toBe(0);
    expect(view.totalPages).toBe(1);
  });
});

describe('plugin store groups', () => {
  it('reads the explicit fun/tool/adapter lists', () => {
    const groups = resolvePluginStoreGroups({
      fun_plugins: ['a'],
      tool_plugins: ['b'],
      adapter_plugins: ['OneBotUID'],
      extra_plugins: ['ignored'],
    });
    expect(groups).toEqual({ fun: ['a'], tool: ['b'], adapter: ['OneBotUID'] });
  });

  it('falls back to plugin_groups for backends that only passthrough', () => {
    const groups = resolvePluginStoreGroups({
      plugin_groups: { fun_plugins: ['a'], adapter_plugins: ['OneBotUID'], future_plugins: ['x'] },
    });
    expect(groups.fun).toEqual(['a']);
    expect(groups.adapter).toEqual(['OneBotUID']);
    expect(groups.tool).toEqual([]);
  });

  it('drops non-string members and non-array groups instead of throwing', () => {
    const groups = resolvePluginStoreGroups({
      fun_plugins: ['a', 1, null] as never,
      adapter_plugins: 'not-a-list' as never,
      plugin_groups: { tool_plugins: { b: 1 } as never },
    });
    expect(groups.fun).toEqual(['a']);
    expect(groups.tool).toEqual([]);
    expect(groups.adapter).toEqual([]);
  });

  it('detects AI badge content regardless of case or surrounding whitespace', () => {
    expect(isPluginAiContent({ content: 'AI' })).toBe(true);
    expect(isPluginAiContent({ content: ' ai ' })).toBe(true);
    expect(isPluginAiContent({ content: '停止维护' })).toBe(false);
    expect(isPluginAiContent({ content: undefined })).toBe(false);
    expect(isPluginAiContent({ content: 123 as never })).toBe(false);
  });
});

describe('scheduler jobs view', () => {
  const all = [
    { id: 'a', name: '任务 A', description: '甲任务', status: 'running' as const },
    { id: 'b', name: '任务 B', description: '乙任务', status: 'paused' as const },
    { id: 'c', name: '任务 C', description: '丙任务', status: 'running' as const },
  ];

  it('uses the server page untouched', () => {
    const payload = {
      data: [all[0]],
      meta: {
        total: 45,
        count: 1,
        has_more: true,
        counts: { total: 45, running: 40, paused: 5, error: 0 },
      },
    };
    const view = resolveSchedulerJobsView(payload, { search: '' }, 1, 20);
    expect(view.items).toEqual([all[0]]);
    expect(view.total).toBe(45);
    expect(view.totalPages).toBe(3);
    expect(view.stats.total).toBe(45);
  });

  it('keeps the stats identical across pages', () => {
    const payload = {
      data: [all[0]],
      meta: {
        total: 45,
        count: 1,
        has_more: true,
        counts: { total: 45, running: 40, paused: 5, error: 0 },
      },
    };
    const first = resolveSchedulerJobsView(payload, { search: '' }, 1, 20);
    const last = resolveSchedulerJobsView(payload, { search: '' }, 3, 20);
    expect(first.stats).toEqual(last.stats);
  });

  it('falls back to client filtering and paging for an old backend', () => {
    const view = resolveSchedulerJobsView({ data: all }, { search: '乙' }, 1, 10);
    expect(view.items.map((j) => j.id)).toEqual(['b']);
    expect(view.total).toBe(1);
  });

  it('still slices pages for an old backend', () => {
    const view = resolveSchedulerJobsView({ data: all }, { search: '' }, 2, 2);
    expect(view.items.map((j) => j.id)).toEqual(['c']);
    expect(view.total).toBe(3);
    expect(view.totalPages).toBe(2);
  });

  it('computes the stats from the full list on the old backend path', () => {
    const view = resolveSchedulerJobsView({ data: all }, { search: '乙' }, 1, 10);
    // 统计对全量任务做，不受搜索影响
    expect(view.stats).toEqual({ total: 3, running: 2, paused: 1, error: 0 });
  });

  it('returns an empty view for a missing response', () => {
    const view = resolveSchedulerJobsView(null, { search: '' }, 1, 10);
    expect(view.items).toEqual([]);
    expect(view.total).toBe(0);
    expect(view.totalPages).toBe(1);
  });
});

describe('parseGitHubRepo', () => {
  it('parses https links and strips .git / extra path / query', () => {
    expect(parseGitHubRepo('https://github.com/Genshin-bots/gsuid_core')).toBe(
      'Genshin-bots/gsuid_core',
    );
    expect(parseGitHubRepo('https://github.com/Owner/Repo.git')).toBe('Owner/Repo');
    expect(parseGitHubRepo('https://github.com/o/r.name/tree/main?x=1')).toBe('o/r.name');
    expect(parseGitHubRepo('git@github.com:o/r.git')).toBe('o/r');
  });

  it('rejects non-github or malformed links', () => {
    expect(parseGitHubRepo('https://gitlab.com/o/r')).toBeNull();
    expect(parseGitHubRepo('https://github.com/onlyowner')).toBeNull();
    expect(parseGitHubRepo('')).toBeNull();
    expect(parseGitHubRepo(undefined)).toBeNull();
  });
});

describe('formatStarCount', () => {
  it('keeps small counts and compacts thousands', () => {
    expect(formatStarCount(0)).toBe('0');
    expect(formatStarCount(999)).toBe('999');
    expect(formatStarCount(1200)).toBe('1.2k');
    expect(formatStarCount(1000)).toBe('1k');
    expect(formatStarCount(10400)).toBe('10k');
  });
});

describe('meme store layout', () => {
  it('fits six columns at the desktop width reported by the market page', () => {
    expect(resolveMemeStoreColumns({ width: 915, gap: 11.64, minCardWidth: 136 })).toBe(6);
    expect(resolveMemeStoreColumns({ width: 659, gap: 11.64, minCardWidth: 136 })).toBe(4);
  });

  it('keeps narrow screens at two columns', () => {
    expect(
      resolveMemeStoreColumns({
        width: 915,
        gap: 11.64,
        minCardWidth: 136,
        forceTwoColumns: true,
      }),
    ).toBe(2);
  });

  it('rounds the page size up to complete rows', () => {
    expect(resolveMemeStorePageSize(6, 24)).toBe(24);
    expect(resolveMemeStorePageSize(7, 24)).toBe(28);
    expect(resolveMemeStorePageSize(10, 24)).toBe(30);
    expect(resolveMemeStorePageSize(2, 24)).toBe(24);
  });

  it('keeps the first visible item anchored when the page size changes', () => {
    expect(reanchorMemeStorePage(2, 24, 28)).toBe(1);
    expect(reanchorMemeStorePage(3, 24, 28)).toBe(2);
    expect(reanchorMemeStorePage(2, 28, 24)).toBe(2);
  });
});

describe('configValuesEqual', () => {
  it('treats numeric strings and numbers as equal', () => {
    expect(configValuesEqual('2500', 2500)).toBe(true);
    expect(configValuesEqual('1', 2)).toBe(false);
    expect(configValuesEqual('', 0)).toBe(false);
  });

  it('compares time tuples and nested ranges element by element', () => {
    expect(configValuesEqual([8, 30], [8, 30])).toBe(true);
    expect(configValuesEqual(['8', '30'], [8, 30])).toBe(true);
    expect(
      configValuesEqual(
        [
          [8, 0],
          [20, 0],
        ],
        [
          [8, 0],
          [21, 0],
        ],
      ),
    ).toBe(false);
  });

  it('compares lists and objects regardless of key order', () => {
    expect(configValuesEqual(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(configValuesEqual(['a'], ['a', 'b'])).toBe(false);
    expect(configValuesEqual({ phase: 'idle', progress: 0 }, { progress: 0, phase: 'idle' })).toBe(
      true,
    );
  });
});
