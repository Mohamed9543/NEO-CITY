import { cn } from '@/lib/cn.js';

export function Mark({ className }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-7', className)} aria-hidden>
      <path d="M8 25V11l6-3v17M14 25V15l5 2.5V25M19 25V7l5 3v15" fill="none" stroke="var(--color-primary)" strokeWidth="2" strokeLinejoin="round" />
      <path d="M4 25h24" stroke="var(--color-text)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
export const Brand = ({ className }) => <span className={cn('flex items-center gap-2.5 text-lg font-semibold tracking-tight', className)}><Mark />NEO CITY</span>;
