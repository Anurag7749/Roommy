import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthShell from '../components/auth/AuthShell';
import PasswordInput, { PasswordStrengthMeter } from '../components/auth/PasswordInput';
import { AlertCircleIcon, Button, Checkbox, FormField, Input, useToast } from '../components/ui';

export default function Register() {
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [confirmAge18, setConfirmAge18] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  function validateForm() {
    const errors = {};
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }
    if (trimmedPhone && !/^\+?[1-9]\d{6,14}$/.test(trimmedPhone)) {
      errors.phone = 'Use international format, e.g. +919876543210.';
    }
    if (!password || password.length < 8) {
      errors.password = 'Password must be at least 8 characters.';
    } else if (password.length > 128) {
      errors.password = 'Password must be at most 128 characters.';
    }
    if (confirmPassword !== password) {
      errors.confirmPassword = 'Passwords do not match.';
    }
    if (!confirmAge18 || !acceptTerms) {
      errors.consent = 'Please confirm you are 18+ and accept the privacy notice.';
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
      const payload = {
        email: email.trim().toLowerCase(),
        password,
        confirmAge18,
        acceptTerms,
      };
      if (phone.trim()) {
        payload.phone = phone.trim();
      }
      await register(payload);
      toast.success('Account created. Let’s set up your roommate profile!');
      navigate('/onboarding', { replace: true });
    } catch (err) {
      const msg = err.response?.data?.error?.message || 'Unable to create account. Please try again.';
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Start your compatibility profile in a few guided steps (18+ only)."
      footer={
        <span>
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-navy hover:text-accent hover:underline">
            Sign in
          </Link>
        </span>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormField id="reg-email" label="Email address" error={fieldErrors.email} required>
          <Input
            id="reg-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            error={Boolean(fieldErrors.email)}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: '' }));
            }}
          />
        </FormField>

        <FormField
          id="reg-phone"
          label="Phone number (optional)"
          hint="Always hidden unless you separately consent to share it with an accepted connection."
          error={fieldErrors.phone}
        >
          <Input
            id="reg-phone"
            type="tel"
            autoComplete="tel"
            placeholder="+919876543210"
            error={Boolean(fieldErrors.phone)}
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              if (fieldErrors.phone) setFieldErrors((prev) => ({ ...prev, phone: '' }));
            }}
          />
        </FormField>

        <FormField id="reg-password" label="Password" error={fieldErrors.password} required>
          <PasswordInput
            id="reg-password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            error={Boolean(fieldErrors.password)}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: '' }));
            }}
          />
          <PasswordStrengthMeter password={password} />
        </FormField>

        <FormField id="reg-confirm" label="Confirm password" error={fieldErrors.confirmPassword} required>
          <PasswordInput
            id="reg-confirm"
            autoComplete="new-password"
            placeholder="Re-enter your password"
            error={Boolean(fieldErrors.confirmPassword)}
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              if (fieldErrors.confirmPassword) setFieldErrors((prev) => ({ ...prev, confirmPassword: '' }));
            }}
          />
        </FormField>

        <div className="space-y-2.5 rounded-control border border-border bg-surface-subtle p-3.5">
          <Checkbox
            id="reg-age"
            label="I am at least 18 years old"
            checked={confirmAge18}
            onChange={(e) => {
              setConfirmAge18(e.target.checked);
              if (fieldErrors.consent) setFieldErrors((prev) => ({ ...prev, consent: '' }));
            }}
          />
          <Checkbox
            id="reg-terms"
            label="I accept the ROOMMY privacy notice"
            description="I consent to compatibility scoring using only my declared preferences."
            checked={acceptTerms}
            onChange={(e) => {
              setAcceptTerms(e.target.checked);
              if (fieldErrors.consent) setFieldErrors((prev) => ({ ...prev, consent: '' }));
            }}
          />
          {fieldErrors.consent ? (
            <p className="text-xs font-medium text-red-600" role="alert">
              {fieldErrors.consent}
            </p>
          ) : null}
        </div>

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
          {submitting ? 'Creating account...' : 'Create account & continue'}
        </Button>
      </form>
    </AuthShell>
  );
}
