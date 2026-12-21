import { Router, json } from 'express';
import { summarizeStatement } from '../controllers/statement';

export const routes = Router();
routes.post(
  '/api/statements/summary',
  json({ limit: '256kb' }),
  summarizeStatement,
);
