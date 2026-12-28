import { TrendingDown, TrendingUp } from 'lucide-react';
import { Badge } from '@/components/ui/badge.jsx';
import { DataTable } from '@/components/ui/table.jsx';
import { num, signed } from '@/lib/format.js';

export const digitsFor = (v) => (Math.abs(v) >= 100 || Number.isInteger(v) ? 0 : Math.abs(v) >= 10 ? 1 : 2);
export const figure = (v) => num(v, digitsFor(v ?? 0));

// How a scenario differs from its baseline, in relative terms where that is meaningful.
export function changeOf({ baseline, scenario, better }) {
  if (baseline === null || baseline === undefined) return null;
  const difference = scenario - baseline;
  const text = Math.abs(baseline) > 1e-9 ? `${signed((difference / Math.abs(baseline)) * 100)}%` : signed(difference, digitsFor(difference));
  const unchanged = Math.abs(difference) <= Math.abs(baseline) * 0.0005;
  return { text: unchanged ? 'No change' : text, up: difference > 0, unchanged, tone: unchanged || !better ? 'neutral' : (difference > 0) === (better === 'higher') ? 'success' : 'danger' };
}
// The first indicator the scenario actually moved.
export const mainResult = (summary) => summary?.find((r) => { const c = changeOf(r); return c && !c.unchanged; }) ?? summary?.[0];

export function Change({ row }) {
  const change = changeOf(row);
  if (!change) return <span className="text-muted">No baseline</span>;
  return <Badge tone={change.tone} icon={change.unchanged ? undefined : change.up ? TrendingUp : TrendingDown}>{change.text}{change.tone === 'danger' && <span className="sr-only">, worse</span>}{change.tone === 'success' && <span className="sr-only">, better</span>}</Badge>;
}

export const Outcome = ({ rows }) => (
  <DataTable caption="Scenario compared with the baseline" rowKey={(r) => r.key} rows={rows} columns={[
    { key: 'label', label: 'Indicator', render: (r) => <span className="font-medium">{r.label}</span> }, { key: 'unit', label: 'Unit', className: 'text-muted' },
    { key: 'baseline', label: 'Baseline', align: 'right', render: (r) => (r.baseline === null || r.baseline === undefined ? 'n/a' : figure(r.baseline)) }, { key: 'scenario', label: 'Scenario', align: 'right', render: (r) => figure(r.scenario) }, { key: 'change', label: 'Change', align: 'right', render: (r) => <Change row={r} /> },
  ]} />
);
