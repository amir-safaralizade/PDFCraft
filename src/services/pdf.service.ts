import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const originalTitle = 'Paper design';

function qpdf(...args: string[]) {
  return execute(process.env.QPDF_BIN || 'qpdf', args, {
    windowsHide: true,
    timeout: 20000,
  });
}

function titleToken(title: string) {
  return '[<' + Buffer.from(title, 'ascii').toString('hex') + '>]TJ';
}

export async function editWorkshop(
  source: Buffer,
  title: string,
): Promise<Buffer> {
  if (title === originalTitle) return Buffer.from(source);
  if (!title.trim() || !/^[Paper designColor thySAu]{1,20}$/.test(title)) {
    throw new Error('Unsupported workshop title');
  }

  const dir = await mkdtemp(join(tmpdir(), 'workshop-'));
  try {
    const input = join(dir, 'source.pdf');
    const patch = join(dir, 'patch.json');
    const output = join(dir, 'edited.pdf');
    await writeFile(input, source);

    // This workshop template isolates its session title in stream 24.
    const { stdout } = await qpdf(
      '--json-output',
      '--json-object=24',
      '--decode-level=generalized',
      input,
    );
    const document = JSON.parse(stdout);
    const stream = document.qpdf[1]['obj:24 0 R']?.stream;
    if (!stream?.data || stream.dict['/Filter']) {
      throw new Error('Expected a decoded workshop title stream');
    }
    const commands = Buffer.from(stream.data, 'base64').toString('latin1');
    const parts = commands.split(titleToken(originalTitle));
    if (parts.length !== 2)
      throw new Error('Expected exactly one workshop title');
    stream.data = Buffer.from(parts.join(titleToken(title)), 'latin1').toString(
      'base64',
    );
    await writeFile(patch, JSON.stringify(document));

    await qpdf(
      input,
      '--update-from-json=' + patch,
      '--preserve-unreferenced',
      '--stream-data=preserve',
      output,
    );
    await qpdf('--check', output);
    return await readFile(output);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
