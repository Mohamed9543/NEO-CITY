import { X } from 'lucide-react';
import { Toast as T } from 'radix-ui';
import { Link } from 'react-router-dom';
import { dismissToast, useToasts } from '@/stores/toasts.js';
import { Badge } from './badge.jsx';
import { IconButton } from './button.jsx';

export function Toaster() {
  const items = useToasts((s) => s.items);
  return (
    <T.Provider swipeDirection="right" duration={6000}>
      {items.map((t) => (
        <T.Root key={t.id} onOpenChange={(open) => !open && dismissToast(t.id)} type={t.tone === 'danger' ? 'foreground' : 'background'} className="flex animate-sheet items-start gap-3 rounded-lg border border-line-strong bg-surface py-2.5 pr-2 pl-4 shadow-pop">
          <div className="min-w-0 flex-1 py-1">
            <T.Title><Badge tone={t.tone} className="items-start text-base whitespace-normal text-text [&_svg]:mt-1">{t.title}</Badge></T.Title>
            {t.body && <T.Description className="mt-0.5 pl-5 text-sm text-muted">{t.body}</T.Description>}
            {t.link && <Link to={t.link} onClick={() => dismissToast(t.id)} className="mt-1 inline-block pl-5 text-sm font-medium text-primary hover:underline">Open alert</Link>}
          </div>
          <T.Close asChild><IconButton label="Dismiss" icon={X} size="icon-sm" /></T.Close>
        </T.Root>
      ))}
      <T.Viewport className="fixed right-4 bottom-4 z-70 grid w-[min(23rem,calc(100vw-2rem))] gap-2 outline-none" />
    </T.Provider>
  );
}
