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
    it('rejects invalid overrides instead of silently returning the original', async () => {
      const response = await post({ openingBalance: 1.234 });
      expect(response.status).toBe(422);
      expect(await response.json()).toMatchObject({
        issues: [{ path: ['openingBalance'] }],
      });
    });
  },
);
