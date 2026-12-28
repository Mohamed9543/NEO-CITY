import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn.js';
import { num } from '@/lib/format.js';
import { IconButton } from './button.jsx';

// columns: [{ key, label, render?, align?, className? }]. The first column holds the row's button when rows open something.
export function DataTable({ caption, columns, rows, onOpen, selected, rowKey = (r) => r.id ?? r.code, dense }) {
  return (
    <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label={caption}>
      <table className="num w-full border-collapse text-left">
        <caption className="sr-only">{caption}</caption>
        <thead><tr className="border-b">{columns.map((c) => <th key={c.key} scope="col" className={cn('h-9 px-4 text-sm font-medium whitespace-nowrap text-muted', c.align === 'right' && 'text-right', c.className)}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((row) => {
            const key = rowKey(row);
            return (
              <tr key={key} aria-selected={selected === undefined ? undefined : selected === key} onClick={onOpen && (() => onOpen(row))} className={cn('border-b last:border-0', onOpen && 'cursor-pointer transition-colors hover:bg-surface aria-selected:bg-raised')}>
                {columns.map((c, i) => {
                  const content = c.render ? c.render(row) : row[c.key];
                  return (
                    <td key={c.key} className={cn('px-4', dense ? 'h-9' : 'h-11', c.align === 'right' && 'text-right', c.key === 'code' && 'whitespace-nowrap', c.className)}>
                      {onOpen && i === 0 ? <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(row); }} className="max-w-72 truncate text-left font-medium hover:text-primary">{content}</button> : content}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ meta, onPage }) {
  if (!meta || meta.total === 0) return null;
  const { page, pages, limit, total } = meta;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 border-t px-4 py-2 text-sm text-muted">
      <span className="num">{num((page - 1) * limit + 1)} to {num(Math.min(total, page * limit))} of {num(total)}</span>
      <span className="flex items-center gap-1">
        <IconButton label="Previous page" icon={ChevronLeft} size="icon-sm" disabled={page <= 1} onClick={() => onPage(page - 1)} />
        <span className="num px-1">Page {page} of {pages}</span>
        <IconButton label="Next page" icon={ChevronRight} size="icon-sm" disabled={page >= pages} onClick={() => onPage(page + 1)} />
      </span>
    </nav>
  );
}
