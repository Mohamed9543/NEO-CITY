import { Link } from 'react-router-dom';
import { Brand } from '@/components/brand.jsx';
import { Plan } from '@/components/city/plan.jsx';

export function AuthLayout({ title, description, children, footer }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(28rem,2fr)_3fr]">
      <main className="flex flex-col px-6 py-6 sm:px-12">
        <Link to="/" className="self-start"><Brand /></Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="mt-1.5 text-muted">{description}</p>}
          <div className="mt-6">{children}</div>
          {footer && <p className="mt-6 text-muted [&_a]:font-medium [&_a]:text-primary [&_a:hover]:underline">{footer}</p>}
        </div>
      </main>
      <aside className="relative hidden overflow-hidden border-l bg-panel lg:block" aria-hidden><Plan className="absolute inset-0 size-full" /></aside>
    </div>
  );
}
