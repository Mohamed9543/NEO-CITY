import { useMemo, useState } from 'react';
import { DISTRICT_OPTIONS } from '@/lib/domain.js';
import { Segmented } from './ui/controls.jsx';
import { Select } from './ui/field.jsx';

const DAYS = [{ value: '1', label: '24 hours' }, { value: '7', label: '7 days' }, { value: '30', label: '30 days' }];

// One period and district for every chart on a page.
export function usePeriod(initial = '7', district0 = '') {
  const [days, setDays] = useState(initial);
  const [district, setDistrict] = useState(district0);
  const params = useMemo(() => { const to = new Date(); return { from: new Date(to - days * 864e5).toISOString(), to: to.toISOString(), district: district || undefined }; }, [days, district]);
  return { params, days, district, setDistrict, controls: <PeriodControls {...{ days, setDays, district, setDistrict }} /> };
}
function PeriodControls({ days, setDays, district, setDistrict }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented label="Period" value={days} onChange={setDays} options={DAYS} />
      <Select aria-label="District" className="w-48" placeholder="All districts" options={DISTRICT_OPTIONS} value={district} onChange={setDistrict} />
    </div>
  );
}
