import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthShell from '../components/auth/AuthShell';
import GoogleAuthButton from '../components/auth/GoogleAuthButton';
import PasswordInput from '../components/auth/PasswordInput';
import { AlertCircleIcon, Button, FormField, Input, useToast } from '../components/ui';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [needsVerification, setNeedsVerification] = useState(false);
  const [needsGoogleSignup, setNeedsGoogleSignup] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { login, googleLogin } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  function validateForm() {
    const errors = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }
    if (!password || password.length < 8) {
      errors.password = 'Password must be at least 8 characters.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleGoogleLogin(idToken) {
    setFormError('');
    setNeedsVerification(false);
    setNeedsGoogleSignup(false);
    setSubmitting(true);
    try {
      await googleLogin(idToken);
      toast.success('Welcome back to ROOMMY.');
      const from = location.state?.from;
      const redirectTo = from && from !== '/login' && from !== '/register' ? from : '/matches';
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const msg = err.response?.data?.error?.message || 'Unable to log in with Google. Please try again.';
      setFormError(msg);
      if (err.response?.status === 404 && msg.toLowerCase().includes('please sign up')) {
        setNeedsGoogleSignup(true);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    setNeedsVerification(false);
    setNeedsGoogleSignup(false);
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      await login({ email: email.trim().toLowerCase(), password });
      toast.success('Welcome back to ROOMMY.');
      const from = location.state?.from;
      const redirectTo = from && from !== '/login' && from !== '/register' ? from : '/matches';
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const msg = err.response?.data?.error?.message || 'Unable to sign in. Please try again.';
      setFormError(msg);
      if (err.response?.status === 403 && msg.toLowerCase().includes('verify your email')) {
        setNeedsVerification(true);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to view your compatibility matches and private messages."
      footer={
        <span>
          New to ROOMMY?{' '}
          <Link to="/register" className="font-semibold text-navy hover:text-accent hover:underline">
            Create an account
          </Link>
        </span>
      }
    >
      <div className="space-y-4">
        <GoogleAuthButton
          mode="signin"
          label="Log in with Google"
          onCredential={handleGoogleLogin}
          onError={(msg) => setFormError(msg)}
        />

        <div className="relative flex items-center py-0.5">
          <div className="flex-grow border-t border-border" />
          <span className="mx-3 shrink-0 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Or log in with email
          </span>
          <div className="flex-grow border-t border-border" />
        </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormField id="login-email" label="Email address" error={fieldErrors.email} required>
          <Input
            id="login-email"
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

        <FormField id="login-password" label="Password" error={fieldErrors.password} required>
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            placeholder="Enter your password"
            error={Boolean(fieldErrors.password)}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: '' }));
            }}
          />
        </FormField>

        <div className="flex justify-end">
          <Link
            to="/forgot-password"
            className="text-xs font-medium text-accent hover:text-accent-hover hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        {formError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-control border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
          >
            <AlertCircleIcon size={15} className="mt-0.5 shrink-0 text-red-600" />
            <div className="space-y-1">
              <span>{formError}</span>
              {needsVerification ? (
                <div>
                  <Link
                    to={`/verify-email?email=${encodeURIComponent(email.trim().toLowerCase())}`}
                    className="font-semibold text-red-800 underline hover:text-navy"
                  >
                    Resend verification email
                  </Link>
                </div>
              ) : null}
              {needsGoogleSignup ? (
                <div>
                  <Link
                    to="/register"
                    className="font-semibold text-red-800 underline hover:text-navy"
                  >
                    Sign up with Google
                  </Link>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        <Button type="submit" fullWidth size="lg" loading={submitting}>
          {submitting ? 'Signing in...' : 'Sign in'}
        </Button>
      </form>
      </div>
    </AuthShell>
  );
}
