import { downloadStatement, loadDefaults } from '../controllers/statement-pdf';
import { Router, json } from 'express';
import { summarizeStatement } from '../controllers/statement';

export const routes = Router();
routes.post(
  '/api/statements/summary',
  json({ limit: '256kb' }),
  summarizeStatement,
);

routes.post('/api/statements/pdf', json({ limit: '256kb' }), downloadStatement);

routes.get('/api/statements/defaults', loadDefaults);
