// ============================================================================
// 会话管理（消息记录）· 类型、渲染辅助、WebSocket 客户端
//
// 段结构由后端 `gsuid_core/message_history/segments.py` 生成，两边必须同步改。
// ============================================================================

import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { getAuthToken, getCustomApiHost, resolveApiAssetUrl } from '@/lib/api';
import {
  type ChatBlock,
  type ChatMessage,
  type Conversation,
  type LiveChatIdentity,
  type MessageSegment,
  PLATFORM_BOT_ID,
  WS_BOT_ID,
  blocksPreview,
} from '@/lib/liveChat';

export const VIRTUAL_SESSION_PREFIX = 'virtual:';

export function isVirtualSessionId(sessionId: string | null | undefined): boolean {
  return Boolean(sessionId?.startsWith(VIRTUAL_SESSION_PREFIX));
}

type SegType =
  | 'text'
  | 'at'
  | 'reply'
  | 'image'
  | 'record'
  | 'video'
  | 'file'
  | 'face'
  | 'forward'
  | 'markdown'
  | 'button'
  | 'ark'
  | 'meta'
  | 'unknown';

export interface BtnItem {
  text?: string;
  /** 按钮携带的原始数据：命令按钮是命令文本，跳转按钮是 URL */
  data?: string;
  callback?: string;
  input?: string;
  link?: string;
  prefix?: string;
  pressed_text?: string;
  content?: string;
  confirm_text?: string;
  cancel_text?: string;
  /**
   * 线框/底色，和 QQ 客户端一致：
   * `0`/`2` 灰线框、`1` 蓝线框、`3` 灰线框红字、`4` 蓝底白字
   */
  style?: number;
  /** `0` 跳转链接、`1` 回调、`2` 命令、`-1` 自适应 */
  action?: number;
  permission?: number;
  /** 早柚协议原始拼写（历史 typo 保留） */
  permisson?: number;
  specify_role_ids?: string[];
  specify_user_ids?: string[];
  unsupport_tips?: string;
  limited?: boolean;
  enter?: boolean;
}

export interface MsgSeg {
  type: SegType;
  text?: string;
  qq?: string;
  name?: string;
  id?: string;
  url?: string;
  error?: string;
  count?: number;
  items?: MsgSeg[][];
  images?: MsgSeg[];
  files?: MsgSeg[];
  node?: MsgSeg;
  content?: string;
  template?: Record<string, unknown>;
  rows?: BtnItem[][];
  raw?: string;
  templateId?: number;
  kv?: Array<{ key: string; value: string }>;
  kind?: string;
  event?: string;
  data?: Record<string, unknown>;
  user_name?: string;
  bot_self_id?: string;
}

export interface MsgSender {
  user_id?: string;
  nickname?: string;
  card?: string;
  avatar?: string;
  role?: string;
  title?: string;
  openid?: string;
  unionid?: string;
}

/** A 轨会话内链接（后端 EventLink）：seq 序号、引用边、@ 关系、证据观测 ID */
export interface ChatMsgLink {
  seq?: number;
  msg_id?: string;
  reply_to_seq?: number | null;
  reply_to_author?: string | null;
  at_targets?: string[];
  at_self?: boolean;
  in_reply_to_seqs?: number[];
  seen_seq?: number;
  evidence?: string[];
}

/** 工具证据观测（/api/history/chat/{id}/evidence 返回） */
export interface EvidenceObservation {
  obs_id: string;
  tool_name: string;
  service: string;
  requested_by: string;
  requested_by_seq: number;
  credential_owner: string | null;
  outcome: string;
  outcome_label: string;
  stale: boolean;
  observed_at: number;
  summary: string;
  handle: string;
}

export interface ChatMetaEvent {
  event: string;
  data?: Record<string, unknown>;
  user_name?: string;
  bot_self_id?: string;
}

