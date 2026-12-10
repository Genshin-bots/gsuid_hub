import { describe, expect, it } from 'vitest';
import { buildConversationSpeakers, countAttachments, parseEpisodeContent } from './conversation';

describe('parseEpisodeContent', () => {
  it('把「昵称(uid): 内容」解析成消息', () => {
    const messages = parseEpisodeContent(
      '连(1092052846): 浩哥.. 李教教我..\nlastsoy(1245359762): 啥玩意',
    );
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({
      userId: '1092052846',
      name: '连',
      text: '浩哥.. 李教教我..',
      system: false,
    });
    expect(messages[1].name).toBe('lastsoy');
  });

  it('昵称取到第一个括号，后续无前缀行并入上一条', () => {
    const messages = parseEpisodeContent('foo(1092052846): a(b): c\n续行');
    expect(messages).toHaveLength(1);
    expect(messages[0].userId).toBe('1092052846');
    expect(messages[0].text).toBe('a(b): c\n续行');
  });

  it('正文里的括号不会被误判成说话者', () => {
    const messages = parseEpisodeContent('今天(周三): 天气不错');
    expect(messages).toHaveLength(1);
    expect(messages[0].system).toBe(true);
    expect(messages[0].text).toBe('今天(周三): 天气不错');
  });

  it('首行无说话者前缀时作为系统提示', () => {
    const messages = parseEpisodeContent('以下是对话记录：\n连(1092052846): 来了');
    expect(messages[0].system).toBe(true);
    expect(messages[1].system).toBe(false);
  });

  it('抽取图片等媒体标记为附件', () => {
    const messages = parseEpisodeContent('连(1092052846): [图片 img_31c575c7ca154b2e]');
    expect(messages[0].text).toBe('');
    expect(messages[0].attachments).toEqual([
      { id: 'm0-a0', kind: 'image', label: 'img_31c575c7ca154b2e' },
    ]);
    expect(countAttachments(messages, 'image')).toBe(1);
  });

  it('识别行首时间戳', () => {
    const messages = parseEpisodeContent('[2026-12-07 14:00:54] 连(1092052846): 回家了');
    expect(messages[0].time).toBe('2026-12-07 14:00:54');
    expect(messages[0].userId).toBe('1092052846');
  });

  it('引用回复行解析成独立消息，带被引用原文', () => {
    const messages = parseEpisodeContent(
      '老舅(3062984575): 会按头运营商接盘的\n薯条(316385006) -> 引用前文「会按头运营商接盘的」：那华为立马被拆分了',
    );
    expect(messages).toHaveLength(2);
    expect(messages[1]).toMatchObject({
      userId: '316385006',
      name: '薯条',
      text: '那华为立马被拆分了',
      quote: '会按头运营商接盘的',
      isReply: true,
      system: false,
    });
  });

  it('引用前文没有「」时，冒号后是回复正文', () => {
    const messages = parseEpisodeContent('薯条(316385006) -> 引用前文: 但是没人有那么多钱');
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ text: '但是没人有那么多钱', isReply: true });
    expect(messages[0].quote).toBeUndefined();
  });

  it('说话者前缀里的 @ 目标解析成 mentions', () => {
    const messages = parseEpisodeContent('忆露(2497772784) @278799268: 全损没');
    expect(messages[0]).toMatchObject({
      userId: '2497772784',
      name: '忆露',
      text: '全损没',
      system: false,
    });
    expect(messages[0].mentions).toEqual(['278799268']);
  });

  it('空内容返回空数组', () => {
    expect(parseEpisodeContent('')).toEqual([]);
  });
});

describe('buildConversationSpeakers', () => {
  it('按首次发言排序并统计条数', () => {
    const messages = parseEpisodeContent('a(1092052846): x\nb(1245359762): y\na(1092052846): z');
    const speakers = buildConversationSpeakers(messages);
    expect(speakers.map((speaker) => speaker.userId)).toEqual(['1092052846', '1245359762']);
    expect(speakers[0].messageCount).toBe(2);
    expect(speakers[1].messageCount).toBe(1);
  });

  it('头像优先用提示，缺失时用 QQ 兜底', () => {
    const messages = parseEpisodeContent('a(1092052846): x\nb(1245359762): y\nc(abc): z');
    const speakers = buildConversationSpeakers(messages, [
      { userId: '1092052846', name: '阿连', avatarUrl: 'https://example.com/a.png' },
    ]);
    expect(speakers[0].avatarUrl).toBe('https://example.com/a.png');
    expect(speakers[1].avatarUrl).toBe('https://q1.qlogo.cn/g?b=qq&nk=1245359762&s=100');
    expect(speakers[2].avatarUrl).toBe('');
  });
});
