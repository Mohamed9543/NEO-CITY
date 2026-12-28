import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button.jsx';

export default function NotFound() {
  return (
    <main className="grid min-h-[70dvh] place-content-center justify-items-center gap-2 px-6 text-center">
      <h1 className="text-xl font-semibold">There is nothing at this address</h1>
      <p className="text-muted">The page may have moved, or the link may be incomplete.</p>
      <Button asChild variant="primary" className="mt-3"><Link to="/app">Go to the overview</Link></Button>
    </main>
  );
}
