import { useState } from 'react';
import { Bot } from 'lucide-react';

import { personaApi } from '@/lib/api';
import { cn } from '@/lib/utils';

export interface PersonaAvatarProps {
  name: string;
  className?: string;
  /** 头像不可用时的兜底图标尺寸 */
  iconClassName?: string;
}

/** 人格头像：远程 `/api/persona/{name}/avatar`，加载失败回退 Bot 图标。 */
export function PersonaAvatar({ name, className, iconClassName }: PersonaAvatarProps) {
  const [failed, setFailed] = useState(false);

  return (
    <span
      className={cn(
        'flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted',
        className,
      )}
    >
      {!failed && name ? (
        <img
          src={personaApi.getAvatarUrl(name)}
          alt={name}
          loading="lazy"
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <Bot className={cn('h-4 w-4 text-primary', iconClassName)} />
      )}
    </span>
  );
}
