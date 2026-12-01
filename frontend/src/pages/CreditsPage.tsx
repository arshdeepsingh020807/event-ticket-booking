import credits from '../data/image-credits.json';
import { EventImage } from '../components/events/EventImage';
import { Container } from '../components/ui/primitives';

/** Attribution for every event photo, as their Creative Commons licences require. */
export default function CreditsPage() {
  return (
    <Container className="max-w-5xl py-10">
      <h1 className="text-4xl font-extrabold">Image credits</h1>
      <p className="mt-3 max-w-2xl text-[17px] text-ink-2">
        Event photos come from Wikimedia Commons under the licences below. Each was cropped to 16:9 and
        resized. Events, artists and organisers shown on this site are fictional and are not connected to the
        people or places in the photos.
      </p>
      <ul className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
        {credits.map((c) => (
          <li key={c.key} className="flex gap-4 rounded-lg border border-line bg-surface p-3">
            <div className="aspect-[16/9] w-32 shrink-0 overflow-hidden rounded-md">
              <EventImage imageKey={c.key} alt="" sizes="128px" />
            </div>
            <div className="min-w-0 text-sm [overflow-wrap:anywhere]">
              <p className="truncate font-semibold" title={c.title}>
                {c.title}
              </p>
              <p className="text-ink-2">By {c.artist}</p>
              <p className="mt-1">
                <a
                  href={c.licenseUrl}
                  className="text-accent hover:underline"
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {c.license}
                </a>
                {' · '}
                <a
                  href={c.source}
                  className="text-accent hover:underline"
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  Source
                </a>
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Container>
  );
}
