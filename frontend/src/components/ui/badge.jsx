import { CircleAlert, CircleCheck, Info, OctagonAlert, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/cn.js';
import { STATUS_TONE } from '@/lib/domain.js';
import { label } from '@/lib/format.js';

const tones = {
  neutral: 'text-muted', info: 'text-primary', success: 'text-success', warning: 'text-warning', danger: 'text-[#ff8a99]', critical: 'text-[#ff8a99]', ai: 'text-[#b39bff]',
};
const icons = { info: Info, success: CircleCheck, warning: TriangleAlert, danger: CircleAlert, critical: OctagonAlert };

// State is always an icon or dot plus words, never colour alone.
export function Badge({ tone = 'neutral', icon, className, children }) {
  const Icon = icon ?? icons[tone];
  return (
    <span className={cn('inline-flex items-center gap-1.5 align-middle text-sm font-medium whitespace-nowrap [&_svg]:size-3.5', tones[tone], tone === 'critical' && 'rounded-sm bg-danger px-1.5 text-bg', className)}>
      {Icon ? <Icon aria-hidden /> : <span className="size-1.5 rounded-full bg-current" aria-hidden />}{children}
    </span>
  );
}
export const StatusBadge = ({ status }) => <Badge tone={STATUS_TONE[status] ?? 'neutral'}>{label(status)}</Badge>;
