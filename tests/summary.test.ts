import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { app } from '../src/app';

const server = app.listen(0, '127.0.0.1');
beforeAll(async () => {
  if (!server.listening) await once(server, 'listening');
});
afterAll(() => {
  server.close();
  server.closeAllConnections();
});
function post(data: unknown, type = 'application/json') {
  const port = (server.address() as AddressInfo).port;
  return fetch('http://127.0.0.1:' + port + '/api/statements/summary', {
    method: 'POST',
    headers: { 'Content-Type': type },
    body: typeof data === 'string' ? data : JSON.stringify(data),
  });
}
const sample = {
  holder: { prefix: 'Ms', firstName: 'Alex', lastName: 'Example' },
  address: ['Studio A'],
  period: { from: '2024-02-01', to: '2024-02-29' },
  iban: 'NL42NRDH0521473896',
  bic: 'NRDHNL2A',
  statementNo: '2024 / 02',
  openingBalance: 100.01,
  transactions: [
    {
      date: '29-02',
      name: 'Studio A',
      type: 'Debit card payment',
      amount: -12.5,
      description: 'Paper',
    },
  ],
};
it('computes a summary without reflecting personal fields or trusting client totals', async () => {
  const r = await post({ ...sample, closingBalanceCents: 1 });
  expect(r.status).toBe(200);
  expect(r.headers.get('cache-control')).toContain('no-store');
  expect(await r.json()).toEqual({
    totalInCents: 0,
    totalOutCents: 1250,
    closingBalanceCents: 8751,
    runningBalancesCents: [8751],
  });
});
it('identifies the transaction and field that failed validation', async () => {
  const r = await post({
    ...sample,
    transactions: [
      sample.transactions[0],
      { ...sample.transactions[0], amount: 1.123 },
    ],
  });
  expect(r.status).toBe(422);
  expect(await r.json()).toMatchObject({
    issues: [
      { path: ['transactions', 1, 'amount'], message: expect.any(String) },
    ],
  });
});
it('requires explicit inputs for a summary', async () => {
  expect((await post({})).status).toBe(422);
});
it('reports cumulative overflow', async () => {
  const n = 50000000000000;
  expect(
    (
      await post({
        ...sample,
        openingBalance: -n,
        transactions: [{ ...sample.transactions[0], amount: -n }],
      })
    ).status,
  ).toBe(422);
});
it('rejects malformed JSON', async () => {
  expect((await post('{')).status).toBe(400);
});
it('rejects non-JSON inputs', async () => {
  expect((await post('abc', 'text/plain')).status).toBe(415);
});
it('rejects oversized payloads', async () => {
  expect((await post({ text: 'a'.repeat(300000) })).status).toBe(413);
});
