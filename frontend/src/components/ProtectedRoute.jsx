import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Card, PageSkeleton, ShieldIcon } from './ui';

export function ProtectedRoute({ allowIncomplete = false, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <PageSkeleton />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!allowIncomplete && user.onboardingCompleted === false) {
    return <Navigate to="/onboarding" replace />;
  }

  return children;
}

export function RoleRoute({ roles, children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <PageSkeleton />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!roles.includes(user.role)) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center px-4">
        <Card className="max-w-md w-full text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
            <ShieldIcon size={22} />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-semibold text-ink">Access denied</h1>
            <p className="text-sm text-ink-secondary">
              You do not have permission to view this area.
            </p>
          </div>
          <Link
            to="/matches"
            className="inline-flex items-center justify-center rounded-control bg-navy px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-navy-hover"
          >
            Return to matches
          </Link>
        </Card>
      </div>
    );
  }

  return children;
}