export interface ChatMsg {
  key?: string;
  role: 'user' | 'assistant' | 'system';
  self: boolean;
  user_id: string;
  user_name?: string | null;
  user_avatar?: string | null;
  timestamp: number;
  content: string;
  segments: MsgSeg[];
  sender: MsgSender;
  msg_id?: string;
  /** A 轨链接：seq / 引用边 / 证据观测 ID；老记录或未分配时为 null */
  link?: ChatMsgLink | null;
  /** 出站通道标识（如 persona / command / tool_delivery / plugin_broadcast） */
  speech_channel?: string;
  /** 订阅/群播报来源标签（如 订阅鸣潮公告） */
  source_label?: string;
  /** 图片 ID → 单行视觉摘要（单队列回写） */
  visual_digests?: Record<string, string>;
  /** WS 实时帧才有：后端算好的列表摘要，前端不再自己压一遍 */
  preview?: string;
  /** 虚拟会话消息发送状态 */
  status?: 'sending' | 'sent' | 'failed';
  /** 虚拟会话消息是否已撤回 */
  recalled?: boolean;
  /** 是否为系统提示消息（如禁言控制、元事件） */
  isSystem?: boolean;
  /** 后端 system 角色标记（真实会话的 meta 事件） */
  is_system?: boolean;
  /** 进退群 / 戳一戳等 meta 事件结构 */
  meta_event?: ChatMetaEvent | null;
  /** 虚拟会话原始早柚协议段（用于重试 / +1 / 复制） */
  rawSegments?: MessageSegment[];
}

export interface SessionItem {
  session_id: string;
  type: 'group' | 'private';
  WS_BOT_ID?: string;
  bot_id?: string;
  bot_self_id?: string;
  group_id?: string | null;
  user_id?: string;
  title: string;
  avatar: string;
  message_count: number;
  last_access?: number;
  created_at?: number;
  last_preview: string;
  last_role: string;
  last_time: number;
  pinned: boolean;
  blacklisted: boolean;
  note: string;
  /** 是否为自主创建的持久化虚拟会话（webconsole_livechat） */
  virtual?: boolean;
  /** 虚拟会话在 liveChat state 中的原始 id（如 group:xxx 或 direct:xxx） */
  virtualConvId?: string;
}

/** 将 LiveChat 的 ChatBlock[] 转换为 SessionManagement 的 MsgSeg[] */
export function chatBlocksToMsgSegs(
  blocks: ChatBlock[],
  allMessages: ChatMessage[],
  identity: LiveChatIdentity,
  replyToId?: string,
  agentName?: string,
): MsgSeg[] {
  const segs: MsgSeg[] = [];

  for (const b of blocks) {
    switch (b.kind) {
      case 'text':
        segs.push({ type: 'text', text: b.text });
        break;
      case 'at':
        segs.push({
          type: 'at',
          qq: b.userId,
          name: `@${b.userId}`,
        });
        break;
      case 'reply': {
        const targetId = replyToId || b.msgId;
        const quoted = allMessages.find((x) => x.id === targetId || x.msgId === targetId);
        const quotedSender = quoted
          ? quoted.role === 'user'
            ? quoted.senderName || identity.nickname || identity.userId
            : agentName || quoted.senderName || 'Agent'
          : undefined;
        const quotedText = quoted ? blocksPreview(quoted.blocks) : undefined;
        segs.push({
          type: 'reply',
          id: b.msgId,
          text: quotedSender
            ? `${quotedSender}${quotedText ? `: ${quotedText}` : ''}`
            : quotedText || `#${b.msgId}`,
        });
        break;
      }
      case 'image':
        segs.push({ type: 'image', url: b.src, raw: b.raw });
        break;
      case 'record':
        segs.push({ type: 'record', url: b.src });
        break;
      case 'video':
        segs.push({ type: 'video', url: b.src });
        break;
      case 'file':
        segs.push({ type: 'file', name: b.name, url: b.src });
        break;
      case 'markdown':
        segs.push({ type: 'markdown', content: b.text });
        break;
      case 'buttons':
        segs.push({
          type: 'button',
          rows: b.rows.map((row) =>
            row.map(
              (btn): BtnItem => ({
                text: btn.text,
                data: btn.data || btn.text,
                pressed_text: btn.pressed_text ?? undefined,
                style: btn.style ?? 1,
                action: btn.action ?? -1,
                permission: btn.permisson ?? 2,
                permisson: btn.permisson ?? 2,
                specify_role_ids: btn.specify_role_ids ?? [],
                specify_user_ids: btn.specify_user_ids ?? [],
                unsupport_tips: btn.unsupport_tips ?? '',
                limited:
                  (btn.permisson !== undefined && btn.permisson !== 2) ||
                  Boolean(btn.specify_user_ids?.length) ||
                  Boolean(btn.specify_role_ids?.length),
              }),
            ),
          ),
        });
        break;
      case 'node':
        segs.push({
          type: 'forward',
          count: b.items.length,
          items: b.items.map((itemBlocks) =>
            chatBlocksToMsgSegs(itemBlocks, allMessages, identity, undefined, agentName),
          ),
        });
        break;
      case 'meta':
        segs.push({
          type: 'text',
          text: `[Meta · ${b.event}] ${JSON.stringify(b.data)}`,
        });
        break;
      case 'control':
        segs.push({
          type: 'text',
          text: `[${b.type}] ${typeof b.data === 'string' ? b.data : JSON.stringify(b.data)}`,
        });
        break;
      case 'unknown':
        segs.push({
          type: 'unknown',
          kind: b.type,
          raw: typeof b.data === 'string' ? b.data : JSON.stringify(b.data),
        });
        break;
    }
  }

  return segs;
}

