import { useEffect } from 'react';
import { CloseIcon } from './Icons';

export default function Modal({
  open,
  title,
  description,
  onClose,
  size = 'md',
  footer = null,
  children,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const maxW = size === 'sm' ? 'max-w-sm' : size === 'lg' ? 'max-w-2xl' : 'max-w-md';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rm-modal-title"
    >
      <div
        className="absolute inset-0 bg-navy-950/50 backdrop-blur-[2px] rm-animate-fade"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative w-full ${maxW} max-h-[90vh] overflow-y-auto rounded-modal border border-border bg-surface p-5 sm:p-6 shadow-modal rm-animate-scale`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            {title ? (
              <h2 id="rm-modal-title" className="text-lg font-semibold text-ink">
                {title}
              </h2>
            ) : null}
            {description ? <p className="text-sm leading-relaxed text-ink-secondary">{description}</p> : null}
          </div>
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-navy-soft hover:text-ink"
            >
              <CloseIcon size={18} />
            </button>
          ) : null}
        </div>

        {children ? <div className="mt-4">{children}</div> : null}

        {footer ? (
          <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}
