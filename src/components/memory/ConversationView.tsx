import { Fragment, useEffect, useMemo, useState, type ElementType, type ReactNode } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FileText,
  Image as ImageIcon,
  Mic,
  Smile,
  Video,
} from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { TruncatedText } from '@/components/ui/truncated-text';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/lib/utils';
import {
  buildConversationSpeakers,
  parseEpisodeContent,
  speakerAccent,
  type ConversationAttachmentKind,
  type ConversationSpeaker,
  type SpeakerHint,
} from './conversation';

const ATTACHMENT_META: Record<ConversationAttachmentKind, { icon: ElementType; labelKey: string }> =
  {
    image: { icon: ImageIcon, labelKey: 'aiMemory.chatImage' },
    face: { icon: Smile, labelKey: 'aiMemory.chatFace' },
    voice: { icon: Mic, labelKey: 'aiMemory.chatVoice' },
    video: { icon: Video, labelKey: 'aiMemory.chatVideo' },
    file: { icon: FileText, labelKey: 'aiMemory.chatFile' },
  };

export function SpeakerAvatar({
  speaker,
  size = 'md',
  isSelf = false,
  className,
}: {
  speaker: Pick<ConversationSpeaker, 'name' | 'avatarUrl' | 'colorIndex'>;
  size?: 'sm' | 'md';
  isSelf?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const accent = speakerAccent(speaker.colorIndex);
  const showImage = Boolean(speaker.avatarUrl) && !failed;
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-full ring-2',
        size === 'sm' ? 'h-7 w-7 text-[11px]' : 'h-9 w-9 text-xs',
        accent.soft,
        isSelf ? 'ring-primary/50' : accent.ring,
        className,
      )}
    >
      {showImage ? (
        <img
          src={speaker.avatarUrl}
          alt={speaker.name}
          referrerPolicy="no-referrer"
          loading="lazy"
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className={cn('font-semibold', accent.name)}>
          {(speaker.name || '?').slice(0, 1).toUpperCase()}
        </span>
      )}
    </span>
  );
}

function datePart(time: string | null): string | null {
  return time ? time.split(/[ T]/)[0] : null;
}

function timePart(time: string | null): string {
  if (!time) return '';
  return time.split(/[ T]/)[1] ?? time;
}

