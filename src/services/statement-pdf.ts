import {
  headingSchema,
  changeHeading,
  pageCount,
  footer,
} from './statement-layout';
import { editTable } from './statement-table';
import { statementSchema, withinPeriod } from '../validators/statement';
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
export const overrides = z
  .strictObject({
    monthHeading: headingSchema.optional(),
    _comment: z.string().optional(),
    _notes: z.unknown().optional(),
    openingBalance: statementSchema.shape.openingBalance.optional(),
    transactions: statementSchema.shape.transactions.max(500).optional(),
    period: statementSchema.shape.period
      .refine((p) => p.from <= p.to, {
        message: 'Invalid period',
        path: ['to'],
      })
      .optional(),
    iban: statementSchema.shape.iban
      .refine(
        (v) => /^NL[0-9]{2}[A-Z]{4}[0-9]{10}$/.test(v),
        'Expected a Dutch IBAN',
      )
      .optional(),
    bic: statementSchema.shape.bic.length(8).optional(),
    statementNo: z
      .string()
      .regex(/^[0-9]{4} \/ [0-9]{2}$/, 'Use YYYY / NN')
      .optional(),
    holder: z
      .strictObject({ prefix: line, firstName: line, lastName: line })
      .refine(
        (h) => [h.prefix, h.firstName, h.lastName].join(' ').length <= 24,
        'Name exceeds template width',
      )
      .optional(),
    address: z.array(line.max(28)).length(2).optional(),
  })
  .superRefine(({ transactions, period }, ctx) => {
    transactions?.forEach((row, index) => {
      if (
        !withinPeriod(
          row.date,
          period?.from ?? '2026-09-01',
          period?.to ?? '2026-09-30',
        )
      )
        ctx.addIssue({
          code: 'custom',
          path: ['transactions', index, 'date'],
          message: 'Date outside statement period',
        });
      for (const key of ['name', 'type', 'description', 'reference'] as const) {
        if (/[^ -~]/.test(row[key] ?? ''))
          ctx.addIssue({
            code: 'custom',
            path: ['transactions', index, key],
            message: 'Use printable ASCII characters',
          });
      }
    });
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
  const formatDate = (date: string) => date.split('-').reverse().join('/');
  if (input.period)
    replacements.set(
      '01/09/2026 - 30/09/2026',
      formatDate(input.period.from) + ' - ' + formatDate(input.period.to),
    );
  if (input.iban)
    replacements.set(
      'NL42 NRDH 0521 4738 96',
      input.iban.match(/.{1,4}/g)!.join(' '),
    );
  if (input.bic) replacements.set('NRDHNL2A', input.bic);
  const numberChanged = input.statementNo && input.statementNo !== '2026 / 09';
  const margin = 'NORDHAVEN BANK - REKENINGAFSCHRIFT ';
  if (numberChanged) replacements.set('2026 / 09', input.statementNo!);
  const financial =
    input.transactions !== undefined ||
    (input.openingBalance !== undefined && input.openingBalance !== 2500);
  const ids = numberChanged || financial ? [7, 9, 10] : [7];
  const heading =
    input.monthHeading && input.monthHeading !== 'September 2026'
      ? input.monthHeading
      : undefined;
  const count = input.transactions ? pageCount(input.transactions.length) : 3;
  const resize = count !== 3;
  if (!heading && !financial && [...replacements].every(([a, b]) => a === b))
    return bytes;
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
      ...(financial ? [...ids, 11, 12] : ids).map(
        (id) => '--json-object=' + id,
      ),
      ...(resize ? ['--json-object=3', '--json-object=5'] : []),
      ...(heading ? ['--json-object=16', '--json-object=17'] : []),
      '--decode-level=generalized',
      source,
    );
    const data = JSON.parse(stdout);
    const objects = data.qpdf[1];
    const pages = ids.map((id) =>
      Buffer.from(objects['obj:' + id + ' 0 R'].stream.data, 'base64').toString(
        'latin1',
      ),
    );
    const layout = [...pages];
    if (heading) {
      layout[0] = changeHeading(
        layout[0],
        heading,
        Buffer.from(objects['obj:17 0 R'].stream.data, 'base64').toString(
          'ascii',
        ),
        objects['obj:16 0 R'].value['/W'],
      );
      delete objects['obj:16 0 R'];
      delete objects['obj:17 0 R'];
    }
    // Page two has 19 slots. Reuse its layout when page three needs more than 15.
    if ((input.transactions?.length ?? 0) > 49) layout[2] = pages[1];
    if (resize) {
      const tree = objects['obj:3 0 R'].value;
      tree['/Count'] = count;
      tree['/Kids'] = tree['/Kids'].slice(0, count);
      let next = data.qpdf[0].maxobjectid;
      for (let i = 3; i < count; i++) {
        const pageId = ++next,
          streamId = ++next;
        tree['/Kids'].push(pageId + ' 0 R');
        objects['obj:' + pageId + ' 0 R'] = {
          value: {
            ...objects['obj:5 0 R'].value,
            '/Contents': streamId + ' 0 R',
          },
        };
        objects['obj:' + streamId + ' 0 R'] = { stream: { dict: {} } };
        ids.push(streamId);
        layout.push(pages[1]);
      }
      data.qpdf[0].maxobjectid = next;
      delete objects['obj:5 0 R'];
      layout.length = count;
      ids.length = count;
    }
    const updated = financial
      ? editTable(layout, input, [
          objects['obj:11 0 R'].value,
          objects['obj:12 0 R'].value,
        ])
      : layout;
    delete objects['obj:11 0 R'];
    delete objects['obj:12 0 R'];
    let changed = false;
    for (const [index, id] of ids.entries()) {
      const fields =
        id === 7 ? new Map(replacements) : new Map<string, string>();
      if (numberChanged)
        fields.set(margin + '2026 / 09', margin + input.statementNo);
      const stream = data.qpdf[1]['obj:' + id + ' 0 R'].stream;
      const commands = input.transactions
        ? footer(updated[index], index, count)
        : updated[index];
      // Match only the known literal text operands in the verified fixture.
      const edited = commands.replace(/\(([^()\r\n]*)\) Tj/g, (match, key) => {
        const value = fields.get(key);
        if (value === undefined) return match;
        fields.delete(key);
        return '(' + value.replace(/[()\\]/g, '\\$&') + ') Tj';
      });
      if (fields.size) throw new Error('Missing fixture fields');

      if (edited === pages[index]) delete objects['obj:' + id + ' 0 R'];
      else {
        changed = true;
        stream.data = Buffer.from(edited, 'latin1').toString('base64');
      }
    }
    if (!changed) return bytes;
    await writeFile(patch, JSON.stringify(data));
    await run(
      source,
      '--update-from-json=' + patch,
      ...(count < 3 ? [] : ['--preserve-unreferenced']),
      '--stream-data=preserve',
      output,
    );
    await run('--check', output);
    return await readFile(output);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
