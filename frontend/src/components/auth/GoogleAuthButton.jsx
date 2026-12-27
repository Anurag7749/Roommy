import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../lib/api';

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const ENV_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();

let gisScriptPromise = null;

function loadGoogleScript() {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Sign-In')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptPromise = null;
      reject(new Error('Failed to load Google Sign-In'));
    };
    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

/**
 * Reusable Google Identity Services button.
 * NEVER decodes the Google ID token on the frontend — always sends the raw
 * credential directly to the backend for signature, audience, issuer, exp,
 * email_verified, nonce, and replay validation.
 */
export default function GoogleAuthButton({
  mode = 'signin', // 'signup' | 'signin' | 'link'
  label,
  disabled = false,
  onCredential,
  onError,
  onBlockedClick,
}) {
  const containerRef = useRef(null);
  const onCredentialRef = useRef(onCredential);
  const onErrorRef = useRef(onError);
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'unconfigured' | 'error'
  const [nonceVersion, setNonceVersion] = useState(0);

  onCredentialRef.current = onCredential;
  onErrorRef.current = onError;

  const fallbackLabel =
    label ||
    (mode === 'signup'
      ? 'Sign up with Google'
      : mode === 'link'
      ? 'Link Google account'
      : 'Log in with Google');

  const gisText = mode === 'signup' ? 'signup_with' : mode === 'link' ? 'continue_with' : 'signin_with';

  const initButton = useCallback(async () => {
    setStatus('loading');
    try {
      const nonceRes = await api.get('/auth/google/nonce');
      const clientId = ENV_CLIENT_ID || nonceRes.data?.clientId || '';
      const nonce = nonceRes.data?.nonce;

      if (!clientId || !nonceRes.data?.enabled || !nonce) {
        setStatus('unconfigured');
        return;
      }

      await loadGoogleScript();
      if (!containerRef.current || !window.google?.accounts?.id) {
        setStatus('error');
        return;
      }

      containerRef.current.innerHTML = '';
      window.google.accounts.id.initialize({
        client_id: clientId,
        nonce,
        ux_mode: 'popup',
        auto_select: false,
        cancel_on_tap_outside: true,
        callback: async (response) => {
          if (!response?.credential) {
            onErrorRef.current?.('Google did not return a sign-in credential. Please try again.');
            return;
          }
          try {
            await onCredentialRef.current?.(response.credential);
          } finally {
            // Rotate nonce after each attempt so retries always use a fresh single-use nonce.
            setNonceVersion((v) => v + 1);
          }
        },
      });

      const width = Math.min(Math.max(containerRef.current.offsetWidth || 320, 220), 400);
      window.google.accounts.id.renderButton(containerRef.current, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: gisText,
        shape: 'rectangular',
        logo_alignment: 'left',
        width,
      });

      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, [gisText]);

  useEffect(() => {
    if (disabled) return undefined;
    initButton();
    return undefined;
  }, [disabled, nonceVersion, initButton]);

  if (disabled) {
    return (
      <button
        type="button"
        onClick={() => onBlockedClick?.()}
        className="flex w-full items-center justify-center gap-2.5 rounded-control border border-border-strong bg-surface-subtle px-4 py-2.5 text-sm font-medium text-ink-secondary transition-colors hover:bg-navy-soft"
      >
        <GoogleMark />
        <span>{fallbackLabel}</span>
      </button>
    );
  }

  if (status === 'unconfigured') {
    return (
      <div className="space-y-1.5">
        <button
          type="button"
          disabled
          className="flex w-full cursor-not-allowed items-center justify-center gap-2.5 rounded-control border border-border bg-surface-muted px-4 py-2.5 text-sm font-medium text-ink-muted"
        >
          <GoogleMark />
          <span>{fallbackLabel}</span>
        </button>
        <p className="text-center text-[11px] text-ink-muted">
          Set <code className="rounded bg-surface-muted px-1 py-0.5 text-[10px]">GOOGLE_CLIENT_ID</code> to enable Google Sign-In.
        </p>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <button
        type="button"
        onClick={() => setNonceVersion((v) => v + 1)}
        className="flex w-full items-center justify-center gap-2.5 rounded-control border border-border-strong bg-surface px-4 py-2.5 text-sm font-medium text-ink-secondary hover:bg-navy-soft"
      >
        <GoogleMark />
        <span>Retry {fallbackLabel}</span>
      </button>
    );
  }

  return (
    <div className="relative flex min-h-[44px] w-full items-center justify-center">
      {status === 'loading' ? (
        <div className="flex w-full items-center justify-center gap-2.5 rounded-control border border-border bg-surface-subtle px-4 py-2.5 text-sm font-medium text-ink-muted">
          <GoogleMark />
          <span>Loading Google...</span>
        </div>
      ) : null}
      <div
        ref={containerRef}
        className={`flex w-full justify-center ${status === 'loading' ? 'hidden' : 'block'}`}
      />
    </div>
  );
}
