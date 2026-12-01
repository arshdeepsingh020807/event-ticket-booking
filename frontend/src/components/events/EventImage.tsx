import { eventImage } from '../../utils/images';
import { cn } from '../ui/primitives';

export function EventImage({
  imageKey,
  alt,
  sizes,
  className,
  priority = false,
}: {
  imageKey: string;
  alt: string;
  sizes: string;
  className?: string;
  priority?: boolean;
}) {
  const img = eventImage(imageKey);
  return (
    <picture>
      <source type="image/avif" srcSet={img.avif} sizes={sizes} />
      <source type="image/webp" srcSet={img.webp} sizes={sizes} />
      <img
        src={img.fallback}
        alt={alt}
        width={960}
        height={540}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={priority ? 'high' : 'auto'}
        className={cn('h-full w-full object-cover', className)}
      />
    </picture>
  );
}
