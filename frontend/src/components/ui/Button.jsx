import { SpinnerIcon } from './Icons';

const VARIANTS = {
  primary: 'bg-navy text-white hover:bg-navy-hover active:bg-navy-active shadow-sm',
  accent: 'bg-accent text-white hover:bg-accent-hover shadow-sm',
  secondary: 'bg-surface text-ink border border-border-strong hover:bg-navy-soft',
  ghost: 'bg-transparent text-ink-secondary hover:bg-navy-soft hover:text-ink',
  danger: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
  'danger-outline': 'bg-surface text-red-700 border border-red-300 hover:bg-red-50',
};

const SIZES = {
  sm: 'px-3 py-1.5 text-xs gap-1.5',
  md: 'px-4 py-2.5 text-sm gap-2',
  lg: 'px-5 py-3 text-sm gap-2',
};

export default function Button({
  variant = 'primary',
  size = 'md',
  type = 'button',
  loading = false,
  disabled = false,
  fullWidth = false,
  leftIcon = null,
  rightIcon = null,
  className = '',
  children,
  ...props
}) {
  const variantClass = VARIANTS[variant] || VARIANTS.primary;
  const sizeClass = SIZES[size] || SIZES.md;

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center rounded-control font-semibold transition-all duration-150 ease-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-55 ${variantClass} ${sizeClass} ${fullWidth ? 'w-full' : ''} ${className}`.trim()}
      {...props}
    >
      {loading ? <SpinnerIcon size={size === 'sm' ? 13 : 15} /> : leftIcon}
      <span>{children}</span>
      {!loading ? rightIcon : null}
    </button>
  );
}
