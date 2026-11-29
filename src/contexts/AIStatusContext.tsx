import {
  createContext,
  useContext,
  useState,
  useCallback,
  type ReactNode,
  useMemo,
  useEffect,
  useRef,
} from 'react';
import { aiWizardApi, getAuthToken } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

const AI_ENABLED_STORAGE_KEY = 'ai_status_enabled';

function hasAuthCredential(): boolean {
  if (getAuthToken()) return true;
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem('auth_token')) return true;
    if (typeof document !== 'undefined' && document.cookie.includes('auth_token')) return true;
  } catch {
    // ignore storage access errors
  }
  return false;
}

function readCachedAIEnabled(): boolean | null {
  if (!hasAuthCredential()) return null;
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(AI_ENABLED_STORAGE_KEY);
    if (raw === '1' || raw === 'true') return true;
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // ignore storage access errors
  }
  return null;
}

function writeCachedAIEnabled(enabled: boolean | null): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (enabled === null) {
      sessionStorage.removeItem(AI_ENABLED_STORAGE_KEY);
    } else {
      sessionStorage.setItem(AI_ENABLED_STORAGE_KEY, enabled ? '1' : '0');
    }
  } catch {
    // ignore storage access errors
  }
}

interface AIStatusContextType {
  /** AI 服务是否启用（来自 wizard/status 接口；刷新首帧由 sessionStorage 缓存兜底） */
  isAIEnabled: boolean;
  /** 显式设置启用状态（用于 /ai-config 页面切换时立刻同步） */
  setAIEnabled: (enabled: boolean) => void;
  /** 强制从后端刷新（用于重新拉取最新状态，自动复用在途请求） */
  refresh: () => Promise<void>;
  /** 是否已完成首次后端拉取 */
  isLoaded: boolean;
  /** 当前是否有在途拉取请求 */
  isLoading: boolean;
}

const AIStatusContext = createContext<AIStatusContextType | undefined>(undefined);

interface AIStatusProviderProps {
  children: ReactNode;
}

export function AIStatusProvider({ children }: AIStatusProviderProps) {
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const [isAIEnabled, setIsAIEnabledState] = useState<boolean>(
    () => readCachedAIEnabled() ?? false,
  );
  const [isLoaded, setIsLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const hasFetchedRef = useRef(false);
  const stateVersionRef = useRef(0);
  const isAuthenticatedRef = useRef(isAuthenticated);
  isAuthenticatedRef.current = isAuthenticated;

  const setAIEnabled = useCallback((enabled: boolean) => {
    stateVersionRef.current += 1;
    setIsAIEnabledState(enabled);
    writeCachedAIEnabled(enabled);
    setIsLoaded(true);
  }, []);

  const refresh = useCallback(async () => {
    // 复用在途请求，避免刷新初始化与用户立刻点击「AI 配置」并发打两条相同请求
    if (inFlightRef.current) {
      return inFlightRef.current;
    }
    // 未登录不请求，避免在登录界面触发 401 重定向
    if (!isAuthenticatedRef.current && !hasAuthCredential()) {
      return;
    }

    const versionAtStart = stateVersionRef.current;
    const task = (async () => {
      setIsLoading(true);
      try {
        const response = await aiWizardApi.getStatus();
        if (versionAtStart !== stateVersionRef.current) return;
        if (response && typeof response === 'object' && 'ai_enabled' in response) {
          const enabled = Boolean((response as { ai_enabled: boolean }).ai_enabled);
          setIsAIEnabledState(enabled);
          writeCachedAIEnabled(enabled);
        }
      } catch (error) {
        if (versionAtStart !== stateVersionRef.current) return;
        // 404 代表后端未挂载 AI 核心路由（未启用或未重启加载），同步清理可能过期的缓存
        const msg = error instanceof Error ? error.message : '';
        if (/\b(404|not found)\b/i.test(msg)) {
          setIsAIEnabledState(false);
          writeCachedAIEnabled(false);
        }
      } finally {
        if (versionAtStart === stateVersionRef.current) {
          hasFetchedRef.current = true;
          setIsLoaded(true);
        }
        if (inFlightRef.current === task) {
          inFlightRef.current = null;
          setIsLoading(false);
        }
      }
    })();

    inFlightRef.current = task;
    return task;
  }, []);

  // 启动时（已携带凭证）或登录成功后自动拉取一次；登出后清理缓存并复位
  useEffect(() => {
    if (isAuthenticated || hasAuthCredential()) {
      if (!hasFetchedRef.current) {
        void refresh();
      }
      return;
    }
    if (!isAuthLoading) {
      stateVersionRef.current += 1;
      inFlightRef.current = null;
      hasFetchedRef.current = false;
      setIsAIEnabledState(false);
      setIsLoaded(false);
      setIsLoading(false);
      writeCachedAIEnabled(null);
    }
  }, [isAuthenticated, isAuthLoading, refresh]);

  const value = useMemo<AIStatusContextType>(
    () => ({
      isAIEnabled,
      setAIEnabled,
      refresh,
      isLoaded,
      isLoading,
    }),
    [isAIEnabled, setAIEnabled, refresh, isLoaded, isLoading],
  );

  return <AIStatusContext.Provider value={value}>{children}</AIStatusContext.Provider>;
}

export function useAIStatus() {
  const context = useContext(AIStatusContext);
  if (context === undefined) {
    throw new Error('useAIStatus must be used within an AIStatusProvider');
  }
  return context;
}
