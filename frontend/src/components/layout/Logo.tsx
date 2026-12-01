import { Link } from 'react-router';
import { cn } from '../ui/primitives';

export function Logo({ className }: { className?: string }) {
  return (
    <Link
      to="/"
      className={cn('group inline-flex items-center gap-2 rounded-md', className)}
      aria-label="Houseful home"
    >
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
        <path
          d="M4 7a3 3 0 0 1 3-3h18a3 3 0 0 1 3 3v5a4 4 0 0 0 0 8v5a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-5a4 4 0 0 0 0-8Z"
          className="fill-accent transition-colors group-hover:fill-accent-hover"
        />
        <path
          d="M11 10v12M21 10v12M11 16h10"
          stroke="var(--accent-ink)"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
      <span className="font-display text-[22px] leading-none font-extrabold tracking-tight text-ink">
        houseful
      </span>
    </Link>
  );
}
