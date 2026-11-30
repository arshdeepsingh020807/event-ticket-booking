import { useRouteError } from 'react-router';
import { ButtonLink, Container } from '../components/ui/primitives';

function Stub({ code, title, body }: { code: string; title: string; body: string }) {
  return (
    <Container className="flex flex-col items-center py-24 text-center">
      <div className="relative rounded-lg border border-line bg-surface px-10 py-8 [--notch-bg:var(--bg)]">
        <p className="font-mono text-6xl font-bold tracking-tight text-accent tabular">{code}</p>
        <div className="perforation my-5" aria-hidden />
        <p className="font-mono text-xs tracking-[0.2em] text-muted uppercase">Admit none</p>
      </div>
      <h1 className="mt-10 text-4xl font-extrabold">{title}</h1>
      <p className="mt-3 max-w-md text-[17px] text-ink-2">{body}</p>
      <div className="mt-8 flex gap-3">
        <ButtonLink to="/">Go home</ButtonLink>
        <ButtonLink to="/events" variant="outline">
          Browse events
        </ButtonLink>
      </div>
    </Container>
  );
}

export function NotFoundPage() {
  return (
    <Stub
      code="404"
      title="This page isn't on the programme"
      body="The link may be wrong or the page may have moved."
    />
  );
}

/** Shown when a page crashes; the console keeps the error for debugging while the visitor gets a way out. */
export function RouteError() {
  const error = useRouteError();
  // eslint-disable-next-line no-console -- the only place unexpected render errors surface for debugging
  console.error(error);
  return (
    <div className="min-h-dvh bg-bg">
      <Stub
        code="500"
        title="Something went wrong"
        body="An unexpected error stopped this page from loading. Please try again."
      />
    </div>
  );
}
