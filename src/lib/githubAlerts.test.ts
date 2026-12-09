import { describe, expect, it } from 'vitest';
import { parseGithubAlertType, transformGithubAlerts, type MarkdownNode } from '@/lib/githubAlerts';

const text = (value: string): MarkdownNode => ({ type: 'text', value });
const paragraph = (...children: MarkdownNode[]): MarkdownNode => ({
  type: 'paragraph',
  children,
});
const blockquote = (...children: MarkdownNode[]): MarkdownNode => ({
  type: 'blockquote',
  children,
});
const root = (...children: MarkdownNode[]): MarkdownNode => ({ type: 'root', children });

describe('parseGithubAlertType', () => {
  it('从 className 里识别提示类型', () => {
    expect(parseGithubAlertType('markdown-alert markdown-alert-caution')).toBe('caution');
    expect(parseGithubAlertType('markdown-alert-warning')).toBe('warning');
  });

  it('普通 div 或空 className 返回 null', () => {
    expect(parseGithubAlertType(undefined)).toBeNull();
    expect(parseGithubAlertType('')).toBeNull();
    expect(parseGithubAlertType('some-class markdown-alert-unknown')).toBeNull();
  });
});

describe('transformGithubAlerts', () => {
  it('把块引用改写成 div.markdown-alert-caution，并去掉标记行', () => {
    const tree = root(
      blockquote(paragraph(text('[!CAUTION]\n提交 Issue、Pull Request 或日志前，删除 Cookie。'))),
    );

    transformGithubAlerts(tree);

    const alert = tree.children?.[0];
    expect(alert?.data?.hName).toBe('div');
    expect(alert?.data?.hProperties?.className).toEqual([
      'markdown-alert',
      'markdown-alert-caution',
    ]);
    expect(alert?.children).toHaveLength(1);
    expect(alert?.children?.[0]?.children?.[0]?.value).toBe(
      '提交 Issue、Pull Request 或日志前，删除 Cookie。',
    );
  });

  it('标记行独占一段时，保留后续段落作为正文', () => {
    const tree = root(blockquote(paragraph(text('[!WARNING]')), paragraph(text('正文'))));

    transformGithubAlerts(tree);

    const alert = tree.children?.[0];
    expect(alert?.data?.hProperties?.className).toEqual([
      'markdown-alert',
      'markdown-alert-warning',
    ]);
    expect(alert?.children).toHaveLength(1);
    expect(alert?.children?.[0]?.children?.[0]?.value).toBe('正文');
  });

  it('大小写与尾随空格也能识别', () => {
    const tree = root(blockquote(paragraph(text('[!note]   '), text('补充说明'))));

    transformGithubAlerts(tree);

    expect(tree.children?.[0]?.data?.hProperties?.className).toEqual([
      'markdown-alert',
      'markdown-alert-note',
    ]);
  });

  it('非 alert 的块引用保持原样', () => {
    const quote = blockquote(paragraph(text('普通引用')));
    transformGithubAlerts(root(quote));
    expect(quote.data).toBeUndefined();
  });

  it('标记出现在段落中间时不转换', () => {
    const quote = blockquote(paragraph(text('开头 [!NOTE] 中间')));
    transformGithubAlerts(root(quote));
    expect(quote.data).toBeUndefined();
  });

  it('嵌套在 alert 内的块引用同样处理', () => {
    const tree = root(
      blockquote(paragraph(text('[!TIP]')), blockquote(paragraph(text('[!CAUTION]\n小心')))),
    );

    transformGithubAlerts(tree);

    const outer = tree.children?.[0];
    const inner = outer?.children?.[0];
    expect(outer?.data?.hProperties?.className).toEqual(['markdown-alert', 'markdown-alert-tip']);
    expect(inner?.data?.hProperties?.className).toEqual([
      'markdown-alert',
      'markdown-alert-caution',
    ]);
  });
});
