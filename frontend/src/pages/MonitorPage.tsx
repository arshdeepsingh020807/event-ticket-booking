import { Container } from '../components/ui/primitives';
import { RequireAdmin } from '../layouts/RequireAdmin';
import { Dashboard } from '../components/monitor/Dashboard';

export default function MonitorPage() {
  return (
    <RequireAdmin>
      <div data-theme="dark" className="min-h-full bg-bg py-8 text-ink">
        <Container>
          <p className="font-mono text-xs font-semibold tracking-[0.14em] text-accent uppercase">
            Operations
          </p>
          <h1 className="mt-1 mb-6 text-4xl font-extrabold">Cloud monitor</h1>
          <Dashboard />
        </Container>
      </div>
    </RequireAdmin>
  );
}
