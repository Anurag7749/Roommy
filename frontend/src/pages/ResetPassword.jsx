import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import AuthShell from '../components/auth/AuthShell';
import PasswordInput, { PasswordStrengthMeter } from '../components/auth/PasswordInput';
import { AlertCircleIcon, Button, CheckCircleIcon, FormField, Input, useToast } from '../components/ui';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const [token, setToken] = useState(searchParams.get('token') || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { setUser } = useAuth();
  const toast = useToast();

  function validateForm() {
    const errors = {};
    const trimmedToken = token.trim();
    if (!trimmedToken || trimmedToken.length < 32) {
      errors.token = 'Please enter a valid recovery token (at least 32 characters).';
    }
    if (!newPassword || newPassword.length < 8) {
      errors.newPassword = 'Password must be at least 8 characters.';
    }
    if (confirmPassword !== newPassword) {
      errors.confirmPassword = 'Passwords do not match.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      await api.post('/auth/recovery/confirm', {
        token: token.trim(),
        newPassword,
      });
      setUser(null);
      setDone(true);
      toast.success('Password updated. All previous sessions were signed out.');
    } catch (err) {
      setFormError(err.response?.data?.error?.message || 'Invalid or expired reset token.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Set a new password"
      subtitle="Enter your one-time recovery token and choose a new password. Existing sessions will be signed out."
      footer={
        <Link to="/login" className="font-semibold text-navy hover:text-accent hover:underline">
          Back to sign in
        </Link>
      }
    >
      {done ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-control border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <CheckCircleIcon size={18} className="mt-0.5 text-emerald-600" />
            <div className="space-y-1">
              <p className="font-semibold">Password updated</p>
              <p className="text-xs text-emerald-800">
                All previous sessions have been revoked. You can sign in now with your new password.
              </p>
            </div>
          </div>
          <Link
            to="/login"
            className="inline-flex w-full items-center justify-center rounded-control bg-navy px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-hover"
          >
            Sign in with new password
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <FormField
            id="reset-token"
            label="Recovery token"
            hint="Tokens expire after 1 hour and can only be used once."
            error={fieldErrors.token}
            required
          >
            <Input
              id="reset-token"
              type="text"
              autoComplete="off"
              placeholder="Paste your recovery token"
              className="font-mono text-xs"
              error={Boolean(fieldErrors.token)}
              value={token}
              onChange={(e) => {
                setToken(e.target.value);
                if (fieldErrors.token) setFieldErrors((prev) => ({ ...prev, token: '' }));
              }}
            />
          </FormField>

          <FormField id="reset-password" label="New password" error={fieldErrors.newPassword} required>
            <PasswordInput
              id="reset-password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              error={Boolean(fieldErrors.newPassword)}
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                if (fieldErrors.newPassword) setFieldErrors((prev) => ({ ...prev, newPassword: '' }));
              }}
            />
            <PasswordStrengthMeter password={newPassword} />
          </FormField>

          <FormField id="reset-confirm" label="Confirm new password" error={fieldErrors.confirmPassword} required>
            <PasswordInput
              id="reset-confirm"
              autoComplete="new-password"
              placeholder="Re-enter your new password"
              error={Boolean(fieldErrors.confirmPassword)}
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (fieldErrors.confirmPassword) setFieldErrors((prev) => ({ ...prev, confirmPassword: '' }));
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
            {submitting ? 'Updating password...' : 'Update password'}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
