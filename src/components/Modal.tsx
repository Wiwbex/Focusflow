import { useEffect } from 'react';
import type { ReactNode } from 'react';

interface ModalProps {
  title: string;
  eyebrow?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}

export function Modal({ title, eyebrow, onClose, children, wide }: ModalProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return (
    <div className="backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        className={`dialog${wide ? ' wide-dialog' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <button type="button" className="close" onClick={onClose} aria-label="关闭">
          ×
        </button>
        {eyebrow && <small className="eyebrow">{eyebrow}</small>}
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}