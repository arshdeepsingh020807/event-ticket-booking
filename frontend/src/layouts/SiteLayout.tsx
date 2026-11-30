import {
  Activity,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
  Ticket,
  User as UserIcon,
  X,
} from 'lucide-react';
import { DropdownMenu as DM } from 'radix-ui';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { Container, IconButton, ButtonLink, cn } from '../components/ui/primitives';
import { useToast } from '../components/ui/overlays';
import { useAuthMutations, useMe } from '../hooks/queries';
import { useTheme } from '../lib/theme';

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

function SearchBox({ autoFocus = false, onDone }: { autoFocus?: boolean; onDone?: () => void }) {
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

function AccountMenu() {
  const { data: me } = useMe();
  const { logout } = useAuthMutations();
  const navigate = useNavigate();
  const toast = useToast();
  if (!me) return null;
  const item =
    'flex cursor-pointer items-center gap-2.5 rounded-sm px-3 py-2 text-[15px] text-ink outline-none data-[highlighted]:bg-surface-2';
  return (
    <DM.Root>
      <DM.Trigger
        className="flex size-10 items-center justify-center rounded-full bg-ink font-display text-[15px] font-bold text-bg hover:bg-ink-2 data-[state=open]:ring-2 data-[state=open]:ring-accent"
        aria-label={`Account menu for ${me.name}`}
      >
        {me.name.trim().charAt(0).toUpperCase()}
      </DM.Trigger>
      <DM.Portal>
        <DM.Content
          align="end"
          sideOffset={8}
          className="z-50 w-60 rounded-md border border-line bg-surface p-1 shadow-card"
        >
          <div className="px-3 py-2">
            <p className="truncate text-[15px] font-semibold">{me.name}</p>
            <p className="truncate text-sm text-muted">{me.email}</p>
          </div>
          <DM.Separator className="my-1 h-px bg-line" />
          <DM.Item className={item} onSelect={() => void navigate('/account')}>
            <Ticket className="size-4" aria-hidden /> My tickets
          </DM.Item>
          <DM.Item className={item} onSelect={() => void navigate('/account?tab=profile')}>
            <UserIcon className="size-4" aria-hidden /> Profile
          </DM.Item>
          {me.role === 'ADMIN' && (
            <>
              <DM.Item className={item} onSelect={() => void navigate('/admin')}>
                <LayoutDashboard className="size-4" aria-hidden /> Admin
              </DM.Item>
              <DM.Item className={item} onSelect={() => void navigate('/monitor')}>
                <Activity className="size-4" aria-hidden /> Cloud monitor
              </DM.Item>
            </>
          )}
          <DM.Separator className="my-1 h-px bg-line" />
          <DM.Item
            className={item}
            onSelect={() =>
              logout.mutate(undefined, {
                onSuccess: () => {
                  toast({ tone: 'info', title: 'Signed out' });
                  void navigate('/');
                },
              })
            }
          >
            <LogOut className="size-4" aria-hidden /> Sign out
          </DM.Item>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

function ThemeToggle() {
  const { choice, set } = useTheme();
  const dark =
    choice === 'dark' || (choice === 'system' && document.documentElement.dataset.theme === 'dark');
  return (
    <IconButton
      icon={dark ? Sun : Moon}
      label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      onClick={() => set(dark ? 'light' : 'dark')}
    />
  );
}

const navLink = ({ isActive }: { isActive: boolean }) =>
  cn(
    'rounded-md px-3 py-2 text-[15px] font-semibold transition-colors hover:bg-surface-2',
    isActive ? 'text-accent' : 'text-ink',
  );

function Header() {
  const { data: me, isPending } = useMe();
  const location = useLocation();
  // Panels remember the page they were opened on, so navigating anywhere closes them without an effect.
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [searchFor, setSearchFor] = useState<string | null>(null);
  const menuOpen = menuFor === location.pathname;
  const searchOpen = searchFor === location.pathname;
  const setMenuOpen = (open: boolean) => setMenuFor(open ? location.pathname : null);
  const setSearchOpen = (open: boolean) => setSearchFor(open ? location.pathname : null);
  const back = encodeURIComponent(location.pathname + location.search);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg">
      <Container className="flex h-16 items-center gap-2 sm:gap-3">
        <Logo className="shrink-0 sm:mr-2" />
        <div className="mx-auto hidden w-full max-w-md md:block">
          <SearchBox />
        </div>
        <nav aria-label="Main" className="ml-auto hidden items-center gap-1 lg:flex">
          <NavLink to="/events" className={navLink}>
            Events
          </NavLink>
          {me && (
            <NavLink to="/account" className={navLink}>
              My tickets
            </NavLink>
          )}
          {me?.role === 'ADMIN' && (
            <NavLink to="/monitor" className={navLink}>
              Cloud monitor
            </NavLink>
          )}
        </nav>
        <div className="ml-auto flex items-center gap-2 lg:ml-2">
          <IconButton
            icon={Search}
            label="Search"
            className="md:hidden"
            onClick={() => setSearchOpen(!searchOpen)}
            aria-expanded={searchOpen}
          />
          <span className="hidden sm:contents">
            <ThemeToggle />
          </span>
          {!isPending && !me && (
            <ButtonLink to={`/login?next=${back}`} variant="secondary" size="sm" className="h-10">
              Sign in
            </ButtonLink>
          )}
          <AccountMenu />
          <IconButton
            icon={menuOpen ? X : Menu}
            label={menuOpen ? 'Close menu' : 'Open menu'}
            className="lg:hidden"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            onClick={() => setMenuOpen(!menuOpen)}
          />
        </div>
      </Container>
      {searchOpen && (
        <Container className="pb-3 md:hidden">
          <SearchBox autoFocus onDone={() => setSearchOpen(false)} />
        </Container>
      )}
      {menuOpen && (
        <nav id="mobile-nav" aria-label="Mobile" className="border-t border-line bg-bg lg:hidden">
          <Container className="flex flex-col py-2">
            <NavLink to="/events" className={navLink}>
              All events
            </NavLink>
            {me && (
              <NavLink to="/account" className={navLink}>
                My tickets
              </NavLink>
            )}
            {me?.role === 'ADMIN' && (
              <>
                <NavLink to="/admin" className={navLink}>
                  Admin
                </NavLink>
                <NavLink to="/monitor" className={navLink}>
                  Cloud monitor
                </NavLink>
              </>
            )}
            <div className="mt-1 flex items-center justify-between border-t border-line px-3 pt-3 sm:hidden">
              <span className="text-[15px] font-semibold">Theme</span>
              <ThemeToggle />
            </div>
          </Container>
        </nav>
      )}
    </header>
  );
}

function Footer() {
  const col = 'flex flex-col gap-2 text-[15px]';
  const link = 'text-[#e9e2d6] hover:text-white hover:underline underline-offset-4';
  return (
    <footer className="mt-24 bg-[#17140f] text-[#faf7f2] [--notch-bg:#17140f]">
      <Container className="grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="max-w-xs">
          <p className="font-display text-[26px] font-extrabold tracking-tight">houseful</p>
          <p className="mt-3 text-[15px] text-[#d9d1c4]">
            Real seats for concerts, cricket, comedy and theatre, built to stay up when everyone books at
            once.
          </p>
        </div>
        <div className={col}>
          <p className="mb-1 font-mono text-xs tracking-[0.14em] text-[#f2a900] uppercase">Discover</p>
          <Link className={link} to="/events?category=concerts">
            Concerts
          </Link>
          <Link className={link} to="/events?category=cricket">
            Cricket
          </Link>
          <Link className={link} to="/events?category=comedy">
            Comedy
          </Link>
          <Link className={link} to="/events?flashSale=true">
            Flash sales
          </Link>
        </div>
        <div className={col}>
          <p className="mb-1 font-mono text-xs tracking-[0.14em] text-[#f2a900] uppercase">Account</p>
          <Link className={link} to="/account">
            My tickets
          </Link>
          <Link className={link} to="/account?tab=profile">
            Profile
          </Link>
          <Link className={link} to="/register">
            Create account
          </Link>
        </div>
        <div className={col}>
          <p className="mb-1 font-mono text-xs tracking-[0.14em] text-[#f2a900] uppercase">Project</p>
          <Link className={link} to="/credits">
            Image credits
          </Link>
          <a className={link} href="/api/openapi.json">
            API reference
          </a>
        </div>
      </Container>
      <div className="border-t border-white/10">
        <Container className="flex flex-col gap-2 py-5 text-sm text-[#bdb4a6] sm:flex-row sm:justify-between">
          <p>Academic cloud computing project. Payments are simulated; no money is ever charged.</p>
          <p>All events and organisers are fictional.</p>
        </Container>
      </div>
    </footer>
  );
}

export function SiteLayout() {
  const { pathname } = useLocation();
  // Braces matter: Chrome's scrollTo now returns a Promise, which React would mistake for a cleanup function.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-ink px-4 py-2 text-bg focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <Header />
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
