import { describe, expect, it } from 'vitest';
import {
  VIRTUAL_SESSION_PREFIX,
  botKeyOf,
  chatBlocksToMsgSegs,
  conversationToSessionItem,
  formatMetaEventParts,
  formatMetaEventText,
  formatMetaGroupText,
  hasRepeatableContent,
  isVirtualSessionId,
  liveChatMessageToChatMsg,
  parseSessionId,
  type ChatMsg,
} from './index';
import type { ChatMessage, Conversation, LiveChatIdentity } from '@/lib/liveChat';

const mockIdentity: LiveChatIdentity = {
  userId: '10001',
  nickname: 'Master',
  avatar: 'https://example.com/u.png',
  botSelfId: 'gscore_bot',
};

describe('virtual session bridge', () => {
  it('identifies virtual session IDs by prefix', () => {
    expect(isVirtualSessionId(`${VIRTUAL_SESSION_PREFIX}group:web_group_01`)).toBe(true);
    expect(isVirtualSessionId('onebot:group:12345')).toBe(false);
    expect(isVirtualSessionId('')).toBe(false);
  });

  it('converts Conversation to SessionItem with seconds timestamp and virtual flags', () => {
    const conv: Conversation = {
      id: 'group:web_group_01',
      type: 'group',
      targetId: 'web_group_01',
      name: 'Test Virtual Group',
      updatedAt: 1_700_000_123_000,
      lastPreview: 'Hello Agent',
      messages: [
        {
          id: 'm1',
          role: 'user',
          senderName: 'Master',
          timestamp: 1_700_000_123_000,
          blocks: [{ kind: 'text', text: 'Hello Agent' }],
          rawContent: [{ type: 'text', data: 'Hello Agent' }],
          status: 'sent',
        },
      ],
    };

    const item = conversationToSessionItem(conv, mockIdentity, {
      pinned: true,
      note: 'Custom Note',
    });

    expect(item.session_id).toBe('virtual:group:web_group_01');
    expect(item.virtual).toBe(true);
    expect(item.virtualConvId).toBe('group:web_group_01');
    expect(item.type).toBe('group');
    expect(item.group_id).toBe('web_group_01');
    expect(item.last_time).toBe(1_700_000_123);
    expect(item.pinned).toBe(true);
    expect(item.note).toBe('Custom Note');
  });

  it('converts ChatMessage blocks to MsgSegs and preserves perspective fields', () => {
    const userMsg: ChatMessage = {
      id: 'u1',
      role: 'user',
      senderName: 'Master',
      timestamp: 1_700_000_000_000,
      blocks: [{ kind: 'text', text: 'ping' }],
      rawContent: [{ type: 'text', data: 'ping' }],
      status: 'sent',
    };
    const botMsg: ChatMessage = {
      id: 'b1',
      role: 'bot',
      timestamp: 1_700_000_005_000,
      replyTo: 'u1',
      blocks: [
        { kind: 'reply', msgId: 'u1' },
        { kind: 'markdown', text: '**pong**' },
        {
          kind: 'buttons',
          rows: [
            [
              {
                text: 'Retry',
                data: '/retry',
                style: 1,
                action: 1,
                permisson: 2,
                specify_role_ids: [],
                specify_user_ids: [],
                unsupport_tips: '',
              },
            ],
          ],
        },
      ],
      rawContent: [],
    };

    const all = [userMsg, botMsg];
    const convertedUser = liveChatMessageToChatMsg(userMsg, all, mockIdentity);
    const convertedBot = liveChatMessageToChatMsg(botMsg, all, mockIdentity);

    expect(convertedUser.role).toBe('user');
    expect(convertedUser.self).toBe(true);
    expect(convertedUser.timestamp).toBe(1_700_000_000);

    expect(convertedBot.role).toBe('assistant');
    expect(convertedBot.self).toBe(false);
    expect(convertedBot.segments).toHaveLength(3);
    expect(convertedBot.segments[0]).toEqual({
      type: 'reply',
      id: 'u1',
      text: 'Master: ping',
    });
    expect(convertedBot.segments[1]).toEqual({
      type: 'markdown',
      content: '**pong**',
    });
    expect(convertedBot.segments[2].type).toBe('button');
    expect(chatBlocksToMsgSegs(userMsg.blocks, all, mockIdentity)).toEqual([
      { type: 'text', text: 'ping' },
    ]);
  });

  it('binds persona avatar and name to SessionItem and assistant ChatMsg', () => {
    const conv: Conversation = {
      id: 'direct:早柚',
      type: 'direct',
      targetId: '早柚',
      name: '早柚',
      updatedAt: 1_700_000_200_000,
      messages: [
        {
          id: 'b2',
          role: 'bot',
          timestamp: 1_700_000_200_000,
          blocks: [{ kind: 'text', text: '呼呼…还在困' }],
          rawContent: [],
        },
      ],
    };

    const item = conversationToSessionItem(conv, mockIdentity, {
      personaName: '早柚',
      avatar: '/api/persona/%E6%97%A9%E6%9F%9A/avatar',
    });

    expect(item.session_id).toBe('virtual:direct:早柚');
    expect(item.title).toBe('早柚');
    expect(item.bot_self_id).toBe('早柚');
    expect(item.avatar).toBe('/api/persona/%E6%97%A9%E6%9F%9A/avatar');

    const botMsg = liveChatMessageToChatMsg(conv.messages[0], conv.messages, mockIdentity, {
      name: '早柚',
      avatar: '/api/persona/%E6%97%A9%E6%9F%9A/avatar',
    });

    expect(botMsg.role).toBe('assistant');
    expect(botMsg.self).toBe(false);
    expect(botMsg.user_name).toBe('早柚');
    expect(botMsg.user_avatar).toBe('/api/persona/%E6%97%A9%E6%9F%9A/avatar');
    expect(botMsg.sender.nickname).toBe('早柚');
    expect(botMsg.sender.avatar).toBe('/api/persona/%E6%97%A9%E6%9F%9A/avatar');
  });

  it('parses session_id consistently with botKeyOf and detects repeatable content', () => {
    const parsed = parseSessionId('ws_a:onebot:100000001:group:group_1');
    expect(parsed).toEqual({
      wsBotId: 'ws_a',
      botId: 'onebot',
      botSelfId: '100000001',
      type: 'group',
      targetId: 'group_1',
      botKey: 'ws_a:100000001',
    });
    expect(parseSessionId('ws_a:onebot:100000001:invalid:1')).toBeNull();
    expect(parseSessionId('broken')).toBeNull();

    const sessionItem = conversationToSessionItem(
      {
        id: 'group:web_group_01',
        type: 'group',
        targetId: 'web_group_01',
        name: 'Test Group',
        updatedAt: 1_700_000_000_000,
        messages: [],
      },
      mockIdentity,
    );
    expect(botKeyOf(sessionItem)).toBe('webconsole_livechat:gscore_bot');

    const baseMsg: ChatMsg = {
      key: 'c1',
      role: 'user',
      self: false,
      user_id: '100000002',
      timestamp: 1_700_000_000,
      content: '',
      segments: [],
      sender: {},
    };
    expect(
      hasRepeatableContent({
        ...baseMsg,
        segments: [{ type: 'image', url: '/api/history/resource/img_abc' }],
      }),
    ).toBe(true);
    expect(
      hasRepeatableContent({
        ...baseMsg,
        segments: [{ type: 'markdown', content: '**hello**' }],
      }),
    ).toBe(true);
    expect(
      hasRepeatableContent({
        ...baseMsg,
        segments: [{ type: 'image', url: '', error: 'expired' }],
        content: '[图片]',
      }),
    ).toBe(false);
    expect(
      hasRepeatableContent({
        ...baseMsg,
        segments: [{ type: 'at', qq: '100000001' }],
      }),
    ).toBe(false);
  });

  it('formats meta events with localized copy and poke target', () => {
    const t = (key: string, params?: Record<string, string | number>) => {
      const copy: Record<string, string> = {
        'sessionManagement.unknown': '未知',
        'sessionManagement.metaYou': '你',
        'sessionManagement.metaBan': '{name} 被禁言 {duration}',
        'sessionManagement.metaBanNoDuration': '{name} 被禁言',
        'sessionManagement.metaBanBy': '{name} 被{operator}禁言 {duration}',
        'sessionManagement.metaBanByNoDuration': '{name} 被{operator}禁言',
        'sessionManagement.metaUnban': '{name} 被解除禁言',
        'sessionManagement.metaUnbanBy': '{name} 被{operator}解除禁言',
        'sessionManagement.metaDurationDay': '{n} 天',
        'sessionManagement.metaDurationHour': '{n} 小时',
        'sessionManagement.metaDurationMinute': '{n} 分钟',
        'sessionManagement.metaDurationSecond': '{n} 秒',
        'sessionManagement.metaJoinGroup': '{name} 加入了群聊',
        'sessionManagement.metaJoinGroupBy': '{name} 被{operator}邀请加入了群聊',
        'sessionManagement.metaExitGroup': '{name} 退出了群聊',
        'sessionManagement.metaExitKicked': '{name} 被{operator}踢出了群聊',
        'sessionManagement.metaExitKickedNoOperator': '{name} 被踢出了群聊',
        'sessionManagement.metaPoke': '{name} 戳了戳',
        'sessionManagement.metaPokeYou': '{name} 戳了戳{target}',
        'sessionManagement.metaPokeTarget': '{name} 戳了戳 {target}',
        'sessionManagement.metaRecallSelf': '{name} 撤回了一条消息',
        'sessionManagement.metaRecallBy': '{name} 的消息被{operator}撤回',
        'sessionManagement.metaExitGroupBatch': '{name} 等 {count} 人退出了群聊',
        'sessionManagement.metaExitGroupBatchKicked': '{name} 等 {count} 人被踢出了群聊',
        'sessionManagement.metaPokeYouTimes': '{name} 戳了戳{target} {count} 次',
        'sessionManagement.metaPokeTargetTimes': '{name} 戳了戳 {target} {count} 次',
        'sessionManagement.metaPokeTimes': '{name} 戳了 {count} 次',
        'sessionManagement.metaEventOther': '系统事件 · {event}',
      };
      let text = copy[key] ?? key;
      for (const [name, value] of Object.entries(params ?? {})) {
        text = text.split(`{${name}}`).join(String(value));
      }
      return text;
    };
    const base: ChatMsg = {
      role: 'system',
      self: false,
      user_id: '100000002',
      user_name: '测试用户B',
      timestamp: 1_700_000_000,
      content: '',
      segments: [],
      sender: { nickname: '测试用户B' },
      is_system: true,
    };
    expect(
      formatMetaEventText(
        { ...base, meta_event: { event: 'user_join_group', data: {}, bot_self_id: '900000001' } },
        t,
      ),
    ).toBe('测试用户B 加入了群聊');
    expect(
      formatMetaEventText(
        {
          ...base,
          meta_event: {
            event: 'user_join_group',
            data: { sub_type: 'invite', operator_id: '100000003', operator_name: '测试用户C' },
          },
        },
        t,
      ),
    ).toBe('测试用户B 被测试用户C邀请加入了群聊');
    expect(
      formatMetaEventText(
        {
          ...base,
          meta_event: {
            event: 'user_join_group',
            data: { sub_type: 'approve', operator_id: '100000003', operator_name: '测试用户C' },
          },
        },
        t,
      ),
    ).toBe('测试用户B 加入了群聊');
    expect(
      formatMetaEventText(
        {
          ...base,
          sender: {},
          user_id: '100000002',
          user_name: '测试用户B',
          meta_event: {
            event: 'user_join_group',
            data: { sub_type: 'invite', operator_id: '100000007' },
            bot_self_id: '900000001',
          },
        },
        t,
        (uid) => (uid === '100000007' ? '测试用户D' : undefined),
      ),
    ).toBe('测试用户B 被测试用户D邀请加入了群聊');
    expect(
      formatMetaEventText(
        {
          ...base,
          meta_event: { event: 'poke', data: { target_id: '900000001' }, bot_self_id: '900000001' },
        },
        t,
      ),
    ).toBe('测试用户B 戳了戳你');
    expect(
      formatMetaEventText(
        {
          ...base,
          meta_event: { event: 'poke', data: { target_id: '100000003' }, bot_self_id: '900000001' },
        },
        t,
        (uid) => (uid === '100000003' ? '测试用户C' : undefined),
      ),
    ).toBe('测试用户B 戳了戳 测试用户C');
    expect(formatMetaEventText({ ...base, meta_event: { event: 'group_join_request' } }, t)).toBe(
      '系统事件 · group_join_request',
    );
    expect(
      formatMetaEventText(
        {
          ...base,
          sender: {},
          user_id: '100000004',
          user_name: '100000004',
          meta_event: {
            event: 'user_join_group',
            data: { user_id: '100000004' },
            user_name: '数据库昵称',
          },
        },
        t,
      ),
    ).toBe('数据库昵称 加入了群聊');
    expect(
      formatMetaEventText(
        {
          ...base,
          sender: {},
          user_id: '100000005',
          user_name: '100000005',
          meta_event: { event: 'user_exit_group', data: { user_id: '100000005' } },
        },
        t,
      ),
    ).toBe('100000005 退出了群聊');
    expect(
      formatMetaEventText(
        {
          ...base,
          sender: {},
          user_id: '100000006',
          user_name: '100000006',
          meta_event: {
            event: 'user_exit_group',
            data: {
              user_id: '100000006',
              kick: true,
              operator_id: '100000003',
              operator_name: '数据库目标',
            },
            user_name: '数据库昵称',
          },
        },
        t,
      ),
    ).toBe('数据库昵称 被数据库目标踢出了群聊');
    expect(
      formatMetaEventText(
        {
          ...base,
          sender: {},
          user_id: '100000006',
          user_name: '100000006',
          meta_event: {
            event: 'user_exit_group',
            data: { sub_type: 'kick_me' },
            user_name: '数据库昵称',
          },
        },
        t,
      ),
    ).toBe('数据库昵称 被踢出了群聊');
    expect(
      formatMetaEventText(
        {
          ...base,
          meta_event: {
            event: 'poke',
            data: { target_id: '100000003', target_name: '数据库目标' },
            bot_self_id: '900000001',
          },
        },
        t,
      ),
    ).toBe('测试用户B 戳了戳 数据库目标');
    expect(
      formatMetaEventText(
        {
          ...base,
          meta_event: {
            event: 'poke',
            data: { target_id: '100000009', is_you: true },
            bot_self_id: '900000001',
          },
        },
        t,
      ),
    ).toBe('测试用户B 戳了戳你');
    expect(
      formatMetaEventText(
        {
          ...base,
          sender: {},
          user_id: '900000001',
          user_name: '900000001',
          meta_event: {
            event: 'poke',
            data: { user_id: '900000001', target_id: '100000003', target_name: '数据库目标' },
            bot_self_id: '900000001',
          },
        },
        t,
      ),
    ).toBe('你 戳了戳 数据库目标');
    expect(
      formatMetaEventText(
        {
          ...base,
          meta_event: {
            event: 'group_recall',
            data: { user_id: '100000002', operator_id: '100000002', message_id: 'm1' },
            bot_self_id: '900000001',
          },
        },
        t,
      ),
    ).toBe('测试用户B 撤回了一条消息');
    expect(
      formatMetaEventText(
        {
          ...base,
          meta_event: {
            event: 'group_recall',
            data: {
              user_id: '100000002',
              operator_id: '100000003',
              operator_name: '测试用户C',
              message_id: 'm1',
            },
            bot_self_id: '900000001',
          },
        },
        t,
      ),
    ).toBe('测试用户B 的消息被测试用户C撤回');
    expect(
      formatMetaEventText(
        {
          ...base,
          meta_event: {
            event: 'group_recall',
            data: { user_id: '100000002', operator_id: '900000001', message_id: 'm1' },
            bot_self_id: '900000001',
          },
        },
        t,
      ),
    ).toBe('测试用户B 的消息被你撤回');
    expect(
      formatMetaGroupText(
        [
          {
            ...base,
            meta_event: { event: 'user_exit_group', data: { user_id: '100000002' } },
          },
          {
            ...base,
            user_id: '100000003',
            user_name: '测试用户C',
            sender: { nickname: '测试用户C' },
            meta_event: { event: 'user_exit_group', data: { user_id: '100000003' } },
          },
        ],
        t,
      ),
    ).toBe('测试用户B 等 2 人退出了群聊');
    expect(
      formatMetaGroupText(
        [
          {
            ...base,
            meta_event: { event: 'user_exit_group', data: { user_id: '100000002', kick: true } },
          },
          {
            ...base,
            meta_event: { event: 'user_exit_group', data: { user_id: '100000003', kick: true } },
          },
        ],
        t,
      ),
    ).toBe('测试用户B 等 2 人被踢出了群聊');
    expect(
      formatMetaEventText(
        {
          ...base,
          sender: {},
          user_id: '100000006',
          user_name: '100000006',
          meta_event: {
            event: 'group_ban',
            data: { duration: 600 },
            user_name: '数据库昵称',
          },
        },
        t,
      ),
    ).toBe('数据库昵称 被禁言 10 分钟');
    expect(
      formatMetaEventText(
        {
          ...base,
          sender: {},
          user_id: '100000006',
          user_name: '100000006',
          meta_event: {
            event: 'group_ban',
            data: { duration: 0 },
            user_name: '数据库昵称',
          },
        },
        t,
      ),
    ).toBe('数据库昵称 被解除禁言');
    expect(
      formatMetaEventText(
        {
          ...base,
          sender: {},
          user_id: '100000006',
          user_name: '100000006',
          meta_event: {
            event: 'group_ban',
            data: { duration: '0' },
            user_name: '数据库昵称',
          },
        },
        t,
      ),
    ).toBe('数据库昵称 被解除禁言');
    expect(
      formatMetaEventText(
        {
          ...base,
          sender: {},
          user_id: '100000007',
          user_name: '100000007',
          meta_event: { event: 'group_ban', data: {} },
        },
        t,
      ),
    ).toBe('100000007 被禁言');
    expect(
      formatMetaEventText(
        {
          ...base,
          sender: {},
          user_id: '100000006',
          user_name: '100000006',
          meta_event: {
            event: 'group_ban',
            data: { duration: 600, operator_id: '100000003', operator_name: '数据库目标' },
            user_name: '数据库昵称',
          },
        },
        t,
      ),
    ).toBe('数据库昵称 被数据库目标禁言 10 分钟');
    expect(
      formatMetaEventText(
        {
          ...base,
          sender: {},
          user_id: '100000006',
          user_name: '100000006',
          meta_event: {
            event: 'group_ban',
            data: { duration: 0, operator_id: '900000001' },
            user_name: '数据库昵称',
            bot_self_id: '900000001',
          },
        },
        t,
      ),
    ).toBe('数据库昵称 被你解除禁言');
    expect(
      formatMetaEventParts(
        {
          ...base,
          sender: {},
          user_id: '100000006',
          user_name: '100000006',
          meta_event: {
            event: 'group_ban',
            data: { duration: 600, operator_id: '100000003', operator_name: '数据库目标' },
            user_name: '数据库昵称',
          },
        },
        t,
      ),
    ).toEqual([
      { text: '数据库昵称', copyId: '100000006' },
      { text: ' 被' },
      { text: '数据库目标', copyId: '100000003' },
      { text: '禁言 10 分钟' },
    ]);
    // 实时 WS 推送 meta 事件未带数据库昵称时，actor 与批量摘要也能通过 resolveName 补齐
    expect(
      formatMetaEventText(
        {
          ...base,
          sender: {},
          user_id: '100000008',
          user_name: '100000008',
          meta_event: {
            event: 'user_join_group',
            data: { user_id: '100000008' },
            user_name: '100000008',
          },
        },
        t,
        (uid) => (uid === '100000008' ? '实时解析昵称' : undefined),
      ),
    ).toBe('实时解析昵称 加入了群聊');
    expect(
      formatMetaGroupText(
        [
          {
            ...base,
            sender: {},
            user_id: '100000008',
            user_name: '100000008',
            meta_event: { event: 'user_exit_group', data: { user_id: '100000008' } },
          },
          {
            ...base,
            sender: {},
            user_id: '100000009',
            user_name: '100000009',
            meta_event: { event: 'user_exit_group', data: { user_id: '100000009' } },
          },
        ],
        t,
        (uid) => (uid === '100000008' ? '实时解析昵称' : undefined),
      ),
    ).toBe('实时解析昵称 等 2 人退出了群聊');
    // 昵称中含 Unicode 私有区字符时不误拆片段
    expect(
      formatMetaEventParts(
        {
          ...base,
          sender: { nickname: '测试\uE000昵称\uE001A' },
          user_id: '100000010',
          meta_event: { event: 'user_join_group', data: { user_id: '100000010' } },
        },
        t,
      ),
    ).toEqual([{ text: '测试\uE000昵称\uE001A', copyId: '100000010' }, { text: ' 加入了群聊' }]);
  });
});
