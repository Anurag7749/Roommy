import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../lib/api';
import AuthShell from '../components/auth/AuthShell';
import { AlertCircleIcon, Button, CheckCircleIcon, FormField, Input, useToast } from '../components/ui';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [formError, setFormError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [deliverySent, setDeliverySent] = useState(true);
  const [statusMessage, setStatusMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const toast = useToast();

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    setEmailError('');
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setEmailError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/auth/recovery', { email: trimmed });
      const wasSent = Boolean(res.data?.requested && res.data?.emailDelivery?.sent !== false);
      setDeliverySent(wasSent);
      setStatusMessage(res.data?.message || '');
      setSubmitted(true);
      if (wasSent) {
        toast.info('If an account matches, password reset instructions have been sent.');
      } else {
        toast.warning('Password reset emails are not configured on this server yet.');
      }
    } catch (err) {
      setFormError(err.response?.data?.error?.message || 'Unable to request password reset.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Account recovery"
      subtitle="Enter your email address and we will generate recovery instructions if an account matches."
      footer={
        <div className="flex items-center justify-center gap-4">
          <Link to="/login" className="font-semibold text-navy hover:text-accent hover:underline">
            Back to sign in
          </Link>
          <span className="text-border-strong" aria-hidden="true">·</span>
          <Link to="/reset-password" className="hover:text-navy hover:underline">
            Have a reset token?
          </Link>
        </div>
      }
    >
      {submitted ? (
        <div className="space-y-4">
          {deliverySent ? (
            <div className="flex items-start gap-2.5 rounded-control border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              <CheckCircleIcon size={18} className="mt-0.5 text-emerald-600" />
              <div className="space-y-1">
                <p className="font-semibold">Check your inbox</p>
                <p className="text-xs leading-relaxed text-emerald-800">
                  {statusMessage ||
                    `If an account matches ${email.trim().toLowerCase()}, a one-time reset link valid for 1 hour has been sent.`}
                </p>
              </div>
            </div>
          ) : (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-control border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
            >
              <AlertCircleIcon size={18} className="mt-0.5 shrink-0 text-amber-600" />
              <div className="space-y-1">
                <p className="font-semibold">Email delivery not configured</p>
                <p className="text-xs leading-relaxed text-amber-800">
                  {statusMessage ||
                    'Password reset emails cannot be delivered until SMTP settings are configured on this server.'}
                </p>
              </div>
            </div>
          )}
          <Link
            to="/reset-password"
            className="inline-flex w-full items-center justify-center rounded-control bg-navy px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-hover"
          >
            Enter reset token
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <FormField id="forgot-email" label="Email address" error={emailError} required>
            <Input
              id="forgot-email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              error={Boolean(emailError)}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailError) setEmailError('');
              }}
            />
          </FormField>

          {formError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-control border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              <AlertCircleIcon size={15} className="mt-0.5 text-red-600" />
              <span>{formError}</span>
            </div>
          ) : null}

          <Button type="submit" fullWidth size="lg" loading={submitting}>
            {submitting ? 'Submitting...' : 'Request reset'}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
