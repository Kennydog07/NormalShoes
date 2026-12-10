import { addContact, deleteContact } from '@/app/(app)/homes/actions';
import { ActionButton, DraftForm } from './draft-form';
import { Badge, Card, Empty } from './ui';
import { CONTACT_ROLES, roleLabel, type Contact } from '@/lib/types';

export function ContactsCard({ homeId, contacts }: { homeId: string; contacts: Contact[] }) {
  return (
    <Card title="Contacts">
      {contacts.length === 0 ? <Empty>No contacts yet.</Empty> : (
        <ul className="divide-y divide-stone-100">
          {contacts.map((c) => (
            <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
              <div>
                <p className="font-medium">{c.name} <span className="text-sm font-normal text-stone-500">· {roleLabel(c.role)}</span> {c.is_billing && <Badge tone="blue">Billing</Badge>}</p>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {c.phone && <a className="link" href={`tel:${c.phone.replace(/\s/g, '')}`}>{c.phone}</a>}
                  {c.email && <a className="link" href={`mailto:${c.email}`}>{c.email}</a>}
                </div>
              </div>
              <ActionButton action={deleteContact.bind(null, c.id)} variant="danger" confirm={`Remove ${c.name}?`}>Remove</ActionButton>
            </li>
          ))}
        </ul>
      )}
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold text-brand-700">+ Add contact</summary>
        <DraftForm action={addContact.bind(null, homeId)} draftKey={`contact:${homeId}`} resetOnSuccess submitLabel="Add contact" className="mt-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input name="name" placeholder="Name" required className="input" aria-label="Name" />
            <select name="role" className="input" aria-label="Role" defaultValue="manager">
              {CONTACT_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
            <input name="phone" type="tel" placeholder="Phone" className="input" aria-label="Phone" />
            <input name="email" type="email" placeholder="Email" className="input" aria-label="Email" />
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="is_billing" className="h-5 w-5" /> Billing contact (invoices go here)</label>
          </div>
        </DraftForm>
      </details>
    </Card>
  );
}
