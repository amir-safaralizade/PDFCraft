import type { Statement } from '../validators/statement';

type Input = {
  openingBalance: Statement['openingBalance'];
  transactions: readonly Pick<Statement['transactions'][number], 'amount'>[];
};

export function calculateBalances(input: Input) {
  void input;
  throw new Error('Balance calculation is not implemented');
}
