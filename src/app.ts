import { resolve } from 'node:path';
import express from 'express';
import { routes } from './routes';
import { errorHandler } from './middlewares/error';
export const app = express();
app.disable('x-powered-by');
app.use(routes);
app.use(express.static(resolve(__dirname, '../public')));
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});
app.use(errorHandler);
