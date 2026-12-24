/**
 * 产出物 / 工具落盘两个面板共用的常量与纯函数。
 * 单独成文件是有意的：shared.tsx 只放组件，避免 react-refresh 报
 * 「同文件既导出组件又导出常量」。
 */

/** Radix Select 不接受 value=""，用哨兵表示「全部工具」（AGENTS.md §1.6） */
export const TOOL_ALL = '__all__';

/** Radix Select 哨兵：全部产出物类型 */
export const ARTIFACT_KIND_ALL = '__all__';

/** 自主行动页签的「全部人格」。真正请求里换成空串。 */
export const AUTONOMY_PERSONA_ALL = '__all__';

export const DEFAULT_ARTIFACT_KINDS = [
  'output',
  'report',
  'workspace_file',
  'log',
  'patch',
  'draft',
] as const;

export type DateRangePreset = 'today' | '7d' | '30d';

export function formatYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseYmd(value: string): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return undefined;
  const year = Number.parseInt(m[1], 10);
  const month = Number.parseInt(m[2], 10);
  const day = Number.parseInt(m[3], 10);
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
    return undefined;
  }
  return dt;
}

export function computeDatePresetRange(
  preset: DateRangePreset,
  now: Date = new Date(),
): { from: string; to: string } {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(end);
  if (preset === '7d') {
    start.setDate(start.getDate() - 6);
  } else if (preset === '30d') {
    start.setDate(start.getDate() - 29);
  }
  return { from: formatYmd(start), to: formatYmd(end) };
}

/** ISO 时间串压缩为易扫读的 YYYY-MM-DD HH:mm:ss（去掉微秒噪音） */
export function formatCompactTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const trimmed = iso.trim();
  if (!trimmed) return '—';
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})/.exec(trimmed);
  if (m) return `${m[1]} ${m[2]}`;
  return trimmed;
}

export function formatDateRangeLabel(from: string, to: string, emptyLabel: string): string {
  const f = from.trim();
  const t = to.trim();
  if (!f && !t) return emptyLabel;
  if (f && t) {
    if (f === t) return f;
    return `${f.slice(5)} → ${t.slice(5)}`;
  }
  if (f) return `${f} →`;
  return `→ ${t}`;
}

export function buildSnippetKeys(snippets: string[]): string[] {
  const counts = new Map<string, number>();
  return snippets.map((snippet) => {
    const base = `${snippet.length}:${snippet.slice(0, 32)}:${snippet.slice(-16)}`;
    const seen = (counts.get(base) ?? 0) + 1;
    counts.set(base, seen);
    return `${base}#${seen}`;
  });
}

export function clampPageNumber(raw: string, totalPages: number): number | null {
  const parsed = Number.parseInt(raw.trim(), 10);
  if (Number.isNaN(parsed) || !Number.isFinite(parsed)) return null;
  const maxPage = Math.max(1, totalPages);
  return Math.min(maxPage, Math.max(1, parsed));
}

export interface SimpleDateRange {
  from: Date | undefined;
  to?: Date | undefined;
}

/**
 * DateRangePicker 选区状态机：
 * - 若当前已有完整区间 { from, to }，再次点击任意日期直接作为新起点重置（不让 react-day-picker
 *   的 addToRange 改动旧端点并立刻关闭弹窗）；
 * - 否则仅在第二次点击补齐 { from, to } 时提交并关闭弹窗。
 */
export function resolveDateRangeSelect(
  prevDraft: SimpleDateRange | undefined,
  nextRange: SimpleDateRange | undefined,
  selectedDay: Date | undefined,
): { draft: SimpleDateRange | undefined; committed: { from: string; to: string } | null } {
  if (prevDraft?.from && prevDraft?.to && selectedDay) {
    return { draft: { from: selectedDay, to: undefined }, committed: null };
  }
  if (nextRange?.from && nextRange?.to) {
    return {
      draft: nextRange,
      committed: { from: formatYmd(nextRange.from), to: formatYmd(nextRange.to) },
    };
  }
  return { draft: nextRange, committed: null };
}

const MIME_TO_EXT: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'application/gzip': 'gz',
  'application/x-tar': 'tar',
  'application/json': 'json',
  'application/xml': 'xml',
  'text/markdown': 'md',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'text/html': 'html',
};

/** 根据 MIME 推断下载文件名后缀，避免非 PNG 图片或二进制产物丢后缀。 */
export function getArtifactDownloadFilename(
  id: string,
  mime?: string | null,
  payloadKind?: string,
): string {
  const cleanMime = (mime ?? '').split(';', 1)[0]?.trim().toLowerCase() ?? '';
  const ext = MIME_TO_EXT[cleanMime] ?? (payloadKind === 'image' ? 'png' : '');
  return ext ? `${id}.${ext}` : id;
}
