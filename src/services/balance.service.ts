import type { Statement } from '../validators/statement';

type Input = {
  openingBalance: Statement['openingBalance'];
  transactions: readonly Pick<Statement['transactions'][number], 'amount'>[];
};

function checked(cents: number) {
  if (!Number.isSafeInteger(cents))
    throw new RangeError('Unsafe integer amount in cents');
  return cents;
}

function toCents(euros: number) {
  const cents = checked(Math.round(euros * 100));
  if (cents / 100 !== euros)
    throw new RangeError('Expected at most two decimal places');
  return cents === 0 ? 0 : cents;
}

// Signed amounts determine direction. Preserve the supplied transaction order.
export function calculateBalances({ openingBalance, transactions }: Input) {
  let closingBalanceCents = toCents(openingBalance);
  let totalInCents = 0;
  let totalOutCents = 0;
  const runningBalancesCents = transactions.map(({ amount }) => {
    const cents = toCents(amount);
    if (cents > 0) totalInCents = checked(totalInCents + cents);
    if (cents < 0) totalOutCents = checked(totalOutCents - cents);
    closingBalanceCents = checked(closingBalanceCents + cents);
    return closingBalanceCents;
  });
  return {
    totalInCents,
    totalOutCents,
    closingBalanceCents,
    runningBalancesCents,
  };
}
