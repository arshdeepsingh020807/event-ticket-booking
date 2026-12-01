import { Check, ChevronDown, X } from 'lucide-react';
import { Dialog as D, Select as S, Tabs as T, Toast as Tst } from 'radix-ui';
import { createContext, useCallback, useContext, useId, useMemo, useState, type ReactNode } from 'react';
import { cn } from './primitives';

// ---------- Dialog ----------
interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  /** Blocking dialogs cannot be dismissed with Escape or an outside click. */
  blocking?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  blocking = false,
  size = 'sm',
}: DialogProps) {
  const prevent = (e: Event) => {
    if (blocking) e.preventDefault();
  };
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-ink/45 data-[state=open]:animate-[rise_160ms_ease-out]" />
        <D.Content
          onEscapeKeyDown={prevent}
          onPointerDownOutside={prevent}
          className={cn(
            'fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-line bg-surface p-6 shadow-card focus:outline-none',
            { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl' }[size],
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <D.Title className="font-display text-2xl leading-tight font-bold">{title}</D.Title>
            {!blocking && (
              <D.Close
                className="-mt-1 -mr-2 rounded-md p-2 text-ink-2 hover:bg-surface-2 hover:text-ink"
                aria-label="Close"
              >
                <X className="size-5" aria-hidden />
              </D.Close>
            )}
          </div>
          {description ? (
            <D.Description className="mt-2 text-[15px] text-ink-2">{description}</D.Description>
          ) : (
            <D.Description className="sr-only">{title}</D.Description>
          )}
          {children && <div className="mt-5">{children}</div>}
          {footer && (
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{footer}</div>
          )}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

// ---------- Select ----------
interface SelectProps<V extends string> {
  label: string;
  value: V;
  onChange: (value: V) => void;
  options: readonly { value: V; label: string }[];
  hideLabel?: boolean;
  className?: string;
}

export function Select<V extends string>({
  label,
  value,
  onChange,
  options,
  hideLabel = false,
  className,
}: SelectProps<V>) {
  const labelId = useId();
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <span className={cn('text-sm font-semibold', hideLabel && 'sr-only')} id={labelId}>
        {label}
      </span>
      <S.Root value={value} onValueChange={(v) => onChange(v as V)}>
        <S.Trigger
          aria-labelledby={labelId}
          className="inline-flex h-11 w-full items-center justify-between gap-2 rounded-md border border-line-strong bg-surface px-3 text-[15px] text-ink hover:border-ink-2 focus-visible:ring-2 focus-visible:ring-focus/40 data-[state=open]:border-ink"
        >
          <S.Value />
          <S.Icon>
            <ChevronDown className="size-4 text-ink-2" aria-hidden />
          </S.Icon>
        </S.Trigger>
        <S.Portal>
          <S.Content
            position="popper"
            sideOffset={6}
            className="z-50 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-md border border-line bg-surface p-1 shadow-card"
          >
            <S.Viewport>
              {options.map((o) => (
                <S.Item
                  key={o.value}
                  value={o.value}
                  className="relative flex cursor-pointer items-center rounded-sm py-2 pr-3 pl-8 text-[15px] text-ink outline-none select-none data-[highlighted]:bg-surface-2 data-[state=checked]:font-semibold"
                >
                  <S.ItemIndicator className="absolute left-2">
                    <Check className="size-4 text-accent" aria-hidden />
                  </S.ItemIndicator>
                  <S.ItemText>{o.label}</S.ItemText>
                </S.Item>
              ))}
            </S.Viewport>
          </S.Content>
        </S.Portal>
      </S.Root>
    </div>
  );
}

// ---------- Tabs ----------
export function Tabs<V extends string>({
  value,
  onChange,
  tabs,
  label,
  children,
}: {
  value: V;
  onChange: (v: V) => void;
  tabs: readonly { value: V; label: string; count?: number }[];
  label: string;
  children: ReactNode;
}) {
  return (
    <T.Root value={value} onValueChange={(v) => onChange(v as V)}>
      <T.List aria-label={label} className="no-scrollbar flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map((t) => (
          <T.Trigger
            key={t.value}
            value={t.value}
            className="relative -mb-px flex h-11 items-center gap-2 border-b-2 border-transparent px-3 text-[15px] font-semibold whitespace-nowrap text-ink-2 transition-colors hover:text-ink data-[state=active]:border-accent data-[state=active]:text-ink"
          >
            {t.label}
            {t.count !== undefined && (
              <span className="rounded-sm bg-surface-2 px-1.5 font-mono text-xs tabular">{t.count}</span>
            )}
          </T.Trigger>
        ))}
      </T.List>
      <T.Content value={value} className="pt-6 focus-visible:outline-none" tabIndex={-1}>
        {children}
      </T.Content>
    </T.Root>
  );
}

// ---------- Toasts ----------
type ToastTone = 'info' | 'success' | 'error';
interface ToastItem {
  id: number;
  title: string;
  body?: string;
  tone: ToastTone;
}
const ToastContext = createContext<(t: Omit<ToastItem, 'id'>) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback(
    (t: Omit<ToastItem, 'id'>) =>
      setItems((list) => [...list.slice(-2), { ...t, id: Date.now() + Math.random() }]),
    [],
  );
  const value = useMemo(() => push, [push]);
  return (
    <ToastContext.Provider value={value}>
      <Tst.Provider swipeDirection="right" duration={5000}>
        {children}
        {items.map((t) => (
          <Tst.Root
            key={t.id}
            onOpenChange={(open) => !open && setItems((list) => list.filter((x) => x.id !== t.id))}
            className={cn(
              'grid grid-cols-[1fr_auto] items-start gap-x-3 rounded-md border bg-surface p-4 shadow-card data-[state=open]:animate-rise',
              t.tone === 'error'
                ? 'border-danger/50'
                : t.tone === 'success'
                  ? 'border-success/50'
                  : 'border-line',
            )}
          >
            <Tst.Title
              className={cn(
                'text-[15px] font-semibold',
                t.tone === 'error' && 'text-danger',
                t.tone === 'success' && 'text-success',
              )}
            >
              {t.title}
            </Tst.Title>
            <Tst.Close
              aria-label="Dismiss"
              className="row-span-2 rounded-sm p-1 text-ink-2 hover:bg-surface-2"
            >
              <X className="size-4" aria-hidden />
            </Tst.Close>
            {t.body && <Tst.Description className="mt-1 text-sm text-ink-2">{t.body}</Tst.Description>}
          </Tst.Root>
        ))}
        <Tst.Viewport className="fixed right-0 bottom-0 z-[60] flex w-full max-w-sm flex-col gap-2 p-4 outline-none" />
      </Tst.Provider>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
