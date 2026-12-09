import { defaultSchema, type Options } from 'rehype-sanitize';

/** GitHub 支持的 5 种 blockquote 提示类型 */
export const GITHUB_ALERT_TYPES = ['note', 'tip', 'important', 'warning', 'caution'] as const;

export type GithubAlertType = (typeof GITHUB_ALERT_TYPES)[number];

/** mdast 节点最小结构：只声明用得到的字段，避免依赖未声明的 @types/mdast */
export type MarkdownNode = {
  type: string;
  value?: string;
  children?: MarkdownNode[];
  data?: {
    hName?: string;
    hProperties?: Record<string, unknown>;
  };
};

// `[!NOTE]` 只认段首，后面可以跟同一段落的换行正文（GitHub 的 alert 就写成这样）
const ALERT_MARKER = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\r?\n)?/i;

const markdownAlertClassPattern = /^markdown-alert(?:-(?:note|tip|important|warning|caution))?$/;

/**
 * rehype-sanitize 默认 schema 只放行 div 的 itemScope/itemType，
 * 会把 `markdown-alert` 的 className 一并过滤掉，这里单独允许该前缀。
 */
export const readmeSanitizeSchema: Options = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    div: [
      ...(defaultSchema.attributes?.div ?? []),
      ['className', markdownAlertClassPattern] as [string, RegExp],
    ],
  },
};

/** 从渲染后的 className 里还原提示类型（供 components.div 判断是否套用 Alert） */
export function parseGithubAlertType(className?: string): GithubAlertType | null {
  for (const token of className?.split(/\s+/) ?? []) {
    const match = /^markdown-alert-(.+)$/.exec(token);
    if (match && (GITHUB_ALERT_TYPES as readonly string[]).includes(match[1])) {
      return match[1] as GithubAlertType;
    }
  }
  return null;
}

/** 把 `> [!CAUTION]` blockquote 就地改写成 div.markdown-alert；返回识别出的类型 */
function convertAlertBlockquote(node: MarkdownNode): GithubAlertType | null {
  const [first, ...rest] = node.children ?? [];
  if (first?.type !== 'paragraph') return null;

  const [head, ...tail] = first.children ?? [];
  if (head?.type !== 'text' || typeof head.value !== 'string') return null;

  const match = ALERT_MARKER.exec(head.value);
  if (!match) return null;

  const type = match[1].toLowerCase() as GithubAlertType;
  const remainder = head.value.slice(match[0].length);
  const body = remainder ? [{ ...head, value: remainder }, ...tail] : tail;
  node.children = body.length > 0 ? [{ ...first, children: body }, ...rest] : rest;
  node.data = {
    ...node.data,
    hName: 'div',
    hProperties: {
      ...node.data?.hProperties,
      className: ['markdown-alert', `markdown-alert-${type}`],
    },
  };
  return type;
}

/** 递归转换整棵 mdast，嵌套在 alert 里的 alert 同样处理 */
export function transformGithubAlerts(node: MarkdownNode): void {
  if (node.type === 'blockquote') convertAlertBlockquote(node);
  for (const child of node.children ?? []) transformGithubAlerts(child);
}

/** remark 插件入口：交给 mdast-util-to-hast 时按 data.hName/hProperties 落成 div */
export function remarkGithubAlerts() {
  return (tree: MarkdownNode): void => transformGithubAlerts(tree);
}
