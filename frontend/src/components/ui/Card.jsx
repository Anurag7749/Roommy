const BADGE_VARIANTS = {
  neutral: 'bg-surface-muted text-ink-secondary border-border',
  navy: 'bg-navy text-white border-navy',
  accent: 'bg-accent-soft text-accent border-accent-border',
  success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  danger: 'bg-red-50 text-red-700 border-red-200',
};

export function Card({ interactive = false, padding = 'md', className = '', children, ...props }) {
  const pad = padding === 'none' ? '' : padding === 'sm' ? 'p-4' : padding === 'lg' ? 'p-6 sm:p-8' : 'p-5 sm:p-6';
  return (
    <div
      className={`rounded-card border border-border bg-surface shadow-card ${
        interactive ? 'transition-all duration-150 ease-smooth hover:shadow-card-hover hover:border-border-strong' : ''
      } ${pad} ${className}`.trim()}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ className = '', children }) {
  return <div className={`space-y-1 ${className}`.trim()}>{children}</div>;
}

export function CardTitle({ className = '', children }) {
  return <h2 className={`rm-heading-md ${className}`.trim()}>{children}</h2>;
}

export function CardDescription({ className = '', children }) {
  return <p className={`text-sm text-ink-secondary ${className}`.trim()}>{children}</p>;
}

export function CardContent({ className = '', children }) {
  return <div className={`mt-4 ${className}`.trim()}>{children}</div>;
}

export function CardFooter({ className = '', children }) {
  return (
    <div className={`mt-5 pt-4 border-t border-border flex flex-wrap items-center justify-between gap-3 ${className}`.trim()}>
      {children}
    </div>
  );
}

export function Badge({ variant = 'neutral', className = '', children }) {
  const cls = BADGE_VARIANTS[variant] || BADGE_VARIANTS.neutral;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${cls} ${className}`.trim()}>
      {children}
    </span>
  );
}
