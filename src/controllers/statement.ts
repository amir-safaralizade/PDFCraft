import type { RequestHandler } from 'express';
import { summaryRequest, issues } from '../validators/statement-request';
import { calculateBalances } from '../services/balance.service';

export const summarizeStatement: RequestHandler = (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!req.is('application/json')) {
    res.status(415).json({ error: 'Expected application/json' });
    return;
  }
  const result = summaryRequest.safeParse(req.body);
  if (!result.success) {
    res.status(422).json({
      issues: issues(result.error),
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
