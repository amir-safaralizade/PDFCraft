import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from 'dotenv';
import { afterEach, expect, it } from 'vitest';
import { editWorkshop } from '../src/services/pdf.service';

config({ path: '.env.test', quiet: true });
const qpdf = process.env.QPDF_BIN || 'qpdf';
const fixture = 'tests/fixtures/workshop.pdf';
const original = readFileSync(fixture);
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

function text(path: string) {
  return execFileSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' })
    .replace(/\s+/g, ' ')
    .trim();
}

function objects(path: string) {
  const json = execFileSync(
    qpdf,
    ['--json-output', '--decode-level=none', path],
    { encoding: 'utf8' },
  );
  const entries: Record<string, unknown> = JSON.parse(json).qpdf[1];
  delete entries.trailer;
  return entries;
}

async function generate(title = 'Color theory') {
  const bytes = await editWorkshop(Buffer.from(original), title);
  const dir = mkdtempSync(join(tmpdir(), 'workshop-test-'));
  dirs.push(dir);
  const file = join(dir, 'result.pdf');
  writeFileSync(file, bytes);
  return file;
}

it('checks the workshop fixture and PDF tools independently', () => {
  execFileSync(qpdf, ['--check', fixture]);
  expect(text(fixture)).toContain('SESSION Paper design');
  const obj = objects(fixture);
  expect(Object.keys(obj)).toHaveLength(24);
  expect(obj['obj:24 0 R']).toHaveProperty('stream.data');
});

it('returns exactly the source bytes for the original title', async () => {
  expect(await editWorkshop(Buffer.from(original), 'Paper design')).toEqual(
    original,
  );
});

it('produces a valid edited PDF', async () => {
  const output = await generate();
  execFileSync(qpdf, ['--check', output]);
});

it.each(['Color theory', 'Studio A'])(
  'changes only the session text to %s',
  async (title) => {
    expect(text(await generate(title))).toBe(
      text(fixture).replace('Paper design', title),
    );
  },
);

it('preserves font streams, vector artwork and every object except the session label', async () => {
  const before = objects(fixture);
  const after = objects(await generate());
  const label = 'obj:24 0 R';
  expect(after[label]).toHaveProperty('stream.data');
  expect(after[label]).not.toEqual(before[label]);
  delete before[label];
  delete after[label];
  expect(after).toEqual(before);
});

it('leaves the caller buffer and source file intact', async () => {
  const input = Buffer.from(original);
  await editWorkshop(input, 'Studio A');
  expect(input).toEqual(original);
  expect(readFileSync(fixture)).toEqual(original);
});
