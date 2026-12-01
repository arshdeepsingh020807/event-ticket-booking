import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { Container, Skeleton } from '../components/ui/primitives';
import { useMe } from '../hooks/queries';

/** Client-side guard for navigation only; every admin endpoint re-checks the role in the database. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { data: me, isPending } = useMe();
  const location = useLocation();
  if (isPending) {
    return (
      <Container className="py-10">
        <Skeleton className="h-96 w-full rounded-lg" />
      </Container>
    );
  }
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (me.role !== 'ADMIN') {
    return (
      <Container className="py-24 text-center">
        <h1 className="text-3xl font-extrabold">Admins only</h1>
        <p className="mt-2 text-ink-2">Your account does not have access to this area.</p>
      </Container>
    );
  }
  return children;
}
