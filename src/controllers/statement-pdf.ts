import type { RequestHandler } from 'express';
import { overrides, issues } from '../validators/statement-request';
import {
  generateStatement,
  statementDefaults,
} from '../services/statement-pdf';
export const downloadStatement: RequestHandler = async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!req.is('application/json')) return res.sendStatus(415);
  const parsed = overrides.safeParse(req.body);
  if (!parsed.success) {
    return res.status(422).json({ issues: issues(parsed.error) });
  }
  try {
    const pdf = await generateStatement(parsed.data);
    return res.attachment('statement.pdf').send(pdf);
  } catch (error) {
    if (error instanceof RangeError)
      return res
        .status(422)
        .json({ issues: [{ path: ['transactions'], message: error.message }] });
    return handleFailure(error, res);
  }
};

export const loadDefaults: RequestHandler = async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    return res.json(await statementDefaults());
  } catch (error) {
    return handleFailure(error, res);
  }
};
function handleFailure(error: unknown, res: import('express').Response) {
  const failure = error as NodeJS.ErrnoException;
  if (failure.code === 'ENOENT') {
    if (failure.syscall?.startsWith('spawn'))
      return res.status(503).json({
        code: 'QPDF_MISSING',
        error: 'Install qpdf or configure QPDF_BIN.',
      });
    return res.status(503).json({
      code: 'SOURCE_PDF_MISSING',
      error:
        'Place the supplied PDF in templates/source-statement.pdf or set STATEMENT_PDF.',
    });
  }
  throw error;
}
