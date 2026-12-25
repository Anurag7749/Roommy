import { useState } from 'react';
import { EyeIcon, EyeOffIcon, Input } from '../ui';

export function PasswordStrengthMeter({ password = '' }) {
  if (!password) return null;
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;

  const labels = ['Too short', 'Fair', 'Good', 'Strong'];
  const colors = ['bg-red-500', 'bg-amber-500', 'bg-accent', 'bg-emerald-600'];
  const idx = Math.max(0, Math.min(3, score - 1));

  return (
    <div className="mt-2 space-y-1" aria-live="polite">
      <div className="grid grid-cols-4 gap-1">
        {[0, 1, 2, 3].map((step) => (
          <span
            key={step}
            className={`h-1.5 rounded-full transition-colors ${
              step < score ? colors[idx] : 'bg-surface-muted'
            }`}
          />
        ))}
      </div>
      <p className="text-[11px] font-medium text-ink-muted">
        Strength: <span className="text-ink">{password.length < 8 ? 'Minimum 8 characters' : labels[idx]}</span>
      </p>
    </div>
  );
}

export default function PasswordInput({
  id,
  error = false,
  className = '',
  ...props
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Input
        id={id}
        type={visible ? 'text' : 'password'}
        error={error}
        className={`pr-11 ${className}`.trim()}
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-navy-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {visible ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
      </button>
    </div>
  );
}
