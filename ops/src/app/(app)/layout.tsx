import { BottomNav, MobileTopBar, Sidebar } from '@/components/nav';
import { OutboxSync } from '@/components/outbox-sync';
import { getSettings } from '@/lib/data';
import { requireUser } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase } = await requireUser();
  const settings = await getSettings(supabase);
  // The version changes with each upload, so a new logo shows straight away despite caching.
  // Without an uploaded logo, the built-in Normal Shoes logo is used.
  const logoUrl = settings.logo_path ? `/logo?v=${encodeURIComponent(settings.logo_path.split('/').pop() ?? '')}` : '/logo.png';
  return (
    <div className="flex min-h-screen">
      <Sidebar businessName={settings.business_name} logoUrl={logoUrl} />
      <div className="min-w-0 flex-1">
        <MobileTopBar businessName={settings.business_name} logoUrl={logoUrl} />
        <main className="mx-auto max-w-6xl px-4 pt-5 pb-28 md:px-8 md:py-8"><OutboxSync />{children}</main>
      </div>
      <BottomNav />
    </div>
  );
}
