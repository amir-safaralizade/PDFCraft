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
function get(path: string) {
  return fetch(
    'http://127.0.0.1:' + (server.address() as AddressInfo).port + path,
  );
}
it('serves the statement form with account and transaction inputs', async () => {
  const response = await get('/');
  expect(response.status).toBe(200);
  const html = await response.text();
  expect(html).toContain('/api/statements/summary');
  for (const name of [
    'holder.prefix',
    'holder.firstName',
    'holder.lastName',
    'address',
    'period.from',
    'period.to',
    'iban',
    'bic',
    'statementNo',
    'openingBalance',
    'date',
    'name',
    'type',
    'amount',
    'description',
    'reference',
  ])
    expect(html).toContain('name="' + name + '"');
});
it.each(['/editor.js', '/editor.css'])('serves %s', async (path) => {
  expect((await get(path)).status).toBe(200);
});
it('keeps test fixtures private', async () => {
  expect((await get('/tests/fixtures/workshop.pdf')).status).toBe(404);
});

it('offers generation, preview and download', async () => {
  const html = await (await get('/')).text();
  for (const label of ['Generate PDF', '<iframe', 'download=', 'monthHeading'])
    expect(html).toContain(label);
});

it('provides original data controls and a derived heading', async () => {
  const html = await (await get('/')).text();
  expect(html).toContain('Restore original');
  expect(html).toContain('Clear rows');
  expect(html).toMatch(/name="monthHeading"[^>]*readonly/);
});
