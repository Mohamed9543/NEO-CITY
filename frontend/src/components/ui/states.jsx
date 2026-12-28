import { CloudOff, RotateCw } from 'lucide-react';
import { cn } from '@/lib/cn.js';
import { Button } from './button.jsx';

export const Skeleton = ({ className }) => <div aria-hidden className={cn('animate-skeleton rounded-sm bg-raised', className)} />;
export const SkeletonRows = ({ rows = 6 }) => <div className="grid gap-2 p-4" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-7" />)}</div>;

export function Empty({ icon: Icon, title, children, action, className }) {
  return (
    <div className={cn('grid justify-items-center gap-1 px-6 py-10 text-center', className)}>
      {Icon && <Icon className="mb-2 size-6 text-muted" aria-hidden />}
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-prose text-sm text-muted">{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
export function ErrorState({ error, onRetry, className }) {
  return (
    <div role="alert" className={cn('grid justify-items-center gap-1 px-6 py-10 text-center', className)}>
      <CloudOff className="mb-2 size-6 text-danger" aria-hidden />
      <p className="font-medium">This could not be loaded</p>
      <p className="max-w-prose text-sm text-muted">{error?.message ?? 'Try again in a moment.'}</p>
      {onRetry && <Button size="sm" className="mt-3" onClick={onRetry}><RotateCw aria-hidden />Try again</Button>}
    </div>
  );
}

// Loading, error and empty handling for one query, in one place.
export function Loaded({ query, skeleton, empty, isEmpty = (d) => Array.isArray(d) && d.length === 0, children }) {
  if (query.isPending) return skeleton ?? <SkeletonRows />;
  if (query.isError && query.data === undefined) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  if (empty && isEmpty(query.data)) return empty;
  return children(query.data);
}