export interface VirtualAgentProfile {
  name?: string;
  avatar?: string;
}

/** 将 LiveChat 的单条 ChatMessage 转换为 SessionManagement 的 ChatMsg */
export function liveChatMessageToChatMsg(
  msg: ChatMessage,
  allMessages: ChatMessage[],
  identity: LiveChatIdentity,
  agentProfile?: VirtualAgentProfile,
): ChatMsg {
  const isUser = msg.role === 'user';
  const isSystem = msg.role === 'system';
  const agentName = agentProfile?.name?.trim() || msg.senderName || 'Agent';
  const senderName = isUser
    ? msg.senderName || identity.nickname || identity.userId
    : isSystem
      ? 'System'
      : agentName;
  const senderAvatar = isUser
    ? msg.senderAvatar || identity.avatar || ''
    : isSystem
      ? ''
      : agentProfile?.avatar || msg.senderAvatar || '';
  const senderId = isUser
    ? identity.userId
    : agentProfile?.name?.trim() || identity.botSelfId || PLATFORM_BOT_ID;
  const segments = chatBlocksToMsgSegs(msg.blocks, allMessages, identity, msg.replyTo, agentName);
  const content = blocksPreview(msg.blocks);

  return {
    key: msg.id,
    msg_id: msg.msgId || msg.id,
    role: isUser ? 'user' : 'assistant',
    // 在虚拟会话中，用户自己发送的消息在右侧（self = isUser）
    self: isUser,
    user_id: senderId,
    user_name: senderName,
    user_avatar: senderAvatar,
    timestamp: Math.floor((msg.timestamp || Date.now()) / 1000),
    content,
    segments,
    sender: {
      user_id: senderId,
      nickname: senderName,
      avatar: senderAvatar || undefined,
    },
    status: msg.status,
    recalled: msg.recalled,
    isSystem,
    rawSegments: msg.rawContent,
  };
}

export interface VirtualSessionMeta {
  pinned?: boolean;
  note?: string;
  avatar?: string;
  personaName?: string;
}

/** 将 LiveChat 的 Conversation 转换为 SessionList 可渲染的 SessionItem */
export function conversationToSessionItem(
  conv: Conversation,
  identity: LiveChatIdentity,
  meta?: VirtualSessionMeta,
): SessionItem {
  const lastMsg = conv.messages[conv.messages.length - 1];
  const lastRole = lastMsg ? (lastMsg.role === 'bot' ? 'assistant' : 'user') : '';
  const lastTimeSec = Math.floor((conv.updatedAt || Date.now()) / 1000);
  const personaName = meta?.personaName?.trim();

  return {
    session_id: `${VIRTUAL_SESSION_PREFIX}${conv.id}`,
    type: conv.type === 'group' ? 'group' : 'private',
    WS_BOT_ID: WS_BOT_ID,
    bot_id: PLATFORM_BOT_ID,
    bot_self_id: personaName || identity.botSelfId || 'gscore_bot',
    group_id: conv.type === 'group' ? conv.targetId : null,
    user_id: conv.type === 'direct' ? conv.targetId : identity.userId,
    title: conv.name || conv.targetId,
    avatar: meta?.avatar || '',
    message_count: conv.messages.length,
    last_preview: conv.lastPreview || (lastMsg ? blocksPreview(lastMsg.blocks) : ''),
    last_role: lastRole,
    last_time: lastTimeSec,
    pinned: Boolean(meta?.pinned),
    blacklisted: false,
    note: meta?.note || '',
    virtual: true,
    virtualConvId: conv.id,
  };
}

export interface SessionPrefs {
  session_id: string;
  pinned: boolean;
  blacklisted: boolean;
  note: string;
}

