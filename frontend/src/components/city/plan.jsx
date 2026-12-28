import { useQuery } from '@tanstack/react-query';
import { CityMap } from './city-map.jsx';

// The street plan of the bundled demo city, for pages outside the app.
export const useHeroCity = () => useQuery({ queryKey: ['hero-city'], staleTime: Infinity, retry: 1, queryFn: async () => { const r = await fetch('/hero-city.json'); if (!r.ok) throw new Error('The city plan is not available.'); return r.json(); } });

export function Plan({ className }) {
  const { data: city } = useHeroCity();
  return city && <CityMap city={city} className={className} decorative cover />;
}
