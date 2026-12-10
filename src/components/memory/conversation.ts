import {
  isValidScopeAvatarUrl,
  resolveMemoryAssetUrl,
  speakerFallbackAvatarUrl,
} from './memoryUtils';

// 记忆片段里的对话原文是 `昵称(uid): 内容` 的纯文本行；这里解析成 IM 风格的消息序列。

export type ConversationAttachmentKind = 'image' | 'face' | 'voice' | 'video' | 'file';

export interface ConversationAttachment {
  id: string;
  kind: ConversationAttachmentKind;
  label: string;
}

export interface ConversationMessage {
  key: string;
  userId: string;
  name: string;
  text: string;
  time: string | null;
  system: boolean;
  attachments: ConversationAttachment[];
  /** 引用回复：被引用的原文（后端没给时为空） */
  quote?: string;
  /** 该条是引用回复 */
  isReply?: boolean;
  /** 说话者前缀里带的 @ 目标（uid 或昵称） */
  mentions?: string[];
}

export interface SpeakerHint {
  userId: string;
  name?: string;
  avatarUrl?: string;
}

export interface ConversationSpeaker {
  userId: string;
  name: string;
  avatarUrl: string;
  colorIndex: number;
  messageCount: number;
}

const LEADING_TIME = /^\[?(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}[ T]\d{1,2}:\d{2}(?::\d{2})?)\]?[ \t]+/;
// 昵称取到第一个括号：uid 只认账号形态，避免把「今天(周三): …」这类正文误判成说话者。
// 括号后允许跟 @ 目标：后端把 @ 消息写成「昵称(uid) @被@者: 内容」。
const SPEAKER_LINE =
  /^(.+?)\(([A-Za-z0-9_.:@-]{2,64})\)([ \t]+(?:@[^\s:：@]{1,32})+)?[ \t]*:[ \t]?(.*)$/;
// 引用回复：「昵称(uid) -> 引用前文「被引用原文」：回复正文」；没有「」时冒号后直接是回复正文。
const QUOTE_LINE =
  /^(.+?)\(([A-Za-z0-9_.:@-]{2,64})\)[ \t]*(?:->|→|=>)?[ \t]*引用前文[ \t]*(?:「([^」]*)」)?[ \t]*(?:[:：][ \t]*(.*))?$/;
const MEDIA_TOKEN = /\[(图片|表情|语音|视频|文件|image|face|voice|video|file)[ \t:：]*([^\]]*)\]/gi;

const MEDIA_KIND: Record<string, ConversationAttachmentKind> = {
  图片: 'image',
  image: 'image',
  表情: 'face',
  face: 'face',
  语音: 'voice',
  voice: 'voice',
  视频: 'video',
  video: 'video',
  文件: 'file',
  file: 'file',
};

const SPEAKER_ACCENTS = [
  { name: 'text-sky-600 dark:text-sky-400', ring: 'ring-sky-500/35', soft: 'bg-sky-500/10' },
  {
    name: 'text-emerald-600 dark:text-emerald-400',
    ring: 'ring-emerald-500/35',
    soft: 'bg-emerald-500/10',
  },
  {
    name: 'text-amber-600 dark:text-amber-400',
    ring: 'ring-amber-500/35',
    soft: 'bg-amber-500/10',
  },
  {
    name: 'text-violet-600 dark:text-violet-400',
    ring: 'ring-violet-500/35',
    soft: 'bg-violet-500/10',
  },
  { name: 'text-rose-600 dark:text-rose-400', ring: 'ring-rose-500/35', soft: 'bg-rose-500/10' },
  { name: 'text-cyan-600 dark:text-cyan-400', ring: 'ring-cyan-500/35', soft: 'bg-cyan-500/10' },
];

export function speakerAccent(colorIndex: number) {
  return SPEAKER_ACCENTS[Math.abs(colorIndex) % SPEAKER_ACCENTS.length];
}

function splitMedia(
  text: string,
  keyPrefix: string,
): { text: string; attachments: ConversationAttachment[] } {
  const attachments: ConversationAttachment[] = [];
  const stripped = text.replace(
    MEDIA_TOKEN,
    (_match: string, rawKind: string, rawLabel: string) => {
      const kind = MEDIA_KIND[rawKind] ?? MEDIA_KIND[rawKind.toLowerCase()] ?? 'file';
      attachments.push({
        id: `${keyPrefix}-a${attachments.length}`,
        kind,
        label: (rawLabel || '').trim(),
      });
      return '';
    },
  );
  return { text: stripped.trim(), attachments };
}

