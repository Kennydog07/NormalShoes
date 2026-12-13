import { CERTIFICATES, type Film, type Studio } from '@/lib/types';

export function FilmFields({ film, studios }: { film?: Film; studios: Studio[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-6">
      <div className="sm:col-span-3"><label className="label" htmlFor="title">Title</label><input id="title" name="title" required defaultValue={film?.title} className="input" /></div>
      <div><label className="label" htmlFor="year">Year</label><input id="year" name="year" inputMode="numeric" defaultValue={film?.year ?? ''} className="input" /></div>
      <div><label className="label" htmlFor="certificate">Certificate</label>
        <select id="certificate" name="certificate" defaultValue={film?.certificate ?? ''} className="input"><option value="">—</option>{CERTIFICATES.map((c) => <option key={c}>{c}</option>)}</select></div>
      <div><label className="label" htmlFor="runtime_minutes">Minutes</label><input id="runtime_minutes" name="runtime_minutes" inputMode="numeric" defaultValue={film?.runtime_minutes ?? ''} className="input" /></div>
      <div className="sm:col-span-3"><label className="label" htmlFor="studio_id">Studio / distributor</label>
        <select id="studio_id" name="studio_id" defaultValue={film?.studio_id ?? ''} className="input">
          <option value="">Not set</option>
          <optgroup label="On the PVSL list">{studios.filter((s) => s.pvsl_participating).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>
          <optgroup label="Not on the PVSL list">{studios.filter((s) => !s.pvsl_participating).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>
        </select>
        <p className="hint">Check the UK distributor on the DVD/Blu-ray case or Filmbank’s title search.</p></div>
      <div className="sm:col-span-3"><label className="label" htmlFor="notes">Notes</label><input id="notes" name="notes" defaultValue={film?.notes ?? ''} className="input" placeholder="e.g. subtitles available, good for sing-along" /></div>
    </div>
  );
}
