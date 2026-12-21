import { expect, it } from 'vitest';
import { app } from '../src/app';
it('disables the Express fingerprint', () => {
  expect(app.disabled('x-powered-by')).toBe(true);
});
