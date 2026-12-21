import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';

const execute = promisify(execFile);
const fixtureHash =
  '5ba4f6b6cfcfeaea3cc009c28b4f26fe88a446cd3f10afb8c08e118b1385d2df';
const line = z
  .string()
  .trim()
  .min(1)
  .regex(/^[ -~]+$/, 'Use printable ASCII characters');
export const overrides = z.strictObject({
  holder: z
    .strictObject({ prefix: line, firstName: line, lastName: line })
    .refine(
      (h) => [h.prefix, h.firstName, h.lastName].join(' ').length <= 24,
      'Name exceeds template width',
    )
    .optional(),
  address: z.array(line.max(28)).length(2).optional(),
});
export function statementPath() {
  return resolve(process.env.STATEMENT_PDF || 'templates/source-statement.pdf');
}

export async function generateStatement(input: z.infer<typeof overrides>) {
  const bytes = await readFile(statementPath());
  if (createHash('sha256').update(bytes).digest('hex') !== fixtureHash)
    throw new Error('Unexpected fictional statement fixture');
  const replacements = new Map<string, string>();
  if (input.holder) {
    const { prefix, firstName, lastName } = input.holder;
    replacements.set(
      'Dhr J van Dalen',
      [prefix, firstName, lastName].join(' '),
    );
  }
  if (input.address) {
    replacements.set('Lindegracht 142-C', input.address[0]);
    replacements.set('1016 PX  Amsterdam', input.address[1]);
  }
  if ([...replacements].every(([a, b]) => a === b)) return bytes;

  const dir = await mkdtemp(join(tmpdir(), 'pdfidelity-'));
  const run = (...args: string[]) =>
    execute(process.env.QPDF_BIN || 'qpdf', args, {
      windowsHide: true,
      timeout: 20000,
    });
  try {
    const source = join(dir, 'input.pdf'),
      patch = join(dir, 'patch.json'),
      output = join(dir, 'statement.pdf');
    await writeFile(source, bytes);
    const { stdout } = await run(
      '--json-output',
      '--json-object=7',
      '--decode-level=generalized',
      source,
    );
    const data = JSON.parse(stdout);
    const stream = data.qpdf[1]['obj:7 0 R'].stream;
    const commands = Buffer.from(stream.data, 'base64').toString('latin1');
    // Replace once over the original commands so new field values cannot trigger another edit.
    const edited = commands.replace(
      /\((Dhr J van Dalen|Lindegracht 142-C|1016 PX {2}Amsterdam)\) Tj/g,
      (match, key) => {
        const value = replacements.get(key);
        if (value === undefined) return match;
        replacements.delete(key);
        return '(' + value.replace(/[()\\]/g, '\\$&') + ') Tj';
      },
    );
    if (replacements.size) throw new Error('Missing fixture fields');
    stream.data = Buffer.from(edited, 'latin1').toString('base64');
    await writeFile(patch, JSON.stringify(data));
    await run(
      source,
      '--update-from-json=' + patch,
      '--preserve-unreferenced',
      '--stream-data=preserve',
      output,
    );
    await run('--check', output);
    return await readFile(output);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
