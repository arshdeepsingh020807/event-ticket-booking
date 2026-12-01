import { eventStatuses, type EventStatus } from '@houseful/shared';
import { useState } from 'react';
import { Dialog, Select, useToast } from '../ui/overlays';
import { Button, Field, Skeleton } from '../ui/primitives';
import { useAdminEvent, useUpdateEvent } from '../../hooks/admin';
import { statusLabel } from './eventStatus';
import type { EventRow } from './InventoryBar';

export function ManageEventDialog({ row, onClose }: { row: EventRow; onClose: () => void }) {
  const detail = useAdminEvent(row.slug);
  const update = useUpdateEvent();
  const toast = useToast();
  const [status, setStatus] = useState<EventStatus>(row.status);
  const [featured, setFeatured] = useState<boolean | null>(null);
  const [flash, setFlash] = useState<boolean | null>(null);
  const [flashEnds, setFlashEnds] = useState('');
  const [prices, setPrices] = useState<Record<number, string>>({});
  const e = detail.data;
  const isFeatured = featured ?? e?.isFeatured ?? false;
  const isFlash = flash ?? e?.isFlashSale ?? false;

  const save = () => {
    if (!e) return;
    const tierPrices = Object.entries(prices).map(([tierId, rupees]) => ({
      tierId: Number(tierId),
      price: Math.round(Number(rupees) * 100),
    }));
    if (tierPrices.some((t) => !Number.isFinite(t.price) || t.price < 100)) {
      toast({ tone: 'error', title: 'Prices must be at least ₹1' });
      return;
    }
    if (flash === true && !flashEnds) {
      toast({ tone: 'error', title: 'Choose when the flash sale ends' });
      return;
    }
    update.mutate(
      {
        id: row.id,
        body: {
          ...(status !== row.status ? { status } : {}),
          ...(featured !== null ? { isFeatured: featured } : {}),
          ...(flash !== null
            ? { isFlashSale: flash, flashSaleEndsAt: flash ? new Date(flashEnds).toISOString() : null }
            : {}),
          ...(tierPrices.length ? { tierPrices } : {}),
        },
      },
      {
        onSuccess: () => {
          toast({ tone: 'success', title: 'Event updated' });
          onClose();
        },
        onError: (err) => toast({ tone: 'error', title: 'Update failed', body: err.message }),
      },
    );
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="md"
      title={`Manage “${row.title}”`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button onClick={save} loading={update.isPending} disabled={!e}>
            Save changes
          </Button>
        </>
      }
    >
      {!e ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <div className="grid gap-5">
          <Select<EventStatus>
            label="Status"
            value={status}
            onChange={setStatus}
            options={eventStatuses.map((s) => ({ value: s, label: statusLabel[s] }))}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex items-center justify-between rounded-md border border-line px-3 py-2.5 text-[15px] font-semibold">
              Featured on home page
              <input
                type="checkbox"
                className="size-5 accent-[var(--accent)]"
                checked={isFeatured}
                onChange={(ev) => setFeatured(ev.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between rounded-md border border-line px-3 py-2.5 text-[15px] font-semibold">
              Flash sale
              <input
                type="checkbox"
                className="size-5 accent-[var(--accent)]"
                checked={isFlash}
                onChange={(ev) => setFlash(ev.target.checked)}
              />
            </label>
          </div>
          {flash === true && (
            <Field
              label="Flash sale ends (your local time)"
              type="datetime-local"
              value={flashEnds}
              onChange={(ev) => setFlashEnds(ev.target.value)}
            />
          )}
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Ticket prices (₹)</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {e.tiers.map((t) => (
                <Field
                  key={t.id}
                  label={t.name}
                  type="number"
                  min={1}
                  step="1"
                  inputMode="numeric"
                  value={prices[t.id] ?? String(t.price / 100)}
                  onChange={(ev) => setPrices((p) => ({ ...p, [t.id]: ev.target.value }))}
                />
              ))}
            </div>
          </fieldset>
        </div>
      )}
    </Dialog>
  );
}
