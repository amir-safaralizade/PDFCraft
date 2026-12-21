import { z } from 'zod';
import { statementSchema, withinPeriod } from './statement';
import { headingSchema } from '../services/statement-layout';
import { calculateBalances } from '../services/balance.service';
import { textWidth } from './metrics';
const line = z
  .string()
  .trim()
  .min(1)
  .regex(/^[ -~]+$/, 'Use printable ASCII characters');
const fields = z.strictObject({
  monthHeading: headingSchema.optional(),
  closingBalanceCents: z.unknown().optional(),
  _comment: z.string().optional(),
  _notes: z.unknown().optional(),
  openingBalance: statementSchema.shape.openingBalance.optional(),
  transactions: statementSchema.shape.transactions.max(500).optional(),
  period: statementSchema.shape.period
    .refine((p) => p.from <= p.to, {
      message: 'Invalid period',
      path: ['to'],
    })
    .optional(),
  iban: statementSchema.shape.iban
    .refine(
      (v) => /^NL[0-9]{2}[A-Z]{4}[0-9]{10}$/.test(v),
      'Expected a Dutch IBAN',
    )
    .optional(),
  bic: statementSchema.shape.bic.length(8).optional(),
  statementNo: z
    .string()
    .regex(/^[0-9]{4} \/ [0-9]{2}$/, 'Use YYYY / NN')
    .optional(),
  holder: z
    .strictObject({ prefix: line, firstName: line, lastName: line })
    .refine(
      (h) => [h.prefix, h.firstName, h.lastName].join(' ').length <= 24,
      'Name exceeds template width',
    )
    .optional(),
  address: z.array(line.max(28)).min(1).max(2).optional(),
});
function check(input: z.infer<typeof fields>, ctx: z.RefinementCtx) {
  const { transactions, period, monthHeading } = input;
  const issue = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: 'custom', path, message });
  if (
    period &&
    period.from <= period.to &&
    z.iso.date().safeParse(period.from).success
  ) {
    const expected = headingFor(period.from);
    if (!headingSchema.safeParse(expected).success)
      issue(
        ['period', 'from'],
        'The template font only supports September or November and year digits 0, 2 and 6.',
      );
    else if (monthHeading && monthHeading !== expected)
      issue(['monthHeading'], 'Heading must match the start of the period.');
    if (
      !transactions &&
      (!withinPeriod('01-09', period.from, period.to) ||
        !withinPeriod('30-09', period.from, period.to))
    )
      issue(
        ['period', 'to'],
        'Supply replacement transactions for a period excluding the source rows.',
      );
  }
  if (!period && monthHeading && monthHeading !== 'September 2026')
    issue(['monthHeading'], 'Set a matching statement period.');
  transactions?.forEach((row, index) => {
    const problem = (key: string, message: string) =>
      issue(['transactions', index, key], message);
    if (
      !withinPeriod(
        row.date,
        period?.from ?? '2026-09-01',
        period?.to ?? '2026-09-30',
      )
    )
      problem('date', 'Date outside statement period');
    for (const key of ['name', 'type', 'description', 'reference'] as const) {
      if (/[^ -~]/.test(row[key] ?? ''))
        problem(key, 'Use printable ASCII characters');
    }
    if (textWidth(row.name, 9, true) > 282)
      problem('name', 'Name exceeds the available width.');
    const detail = [row.type, row.description, row.reference]
      .filter(Boolean)
      .join(' - ');
    if (textWidth(detail, 8.5) > 282)
      problem('description', 'Shorten the type, description or reference.');
  });
  if (ctx.issues.length) return;
  const openingBalance = input.openingBalance ?? 2500;
  try {
    const b = calculateBalances({
      openingBalance,
      transactions: transactions ?? [],
    });
    const fits = (n: number) =>
      textWidth(
        (n / 100).toLocaleString('nl-NL', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }),
        12,
        true,
      ) <= 110;
    if (!fits(Math.round(openingBalance * 100)))
      issue(['openingBalance'], 'Opening balance exceeds the available width.');
    else if (
      ![b.totalInCents, -b.totalOutCents || 0, b.closingBalanceCents].every(
        fits,
      )
    )
      issue(['transactions'], 'Totals exceed the available width.');
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    issue(['transactions'], error.message);
  }
}
export function headingFor(from: string) {
  return new Intl.DateTimeFormat('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(from));
}
export const overrides = fields.superRefine(check);
export const summaryRequest = fields
  .required({
    openingBalance: true,
    transactions: true,
    period: true,
    holder: true,
    iban: true,
    bic: true,
    address: true,
    statementNo: true,
  })
  .superRefine(check);
export function issues(error: z.ZodError) {
  return error.issues.flatMap((issue) =>
    issue.code === 'unrecognized_keys'
      ? issue.keys.map((key) => ({
          path: [...issue.path, key],
          message: 'Unsupported statement field',
        }))
      : [{ path: issue.path, message: issue.message }],
  );
}
