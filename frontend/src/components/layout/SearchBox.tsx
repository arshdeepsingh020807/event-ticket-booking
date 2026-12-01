import { Search } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

export function SearchBox({ autoFocus = false, onDone }: { autoFocus?: boolean; onDone?: () => void }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const next = new URLSearchParams(params);
        if (q.trim()) next.set('q', q.trim());
        else next.delete('q');
        next.delete('page');
        void navigate(`/events?${next.toString()}`);
        onDone?.();
      }}
      className="relative w-full"
    >
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-muted"
        aria-hidden
      />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoFocus={autoFocus}
        placeholder="Search events, artists, venues"
        aria-label="Search events"
        className="h-11 w-full rounded-full border border-line-strong bg-surface pr-4 pl-10 text-[15px] text-ink placeholder:text-muted hover:border-ink-2 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-focus/40"
      />
    </form>
  );
}
