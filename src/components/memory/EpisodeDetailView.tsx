import { useMemo, useState } from 'react';
import { FileText, Image as ImageIcon, MessageSquare } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { TruncatedText } from '@/components/ui/truncated-text';
import { cn } from '@/lib/utils';
import type { MemoryEntity, MemoryEpisode, MemoryScope } from '@/lib/api';
import { ConversationView, SpeakerAvatar } from './ConversationView';
import {
  buildConversationSpeakers,
  countAttachments,
  parseEpisodeContent,
  type SpeakerHint,
} from './conversation';
import {
  detailAsideClass,
  detailMainClass,
  MemoryInfoSection,
  ScopeSummary,
} from './memoryIdentity';
import { formatMemoryDate } from './memoryUtils';

export interface EpisodeDetailViewProps {
  episode: MemoryEpisode & { mentioned_entities?: MemoryEntity[] };
  scope?: MemoryScope;
  hints?: SpeakerHint[];
  onOpenEntity: (entityId: string) => void;
}

/** 对话片段详情：左栏信息（范围 / 时间 / 说话者 / 实体），右栏 IM 风格对话。 */
export function EpisodeDetailView({
  episode,
  scope,
  hints = [],
  onOpenEntity,
}: EpisodeDetailViewProps) {
  const { t } = useLanguage();
  // undefined = 未手动切换（默认首位说话者靠右）；null = 取消视角，全部靠左
  const [perspectiveId, setPerspectiveId] = useState<string | null | undefined>(undefined);
  const [showRaw, setShowRaw] = useState(false);

  const messages = useMemo(() => parseEpisodeContent(episode.content), [episode.content]);
  const speakerHints = useMemo<SpeakerHint[]>(
    () => [
      ...(episode.speakers ?? []).map((speaker) => ({
        userId: speaker.user_id,
        name: speaker.name,
        avatarUrl: speaker.avatar_url,
      })),
      ...hints,
    ],
    [episode.speakers, hints],
  );
  const speakers = useMemo(
    () => buildConversationSpeakers(messages, speakerHints),
    [messages, speakerHints],
  );

  const perspective = perspectiveId === undefined ? (speakers[0]?.userId ?? null) : perspectiveId;
  const messageCount = messages.filter((msg) => !msg.system).length;
  const imageCount = countAttachments(messages, 'image');
  const mentioned = episode.mentioned_entities ?? [];

  return (
    <>
      <aside className={detailAsideClass}>
        <div className="space-y-4">
          <MemoryInfoSection title={t('aiMemory.scopeKey')}>
            <ScopeSummary scopeKey={episode.scope_key} scope={scope} />
          </MemoryInfoSection>

          <MemoryInfoSection title={t('aiMemory.detailTime')}>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
              <dt className="whitespace-nowrap text-muted-foreground">{t('aiMemory.validAt')}</dt>
              <dd className="min-w-0">
                <TruncatedText
                  text={formatMemoryDate(episode.valid_at)}
                  className="text-right font-mono"
                />
              </dd>
              <dt className="whitespace-nowrap text-muted-foreground">{t('aiMemory.createdAt')}</dt>
              <dd className="min-w-0">
                <TruncatedText
                  text={formatMemoryDate(episode.created_at)}
                  className="text-right font-mono"
                />
              </dd>
            </dl>
          </MemoryInfoSection>

          <MemoryInfoSection
            title={`${t('aiMemory.speakers')} (${speakers.length})`}
            help={t('aiMemory.chatPerspectiveHelp')}
            action={
              perspective !== null ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-[11px] text-muted-foreground"
                  onClick={() => setPerspectiveId(null)}
                >
                  {t('aiMemory.chatNoPerspective')}
                </Button>
              ) : undefined
            }
          >
            {speakers.length === 0 ? (
              <p className="text-xs text-muted-foreground">—</p>
            ) : (
              <div className="space-y-1.5">
                {speakers.map((speaker) => {
                  const isPerspective = speaker.userId === perspective;
                  return (
                    <button
                      key={speaker.userId}
                      type="button"
                      onClick={() => setPerspectiveId(isPerspective ? null : speaker.userId)}
                      className={cn(
                        'flex w-full min-w-0 items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors',
                        isPerspective
                          ? 'border-primary/40 bg-primary/10'
                          : 'border-border/50 hover:bg-accent/50',
                      )}
                    >
                      <SpeakerAvatar speaker={speaker} size="sm" isSelf={isPerspective} />
                      <span className="min-w-0 flex-1">
                        <TruncatedText text={speaker.name} className="text-sm font-medium" />
                        <TruncatedText
                          text={speaker.userId}
                          className="font-mono text-[11px] text-muted-foreground"
                        />
                      </span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {t('aiMemory.chatMessages', { count: speaker.messageCount })}
                      </span>
                      {isPerspective && (
                        <Badge className="shrink-0 text-[10px]">
                          {t('aiMemory.chatPerspective')}
                        </Badge>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </MemoryInfoSection>

          {mentioned.length > 0 && (
            <MemoryInfoSection title={`${t('aiMemory.mentionedEntities')} (${mentioned.length})`}>
              <div className="flex flex-wrap gap-1.5">
                {mentioned.map((entity) => (
                  <Tooltip key={entity.id}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => onOpenEntity(entity.id)}
                        className="inline-flex max-w-full items-center rounded-full border border-border/50 bg-muted/30 px-2 py-0.5 text-xs transition-colors hover:bg-accent"
                      >
                        <span className="truncate">{entity.name}</span>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>{entity.name}</TooltipContent>
                  </Tooltip>
                ))}
              </div>
            </MemoryInfoSection>
          )}
        </div>
      </aside>

      <section className={detailMainClass}>
        <div className="min-w-0 rounded-xl border border-border bg-background shadow-sm">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-t-[11px] border-b border-border/60 bg-muted/40 px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <MessageSquare className="h-4 w-4 shrink-0 text-primary" />
              <span className="truncate text-sm font-medium">
                {t('aiMemory.detailConversation')}
              </span>
              <Badge variant="outline" className="shrink-0 text-[11px]">
                {t('aiMemory.chatMessages', { count: messageCount })}
              </Badge>
              {imageCount > 0 && (
                <Badge variant="outline" className="shrink-0 gap-1 text-[11px]">
                  <ImageIcon className="h-3 w-3" />
                  {t('aiMemory.chatImages', { count: imageCount })}
                </Badge>
              )}
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 shrink-0 gap-1.5 px-2 text-xs text-muted-foreground"
              onClick={() => setShowRaw((value) => !value)}
            >
              {showRaw ? (
                <MessageSquare className="h-3.5 w-3.5" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              {showRaw ? t('aiMemory.chatViewChat') : t('aiMemory.chatViewRaw')}
            </Button>
          </div>
          <div className="p-3">
            {showRaw ? (
              <pre className="whitespace-pre-wrap break-words rounded-lg border border-border/50 bg-muted/30 p-3 font-mono text-xs leading-relaxed">
                {episode.content}
              </pre>
            ) : (
              <ConversationView
                content={episode.content}
                hints={speakerHints}
                perspectiveId={perspective}
                headerTime={formatMemoryDate(episode.valid_at)}
              />
            )}
          </div>
        </div>
      </section>
    </>
  );
}
