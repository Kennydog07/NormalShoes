import { Badge } from './ui';
import type { BookingStatus, ClientStatus, ContractStatus } from '@/lib/types';
import type { LicenceStatus } from '@/lib/domain/licence';

export function BookingBadge({ status }: { status: BookingStatus }) {
  const map = { provisional: ['amber', 'Provisional'], confirmed: ['green', 'Confirmed'], completed: ['blue', 'Completed'], cancelled: ['grey', 'Cancelled'] } as const;
  return <Badge tone={map[status][0]}>{map[status][1]}</Badge>;
}
export function ClientBadge({ status }: { status: ClientStatus }) {
  const map = { active: ['green', 'Active'], paused: ['amber', 'Paused'], ended: ['grey', 'Ended'] } as const;
  return <Badge tone={map[status][0]}>{map[status][1]}</Badge>;
}
export function ContractBadge({ status }: { status: ContractStatus }) {
  const map = { draft: ['grey', 'Draft'], sent: ['amber', 'Sent'], signed: ['green', 'Signed'], expired: ['red', 'Expired'] } as const;
  return <Badge tone={map[status][0]}>{map[status][1]}</Badge>;
}
export function LicenceBadge({ status }: { status: LicenceStatus | 'none' }) {
  const map = { valid: ['green', 'Valid'], expiring: ['amber', 'Expiring'], expired: ['red', 'Expired'], not_started: ['blue', 'Not started'], none: ['red', 'No licence'] } as const;
  return <Badge tone={map[status][0]}>{map[status][1]}</Badge>;
}
export function ManagerBadge({ by }: { by: 'home' | 'normal_shoes' }) {
  return by === 'normal_shoes' ? <Badge tone="purple">Normal Shoes</Badge> : <Badge>Home</Badge>;
}

export function InvoiceBadge({ view, daysOverdue }: { view: import('@/lib/domain/invoicing').InvoiceView; daysOverdue?: number }) {
  if (view === 'draft') return <Badge tone="grey">Draft</Badge>;
  if (view === 'unpaid') return <Badge tone="blue">Unpaid</Badge>;
  if (view === 'overdue') return <Badge tone="red">Overdue{daysOverdue ? ` ${daysOverdue}d` : ''}</Badge>;
  if (view === 'paid') return <Badge tone="green">Paid</Badge>;
  return <Badge tone="grey">Void</Badge>;
}

