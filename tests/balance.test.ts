import { expect, it } from 'vitest';
import { calculateBalances } from '../src/services/balance.service';

function compute(openingBalance: number, ...amounts: number[]) {
  return calculateBalances({
    openingBalance,
    transactions: amounts.map((amount) => ({ amount })),
  });
}

it('returns absolute withdrawal totals and balances in input order, in cents', () => {
  expect(compute(2500, 3186.44, -67.19, -142.3)).toEqual({
    totalInCents: 318644,
    totalOutCents: 20949,
    closingBalanceCents: 547695,
    runningBalancesCents: [568644, 561925, 547695],
  });
});
it('retains the opening balance for an empty list', () => {
  expect(compute(-3.25)).toEqual({
    totalInCents: 0,
    totalOutCents: 0,
    closingBalanceCents: -325,
    runningBalancesCents: [],
  });
});
it('handles fractional euros and zero entries without floating-point drift', () => {
  expect(compute(0, 0.1, 0.2, 0, -0.3)).toEqual({
    totalInCents: 30,
    totalOutCents: 30,
    closingBalanceCents: 0,
    runningBalancesCents: [10, 30, 30, 0],
  });
});
it('allows overdrafts and recovery without changing input rows', () => {
  const transactions = Object.freeze([
    Object.freeze({ amount: -2.01 }),
    Object.freeze({ amount: 3 }),
  ]);
  expect(
    calculateBalances({ openingBalance: 1, transactions }).runningBalancesCents,
  ).toEqual([-101, 199]);
});
it('accumulates repeated cent amounts exactly', () => {
  expect(compute(0, ...Array(1000).fill(0.01)).closingBalanceCents).toBe(1000);
});
it.each([1.001, NaN, Infinity, Number.MAX_SAFE_INTEGER])(
  'rejects invalid money %s',
  (value) => {
    expect(() => compute(value)).toThrow(RangeError);
    expect(() => compute(0, value)).toThrow(RangeError);
  },
);
it('rejects an unsafe running balance', () => {
  expect(() => compute(50000000000000, 50000000000000)).toThrow(RangeError);
});
it('rejects overflowing totals even when the final balance fits', () => {
  const n = 50000000000000;
  expect(() => compute(0, n, -n, n)).toThrow(RangeError);
  expect(() => compute(0, -n, n, -n)).toThrow(RangeError);
});
