import { Menu, Search, X } from 'lucide-react';
import { useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { Container, IconButton, ButtonLink, cn } from '../ui/primitives';
import { useMe } from '../../hooks/queries';
import { Logo } from './Logo';
import { SearchBox } from './SearchBox';
import { AccountMenu } from './AccountMenu';
import { ThemeToggle } from './ThemeToggle';

const navLink = ({ isActive }: { isActive: boolean }) =>
  cn(
    'rounded-md px-3 py-2 text-[15px] font-semibold transition-colors hover:bg-surface-2',
    isActive ? 'text-accent' : 'text-ink',
  );

export function Header() {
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
