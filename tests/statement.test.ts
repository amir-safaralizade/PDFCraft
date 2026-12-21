import { expect, it } from 'vitest';
import { parseStatement } from '../src/validators/statement';

const row = {
  date: '29-02',
  name: 'Studio A',
  type: 'Debit card payment',
  amount: -12.5,
  description: 'Paper',
  reference: 'Test 1',
};
const sample = {
  holder: { prefix: 'Ms', firstName: 'Alex', lastName: 'Example' },
  address: ['Example Street 1', 'Test City'],
  period: { from: '2024-02-01', to: '2024-02-29' },
  iban: 'NL42NRDH0521473896',
  bic: 'NRDHNL2A',
  statementNo: '2024 / 02',
  openingBalance: 100.01,
  transactions: [row],
};

it('preserves editable fields and discards input annotations', () => {
  expect(parseStatement({ ...sample, _notes: {}, _comment: 'test' })).toEqual(
    sample,
  );
});
it('distinguishes default input from a statement with no transactions', () => {
  expect(parseStatement({})).toEqual({});
  expect(parseStatement({ ...sample, transactions: [] })).toEqual({
    ...sample,
    transactions: [],
  });
});
it('accepts spaced IBANs and normalizes them', () => {
  expect(parseStatement({ ...sample, iban: 'nl42 nrdh 0521 4738 96' })).toEqual(
    sample,
  );
});
it('accepts a December transaction in a period crossing New Year', () => {
  const input = {
    ...sample,
    period: { from: '2025-12-30', to: '2026-01-02' },
    transactions: [{ ...row, date: '31-12' }],
  };
  expect(parseStatement(input)).toEqual(input);
});
it.each([
  ['holder.lastName', { holder: { ...sample.holder, lastName: '  ' } }],
  ['address.0', { address: [' '] }],
  ['period.from', { period: { ...sample.period, from: '2024-02-30' } }],
  ['period.to', { period: { ...sample.period, to: '2024-01-31' } }],
  ['iban', { iban: 'NL43NRDH0521473896' }],
  ['bic', { bic: 'bad' }],
  ['statementNo', { statementNo: '' }],
  ['openingBalance', { openingBalance: 1.123 }],
  ['transactions.0.date', { transactions: [{ ...row, date: '30-02' }] }],
  ['transactions.0.date', { transactions: [{ ...row, date: '01-03' }] }],
  ['transactions.0.amount', { transactions: [{ ...row, amount: '12' }] }],
  ['transactions.0.amount', { transactions: [{ ...row, amount: 0.001 }] }],
  ['transactions.0.name', { transactions: [{ ...row, name: '' }] }],
] as const)('reports the failing field %s', (field, patch) => {
  expect(() => parseStatement({ ...sample, ...patch })).toThrow(
    expect.objectContaining({
      issues: expect.arrayContaining([
        expect.objectContaining({
          path: field.split('.').map((k) => (k === '0' ? 0 : k)),
          message: expect.any(String),
        }),
      ]),
    }),
  );
});
it('rejects unknown-only requests instead of returning the default', () => {
  expect(() => parseStatement({ transactons: [] })).toThrow(
    expect.objectContaining({ name: 'ZodError' }),
  );
});
it.each([
  ['Debit card payment', 200],
  ['SEPA direct debit', 1],
  ['iDEAL payment', 10],
  ['SEPA credit transfer', -100],
  ['  debit CARD payment  ', 1],
] as const)('rejects conflicting signs for %s', (type, amount) => {
  expect(() =>
    parseStatement({ ...sample, transactions: [{ ...row, type, amount }] }),
  ).toThrow(
    expect.objectContaining({
      issues: expect.arrayContaining([
        expect.objectContaining({ path: ['transactions', 0, 'amount'] }),
      ]),
    }),
  );
});
