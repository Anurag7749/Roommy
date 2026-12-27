import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../lib/api';
import AuthShell from '../components/auth/AuthShell';
import { AlertCircleIcon, Button, CheckCircleIcon, FormField, Input, useToast } from '../components/ui';

export default function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const initialToken = searchParams.get('token') || '';
  const initialEmail = searchParams.get('email') || '';

  const [token, setToken] = useState(initialToken);
  const [email, setEmail] = useState(initialEmail);
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(false);
  const [verifyError, setVerifyError] = useState('');

  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [resendError, setResendError] = useState('');
  const toast = useToast();

  async function handleVerify(event) {
    event?.preventDefault();
    setVerifyError('');
    const trimmed = token.trim();
    if (trimmed.length < 32) {
      setVerifyError('Please enter a valid verification token from your email.');
      return;
    }

    setVerifying(true);
    try {
      await api.post('/auth/verify-email', { token: trimmed });
      setVerified(true);
      toast.success('Email verified! You can now sign in.');
    } catch (err) {
      setVerifyError(
        err.response?.data?.error?.message || 'Invalid or expired verification link. Please request a new one.',
      );
    } finally {
      setVerifying(false);
    }
  }

  async function handleResend(event) {
    event.preventDefault();
    setResendError('');
    setResendMessage('');
    const normalized = email.trim().toLowerCase();
    if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setResendError('Please enter a valid email address.');
      return;
    }

    setResending(true);
    try {
      const res = await api.post('/auth/verify-email/resend', { email: normalized });
      setResendMessage(
        res.data?.message || 'If an unverified account exists for this email, a verification link has been sent.',
      );
    } catch (err) {
      setResendError(
        err.response?.data?.error?.message || 'Too many requests. Please wait before requesting another link.',
      );
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthShell
      title={verified ? 'Email verified' : 'Verify your email'}
      subtitle={
        verified
          ? 'Your account is now verified and ready to sign in.'
          : 'Confirm your email address using the link sent to your inbox, or request a new link.'
      }
      footer={
        <span>
          Back to{' '}
          <Link to="/login" className="font-semibold text-navy hover:text-accent hover:underline">
            Sign in
          </Link>
        </span>
      }
    >
      {verified ? (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-control border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <CheckCircleIcon size={18} className="mt-0.5 shrink-0 text-emerald-600" />
            <p className="text-xs leading-relaxed">
              Verification complete! Sign in to finish setting up your roommate profile and preferences.
            </p>
          </div>
          <Link
            to="/login"
            className="block w-full rounded-control bg-navy px-4 py-2.5 text-center text-sm font-semibold text-white transition-colors hover:bg-navy-hover"
          >
            Sign in to ROOMMY
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          <form onSubmit={handleVerify} noValidate className="space-y-4">
            <FormField
              id="verify-token"
              label="Verification token"
              hint="Paste the token from your verification email if it was not filled in automatically."
              required
            >
              <Input
                id="verify-token"
                type="text"
                placeholder="Paste verification token"
                value={token}
                onChange={(e) => {
                  setToken(e.target.value);
                  if (verifyError) setVerifyError('');
                }}
              />
            </FormField>

            {verifyError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-control border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
              >
                <AlertCircleIcon size={15} className="mt-0.5 shrink-0 text-red-600" />
                <span>{verifyError}</span>
              </div>
            ) : null}

            <Button type="submit" fullWidth size="lg" loading={verifying}>
              {verifying ? 'Verifying...' : 'Confirm email address'}
            </Button>
          </form>

          <div className="border-t border-border pt-5">
            <form onSubmit={handleResend} noValidate className="space-y-3">
              <p className="text-xs font-semibold text-navy">Need a new verification link?</p>
              <FormField id="resend-email" label="Email address">
                <Input
                  id="resend-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (resendError) setResendError('');
                  }}
                />
              </FormField>

              {resendMessage ? (
                <p className="rounded-control border border-accent-border bg-accent-soft px-3.5 py-2.5 text-xs font-medium text-accent">
                  {resendMessage}
                </p>
              ) : null}

              {resendError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-control border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                >
                  <AlertCircleIcon size={15} className="mt-0.5 shrink-0 text-red-600" />
                  <span>{resendError}</span>
                </div>
              ) : null}

              <Button type="submit" variant="secondary" fullWidth loading={resending}>
                {resending ? 'Sending link...' : 'Resend verification email'}
              </Button>
            </form>
          </div>
        </div>
      )}
    </AuthShell>
  );
}
