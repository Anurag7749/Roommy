export function LogoMark({ size = 34, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={`shrink-0 ${className}`.trim()}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="16" fill="#0B1F3A" />
      <path
        d="M15 31.5L32 17L49 31.5"
        stroke="#FFFFFF"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M20 29V46C20 47.6569 21.3431 49 23 49H41C42.6569 49 44 47.6569 44 46V29"
        stroke="#FFFFFF"
        strokeWidth="3.75"
        strokeLinejoin="round"
      />
      <circle cx="27.5" cy="36.5" r="3.25" fill="#818CF8" />
      <circle cx="36.5" cy="36.5" r="3.25" fill="#FFFFFF" />
      <path
        d="M23.5 44.5C24.4 42.3 25.9 41.2 27.5 41.2C29.1 41.2 30.6 42.3 31.5 44.5"
        stroke="#818CF8"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M32.5 44.5C33.4 42.3 34.9 41.2 36.5 41.2C38.1 41.2 39.6 42.3 40.5 44.5"
        stroke="#FFFFFF"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function Logo({ showTagline = false, size = 34, className = '' }) {
  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`.trim()}>
      <LogoMark size={size} />
      <div className="leading-none">
        <span className="block text-base font-extrabold tracking-tight text-navy">
          ROOMMY
        </span>
        {showTagline ? (
          <span className="mt-1 block text-[11px] font-medium text-ink-muted">
            Find your compatible roommate.
          </span>
        ) : null}
      </div>
    </div>
  );
}
