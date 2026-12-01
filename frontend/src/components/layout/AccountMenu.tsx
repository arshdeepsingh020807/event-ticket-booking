import { Activity, LayoutDashboard, LogOut, Ticket, User as UserIcon } from 'lucide-react';
import { DropdownMenu as DM } from 'radix-ui';
import { useNavigate } from 'react-router';
import { useToast } from '../ui/overlays';
import { useAuthMutations, useMe } from '../../hooks/queries';

export function AccountMenu() {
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
