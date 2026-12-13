import { Badge } from '@/components/ui';
import type { EventStatus } from '@/lib/domain/popups';

export function EventBadge({ status }: { status: EventStatus }) {
  const map = { draft: ['amber', 'Draft'], confirmed: ['green', 'Confirmed'], on_sale: ['purple', 'On sale'], done: ['blue', 'Done'], cancelled: ['grey', 'Cancelled'] } as const;
  return <Badge tone={map[status][0]}>{map[status][1]}</Badge>;
}
