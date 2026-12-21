import { calculateBalances } from './balance.service';
import type { Statement } from '../validators/statement';

type Rows = Statement['transactions'];
type Font = { '/FirstChar': number; '/Widths': number[] };
type Input = { openingBalance?: number; transactions?: Rows };
const formatter = new Intl.NumberFormat('nl-NL', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const money = (cents: number) => formatter.format(cents / 100);
const escapeText = (s: string) => s.replace(/[()\\]/g, '\\$&');

function width(text: string, font: Font, size: number) {
  const units = Array.from(text).reduce(
    (sum, c) => sum + font['/Widths'][c.charCodeAt(0) - font['/FirstChar']],
    0,
  );
  return (units * size) / 1000;
}

// Each dated row in this checksum-verified template has five text operands.
const operand =
  /BT \/F([12]) ([\d.]+) Tf 1 0 0 1 ([\d.]+) ([\d.]+) Tm \(((?:\\.|[^()\\])*)\) Tj ET/g;
function slots(page: string) {
  const tokens = Array.from(page.matchAll(operand));
  return tokens.flatMap((token, index) =>
    /^\d\d-\d\d$/.test(token[5]) ? [tokens.slice(index, index + 5)] : [],
  );
}

export function editTable(pages: string[], input: Input, fonts: Font[]) {
  const groups = pages.map(slots);
  const rows = groups.flat();
  if (
    input.transactions
      ? rows.length < input.transactions.length
      : rows.length !== 49
  )
    throw Error('Unexpected transaction layout');
  const amounts =
    input.transactions ??
    rows.map((row) => ({
      amount: Number(row[3][5].replaceAll('.', '').replace(',', '.')),
    }));
  const openingBalance = input.openingBalance ?? 2500;
  const balances = calculateBalances({ openingBalance, transactions: amounts });
  const summary = [
    Math.round(openingBalance * 100),
    balances.totalInCents,
    -balances.totalOutCents || 0,
    balances.closingBalanceCents,
  ].map(money);
  let offset = 0;
  return pages.map((page, pageIndex) => {
    const edits = new Map<number, string>();
    if (pageIndex === 0) {
      let i = 0;
      for (const token of page.matchAll(operand)) {
        if (token[2] === '12' && token[4] === '638.89') {
          const text = summary[i++];
          if (width(text, fonts[1], 12) > 110)
            throw new RangeError('Balance exceeds the summary width');
          edits.set(
            token.index!,
            token[0].replace('(' + token[5] + ')', '(' + text + ')'),
          );
        }
      }
      if (i !== 4) throw Error('Unexpected summary layout');
    }
    for (const row of groups[pageIndex]) {
      const index = offset++;
      const tx = input.transactions?.[index];
      const amount = amounts[index]?.amount;
      const detail = tx
        ? [tx.type, tx.description, tx.reference].filter(Boolean).join(' - ')
        : '';
      const values =
        amount === undefined
          ? ['', '', '', '', '']
          : [
              tx?.date ?? row[0][5],
              tx?.name ?? row[1][5],
              tx ? detail : row[2][5],
              money(Math.round(amount * 100)),
              money(balances.runningBalancesCents[index]),
            ];
      row.forEach((token, column) => {
        const text = values[column];
        if (text === token[5]) return;
        if (!text) {
          edits.set(token.index!, '');
          return;
        }
        const length = width(
          text,
          fonts[Number(token[1]) - 1],
          Number(token[2]),
        );
        if (!Number.isFinite(length) || length > (column < 3 ? 282 : 79))
          throw new RangeError(
            'Transaction ' + (index + 1) + ' exceeds its column width',
          );
        const x =
          column < 3
            ? token[3]
            : ((column === 3 ? 455.28 : 547.28) - length).toFixed(2);
        const command =
          'BT /F' +
          token[1] +
          ' ' +
          token[2] +
          ' Tf 1 0 0 1 ' +
          x +
          ' ' +
          token[4] +
          ' Tm (' +
          escapeText(text) +
          ') Tj ET';
        edits.set(
          token.index!,
          column === 3
            ? 'q ' +
                (amount > 0 ? '0.10 0.48 0.30' : '0 0 0') +
                ' rg ' +
                command +
                ' Q'
            : command,
        );
      });
    }
    return page.replace(
      operand,
      (original, _font, _size, _x, _y, _text, index) =>
        edits.get(index) ?? original,
    );
  });
}
export function sourceTransactions(pages: string[]): Rows {
  const rows = pages.flatMap(slots);
  if (rows.length !== 49) throw Error('Unexpected transaction layout');
  return rows.map(([date, name, detail, amount]) => {
    const [type, ...description] = detail[5].split(' - ');
    return {
      date: date[5],
      name: name[5],
      type,
      description: description.join(' - '),
      amount: Number(amount[5].replaceAll('.', '').replace(',', '.')),
    };
  });
}
