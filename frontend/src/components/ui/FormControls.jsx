export function FormField({ id, label, hint, error, required = false, className = '', children }) {
  return (
    <div className={`space-y-1.5 ${className}`.trim()}>
      {label ? (
        <label htmlFor={id} className="rm-label">
          {label}
          {required ? <span className="ml-0.5 text-red-600">*</span> : null}
        </label>
      ) : null}
      {children}
      {error ? (
        <p className="text-xs font-medium text-red-600" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-ink-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function Input({ className = '', error = false, ...props }) {
  return (
    <input
      className={`rm-control ${error ? 'border-red-400 focus:border-red-500 focus:ring-red-200' : ''} ${className}`.trim()}
      {...props}
    />
  );
}

export function Select({ className = '', error = false, children, ...props }) {
  return (
    <select
      className={`rm-control ${error ? 'border-red-400 focus:border-red-500 focus:ring-red-200' : ''} ${className}`.trim()}
      {...props}
    >
      {children}
    </select>
  );
}

export function Textarea({ className = '', error = false, rows = 4, ...props }) {
  return (
    <textarea
      rows={rows}
      className={`rm-control resize-y ${error ? 'border-red-400 focus:border-red-500 focus:ring-red-200' : ''} ${className}`.trim()}
      {...props}
    />
  );
}

export function Checkbox({ id, label, description, className = '', ...props }) {
  return (
    <label htmlFor={id} className={`flex items-start gap-2.5 cursor-pointer select-none ${className}`.trim()}>
      <input
        id={id}
        type="checkbox"
        className="mt-0.5 h-4 w-4 rounded border-border-strong text-accent focus:ring-accent/30"
        {...props}
      />
      <span className="text-sm leading-snug text-ink-secondary">
        <span className="font-medium text-ink">{label}</span>
        {description ? <span className="block text-xs text-ink-muted mt-0.5">{description}</span> : null}
      </span>
    </label>
  );
}
