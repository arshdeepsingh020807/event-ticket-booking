import {
  Activity,
  AlertTriangle,
  BellRing,
  Building2,
  CalendarRange,
  LayoutDashboard,
  ReceiptText,
} from 'lucide-react';
import { NavLink, Outlet } from 'react-router';
import { Container, cn } from '../components/ui/primitives';
import { RequireAdmin } from './RequireAdmin';

const links = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/events', label: 'Events', icon: CalendarRange },
  { to: '/admin/venues', label: 'Venues', icon: Building2 },
  { to: '/admin/bookings', label: 'Bookings', icon: ReceiptText },
  { to: '/admin/failures', label: 'Failures', icon: AlertTriangle },
  { to: '/admin/notifications', label: 'Notifications', icon: BellRing },
  { to: '/monitor', label: 'Cloud monitor', icon: Activity },
];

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
