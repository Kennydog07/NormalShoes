import { Field } from '@/components/ui';
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from '@/lib/domain/invoicing';
import { penceToInput } from '@/lib/domain/money';
import type { Expense } from '@/lib/types';

export function ExpenseFields({ e, today, screenings = [] }: { e?: Expense; today: string; screenings?: { id: string; label: string }[] }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" name="spent_on"><input id="spent_on" name="spent_on" type="date" max={today} defaultValue={e?.spent_on ?? today} className="input" required /></Field>
        <Field label="Amount (£)" name="amount" hint="Mileage: leave blank to price it at the HMRC rate.">
          <input id="amount" name="amount" inputMode="decimal" defaultValue={e ? penceToInput(e.amount_pence) : ''} placeholder="0.00" className="input" />
        </Field>
      </div>
      <Field label="What for" name="description"><input id="description" name="description" defaultValue={e?.description ?? ''} placeholder="e.g. HDMI cable, Blu-ray of The Sound of Music" className="input" required /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Category" name="category">
          <select id="category" name="category" defaultValue={e?.category ?? 'equipment'} className="input">
            {EXPENSE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="Paid by" name="method">
          <select id="method" name="method" defaultValue={e?.method ?? 'card'} className="input">
            {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Supplier" name="supplier"><input id="supplier" name="supplier" defaultValue={e?.supplier ?? ''} className="input" /></Field>
        <Field label="Miles (mileage only)" name="miles"><input id="miles" name="miles" inputMode="decimal" defaultValue={e?.miles != null ? String(e.miles) : ''} className="input" /></Field>
      </div>
      {screenings.length > 0 && !e?.booking_id && !e?.licence_id && (
        <Field label="Pop-up screening" name="event_id" hint="Link a pop-up cost (venue hire, film licence, posters) to its screening, so it shows in that screening’s profit.">
          <select id="event_id" name="event_id" defaultValue={e?.event_id ?? ''} className="input">
            <option value="">Not for one screening</option>
            {screenings.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Field>
      )}
      <Field label={e?.receipt_path ? 'Replace receipt' : 'Receipt'} name="receipt" hint="Take a photo or choose a PDF. If the save fails, choose it again.">
        <input id="receipt" name="receipt" type="file" accept="image/*,application/pdf" className="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-brand-50 file:px-4 file:font-semibold file:text-brand-700" />
      </Field>
      <Field label="Notes" name="notes"><textarea id="notes" name="notes" rows={2} defaultValue={e?.notes ?? ''} className="input" /></Field>
    </div>
  );
}
