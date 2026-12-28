import { districtName } from '@/lib/domain.js';
import { num } from '@/lib/format.js';

// Parameter values as people read them, using the definitions the API publishes.
export function describe(param, value, roads = []) {
  if (value === null || value === undefined || (Array.isArray(value) && !value.length)) return 'None';
  if (param.kind === 'district') return districtName(value);
  if (param.kind === 'select') return param.options.find(([v]) => v === value)?.[1] ?? value;
  if (param.kind === 'road' || param.kind === 'roads') return [].concat(value).map((code) => roads.find((r) => r.value === code)?.label ?? code).join('; ');
  return `${num(value, Number.isInteger(value) ? 0 : 1)}${param.unit === '%' ? '%' : param.unit ? ` ${param.unit}` : ''}`;
}