export interface TargetInfo {
  type: 'group' | 'user';
  key: string;
  id: string;
  name: string;
  avatar: string;
  member_count?: number;
  card?: string;
  role?: string;
  title?: string;
  openid?: string;
  unionid?: string;
}

export interface SendPayload {
  mode: 'plain' | 'markdown' | 'card' | 'rich';
  text?: string;
  markdown?: string;
  /** `{type, content}` 的 JSON，服务端包成 card 段 */
  card?: string;
  at?: string;
  reply?: string;
  images?: File[];
  records?: File[];
  videos?: File[];
  files?: File[];
}

export interface ParsedSessionId {
  wsBotId: string;
  botId: string;
  botSelfId: string;
  type: 'group' | 'private';
  targetId: string;
  botKey: string;
}

/** 解析 `{WS_BOT_ID}:{bot_id}:{bot_self_id}:{group|private}:{target_id}`。 */
export function parseSessionId(sessionId: string): ParsedSessionId | null {
  const parts = sessionId.split(':');
  if (parts.length < 5) return null;
  const [wsBotId, botId, botSelfId, rawType, ...rest] = parts;
  const targetId = rest.join(':');
  if (!wsBotId || !botId || !botSelfId || !targetId) return null;
  if (rawType !== 'group' && rawType !== 'private') return null;
  return {
    wsBotId,
    botId,
    botSelfId,
    type: rawType,
    targetId,
    botKey: `${wsBotId}:${botSelfId}`,
  };
}

/** Bot 的唯一键：一个适配器下可能挂多个号，WS_BOT_ID 也要算进去 */
export function botKeyOf(session: SessionItem): string {
  return `${session.WS_BOT_ID ?? ''}:${session.bot_self_id ?? ''}`;
}

/** 群身份 → i18n key。认不出就原样显示 role 原文 */
export const ROLE_KEY: Record<string, string> = {
  owner: 'sessionManagement.roleOwner',
  admin: 'sessionManagement.roleAdmin',
};

const pad = (n: number) => String(n).padStart(2, '0');

export function formatClock(ts?: number): string {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDay(ts?: number): string {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 列表里的时间：今天只给时分，更早的给月日 */
export function formatListTime(ts?: number): string {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  return sameDay ? formatClock(ts) : `${d.getMonth() + 1}-${pad(d.getDate())}`;
}

/** 消息流里的日期分隔：与上一条不同天就插一条 */
export function needDayDivider(prev?: number, current?: number): boolean {
  if (!current) return false;
  if (!prev) return true;
  return formatDay(prev) !== formatDay(current);
}

// ---------------------------------------------------------------------------
// Markdown：marked(breaks) + DOMPurify
// ---------------------------------------------------------------------------

let purifyHooked = false;
function purifier() {
  if (!purifyHooked) {
    // 面板是单页应用，链接在原标签页打开会把整个面板顶掉
    DOMPurify.addHook('afterSanitizeAttributes', (node) => {
      if (node.tagName === 'A') {
        // 内联指令按钮不是真链接，点击由 SegmentView 接管，别给它开新标签页
        const href = node.getAttribute('href') ?? '';
        if (!href.startsWith(INLINE_CMD_PREFIX)) {
          node.setAttribute('target', '_blank');
          node.setAttribute('rel', 'noopener noreferrer');
        }
      }
      if (node.tagName === 'IMG') {
        // markdown 里的图片不走 SegmentView，host 只能在这里补
        const src = node.getAttribute('src');
        if (src) node.setAttribute('src', assetUrl(src));
        // QQ 的 multimedia 直链只要带 Referer 就 400，浏览器跨域取图默认会带，这里统一关掉
        node.setAttribute('referrerpolicy', 'no-referrer');
      }
    });
    purifyHooked = true;
  }
  return DOMPurify;
}

/** 内联指令按钮在锚点里的前缀，点击由 SegmentView 事件委托接管 */
const INLINE_CMD_PREFIX = '#inlinecmd:';

/**
 * QQ 的 `[文字](mqqapi://aio/inlinecmd?command=xxx)` 是「点了就发这句话」的按钮。
 * DOMPurify 会把这个私有协议整个剥掉，所以先换成锚点，渲染后再接管点击。
 */
function rewriteInlineCmd(content: string): string {
  return content.replace(
    /\[([^\]\n]+)\]\(mqqapi:\/\/aio\/inlinecmd\?([^)\n]+)\)/g,
    (_all, text: string, query: string) => {
      const command = new URLSearchParams(query).get('command') ?? '';
      if (!command) return text;
      const rawUrl = `mqqapi://aio/inlinecmd?${query}`;
      return `[${text}](${INLINE_CMD_PREFIX}${encodeURIComponent(rawUrl)})`;
    },
  );
}

