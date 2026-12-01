import { ErrorState, Skeleton } from '../ui/primitives';

export function LoadState({ error, retry }: { error: boolean; retry: () => void }) {
  return error ? (
    <ErrorState message="This data could not be loaded." onRetry={retry} />
  ) : (
    <Skeleton className="h-72 w-full rounded-lg" />
  );
}
