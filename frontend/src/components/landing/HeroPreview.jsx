import { Badge, CheckCircleIcon, EyeOffIcon, LockIcon } from '../ui';

const PREVIEW_SCORES = [
  { label: 'Lifestyle', weight: '35%', value: 100, color: 'bg-accent' },
  { label: 'Schedule', weight: '25%', value: 88, color: 'bg-navy' },
  { label: 'Location', weight: '15%', value: 100, color: 'bg-navy' },
  { label: 'Budget', weight: '15%', value: 76, color: 'bg-navy' },
  { label: 'Move timeline', weight: '10%', value: 100, color: 'bg-navy' },
];

export default function HeroPreview() {
  return (
    <div className="relative mx-auto w-full max-w-md lg:max-w-lg">
      <div
        className="pointer-events-none absolute -inset-4 rounded-[2rem] bg-gradient-to-br from-accent/15 via-navy/5 to-transparent blur-2xl"
        aria-hidden="true"
      />

      <div className="relative rounded-[1.5rem] border border-border bg-surface p-5 sm:p-6 shadow-modal space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="flex h-11 w-11 items-center justify-center rounded-full bg-navy text-sm font-bold text-white"
              aria-hidden="true"
            >
              AM
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-semibold text-ink">Illustrative match preview</p>
                <Badge variant="accent">Example</Badge>
              </div>
              <p className="text-xs text-ink-muted">Software Engineer · Broad city area</p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <p className="text-2xl font-extrabold tracking-tight text-navy tabular-nums">
              93<span className="text-xs font-medium text-ink-muted"> /100</span>
            </p>
            <p className="text-[11px] font-medium text-emerald-700">100% coverage</p>
          </div>
        </div>

        <div className="space-y-3 rounded-card border border-border bg-surface-subtle p-4">
          {PREVIEW_SCORES.map((item) => (
            <div key={item.label} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-ink">
                  {item.label} <span className="text-ink-muted font-normal">({item.weight})</span>
                </span>
                <span className="font-semibold text-navy tabular-nums">{item.value}</span>
              </div>
              <div className="h-2 w-full rounded-full bg-navy-soft overflow-hidden">
                <div
                  className={`h-full rounded-full ${item.color} transition-all duration-500`}
                  style={{ width: `${item.value}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-2">
          <div className="flex items-start gap-2 rounded-control bg-emerald-50 border border-emerald-200/80 px-3 py-2 text-xs text-emerald-900">
            <CheckCircleIcon size={15} className="mt-0.5 text-emerald-600" />
            <span>Aligned on non-smoking, high cleanliness, and weekday sleep routine.</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px] text-ink-secondary">
            <div className="flex items-center gap-1.5 rounded-control border border-border bg-surface px-2.5 py-2">
              <EyeOffIcon size={13} className="text-ink-muted" />
              <span>Exact address hidden</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-control border border-border bg-surface px-2.5 py-2">
              <LockIcon size={13} className="text-ink-muted" />
              <span>Chat unlocks on accept</span>
            </div>
          </div>
        </div>
      </div>

      <div className="hidden sm:flex items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-2 shadow-popover text-xs font-medium text-ink absolute -bottom-4 -left-4">
        <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
        <span>Deterministic Model v1.1 · Zero black-box scores</span>
      </div>
    </div>
  );
}
