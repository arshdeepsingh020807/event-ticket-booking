import { Link } from 'react-router';
import { Container } from '../ui/primitives';

export function Footer() {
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
