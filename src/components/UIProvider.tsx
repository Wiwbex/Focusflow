import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { uid } from '../lib/id';
import { Modal } from './Modal';

interface ConfirmOptions {
  title: string;
  message: string;
  confirmText?: string;
  danger?: boolean;
}

interface ToastItem {
  id: string;
  message: string;
}

interface UIValue {
  toast: (message: string) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const UIContext = createContext<UIValue | null>(null);

export function UIProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [ask, setAsk] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const list = timers.current;
    return () => list.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const toast = useCallback((message: string) => {
    const id = uid();
    setToasts((prev) => [...prev.slice(-2), { id, message }]);
    const timer = window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 2800);
    timers.current.push(timer);
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setAsk(options);
    });
  }, []);

  const settle = useCallback((value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setAsk(null);
  }, []);

  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  return (
    <UIContext.Provider value={value}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((item) => (
          <div className="toast" key={item.id}>
            ✦　{item.message}
          </div>
        ))}
      </div>
      {ask && (
        <Modal title={ask.title} eyebrow="PLEASE CONFIRM" onClose={() => settle(false)}>
          <p className="confirm-text">{ask.message}</p>
          <div className="dialog-actions">
            <button type="button" className="btn soft" onClick={() => settle(false)}>
              取消
            </button>
            <button
              type="button"
              className={`btn ${ask.danger ? 'danger' : 'primary'}`}
              onClick={() => settle(true)}
              autoFocus
            >
              {ask.confirmText ?? '确定'}
            </button>
          </div>
        </Modal>
      )}
    </UIContext.Provider>
  );
}

export function useUI(): UIValue {
  const value = useContext(UIContext);
  if (!value) throw new Error('useUI must be used inside UIProvider');
  return value;
}