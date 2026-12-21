import 'dotenv/config';
const port = Number(process.env.PORT ?? 8130);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error('Invalid PORT');
export const config = { port };
