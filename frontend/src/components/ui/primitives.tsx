import { AlertTriangle, Loader2, type LucideIcon } from 'lucide-react';
import {
  forwardRef,
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { Link, type LinkProps } from 'react-router';

export const cn = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(' ');

const variants = {
  primary: 'bg-accent text-accent-ink hover:bg-accent-hover active:translate-y-px shadow-sm',
  secondary: 'bg-ink text-bg hover:bg-ink-2 active:translate-y-px',
  outline:
    'border border-line-strong bg-surface text-ink hover:border-ink hover:bg-surface-2 active:translate-y-px',
  ghost: 'text-ink hover:bg-surface-2 active:bg-surface-3',
  danger: 'border border-danger/40 bg-danger-soft text-danger hover:border-danger active:translate-y-px',
} as const;
const sizes = {
  sm: 'h-9 px-3 text-sm gap-1.5',
  md: 'h-11 px-4 text-[15px] gap-2',
  lg: 'h-13 px-6 text-base gap-2.5',
} as const;

export type ButtonVariant = keyof typeof variants;
interface ButtonStyle {
  variant?: ButtonVariant | undefined;
  size?: keyof typeof sizes | undefined;
  block?: boolean | undefined;
}

export const buttonClass = ({ variant = 'primary', size = 'md', block = false }: ButtonStyle = {}) =>
  cn(
    'inline-flex items-center justify-center rounded-md font-semibold whitespace-nowrap transition-[background-color,border-color,color,transform] duration-150 select-none',
    'disabled:pointer-events-none disabled:opacity-45',
    variants[variant],
    sizes[size],
    block && 'w-full',
  );

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonStyle {
  loading?: boolean;
  icon?: LucideIcon;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant,
    size,
    block,
    loading = false,
    icon: Icon,
    className,
    children,
    disabled,
    type = 'button',
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(buttonClass({ variant, size, block }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        Icon && <Icon className="size-4" aria-hidden />
      )}
      {children}
    </button>
  );
});

export function ButtonLink({ variant, size, block, className, ...rest }: LinkProps & ButtonStyle) {
  return <Link className={cn(buttonClass({ variant, size, block }), className)} {...rest} />;
}

export const IconButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }
>(function IconButton({ icon: Icon, label, className, type = 'button', ...rest }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-10 items-center justify-center rounded-md border border-line bg-surface text-ink transition-colors hover:border-ink hover:bg-surface-2 disabled:opacity-40',
        className,
      )}
      {...rest}
    >
      <Icon className="size-[18px]" aria-hidden />
    </button>
  );
});

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  trailing?: ReactNode;
}

export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field(
  { label, hint, error, trailing, className, id, ...rest },
  ref,
) {
  const auto = useId();
  const inputId = id ?? auto;
  const describedBy =
    [hint && `${inputId}-hint`, error && `${inputId}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={inputId} className="text-sm font-semibold text-ink">
        {label}
      </label>
      <div className="relative">
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            'h-11 w-full rounded-md border bg-surface px-3 text-[15px] text-ink transition-colors placeholder:text-muted',
            'hover:border-ink-2 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-focus/40',
            error ? 'border-danger' : 'border-line-strong',
            trailing ? 'pr-11' : undefined,
          )}
          {...rest}
        />
        {trailing && <div className="absolute inset-y-0 right-1 flex items-center">{trailing}</div>}
      </div>
      {hint && !error && (
        <p id={`${inputId}-hint`} className="text-[13px] text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${inputId}-error`} className="text-[13px] font-medium text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
});

const tones = {
  neutral: 'bg-surface-2 text-ink-2 border-line',
  accent: 'bg-accent-soft text-accent-soft-ink border-transparent',
  marigold: 'bg-marigold-soft text-marigold-soft-ink border-transparent',
  success: 'bg-success-soft text-success border-transparent',
  danger: 'bg-danger-soft text-danger border-transparent',
  solid: 'bg-ink text-bg border-transparent',
} as const;

export function Badge({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: keyof typeof tones;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} aria-hidden />;
}

export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-lg border border-dashed border-line-strong bg-surface px-6 py-14 text-center">
      <span className="mb-4 flex size-12 items-center justify-center rounded-full bg-surface-2 text-ink-2">
        <Icon className="size-6" aria-hidden />
      </span>
      <h3 className="text-xl font-bold">{title}</h3>
      {children && <div className="mt-2 max-w-md text-[15px] text-ink-2">{children}</div>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center rounded-lg border border-danger/30 bg-danger-soft px-6 py-12 text-center"
    >
      <AlertTriangle className="mb-3 size-7 text-danger" aria-hidden />
      <h3 className="text-xl font-bold">{title}</h3>
      {message && <p className="mt-2 max-w-md text-[15px] text-ink-2">{message}</p>}
      {onRetry && (
        <Button variant="outline" className="mt-6" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8', className)}>{children}</div>
  );
}

export function SectionHeading({
  title,
  eyebrow,
  action,
}: {
  title: string;
  eyebrow?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-5 flex items-end justify-between gap-4">
      <div>
        {eyebrow && (
          <p className="mb-1 font-mono text-xs font-semibold tracking-[0.14em] text-accent uppercase">
            {eyebrow}
          </p>
        )}
        <h2 className="text-[28px] leading-tight font-bold sm:text-[32px]">{title}</h2>
      </div>
      {action}
    </div>
  );
}
