import type { RequestHandler } from 'express';
import { statementSchema } from '../validators/statement';
import { calculateBalances } from '../services/balance.service';

export const summarizeStatement: RequestHandler = (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!req.is('application/json')) {
    res.status(415).json({ error: 'Expected application/json' });
    return;
  }
  const result = statementSchema.safeParse(req.body);
  if (!result.success) {
    res.status(422).json({
      issues: result.error.issues.map(({ path, message }) => ({
        path,
        message,
      })),
    });
    return;
  }
  try {
    res.json(calculateBalances(result.data));
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    res.status(422).json({
      issues: [
        { path: [], message: 'Balance or total exceeds the supported range' },
      ],
    });
  }
};
