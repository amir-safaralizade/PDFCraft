import { existsSync } from 'node:fs';
import { statementPath } from '../src/services/statement-pdf';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from 'dotenv';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';

config({ path: '.env.test', quiet: true });
const source = statementPath();
const qpdf = process.env.QPDF_BIN || 'qpdf';
function pages(file: string) {
  return execFileSync('pdftotext', ['-raw', file, '-'], { encoding: 'utf8' })
    .split('\f')
    .map((page) => page.trim())
    .filter(Boolean);
}
function rowCounts(file: string) {
  return pages(file).map(
    (page) => page.match(/^[0-9]{2}-[0-9]{2}\b/gm)?.length ?? 0,
  );
}
function objects(file: string) {
  const json = execFileSync(
    qpdf,
    ['--json-output', '--decode-level=none', file],
    { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 },
  );
  const result: Record<string, unknown> = JSON.parse(json).qpdf[1];
  delete result.trailer;
  return result;
}

describe.skipIf(!process.env.STATEMENT_PDF && !existsSync(source))(
  'statement PDF acceptance',
  () => {
    const file = source;
    let server: ReturnType<typeof app.listen>;
    let dir: string;
    let original: Buffer;
    beforeAll(async () => {
      original = readFileSync(file);
      dir = mkdtempSync(join(tmpdir(), 'pdfidelity-'));
      server = app.listen(0, '127.0.0.1');
      await once(server, 'listening');
    });
    afterAll(() => {
      server?.close();
      server?.closeAllConnections();
      if (dir) rmSync(dir, { recursive: true, force: true });
      if (original) expect(readFileSync(file).equals(original)).toBe(true);
    });

    function post(input: unknown) {
      const port = (server.address() as AddressInfo).port;
      return fetch('http://127.0.0.1:' + port + '/api/statements/pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
    }
    async function generate(input: unknown) {
      const response = await post(input);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toMatch(
        /^application\/pdf\b/,
      );
      const bytes = Buffer.from(await response.arrayBuffer());
      const output = join(dir, 'output.pdf');
      writeFileSync(output, bytes);
      execFileSync(qpdf, ['--check', output]);
      return { bytes, output };
    }

    it('recognizes the three-page source and its 49 rows independently of the API', () => {
      execFileSync(qpdf, ['--check', file]);
      expect(rowCounts(file)).toEqual([15, 19, 15]);
      expect(objects(file)['obj:7 0 R']).toHaveProperty('stream.data');
    });
    it('loads the private defaults and round-trips the entire form unchanged', async () => {
      const port = (server.address() as AddressInfo).port;
      const r = await fetch(
        'http://127.0.0.1:' + port + '/api/statements/defaults',
      );
      expect(r.status).toBe(200);
      expect(r.headers.get('cache-control')).toContain('no-store');
      const input = await r.json();
      expect(input.transactions).toHaveLength(49);
      const { bytes } = await generate(input);
      expect(bytes.equals(original)).toBe(true);
      const summary = await fetch(
        'http://127.0.0.1:' + port + '/api/statements/summary',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        },
      );
      expect(await summary.json()).toMatchObject({
        totalInCents: 387850,
        totalOutCents: 377859,
        closingBalanceCents: 259991,
      });
    });
    it('returns the exact source for empty input', async () => {
      const { bytes } = await generate({});
      expect(bytes.equals(original)).toBe(true);
    });
    it('replaces the holder without changing unrelated text or page resources', async () => {
      const { output } = await generate({
        holder: { prefix: 'Ms', firstName: 'A', lastName: 'Example' },
      });
      const before = pages(file);
      const after = pages(output);
      expect(after[0]).toContain('Ms A Example');
      expect(after[0]).not.toContain('van Dalen');
      expect(after[0]).toBe(
        before[0].replace('Dhr J van Dalen', 'Ms A Example'),
      );
      expect(after.slice(1)).toEqual(before.slice(1));
      expect(rowCounts(output)).toEqual([15, 19, 15]);
      const a = objects(file),
        b = objects(output);
      // This particular fixture uses object 7 for the first page content.
      delete a['obj:7 0 R'];
      expect(b['obj:7 0 R']).toHaveProperty('stream.data');
      delete b['obj:7 0 R'];
      expect(b).toEqual(a);
    });
    it('updates both address lines while keeping the transaction list', async () => {
      const { output } = await generate({
        address: ['Example Street 1', 'Test City'],
      });
      const first = pages(output)[0];
      expect(first).toContain('Example Street 1');
      expect(first).toContain('Test City');
      expect(first).not.toContain('Lindegracht');
      expect(rowCounts(output)).toEqual([15, 19, 15]);
    });
    it('returns the original for explicit default header values', async () => {
      const { bytes } = await generate({
        period: { from: '2026-09-01', to: '2026-09-30' },
        iban: 'NL42NRDH0521473896',
        bic: 'NRDHNL2A',
        statementNo: '2026 / 09',
      });
      expect(bytes.equals(original)).toBe(true);
    });
    it('updates account identifiers and dates without touching other page text', async () => {
      const { output } = await generate({
        period: { from: '2026-09-01', to: '2026-10-01' },
        iban: 'NL15NRDH0521473897',
        bic: 'NRDHNL2B',
      });
      const expected = pages(file);
      expected[0] = expected[0]
        .replace('30/09/2026', '01/10/2026')
        .replace('NL42 NRDH 0521 4738 96', 'NL15 NRDH 0521 4738 97')
        .replace('NRDHNL2A', 'NRDHNL2B');
      expect(pages(output)).toEqual(expected);
    });
    it('changes the statement number on all three pages and retains resources', async () => {
      const { output } = await generate({ statementNo: '2026 / 10' });
      expect(pages(output)).toEqual(
        pages(file).map((page) => page.replaceAll('2026 / 09', '2026 / 10')),
      );
      const before = objects(file),
        after = objects(output);
      for (const id of [7, 9, 10]) {
        const key = 'obj:' + id + ' 0 R';
        expect(after[key]).not.toEqual(before[key]);
        delete before[key];
        delete after[key];
      }
      expect(after).toEqual(before);
    });
    it.each([
      { iban: 'NL43NRDH0521473896' },
      { bic: 'bad' },
      { period: { from: '2026-09-30', to: '2026-09-01' } },
      { statementNo: 'wrong' },
    ])('returns a validation error for %j', async (input) => {
      const response = await post(input);
      expect(response.status).toBe(422);
      const body = await response.json();
      expect(body.issues[0].message).not.toBe('Unsupported PDF field');
    });
    const demoRow = {
      date: '02-09',
      name: 'Studio A',
      type: 'Debit card payment',
      amount: -10.25,
      description: 'Paper',
      reference: 'Demo 1',
    };
    it('recomputes balances through the last page when only the opening changes', async () => {
      const { output } = await generate({ openingBalance: 2600 });
      const result = pages(output);
      expect(rowCounts(output)).toEqual([15, 19, 15]);
      expect(result[0]).toContain('2.600,00');
      expect(result[0]).toContain('3.214,50 5.814,50');
      expect(result[2]).toContain('-33,45 2.699,91');
    });
    it('replaces the full list and computes both signed totals and row balances', async () => {
      const { output } = await generate({
        openingBalance: 100,
        transactions: [
          demoRow,
          {
            ...demoRow,
            name: 'Studio B',
            amount: 20,
            type: 'SEPA credit transfer',
          },
        ],
      });
      expect(rowCounts(output)).toEqual([2]);
      const first = pages(output)[0];
      for (const token of [
        '02-09 Studio A',
        'Debit card payment - Paper',
        'Demo 1',
        '-10,25 89,75',
        '20,00 109,75',
        'Eindsaldo',
      ])
        expect(first).toContain(token);
      expect(first).not.toContain('Jumbo Supermarkt');
    });
    it('distinguishes an empty list from omitted rows', async () => {
      const { output } = await generate({
        openingBalance: 10,
        transactions: [],
      });
      expect(rowCounts(output)).toEqual([0]);
      expect(pages(output)[0]).toMatch(/Eindsaldo\s+10,00/);
    });
    it('carries edited balances across both page breaks', async () => {
      const { output } = await generate({
        openingBalance: 1000,
        transactions: Array(49).fill(demoRow),
      });
      expect(rowCounts(output)).toEqual([15, 19, 15]);
      expect(pages(output)[2]).toContain('-10,25 497,75');
    });
    it.each([
      [16, [15, 1]],
      [50, [15, 19, 16]],
      [54, [15, 19, 19, 1]],
    ] as const)('paginates %i rows', async (count, expected) => {
      const { output } = await generate({
        transactions: Array(count).fill(demoRow),
      });
      expect(rowCounts(output)).toEqual(expected);
      pages(output).forEach((page, i) =>
        expect(page).toContain('Pagina ' + (i + 1) + ' van ' + expected.length),
      );
    });
    it('updates the CID heading without changing font objects', async () => {
      const { output } = await generate({
        period: { from: '2022-09-01', to: '2022-09-30' },
        monthHeading: 'September 2022',
      });
      expect(pages(output)[0]).toContain('September 2022');
      const a = objects(file),
        b = objects(output);
      delete a['obj:7 0 R'];
      delete b['obj:7 0 R'];
      expect(b).toEqual(a);
    });
    it('derives November from the period and refuses stale source rows', async () => {
      const period = { from: '2026-11-01', to: '2026-11-30' };
      expect((await post({ period })).status).toBe(422);
      const { output } = await generate({ period, transactions: [] });
      expect(pages(output)[0]).toContain('November 2026');
    });
    it('supports a one-line address without retaining the second source line', async () => {
      const { output } = await generate({ address: ['Studio A'] });
      expect(pages(output)[0]).not.toContain('1016 PX');
    });
    it('reports an unsupported heading', async () => {
      const r = await post({ monthHeading: 'January 2026' });
      expect(r.status).toBe(422);
      expect((await r.json()).issues[0].message).toContain('font');
    });
    it('rejects a list too large for the template', async () => {
      const response = await post({ transactions: Array(501).fill(demoRow) });
      expect(response.status).toBe(422);
      expect((await response.json()).issues[0].message).not.toBe(
        'Unsupported PDF field',
      );
    });
    it('rejects invalid overrides instead of silently returning the original', async () => {
      const response = await post({ openingBalance: 1.234 });
      expect(response.status).toBe(422);
      expect(await response.json()).toMatchObject({
        issues: [{ path: ['openingBalance'] }],
      });
    });
  },
);
