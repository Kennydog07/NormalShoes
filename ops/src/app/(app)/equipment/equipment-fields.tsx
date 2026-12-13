import { Field } from '@/components/ui';
import { EQUIPMENT_CATEGORIES } from '@/lib/domain/kit-compliance';
import { penceToInput } from '@/lib/domain/money';
import type { Equipment, Kit } from '@/lib/types';

export function EquipmentFields({ e, kits, patMonths }: { e?: Equipment; kits: Kit[]; patMonths: number }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Name" name="name" className="sm:col-span-2"><input id="name" name="name" defaultValue={e?.name ?? ''} placeholder="e.g. Epson projector" className="input" required /></Field>
      <Field label="Category" name="category">
        <select id="category" name="category" defaultValue={e?.category ?? 'projector'} className="input">
          {EQUIPMENT_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </Field>
      <Field label="Kit" name="kit_id">
        <select id="kit_id" name="kit_id" defaultValue={e?.kit_id ?? kits.find((k) => k.active)?.id ?? ''} className="input">
          <option value="">Not in a kit</option>
          {kits.filter((k) => k.active || k.id === e?.kit_id).map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
        </select>
      </Field>
      <Field label="Make" name="make"><input id="make" name="make" defaultValue={e?.make ?? ''} className="input" /></Field>
      <Field label="Model" name="model"><input id="model" name="model" defaultValue={e?.model ?? ''} className="input" /></Field>
      <Field label="Serial number" name="serial_number"><input id="serial_number" name="serial_number" defaultValue={e?.serial_number ?? ''} className="input" /></Field>
      <Field label="Bought on" name="purchased_on"><input id="purchased_on" name="purchased_on" type="date" defaultValue={e?.purchased_on ?? ''} className="input" /></Field>
      <Field label="Cost (£)" name="cost"><input id="cost" name="cost" inputMode="decimal" defaultValue={penceToInput(e?.cost_pence)} className="input" /></Field>
      <Field label="Supplier" name="supplier"><input id="supplier" name="supplier" defaultValue={e?.supplier ?? ''} className="input" /></Field>
      <Field label="Warranty until" name="warranty_until"><input id="warranty_until" name="warranty_until" type="date" defaultValue={e?.warranty_until ?? ''} className="input" /></Field>
      <div className="sm:col-span-2 grid gap-3 sm:grid-cols-2">
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" name="needs_pat" defaultChecked={e ? e.needs_pat : true} className="h-5 w-5" />
          Needs PAT testing (anything with a plug)
        </label>
        <Field label="PAT every (months)" name="pat_interval_months" hint={`Blank: every ${patMonths} months (Settings).`}>
          <input id="pat_interval_months" name="pat_interval_months" type="number" min={1} max={60} defaultValue={e?.pat_interval_months ?? ''} className="input" />
        </Field>
      </div>
      <Field label="Notes" name="notes" className="sm:col-span-2"><textarea id="notes" name="notes" rows={2} defaultValue={e?.notes ?? ''} className="input" /></Field>
    </div>
  );
}

export function PatTestFields({ today }: { today: string }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tested on" name="tested_on"><input id="tested_on" name="tested_on" type="date" max={today} defaultValue={today} className="input" required /></Field>
        <Field label="Result" name="result">
          <select id="result" name="result" defaultValue="pass" className="input"><option value="pass">Pass</option><option value="fail">Fail</option></select>
        </Field>
      </div>
      <Field label="Tested by" name="tester"><input id="tester" name="tester" placeholder="Person or company" className="input" /></Field>
      <Field label="Notes" name="notes" hint="Required for a fail: say what failed."><input id="notes" name="notes" className="input" /></Field>
      <Field label="Certificate" name="certificate" hint="Photo or PDF. If the save fails, choose it again.">
        <input id="certificate" name="certificate" type="file" accept="image/*,application/pdf" className="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-brand-50 file:px-4 file:font-semibold file:text-brand-700" />
      </Field>
    </div>
  );
}
