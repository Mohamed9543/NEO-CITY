import { X } from 'lucide-react';
import { Dialog as D } from 'radix-ui';
import { useState } from 'react';
import { cn } from '@/lib/cn.js';
import { Button, IconButton } from './button.jsx';

const layouts = {
  dialog: 'top-1/2 left-1/2 max-h-[min(44rem,calc(100dvh-2rem))] w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 animate-fade rounded-lg border',
  drawer: 'top-0 right-0 h-dvh w-[min(30rem,100vw)] animate-sheet border-l',
  nav: 'top-0 left-0 h-dvh w-72 animate-fade border-r',
};

export function Overlay({ kind = 'dialog', open, onOpenChange, title, description, hideTitle, actions, className, children }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 animate-fade bg-black/60" />
        <D.Content className={cn('fixed z-50 flex flex-col border-line-strong bg-panel shadow-pop focus:outline-none', layouts[kind], className)} // Start in the first field, or on the panel itself, instead of on the close button.
          onOpenAutoFocus={(e) => { e.preventDefault(); const field = !matchMedia('(pointer: coarse)').matches && e.currentTarget.querySelector('[data-autofocus], form input:not([disabled])'); (field || e.currentTarget).focus(); }}
          {...(!description && { 'aria-describedby': undefined })}>
          <header className={cn('flex items-start gap-3 border-b px-5 py-3.5', hideTitle && 'sr-only')}>
            <div className="min-w-0 flex-1">
              <D.Title className="text-lg font-semibold break-words">{title}</D.Title>
              {description && <D.Description className="mt-0.5 text-sm text-muted">{description}</D.Description>}
            </div>
            <D.Close asChild><IconButton label="Close" icon={X} size="icon-sm" className="-mr-1.5" /></D.Close>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {actions && <footer className="flex flex-wrap justify-end gap-2 border-t px-5 py-3">{actions}</footer>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
export const Dialog = (props) => <Overlay kind="dialog" {...props} />;
export const Drawer = (props) => <Overlay kind="drawer" {...props} />;

// A button that asks once before doing something hard to undo.
export function Confirm({ title, body, action, onConfirm, trigger, danger = true }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { await onConfirm(); setOpen(false); } catch { /* the mutation already reported it */ } finally { setBusy(false); }
  };
  return (
    <>
      {trigger(() => setOpen(true))}
      <Dialog open={open} onOpenChange={setOpen} title={title} description={body} className="w-[min(26rem,calc(100vw-2rem))] [&>div]:hidden"
        actions={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button variant={danger ? 'danger' : 'primary'} busy={busy} onClick={run}>{action}</Button></>} />
    </>
  );
}
