'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { APP_NAME } from '@/lib/app-name';

const items = [
  { href: '/', label: 'Today', icon: '◉', mobile: true },
  { href: '/calendar', label: 'Calendar', icon: '▦', mobile: true },
  { href: '/leads', label: 'Leads', icon: '➚', mobile: true },
  { href: '/clients', label: 'Clients', icon: '⌂', mobile: true },
  { href: '/popups', label: 'Pop-up cinema', icon: '★', mobile: false },
  { href: '/licences', label: 'Licences', icon: '✓', mobile: false },
  { href: '/films', label: 'Films', icon: '▶', mobile: false },
  { href: '/invoices', label: 'Invoices', icon: '£', mobile: false },
  { href: '/expenses', label: 'Expenses', icon: '⇣', mobile: false },
  { href: '/equipment', label: 'Equipment', icon: '⚡', mobile: false },
  { href: '/compliance', label: 'Compliance', icon: '☑', mobile: false },
  { href: '/reports', label: 'Reports', icon: '▤', mobile: false },
  { href: '/settings', label: 'Settings', icon: '⚙', mobile: false },
];

function isActive(path: string, href: string) {
  return href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`);
}

export function Sidebar({ businessName, logoUrl }: { businessName: string; logoUrl?: string | null }) {
  const path = usePathname();
  return (
    <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-stone-200 bg-white md:flex">
      <div className="px-5 py-5">
        {logoUrl && (
          <Link href="/" className="mb-3 block" aria-label={`${businessName}: Today`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoUrl} alt={businessName} className="max-h-20 w-auto max-w-full object-contain" />
          </Link>
        )}
        <p className="font-bold leading-tight">{APP_NAME}</p>
        <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">Management System</p>
        <p className="mt-1 text-xs text-stone-500">{businessName}</p>
      </div>
      <nav className="flex-1 space-y-0.5 px-3" aria-label="Main">
        {items.map((i) => (
          <Link key={i.href} href={i.href} aria-current={isActive(path, i.href) ? 'page' : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${isActive(path, i.href) ? 'bg-brand-50 text-brand-700' : 'text-stone-600 hover:bg-stone-50 hover:text-ink'}`}>
            <span aria-hidden className="w-4 text-center">{i.icon}</span>{i.label}
          </Link>
        ))}
      </nav>
      <div className="border-t border-stone-100 p-3">
        <Link href="/bookings/new" className="flex min-h-9 items-center justify-center rounded-lg bg-brand-600 text-sm font-semibold text-white hover:bg-brand-700">+ New booking</Link>
        <form action="/auth/signout" method="post" className="mt-2">
          <button className="w-full rounded-lg px-3 py-2 text-left text-sm text-stone-500 hover:bg-stone-50">Sign out</button>
        </form>
      </div>
    </aside>
  );
}

export function BottomNav() {
  const path = usePathname();
  const left = items.filter((i) => i.mobile).slice(0, 2);
  const right = items.filter((i) => i.mobile).slice(2);
  const tab = (i: (typeof items)[number]) => (
    <Link key={i.href} href={i.href} aria-current={isActive(path, i.href) ? 'page' : undefined}
      className={`flex min-h-14 flex-1 flex-col items-center justify-center text-[11px] font-medium ${isActive(path, i.href) ? 'text-brand-700' : 'text-stone-500'}`}>
      <span aria-hidden className="text-lg leading-none">{i.icon}</span>{i.label}
    </Link>
  );
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex items-stretch border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
      {left.map(tab)}
      <Link href="/bookings/new" aria-label="New booking"
        className="-mt-5 mx-1 flex h-14 w-14 shrink-0 items-center justify-center self-start rounded-full bg-brand-600 text-3xl text-white shadow-lg">+</Link>
      {right.map(tab)}
    </nav>
  );
}

export function MobileTopBar({ businessName, logoUrl }: { businessName: string; logoUrl?: string | null }) {
  const path = usePathname();
  const more = items.filter((i) => !i.mobile);
  return (
    <header className="sticky top-0 z-20 flex items-center justify-between border-b border-stone-200 bg-white/95 px-4 py-2 backdrop-blur md:hidden">
      <Link href="/" className="flex min-w-0 items-center gap-2" title={businessName}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logoUrl && <img src={logoUrl} alt="" className="h-8 w-auto max-w-20 object-contain" />}
        <span className="truncate font-bold">{APP_NAME}</span>
      </Link>
      {/* key={path} closes the menu after navigating */}
      <details key={path} className="relative">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-lg px-3 text-sm font-semibold text-stone-700 [&::-webkit-details-marker]:hidden">
          More <span aria-hidden>▾</span>
        </summary>
        <nav aria-label="More" className="absolute right-0 mt-1 w-52 overflow-hidden rounded-xl border border-stone-200 bg-white py-1 shadow-lg">
          {more.map((i) => (
            <Link key={i.href} href={i.href} aria-current={isActive(path, i.href) ? 'page' : undefined}
              className={`flex min-h-11 items-center gap-3 px-4 text-sm ${isActive(path, i.href) ? 'bg-brand-50 font-semibold text-brand-700' : 'text-stone-700'}`}>
              <span aria-hidden className="w-4 text-center">{i.icon}</span>{i.label}
            </Link>
          ))}
          <form action="/auth/signout" method="post" className="border-t border-stone-100">
            <button className="flex min-h-11 w-full items-center px-4 text-left text-sm text-stone-500">Sign out</button>
          </form>
        </nav>
      </details>
    </header>
  );
}
