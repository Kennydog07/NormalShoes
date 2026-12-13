import { Card, PageHeader } from '@/components/ui';
import { saveVenue } from '../../actions';
import { VenueForm } from '../venue-form';

export const metadata = { title: 'New venue' };

export default function NewVenuePage() {
  return (
    <>
      <PageHeader title="New venue" back={{ href: '/popups/venues', label: 'Venues' }} />
      <Card><VenueForm action={saveVenue.bind(null, null)} /></Card>
    </>
  );
}
