import {
  Activity,
  AlertTriangle,
  BellRing,
  Building2,
  CalendarRange,
  LayoutDashboard,
  ReceiptText,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { Container, Skeleton, cn } from '../components/ui/primitives';
import { useMe } from '../hooks/queries';

const links = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/events', label: 'Events', icon: CalendarRange },
  { to: '/admin/venues', label: 'Venues', icon: Building2 },
  { to: '/admin/bookings', label: 'Bookings', icon: ReceiptText },
  { to: '/admin/failures', label: 'Failures', icon: AlertTriangle },
  { to: '/admin/notifications', label: 'Notifications', icon: BellRing },
  { to: '/monitor', label: 'Cloud monitor', icon: Activity },
];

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

export function AdminLayout() {
  return (
    <RequireAdmin>
      <Container className="grid gap-8 py-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav
          aria-label="Admin"
          className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 lg:sticky lg:top-24 lg:mx-0 lg:flex-col lg:self-start lg:px-0"
        >
          <p className="mb-2 hidden px-3 font-mono text-xs font-semibold tracking-[0.14em] text-accent uppercase lg:block">
            Admin
          </p>
          {links.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end ?? false}
              className={({ isActive }) =>
                cn(
                  'flex h-10 shrink-0 items-center gap-2.5 rounded-md px-3 text-[15px] font-semibold whitespace-nowrap transition-colors',
                  isActive ? 'bg-ink text-bg' : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
                )
              }
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="min-w-0">
          <Outlet />
        </div>
      </Container>
    </RequireAdmin>
  );
}

export function AdminHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-extrabold sm:text-4xl">{title}</h1>
        {description && <p className="mt-1 text-[15px] text-ink-2">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: 'accent' | 'danger' | 'success';
}) {
  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <p className="font-mono text-xs tracking-wider text-muted uppercase">{label}</p>
      <p
        className={cn(
          'mt-2 font-display text-3xl font-extrabold tabular',
          tone === 'accent' && 'text-accent',
          tone === 'danger' && 'text-danger',
          tone === 'success' && 'text-success',
        )}
      >
        {value}
      </p>
      {sub && <p className="mt-1 text-sm text-ink-2">{sub}</p>}
    </div>
  );
}

/** Shared table frame: horizontal scroll on narrow screens, consistent header and row styles. */
export function Table({ caption, head, children }: { caption: string; head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full min-w-[640px] text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-surface-2 text-ink-2">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-4 py-3 font-semibold whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export function Pager({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number;
  onPage: (p: number) => void;
}) {
  if (totalPages <= 1) return null;
  const btn =
    'h-9 rounded-md border border-line bg-surface px-3 text-sm font-semibold hover:border-ink disabled:opacity-40';
  return (
    <div className="mt-4 flex items-center justify-end gap-2">
      <button type="button" className={btn} disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </button>
      <span className="font-mono text-sm text-ink-2 tabular">
        {page} / {totalPages}
      </span>
      <button type="button" className={btn} disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
        Next
      </button>
    </div>
  );
}
