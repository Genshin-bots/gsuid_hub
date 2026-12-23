import { useMemo } from 'react';
import { ChevronRight, Clock, MessageSquare } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { TruncatedText } from '@/components/ui/truncated-text';
import type { MemoryScope, MemoryThreadDetail } from '@/lib/api';
import { ConversationView } from './ConversationView';
import type { SpeakerHint } from './conversation';
import {
  detailAsideClass,
  detailMainClass,
  MemoryInfoSection,
  ParticipantAvatar,
  ScopeSummary,
} from './memoryIdentity';
import { formatMemoryDate } from './memoryUtils';

export interface ThreadDetailViewProps {
  thread: MemoryThreadDetail;
  scope?: MemoryScope;
  hints?: SpeakerHint[];
  onOpenEpisode: (episodeId: string) => void;
  onOpenEntity: (entityId: string) => void;
}

/** 故事线详情：左栏信息（摘要 / 成员 / 里程碑 / 实体），右栏按时间串联的关联片段对话。 */
export function ThreadDetailView({
  thread,
  scope,
  hints = [],
  onOpenEpisode,
  onOpenEntity,
}: ThreadDetailViewProps) {
  const { t } = useLanguage();

  const episodes = useMemo(
    () =>
      [...(thread.episodes ?? [])].sort((a, b) =>
        (a.valid_at ?? '').localeCompare(b.valid_at ?? ''),
      ),
    [thread.episodes],
  );
  const participants = thread.participants ?? [];
  const speakerHints = useMemo<SpeakerHint[]>(
    () => [
      ...(thread.participants ?? []).map((participant) => ({
        userId: participant.user_id,
        name: participant.name,
        avatarUrl: participant.avatar_url,
      })),
      ...hints,
    ],
    [thread.participants, hints],
  );

  const milestones = thread.milestones ?? [];
  const entities = thread.entities ?? [];
  const aliases = thread.aliases ?? [];
  const statusKey =
    thread.status === 'active' || thread.status === 'dormant' || thread.status === 'archived'
      ? `aiMemory.threadStatus_${thread.status}`
      : '';

  return (
    <>
      <aside className={detailAsideClass}>
        <div className="space-y-4">
          <div className="min-w-0">
            <Tooltip openOnClick={false}>
              <TooltipTrigger asChild>
                <h3 className="line-clamp-2 text-base font-semibold leading-snug">
                  {thread.title || thread.id}
                </h3>
              </TooltipTrigger>
              {thread.title && (
                <TooltipContent className="max-w-sm break-words">{thread.title}</TooltipContent>
              )}
            </Tooltip>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Badge
                variant={thread.status === 'active' ? 'default' : 'secondary'}
                className="text-[11px]"
              >
                {statusKey ? t(statusKey) : thread.status}
              </Badge>
              <Badge variant="outline" className="text-[11px]">
                {t('aiMemory.milestones')} {milestones.length || thread.milestone_count}
              </Badge>
              <Badge variant="outline" className="text-[11px]">
                {t('aiMemory.threadEpisodesCount')} {episodes.length || thread.episode_count || 0}
              </Badge>
            </div>
          </div>

          <MemoryInfoSection title={t('aiMemory.scopeKey')}>
            <ScopeSummary scopeKey={thread.scope_key} scope={scope} />
          </MemoryInfoSection>

          {thread.summary && (
            <MemoryInfoSection title={t('aiMemory.summary')}>
              <p className="whitespace-pre-wrap break-words rounded-lg border border-border/50 bg-muted/30 p-2.5 text-sm leading-relaxed">
                {thread.summary}
              </p>
            </MemoryInfoSection>
          )}

          {participants.length > 0 && (
            <MemoryInfoSection title={`${t('aiMemory.speakers')} (${participants.length})`}>
              <div className="flex flex-wrap gap-1.5">
                {participants.map((participant) => (
                  <Tooltip key={participant.user_id} openOnClick={false}>
                    <TooltipTrigger asChild>
                      <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border/50 bg-muted/30 py-0.5 pl-0.5 pr-2 text-xs text-muted-foreground">
                        <ParticipantAvatar
                          name={participant.name || participant.user_id}
                          avatarUrl={participant.avatar_url}
                        />
                        <span className="max-w-[110px] truncate">{participant.name}</span>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>{`${participant.name} (${participant.user_id})`}</TooltipContent>
                  </Tooltip>
                ))}
              </div>
            </MemoryInfoSection>
          )}

          <MemoryInfoSection title={t('aiMemory.detailTime')}>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
              <dt className="whitespace-nowrap text-muted-foreground">{t('aiMemory.firstAt')}</dt>
              <dd className="min-w-0 text-right font-mono">
                <TruncatedText text={formatMemoryDate(thread.first_at)} />
              </dd>
              <dt className="whitespace-nowrap text-muted-foreground">{t('aiMemory.lastAt')}</dt>
              <dd className="min-w-0 text-right font-mono">
                <TruncatedText text={formatMemoryDate(thread.last_at)} />
              </dd>
            </dl>
          </MemoryInfoSection>

          {milestones.length > 0 && (
            <MemoryInfoSection title={`${t('aiMemory.threadMilestones')} (${milestones.length})`}>
              <ol className="relative space-y-3 before:absolute before:bottom-1 before:left-[5px] before:top-1 before:w-px before:bg-border">
                {milestones.map((milestone) => (
                  <li key={milestone.id} className="relative min-w-0 pl-4">
                    <span className="absolute left-0 top-1.5 h-[11px] w-[11px] rounded-full border-2 border-primary bg-background" />
                    <p className="truncate font-mono text-[11px] text-muted-foreground">
                      {formatMemoryDate(milestone.event_at || milestone.valid_at)}
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-relaxed">
                      {milestone.fact}
                    </p>
                  </li>
                ))}
              </ol>
            </MemoryInfoSection>
          )}

          {aliases.length > 0 && (
            <MemoryInfoSection title={t('aiMemory.aliases')}>
              <div className="flex flex-wrap gap-1.5">
                {aliases.map((alias) => (
                  <Badge key={alias} variant="outline" className="max-w-full text-[11px]">
                    <span className="truncate">{alias}</span>
                  </Badge>
                ))}
              </div>
            </MemoryInfoSection>
          )}

          {entities.length > 0 && (
            <MemoryInfoSection title={`${t('aiMemory.threadEntities')} (${entities.length})`}>
              <div className="flex flex-wrap gap-1.5">
                {entities.map((entity) => (
                  <Tooltip key={entity.id} openOnClick={false}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => onOpenEntity(entity.id)}
                        className="inline-flex max-w-full items-center rounded-full border border-border/50 bg-muted/30 px-2 py-0.5 text-xs transition-colors hover:bg-accent"
                      >
                        <span className="truncate">{entity.name}</span>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-sm break-words">{entity.name}</TooltipContent>
                  </Tooltip>
                ))}
              </div>
            </MemoryInfoSection>
          )}
        </div>
      </aside>

      <section className={detailMainClass}>
        <div className="flex min-w-0 items-center gap-2">
          <MessageSquare className="h-4 w-4 shrink-0 text-primary" />
          <span className="truncate text-sm font-medium">{t('aiMemory.threadEpisodes')}</span>
          <Badge variant="outline" className="shrink-0 text-[11px]">
            {episodes.length}
          </Badge>
        </div>
        {episodes.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {t('aiMemory.noEpisodes')}
          </p>
        ) : (
          <div className="space-y-4">
            {episodes.map((episode) => (
              <article
                key={episode.id}
                className="min-w-0 rounded-xl border border-border bg-background shadow-sm"
              >
                <div className="flex min-w-0 items-center gap-2 rounded-t-[11px] border-b border-border/60 bg-muted/40 px-3 py-2">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <TruncatedText
                    text={formatMemoryDate(episode.valid_at)}
                    className="flex-1 font-mono text-[11px] text-muted-foreground"
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 shrink-0 gap-1 px-2 text-xs"
                    onClick={() => onOpenEpisode(episode.id)}
                  >
                    {t('aiMemory.openEpisodeDetail')}
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div className="p-3">
                  <ConversationView
                    content={episode.content}
                    hints={speakerHints}
                    collapsedCount={6}
                  />
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
