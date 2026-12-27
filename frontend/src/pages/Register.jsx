import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import AuthShell from '../components/auth/AuthShell';
import GoogleAuthButton from '../components/auth/GoogleAuthButton';
import PasswordInput, { PasswordStrengthMeter } from '../components/auth/PasswordInput';
import { AlertCircleIcon, Button, CheckCircleIcon, Checkbox, FormField, Input, useToast } from '../components/ui';

export default function Register() {
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [confirmAge18, setConfirmAge18] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [duplicateEmail, setDuplicateEmail] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const { register, googleSignup } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const consentsAccepted = confirmAge18 && acceptTerms && acceptPrivacy;

  async function handleGoogleSignup(idToken) {
    setFormError('');
    setDuplicateEmail(false);
    setSubmitting(true);
    try {
      const res = await googleSignup({
        idToken,
        confirmAge18,
        acceptTerms,
        acceptPrivacy,
      });
      toast.success(
        res?.prefilled?.needsDisplayName
          ? 'Google account connected! Please enter your full name to continue.'
          : 'Account created with Google! Let’s finish setting up your profile.',
      );
      navigate('/onboarding', {
        replace: true,
        state: { googlePrefilled: res?.prefilled || null },
      });
    } catch (err) {
      const status = err.response?.status;
      const msg = err.response?.data?.error?.message || 'Unable to sign up with Google. Please try again.';
      setFormError(msg);
      if (status === 409) {
        setDuplicateEmail(true);
      }
    } finally {
      setSubmitting(false);
    }
  }

  function validateForm() {
    const errors = {};
    const trimmedEmail = email.trim().toLowerCase();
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
    if (!confirmAge18) {
      errors.consent = 'You must confirm that you are at least 18 years old.';
    } else if (!acceptTerms) {
      errors.consent = 'Please accept the Terms and Conditions to continue.';
    } else if (!acceptPrivacy) {
      errors.consent = 'Please accept the Privacy Policy to continue.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    setDuplicateEmail(false);
    if (!validateForm()) return;

    const normalizedEmail = email.trim().toLowerCase();
    setSubmitting(true);
    try {
      const payload = {
        email: normalizedEmail,
        password,
        confirmAge18,
        acceptTerms,
        acceptPrivacy,
      };
      if (phone.trim()) {
        payload.phone = phone.trim();
      }
      const res = await register(payload);
      setPendingVerificationEmail(res?.user?.email || normalizedEmail);
      toast.success('Account created! Please verify your email before signing in.');
    } catch (err) {
      const status = err.response?.status;
      const msg = err.response?.data?.error?.message || 'Unable to create account. Please try again.';
      setFormError(msg);
      if (status === 409 && msg.toLowerCase().includes('email')) {
        setDuplicateEmail(true);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    if (!pendingVerificationEmail) return;
    setResending(true);
    setResendMessage('');
    setFormError('');
    try {
      const res = await api.post('/auth/verify-email/resend', { email: pendingVerificationEmail });
      setResendMessage(res.data?.message || 'A new verification link has been sent if your account is unverified.');
    } catch (err) {
      setFormError(err.response?.data?.error?.message || 'Unable to resend verification email. Please wait and try again.');
    } finally {
      setResending(false);
    }
  }

  if (pendingVerificationEmail) {
    return (
      <AuthShell
        title="Verify your email"
        subtitle="One quick step before you can sign in and access ROOMMY."
        footer={
          <span>
            Already verified?{' '}
            <Link to="/login" className="font-semibold text-navy hover:text-accent hover:underline">
              Sign in
            </Link>
          </span>
        }
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-control border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <CheckCircleIcon size={18} className="mt-0.5 shrink-0 text-emerald-600" />
            <div className="space-y-1">
              <p className="font-semibold">Check your inbox</p>
              <p className="text-xs leading-relaxed text-emerald-800">
                We created your account for <span className="font-semibold">{pendingVerificationEmail}</span> and
                sent a short-lived verification link. Please verify your email before logging in.
              </p>
            </div>
          </div>

          {resendMessage ? (
            <p className="rounded-control border border-accent-border bg-accent-soft px-3.5 py-2.5 text-xs font-medium text-accent">
              {resendMessage}
            </p>
          ) : null}

          {formError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-control border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              <AlertCircleIcon size={15} className="mt-0.5 text-red-600" />
              <span>{formError}</span>
            </div>
          ) : null}

          <div className="space-y-2.5">
            <Button type="button" variant="secondary" fullWidth loading={resending} onClick={handleResend}>
              {resending ? 'Sending link...' : 'Resend verification email'}
            </Button>
            <Link
              to={`/verify-email?email=${encodeURIComponent(pendingVerificationEmail)}`}
              className="block text-center text-xs font-medium text-accent hover:underline"
            >
              Have a verification token? Verify manually
            </Link>
            <Link
              to="/login"
              className="block w-full rounded-control bg-navy px-4 py-2.5 text-center text-sm font-semibold text-white transition-colors hover:bg-navy-hover"
            >
              Go to sign in
            </Link>
          </div>
        </div>
      </AuthShell>
    );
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
      <div className="space-y-4">
        <div className="space-y-2">
          <GoogleAuthButton
            mode="signup"
            label="Sign up with Google"
            disabled={!consentsAccepted}
            onCredential={handleGoogleSignup}
            onError={(msg) => setFormError(msg)}
            onBlockedClick={() => {
              setFieldErrors((prev) => ({
                ...prev,
                consent: 'Please confirm 18+, Terms and Conditions, and Privacy Policy below before signing up with Google.',
              }));
            }}
          />
          {!consentsAccepted ? (
            <p className="text-center text-[11px] text-ink-muted">
              Check the 3 required confirmations below to enable Google sign-up.
            </p>
          ) : null}
        </div>

        <div className="relative flex items-center py-0.5">
          <div className="flex-grow border-t border-border" />
          <span className="mx-3 shrink-0 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Or sign up with email
          </span>
          <div className="flex-grow border-t border-border" />
        </div>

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
              if (duplicateEmail) setDuplicateEmail(false);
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
            label="I accept the Terms and Conditions"
            checked={acceptTerms}
            onChange={(e) => {
              setAcceptTerms(e.target.checked);
              if (fieldErrors.consent) setFieldErrors((prev) => ({ ...prev, consent: '' }));
            }}
          />
          <Checkbox
            id="reg-privacy"
            label="I accept the Privacy Policy"
            description="I consent to compatibility scoring from my declared preferences, optional local camera processing (no raw video or facial templates stored), metadata-stripped private photo storage, and the stated retention/deletion rules."
            checked={acceptPrivacy}
            onChange={(e) => {
              setAcceptPrivacy(e.target.checked);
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
            <AlertCircleIcon size={15} className="mt-0.5 shrink-0 text-red-600" />
            <div className="space-y-1">
              <span>{formError}</span>
              {duplicateEmail ? (
                <div>
                  <Link to="/login" className="font-semibold text-red-800 underline hover:text-navy">
                    Go to sign in
                  </Link>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        <Button type="submit" fullWidth size="lg" loading={submitting}>
          {submitting ? 'Creating account...' : 'Create account & continue'}
        </Button>
      </form>
      </div>
    </AuthShell>
  );
}