/** 当前 hash 路由；内联指令锚点落在它下面，避免 `#inlinecmd:` 顶掉路由。 */
function currentRouteHash(): string {
  if (typeof window === 'undefined') return '#/';
  const hash = window.location.hash;
  const idx = hash.indexOf(INLINE_CMD_PREFIX);
  const clean = idx >= 0 ? hash.slice(0, idx) : hash;
  return clean.startsWith('#/') ? clean : '#/';
}

/**
 * 渲染后的收尾：
 * 1. `![图片 #36px #36px](src)` 的 alt 里带着插件的尺寸约定，落到 style 上才生效；
 * 2. 内联指令锚点改走 data 属性并留在当前路由下，。
 */
function layoutInline(html: string): string {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  const routeHash = currentRouteHash();

  holder.querySelectorAll('img').forEach((img) => {
    const alt = img.getAttribute('alt') ?? '';
    const size = alt.match(/#(\d+)(?:px)?(?:\s+#(\d+)(?:px)?)?/);
    if (!size) return;
    const width = Number(size[1]);
    const height = Number(size[2] ?? size[1]);
    if (!width || !height) return;
    img.style.width = `${width}px`;
    img.style.height = `${height}px`;
    img.classList.add('seg-inline-img');
    img.setAttribute('alt', '');
  });

  holder.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((a) => {
    const href = a.getAttribute('href') ?? '';
    if (href.startsWith(INLINE_CMD_PREFIX)) {
      let payload = href.slice(INLINE_CMD_PREFIX.length);
      try {
        payload = decodeURIComponent(payload);
      } catch {
        // 非法编码保持原文
      }
      const rawUrl = payload.startsWith('mqqapi://')
        ? payload
        : `mqqapi://aio/inlinecmd?command=${encodeURIComponent(payload)}`;
      const query = rawUrl.includes('?') ? rawUrl.slice(rawUrl.indexOf('?') + 1) : '';
      const command = new URLSearchParams(query).get('command') ?? '';
      if (!command) {
        a.replaceWith(document.createTextNode(a.textContent ?? ''));
        return;
      }
      // 命令与原始链接放 data 属性；锚点留在当前路由下并带上可读命令
      a.setAttribute('data-inlinecmd', command);
      a.setAttribute('data-inlinecmd-url', rawUrl);
      a.setAttribute('href', `${routeHash}#inlinecmd:${command}`);
      return;
    }
    if (/^https?:/i.test(href)) a.setAttribute('rel', 'noopener noreferrer');
  });

  return holder.innerHTML;
}

/**
 * QQ 的 markdown 里一个换行就是一行，标准 markdown 会把单个换行折成空格，
 * 所以必须开 `breaks`，否则行会挤成一坨。
 */
export function markdownToHtml(content: string): string {
  if (!content) return '';
  const parsed = marked.parse(rewriteInlineCmd(content), { async: false, breaks: true }) as string;
  const sanitized = purifier().sanitize(parsed, {
    FORBID_TAGS: ['style', 'script', 'iframe', 'form', 'input'],
  });
  return layoutInline(sanitized);
}

/** markdown 压成纯文本，复制出去 / 列表预览用 */
function mdToText(content: string): string {
  return String(content ?? '')
    .replace(/!\[([^\]\n]*)\]\([^)]*\)/g, (_all, alt: string) =>
      alt && !alt.includes('#') ? alt : '[图片]',
    )
    .replace(/\[([^\]\n]*)\]\([^)]*\)/g, '$1')
    .replace(/^[>\s]+/gm, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[`*_~]+/g, '');
}

/** 整条消息压成纯文本，右键「复制」用 */
export function messageToText(msg: ChatMsg): string {
  let out = '';
  for (const seg of msg.segments ?? []) {
    switch (seg.type) {
      case 'text':
        out += seg.text ?? '';
        break;
      case 'at':
        out += `@${seg.name || seg.qq || ''} `;
        break;
      case 'markdown':
        out += mdToText(seg.content ?? '');
        break;
      case 'image':
        out += '[图片] ';
        break;
      case 'record':
        out += '[语音] ';
        break;
      case 'video':
        out += '[视频] ';
        break;
      case 'file':
        out += '[文件] ';
        break;
      case 'face':
        out += '[表情] ';
        break;
      case 'forward':
        out += '[合并转发] ';
        break;
      case 'meta':
        out += `${seg.text ?? ''} `;
        break;
      default:
        break;
    }
  }
  return out.trim();
}

function banDurationSeconds(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.floor(raw);
  if (typeof raw === 'string' && /^-?\d+$/.test(raw.trim())) {
    return Number.parseInt(raw.trim(), 10);
  }
  return 0;
}

function formatBanDuration(
  raw: unknown,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  const seconds = banDurationSeconds(raw);
  if (seconds <= 0) return '';
  if (seconds % 86400 === 0) return t('sessionManagement.metaDurationDay', { n: seconds / 86400 });
  if (seconds % 3600 === 0) return t('sessionManagement.metaDurationHour', { n: seconds / 3600 });
  if (seconds % 60 === 0) return t('sessionManagement.metaDurationMinute', { n: seconds / 60 });
  return t('sessionManagement.metaDurationSecond', { n: seconds });
}

/** meta 文案片段：`copyId` 非空表示这段是昵称，点击复制对应原始 ID。 */
export interface MetaTextPart {
  text: string;
  copyId?: string;
}

const META_COPY_OPEN = '\uE000';
const META_COPY_SEP = '\uE001';
const META_COPY_CLOSE = '\uE002';

/** 用私有区字符给昵称打上原始 ID 标记，渲染前再拆成可点击片段。 */
function markMetaId(id: string, text: string): string {
  if (!id) return text;
  return `${META_COPY_OPEN}${id}${META_COPY_SEP}${text}${META_COPY_CLOSE}`;
}

/** 把带 ID 标记的文案拆成普通文本与可复制昵称片段。 */
export function splitMetaEventParts(marked: string): MetaTextPart[] {
  const parts: MetaTextPart[] = [];
  let rest = marked;
  while (rest) {
    const open = rest.indexOf(META_COPY_OPEN);
    if (open < 0) {
      parts.push({ text: rest });
      break;
    }
    if (open > 0) parts.push({ text: rest.slice(0, open) });
    const close = rest.indexOf(META_COPY_CLOSE, open + 1);
    if (close < 0) {
      parts.push({ text: rest.slice(open) });
      break;
    }
    const inner = rest.slice(open + 1, close);
    const sep = inner.indexOf(META_COPY_SEP);
    if (sep < 0) {
      parts.push({ text: inner });
    } else {
      parts.push({ text: inner.slice(sep + 1), copyId: inner.slice(0, sep) });
    }
    rest = rest.slice(close + 1);
  }
  return parts;
}

/** 取 meta 事件发起者的显示名与可复制 ID；批量摘要也复用这套取名规则。 */
function metaActor(
  msg: ChatMsg,
  t: (key: string, params?: Record<string, string | number>) => string,
): {
  data: Record<string, unknown>;
  name: string;
  actorId: string;
  copyId: string;
  botSelfId: string;
  nameParam: string;
} {
  const meta = msg.meta_event;
  const sender = msg.sender ?? {};
  const uid = msg.user_id ?? '';
  const botSelfId = meta?.bot_self_id ?? '';
  const isSelfActor = Boolean(uid && botSelfId && uid === botSelfId);
  const metaName = meta?.user_name && meta.user_name !== uid ? meta.user_name : '';
  const name = isSelfActor
    ? t('sessionManagement.metaYou')
    : sender.card ||
      sender.nickname ||
      metaName ||
      msg.user_name ||
      meta?.user_name ||
      uid ||
      t('sessionManagement.unknown');
  const data = meta?.data ?? {};
  const rawActorId = data.user_id;
  const actorId =
    typeof rawActorId === 'string' || typeof rawActorId === 'number' ? String(rawActorId) : uid;
  const copyId = actorId || (isSelfActor ? botSelfId : '');
  return { data, name, actorId, copyId, botSelfId, nameParam: markMetaId(copyId, name) };
}

function isKickedMeta(data: Record<string, unknown>): boolean {
  const rawKick = data.kick;
  const subType = typeof data.sub_type === 'string' ? data.sub_type : '';
  return rawKick === true || rawKick === 'true' || subType === 'kick' || subType === 'kick_me';
}

/** meta 事件按当前界面语言拼成带可复制昵称标记的文案。 */
function buildMarkedMetaText(
  msg: ChatMsg,
  t: (key: string, params?: Record<string, string | number>) => string,
  resolveName?: (uid: string) => string | undefined,
  times = 1,
): string {
  const meta = msg.meta_event;
  if (!meta) return msg.content || messageToText(msg);
  const { data, actorId, botSelfId, nameParam } = metaActor(msg, t);
  const rawTarget = data.target_id;
  const targetId =
    typeof rawTarget === 'string' || typeof rawTarget === 'number' ? String(rawTarget) : '';
  const dbTargetName = typeof data.target_name === 'string' ? data.target_name : '';
  const rawOperator = data.operator_id;
  const operatorId =
    typeof rawOperator === 'string' || typeof rawOperator === 'number' ? String(rawOperator) : '';
  const dbOperatorName = typeof data.operator_name === 'string' ? data.operator_name : '';
  const operatorName = operatorId
    ? operatorId === botSelfId
      ? t('sessionManagement.metaYou')
      : dbOperatorName || resolveName?.(operatorId) || operatorId
    : '';
  const operatorParam = markMetaId(operatorId, operatorName);
  switch (meta.event) {
    case 'user_join_group':
      return t('sessionManagement.metaJoinGroup', { name: nameParam });
    case 'user_exit_group': {
      if (!isKickedMeta(data)) return t('sessionManagement.metaExitGroup', { name: nameParam });
      return operatorName
        ? t('sessionManagement.metaExitKicked', { name: nameParam, operator: operatorParam })
        : t('sessionManagement.metaExitKickedNoOperator', { name: nameParam });
    }
    case 'group_ban': {
      const hasDuration = data.duration !== undefined && data.duration !== null;
      if (hasDuration && banDurationSeconds(data.duration) <= 0) {
        return operatorName
          ? t('sessionManagement.metaUnbanBy', { name: nameParam, operator: operatorParam })
          : t('sessionManagement.metaUnban', { name: nameParam });
      }
      const duration = formatBanDuration(data.duration, t);
      if (operatorName) {
        return duration
          ? t('sessionManagement.metaBanBy', {
              name: nameParam,
              operator: operatorParam,
              duration,
            })
          : t('sessionManagement.metaBanByNoDuration', {
              name: nameParam,
              operator: operatorParam,
            });
      }
      return duration
        ? t('sessionManagement.metaBan', { name: nameParam, duration })
        : t('sessionManagement.metaBanNoDuration', { name: nameParam });
    }
    case 'group_recall': {
      if (!operatorId || operatorId === actorId) {
        return t('sessionManagement.metaRecallSelf', { name: nameParam });
      }
      return t('sessionManagement.metaRecallBy', { name: nameParam, operator: operatorParam });
    }
    case 'poke': {
      const rawIsYou = data.is_you;
      const isYou = rawIsYou === true || rawIsYou === 'true';
      if (isYou || (targetId && botSelfId && targetId === botSelfId)) {
        const target = markMetaId(targetId || botSelfId, t('sessionManagement.metaYou'));
        return times > 1
          ? t('sessionManagement.metaPokeYouTimes', { name: nameParam, target, count: times })
          : t('sessionManagement.metaPokeYou', { name: nameParam, target });
      }
      const target = targetId ? dbTargetName || resolveName?.(targetId) || targetId : '';
      if (target) {
        const targetParam = markMetaId(targetId, target);
        return times > 1
          ? t('sessionManagement.metaPokeTargetTimes', {
              name: nameParam,
              target: targetParam,
              count: times,
            })
          : t('sessionManagement.metaPokeTarget', { name: nameParam, target: targetParam });
      }
      return times > 1
        ? t('sessionManagement.metaPokeTimes', { name: nameParam, count: times })
        : t('sessionManagement.metaPoke', { name: nameParam });
    }
    default:
      return t('sessionManagement.metaEventOther', { event: meta.event });
  }
}

/** meta 事件按当前界面语言拆成片段，昵称片段带 `copyId` 供点击复制。 */
export function formatMetaEventParts(
  msg: ChatMsg,
  t: (key: string, params?: Record<string, string | number>) => string,
  resolveName?: (uid: string) => string | undefined,
  times = 1,
): MetaTextPart[] {
  return splitMetaEventParts(buildMarkedMetaText(msg, t, resolveName, times));
}

/** meta 事件按当前界面语言拼成一行系统提示文案（纯文本，不含可点击标记）。 */
export function formatMetaEventText(
  msg: ChatMsg,
  t: (key: string, params?: Record<string, string | number>) => string,
  resolveName?: (uid: string) => string | undefined,
  times = 1,
): string {
  return formatMetaEventParts(msg, t, resolveName, times)
    .map((part) => part.text)
    .join('');
}

/** 批量退群摘要（连续退群超过阈值折叠成一行时显示）。 */
export function formatMetaGroupText(
  msgs: ChatMsg[],
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  const first = msgs[0];
  if (!first) return '';
  const { name } = metaActor(first, t);
  const count = msgs.length;
  const allKicked = msgs.every((item) => isKickedMeta(item.meta_event?.data ?? {}));
  return allKicked
    ? t('sessionManagement.metaExitGroupBatchKicked', { name, count })
    : t('sessionManagement.metaExitGroupBatch', { name, count });
}

/** 消息是否含服务端可复读内容（文字 / markdown / 有地址的图片）。 */
export function hasRepeatableContent(msg: ChatMsg): boolean {
  const segments = msg.segments ?? [];
  if (segments.length === 0) return Boolean((msg.content ?? '').trim());
  return segments.some(
    (seg) =>
      (seg.type === 'text' && Boolean((seg.text ?? '').trim())) ||
      (seg.type === 'markdown' && Boolean((seg.content ?? '').trim())) ||
      (seg.type === 'image' && Boolean((seg.url ?? '').trim())),
  );
}

/** 资源地址：直链原样用，`/api/...` 在自定义后端时补 host（实现见 `lib/api`） */
export function assetUrl(url?: string): string {
  return resolveApiAssetUrl(url);
}

// ---------------------------------------------------------------------------
// WebSocket：新消息实时推送
// ---------------------------------------------------------------------------

export type WsFrame =
  | { type: 'message'; session_id: string; message: ChatMsg }
  | {
      type: 'message_patch';
      session_id: string;
      message: {
        role?: string;
        content?: string;
        timestamp?: number;
        msg_id?: string;
        recalled?: boolean;
      };
    }
  | { type: 'cleared'; session_id: string }
  | { type: 'deleted'; session_id: string }
  | { type: 'ping' };

function buildWsUrl(): string {
  const custom = getCustomApiHost()?.trim();
  let base: string;
  if (custom) {
    const withProto = /^https?:\/\//i.test(custom) ? custom : `http://${custom}`;
    const u = new URL(withProto);
    base = `${u.protocol === 'https:' ? 'wss:' : 'ws:'}//${u.host}`;
  } else {
    base = `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;
  }
  const token = getAuthToken();
  const query = token ? `?token=${encodeURIComponent(token)}` : '';
  return `${base}/api/history/chat/ws${query}`;
}

type SessionWsHandlers = {
  onFrame?: (frame: WsFrame) => void;
  onState?: (state: 'connecting' | 'open' | 'closed') => void;
};

/** 断线自动重连（指数退避，上限 30s）。组件卸载时记得 disconnect。 */
export class SessionChatWs {
  private ws: WebSocket | null = null;
  private handlers: SessionWsHandlers;
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;

  constructor(handlers: SessionWsHandlers) {
    this.handlers = handlers;
  }

  connect() {
    this.closed = false;
    this.open();
  }

  disconnect() {
    this.closed = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    try {
      this.ws?.close(1000, 'client disconnect');
    } catch {
      /* ignore */
    }
    this.ws = null;
    this.handlers.onState?.('closed');
  }

  private open() {
    if (this.closed) return;
    this.handlers.onState?.('connecting');
    let socket: WebSocket;
    try {
      socket = new WebSocket(buildWsUrl());
    } catch {
      this.scheduleRetry();
      return;
    }
    this.ws = socket;

    socket.onopen = () => {
      this.retry = 0;
      this.handlers.onState?.('open');
    };

    socket.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      try {
        const frame = JSON.parse(event.data) as WsFrame;
        if (frame?.type) this.handlers.onFrame?.(frame);
      } catch {
        /* 非 JSON 帧直接忽略 */
      }
    };

    socket.onclose = () => {
      this.ws = null;
      this.handlers.onState?.('closed');
      this.scheduleRetry();
    };

    socket.onerror = () => {
      /* onclose 会跟着来，重连逻辑统一放在那里 */
    };
  }

  private scheduleRetry() {
    if (this.closed) return;
    this.retry += 1;
    const delay = Math.min(3000 * 1.6 ** (this.retry - 1), 30000);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.open(), delay);
  }
}
