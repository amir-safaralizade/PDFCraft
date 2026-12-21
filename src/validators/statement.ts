import { z } from 'zod';

const text = z.string().trim().min(1, 'This field is required');
const money = z
  .number()
  .refine(
    (value) =>
      Number.isSafeInteger(Math.round(value * 100)) &&
      Math.round(value * 100) / 100 === value,
    'Enter an amount with at most two decimal places',
  );
const iban = text
  .transform((value) => value.replace(/\s/g, '').toUpperCase())
  .pipe(
    z.string().regex(/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/, 'Invalid IBAN format'),
  )
  .refine((value) => {
    const rearranged = value.slice(4) + value.slice(0, 4);
    const digits = rearranged.replace(/[A-Z]/g, (c) =>
      String(c.charCodeAt(0) - 55),
    );
    return BigInt(digits) % 97n === 1n;
  }, 'Invalid IBAN check digits');

const outgoing = new Set([
  'debit card payment',
  'sepa direct debit',
  'ideal payment',
]);
const transaction = z
  .object({
    date: z.string().regex(/^\d{2}-\d{2}$/, 'Use DD-MM'),
    name: text,
    type: text,
    amount: money,
    description: z.string(),
    reference: z.string().optional(),
  })
  .superRefine(({ type, amount }, ctx) => {
    if (!money.safeParse(amount).success) return;
    const kind = type.toLowerCase().replace(/\s+/g, ' ');
    if (outgoing.has(kind) && amount > 0)
      ctx.addIssue({
        code: 'custom',
        path: ['amount'],
        message: 'Use a negative amount for this payment.',
      });
    if (kind === 'sepa credit transfer' && amount < 0)
      ctx.addIssue({
        code: 'custom',
        path: ['amount'],
        message: 'Use a positive amount for a credit transfer.',
      });
  });

// The input omits the transaction year. Match any valid occurrence in the period.
export function withinPeriod(date: string, from: string, to: string) {
  const [day, month] = date.split('-');
  const first = Number(from.slice(0, 4));
  const last = Number(to.slice(0, 4));
  // Even across a non-leap century, February 29 recurs within eight years.
  for (let year = first; year <= Math.min(last, first + 8); year++) {
    const candidate = String(year).padStart(4, '0') + '-' + month + '-' + day;
    if (
      candidate >= from &&
      candidate <= to &&
      z.iso.date().safeParse(candidate).success
    )
      return true;
  }
  return false;
}

export const statementSchema = z
  .object({
    holder: z.object({ prefix: text, firstName: text, lastName: text }),
    address: z.array(text).min(1),
    period: z.object({ from: z.iso.date(), to: z.iso.date() }),
    iban,
    bic: text
      .toUpperCase()
      .regex(/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/, 'Invalid BIC format'),
    statementNo: text,
    openingBalance: money,
    transactions: z.array(transaction),
  })
  .superRefine(({ period, transactions }, ctx) => {
    if (period.to < period.from) {
      ctx.addIssue({
        code: 'custom',
        path: ['period', 'to'],
        message: 'End date must be on or after the start date',
      });
      return;
    }
    transactions.forEach(({ date }, index) => {
      if (!withinPeriod(date, period.from, period.to))
        ctx.addIssue({
          code: 'custom',
          path: ['transactions', index, 'date'],
          message: 'Enter a valid day within the statement period',
        });
    });
  });

export type Statement = z.infer<typeof statementSchema>;
export function parseStatement(
  input: unknown,
): Statement | Record<string, never> {
  if (z.strictObject({}).safeParse(input).success) return {};
  return statementSchema.parse(input);
}
