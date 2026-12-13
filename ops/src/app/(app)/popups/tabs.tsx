import { Tabs } from '@/components/ui';

export function PopupTabs({ active }: { active: 'events' | 'venues' }) {
  return <Tabs active={active} tabs={[{ key: 'events', label: 'Screenings', href: '/popups' }, { key: 'venues', label: 'Venues', href: '/popups/venues' }]} />;
}