function parseMentions(segment: string | undefined): string[] | undefined {
  if (!segment) return undefined;
  const tokens = segment
    .trim()
    .split(/[ \t]+/)
    .map((token) => token.replace(/^@/, ''))
    .filter(Boolean);
  return tokens.length > 0 ? tokens : undefined;
}

/** 把片段正文解析成消息序列；无说话者前缀的行并入上一条（首行则作为系统提示）。 */
export function parseEpisodeContent(content: string): ConversationMessage[] {
  const messages: ConversationMessage[] = [];
  const lines = (content || '').replace(/\r\n?/g, '\n').split('\n');

  lines.forEach((rawLine, index) => {
    const key = `m${index}`;
    let line = rawLine;
    let time: string | null = null;
    const timeMatch = LEADING_TIME.exec(line);
    if (timeMatch) {
      time = timeMatch[1];
      line = line.slice(timeMatch[0].length);
    }

    const quoteMatch = QUOTE_LINE.exec(line);
    if (quoteMatch) {
      const [, name, userId, quoted, reply] = quoteMatch;
      const parsed = splitMedia(reply ?? '', key);
      messages.push({
        key,
        userId,
        name: name.trim(),
        text: parsed.text,
        time,
        system: false,
        attachments: parsed.attachments,
        quote: quoted?.trim() || undefined,
        isReply: true,
      });
      return;
    }

    const speakerMatch = SPEAKER_LINE.exec(line);
    if (speakerMatch) {
      const [, name, userId, mentionSegment, body] = speakerMatch;
      const parsed = splitMedia(body, key);
      messages.push({
        key,
        userId,
        name: name.trim(),
        text: parsed.text,
        time,
        system: false,
        attachments: parsed.attachments,
        mentions: parseMentions(mentionSegment),
      });
      return;
    }

    if (time === null && messages.length > 0) {
      if (rawLine.trim() === '') return;
      const prev = messages[messages.length - 1];
      const parsed = splitMedia(rawLine, key);
      prev.text = prev.text ? `${prev.text}\n${parsed.text}` : parsed.text;
      prev.attachments = [...prev.attachments, ...parsed.attachments];
      return;
    }

    if (rawLine.trim() === '') return;
    const parsed = splitMedia(line, key);
    messages.push({
      key,
      userId: '',
      name: '',
      text: parsed.text,
      time,
      system: true,
      attachments: parsed.attachments,
    });
  });

  return messages;
}

/** 按首次发言顺序整理说话者；头像优先用调用方给的提示，其次 QQ 兜底。 */
export function buildConversationSpeakers(
  messages: ConversationMessage[],
  hints: SpeakerHint[] = [],
): ConversationSpeaker[] {
  const hintById = new Map<string, SpeakerHint>();
  for (const hint of hints) {
    if (hint.userId && !hintById.has(hint.userId)) hintById.set(hint.userId, hint);
  }

  const byId = new Map<string, ConversationSpeaker>();
  for (const msg of messages) {
    if (msg.system || !msg.userId) continue;
    const existing = byId.get(msg.userId);
    if (existing) {
      existing.messageCount += 1;
      continue;
    }
    const hint = hintById.get(msg.userId);
    const rawAvatar =
      hint?.avatarUrl && isValidScopeAvatarUrl(hint.avatarUrl) ? hint.avatarUrl : '';
    byId.set(msg.userId, {
      userId: msg.userId,
      name: msg.name || hint?.name || msg.userId,
      avatarUrl: rawAvatar
        ? resolveMemoryAssetUrl(rawAvatar)
        : speakerFallbackAvatarUrl(msg.userId),
      colorIndex: byId.size,
      messageCount: 1,
    });
  }
  return Array.from(byId.values());
}

export function countAttachments(
  messages: ConversationMessage[],
  kind: ConversationAttachmentKind,
): number {
  return messages.reduce(
    (total, msg) => total + msg.attachments.filter((item) => item.kind === kind).length,
    0,
  );
}
