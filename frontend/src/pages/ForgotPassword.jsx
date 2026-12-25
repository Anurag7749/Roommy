import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../lib/api';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.post('/auth/recovery', { email });
      setSubmitted(true);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to request password reset');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
      <div className="w-full max-w-md bg-white shadow-sm rounded-lg p-8">
        <h1 className="text-2xl font-semibold text-slate-900">Account recovery</h1>
        <p className="mt-2 text-sm text-slate-600">
          Enter your email address and we will send reset instructions if an account exists.
        </p>
        {submitted ? (
          <p className="mt-6 rounded-md bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800">
            If an account matches that email, recovery instructions have been generated.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Request reset'}
            </button>
          </form>
        )}
        <p className="mt-4 text-sm text-slate-600">
          <Link to="/login" className="font-medium text-slate-900">Back to sign in</Link>
        </p>
      </div>
    </div>
  );
}