function renderMessageText(
  text: string,
  speakers: ConversationSpeaker[],
  selfId: string | null,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /@([^\s@]{1,32})/g;
  let cursor = 0;
  let match = pattern.exec(text);
  while (match) {
    const token = match[1];
    const hit =
      speakers.find((speaker) => speaker.userId === token) ??
      speakers.find(
        (speaker) =>
          speaker.name && (token.startsWith(speaker.name) || speaker.name.startsWith(token)),
      );
    if (hit) {
      if (match.index > cursor) nodes.push(text.slice(cursor, match.index));
      const accent = speakerAccent(hit.colorIndex);
      nodes.push(
        <span
          key={`mention-${match.index}`}
          className={cn(
            'rounded px-1 font-medium',
            hit.userId === selfId ? 'bg-primary/15 text-primary' : cn(accent.soft, accent.name),
          )}
        >
          {match[0]}
        </span>,
      );
      cursor = match.index + match[0].length;
    }
    match = pattern.exec(text);
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

function TimeDivider({ label }: { label: string }) {
  return (
    <div className="my-3 flex items-center gap-2 first:mt-0">
      <span className="h-px flex-1 bg-border/60" />
      <span className="shrink-0 rounded-full border border-border/50 bg-muted/50 px-2.5 py-0.5 text-[11px] text-muted-foreground">
        {label}
      </span>
      <span className="h-px flex-1 bg-border/60" />
    </div>
  );
}

function SystemNote({ text }: { text: string }) {
  return (
    <div className="my-2 flex justify-center">
      <div className="max-w-[90%] whitespace-pre-wrap break-words rounded-lg border border-border/50 bg-muted/50 px-3 py-1.5 text-center text-xs text-muted-foreground">
        {text}
      </div>
    </div>
  );
}

export interface ConversationViewProps {
  content: string;
  /** 说话者头像 / 昵称提示（片段 speakers、故事线 participants、实体、scope 预览） */
  hints?: SpeakerHint[];
  /** 受控视角：选中的说话者靠右；不传则默认首位说话者靠右；传 null 全部靠左 */
  perspectiveId?: string | null;
  /** 正文没有逐条时间戳时，在顶部展示的时间分割线 */
  headerTime?: string | null;
  /** 只先渲染前 N 条，其余折叠 */
  collapsedCount?: number;
  className?: string;
}

/** IM 风格消息流：头像 + 昵称 + 气泡，视角说话者靠右，其余靠左。 */
export function ConversationView({
  content,
  hints,
  perspectiveId,
  headerTime,
  collapsedCount,
  className,
}: ConversationViewProps) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    setExpanded(false);
  }, [content]);

  const messages = useMemo(() => parseEpisodeContent(content), [content]);
  const speakers = useMemo(() => buildConversationSpeakers(messages, hints), [messages, hints]);
  const speakerById = useMemo(
    () => new Map(speakers.map((speaker) => [speaker.userId, speaker])),
    [speakers],
  );
  // @ 目标可能全程没发言，只在 hints / 消息前缀里能查到名字
  const nameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const hint of hints ?? []) {
      if (hint.userId && hint.name) map.set(hint.userId, hint.name);
    }
    for (const msg of messages) {
      if (msg.userId && msg.name) map.set(msg.userId, msg.name);
    }
    return map;
  }, [hints, messages]);
  const selfId = perspectiveId !== undefined ? perspectiveId : (speakers[0]?.userId ?? null);

  const hasMessageTime = messages.some((msg) => msg.time);
  const collapsed = collapsedCount !== undefined && !expanded && messages.length > collapsedCount;
  const visible = collapsed ? messages.slice(0, collapsedCount) : messages;
  const hiddenCount = messages.length - visible.length;

  if (messages.length === 0) {
    return (
      <p className={cn('py-8 text-center text-sm text-muted-foreground', className)}>
        {t('aiMemory.chatEmpty')}
      </p>
    );
  }

  return (
    <div className={cn('min-w-0', className)}>
      {headerTime && !hasMessageTime && <TimeDivider label={headerTime} />}
      {visible.map((msg, index) => {
        if (msg.system) return <SystemNote key={msg.key} text={msg.text} />;
        const prev = visible[index - 1];
        const speaker = speakerById.get(msg.userId);
        const isSelf = selfId !== null && msg.userId === selfId;
        const grouped = Boolean(prev) && !prev.system && prev.userId === msg.userId && !msg.time;
        const accent = speakerAccent(speaker?.colorIndex ?? 0);
        const showDivider =
          Boolean(msg.time) && datePart(msg.time) !== datePart(prev?.time ?? null);
        return (
          <Fragment key={msg.key}>
            {showDivider && <TimeDivider label={datePart(msg.time) ?? ''} />}
            <div
              className={cn(
                'flex gap-2.5',
                isSelf && 'flex-row-reverse',
                index === 0 ? 'mt-0' : grouped ? 'mt-1' : 'mt-3',
              )}
            >
              {grouped ? (
                <span className="h-9 w-9 shrink-0" />
              ) : (
                <SpeakerAvatar
                  speaker={speaker ?? { name: msg.name, avatarUrl: '', colorIndex: 0 }}
                  isSelf={isSelf}
                />
              )}
              <div
                className={cn(
                  'flex min-w-0 max-w-[86%] flex-col sm:max-w-[76%]',
                  isSelf ? 'items-end' : 'items-start',
                )}
              >
                {!grouped && (
                  <div
                    className={cn(
                      'mb-1 flex max-w-full items-center gap-1.5 text-[11px] text-muted-foreground',
                      isSelf && 'flex-row-reverse',
                    )}
                  >
                    <TruncatedText
                      text={speaker?.name ?? msg.name}
                      className={cn('max-w-[160px] font-medium', accent.name)}
                    />
                    <TruncatedText
                      text={msg.userId}
                      className="max-w-[110px] font-mono text-[10px] opacity-70"
                    />
                    {msg.time && <span className="shrink-0">{timePart(msg.time)}</span>}
                  </div>
                )}
                <div
                  className={cn(
                    'max-w-full rounded-2xl border px-3 py-2 text-sm leading-relaxed shadow-sm',
                    isSelf
                      ? 'rounded-tr-sm border-primary/25 bg-primary/10'
                      : 'rounded-tl-sm border-border/60 bg-muted/40',
                  )}
                >
                  {msg.isReply && (
                    <div
                      className={cn(
                        'mb-1.5 max-w-full rounded-md bg-background/70 px-2 py-1 text-xs text-muted-foreground',
                        !msg.quote && 'inline-flex items-center',
                      )}
                    >
                      <span className="shrink-0 font-medium">{t('aiMemory.chatQuote')}</span>
                      {msg.quote && (
                        <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap break-words">
                          {msg.quote}
                        </p>
                      )}
                    </div>
                  )}
                  {msg.mentions && msg.mentions.length > 0 && (
                    <div className="mb-1 flex flex-wrap gap-1">
                      {msg.mentions.map((mention) => (
                        <Tooltip key={mention} openOnClick={false}>
                          <TooltipTrigger asChild>
                            <span className="inline-flex max-w-full items-center truncate rounded bg-primary/15 px-1 text-xs font-medium text-primary">
                              @{nameById.get(mention) ?? mention}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>{mention}</TooltipContent>
                        </Tooltip>
                      ))}
                    </div>
                  )}
                  {msg.text ? (
                    <p className="whitespace-pre-wrap break-words text-left">
                      {renderMessageText(msg.text, speakers, selfId)}
                    </p>
                  ) : (
                    msg.attachments.length === 0 &&
                    !msg.isReply && (
                      <span className="text-muted-foreground">
                        {t('aiMemory.chatEmptyMessage')}
                      </span>
                    )
                  )}
                  {msg.attachments.length > 0 && (
                    <div className={cn('flex flex-wrap gap-1.5', msg.text && 'mt-1.5')}>
                      {msg.attachments.map((attachment) => {
                        const meta = ATTACHMENT_META[attachment.kind];
                        const Icon = meta.icon;
                        const chip = (
                          <span
                            key={attachment.label ? undefined : attachment.id}
                            className="inline-flex max-w-full items-center gap-1 rounded-md border border-border/50 bg-muted/40 px-1.5 py-0.5 text-[11px] text-muted-foreground"
                          >
                            <Icon className="h-3 w-3 shrink-0" />
                            <span className="shrink-0">{t(meta.labelKey)}</span>
                            {attachment.label && (
                              <span className="max-w-[140px] truncate font-mono text-[10px]">
                                {attachment.label}
                              </span>
                            )}
                          </span>
                        );
                        if (!attachment.label) return chip;
                        return (
                          <Tooltip key={attachment.id} openOnClick={false}>
                            <TooltipTrigger asChild>{chip}</TooltipTrigger>
                            <TooltipContent className="max-w-sm break-words">
                              {attachment.label}
                            </TooltipContent>
                          </Tooltip>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </Fragment>
        );
      })}
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="mt-2 flex w-full items-center justify-center gap-1 rounded-md border border-dashed border-border/60 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
        >
          <ChevronDown className="h-3.5 w-3.5" />
          {t('aiMemory.chatExpandMore', { count: hiddenCount })}
        </button>
      )}
      {expanded && collapsedCount !== undefined && messages.length > collapsedCount && (
        <button
          type="button"
          onClick={() => setExpanded(false)}
          className="mt-2 flex w-full items-center justify-center gap-1 rounded-md border border-dashed border-border/60 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
        >
          <ChevronUp className="h-3.5 w-3.5" />
          {t('aiMemory.chatCollapse')}
        </button>
      )}
    </div>
  );
}
