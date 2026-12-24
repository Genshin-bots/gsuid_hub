import { useEffect, useRef } from 'react';

import { aiOutputsApi, type AIOutputsIndexStatus } from '@/lib/api';
import { isEndpointNotFoundError } from '@/lib/pluginSource';

const MAX_CONSECUTIVE_POLL_ERRORS = 5;

/**
 * 低开销轮询 FTS5 索引构建状态（纯内存端点，不重拉列表 SQL）；
 * 构建从 indexing=true 收敛到 false 时触发一次 onFinished 刷新列表。
 * 仅在后端缺少该端点（404）时永久停用；瞬态网络错误允许在下次重试或刷新时恢复。
 */
export function useOutputsIndexPolling(
  status: AIOutputsIndexStatus | null,
  onStatusChange: (next: AIOutputsIndexStatus) => void,
  onFinished: () => void,
) {
  const isIndexing = Boolean(status?.indexing);
  const onStatusRef = useRef(onStatusChange);
  const onFinishedRef = useRef(onFinished);
  const endpointUnsupportedRef = useRef(false);
  onStatusRef.current = onStatusChange;
  onFinishedRef.current = onFinished;

  useEffect(() => {
    if (!isIndexing || endpointUnsupportedRef.current) return;
    let active = true;
    let consecutiveErrors = 0;
    const timer = window.setInterval(() => {
      if (document.hidden || endpointUnsupportedRef.current) return;
      void aiOutputsApi
        .indexStatus()
        .then((next) => {
          if (!active) return;
          consecutiveErrors = 0;
          onStatusRef.current(next);
          if (!next.indexing) onFinishedRef.current();
        })
        .catch((err) => {
          if (!active) return;
          if (isEndpointNotFoundError(err)) {
            endpointUnsupportedRef.current = true;
            console.warn('[AIOutputs] lightweight index status polling unavailable:', err);
            window.clearInterval(timer);
            return;
          }
          consecutiveErrors += 1;
          if (consecutiveErrors >= MAX_CONSECUTIVE_POLL_ERRORS) {
            console.warn('[AIOutputs] index status polling paused after repeated errors:', err);
            window.clearInterval(timer);
          }
        });
    }, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isIndexing]);
}
