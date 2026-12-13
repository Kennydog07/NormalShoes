import { z } from 'zod';

/**
 * What the phone sends to /api/visits, from the form or from the send-later
 * queue. Plain JSON (no files), so it can sit in the queue for as long as it
 * takes to get signal. Keyed by booking: resending is always safe.
 */
const time = z.string().regex(/^\d{2}:\d{2}$/, 'Times must look like 14:05').nullable();
const text = (max: number) => z.string().trim().max(max).nullable().transform((s) => (s ? s : null));

export const visitFilmSchema = z.union([
  z.object({ film_id: z.uuid(), format: z.enum(['dvd', 'bluray', 'digital']) }),
  z.object({
    title: z.string().trim().min(1, 'A new film needs a title').max(200),
    year: z.number().int().min(1888).max(2100).nullable(),
    studio_id: z.uuid().nullable(),
    format: z.enum(['dvd', 'bluray', 'digital']),
  }),
]);

export const visitPayloadSchema = z.object({
  booking_id: z.uuid(),
  safety_check_ok: z.boolean(),
  safety_notes: text(2000),
  audience: z.number().int().min(0, 'Audience can’t be negative').max(2000).nullable(),
  started_at: time,
  finished_at: time,
  miles: z.number().min(0).max(1999).nullable(),
  issues: text(4000),
  highlights: text(4000),
  films: z.array(visitFilmSchema).max(10),
}).superRefine((v, ctx) => {
  if (!v.safety_check_ok && !v.safety_notes) {
    ctx.addIssue({ code: 'custom', path: ['safety_notes'], message: 'Say what was wrong with the safety check.' });
  }
  if (v.started_at && v.finished_at && v.finished_at <= v.started_at) {
    ctx.addIssue({ code: 'custom', path: ['finished_at'], message: 'The film must finish after it starts.' });
  }
  if (v.films.length === 0) {
    ctx.addIssue({ code: 'custom', path: ['films'], message: 'Add the film(s) shown: the Filmbank return needs them.' });
  }
});

export type VisitPayload = z.input<typeof visitPayloadSchema>;
export type VisitFilmInput = z.input<typeof visitFilmSchema>;

export function firstIssue(e: z.ZodError): string {
  return e.issues[0]?.message ?? 'Please check the visit log.';
}
