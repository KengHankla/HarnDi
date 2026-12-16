import { join } from 'path';
import { createApp } from './app';

// Local only: listens on 127.0.0.1. Fake data only; the database file is git-ignored.
async function main(): Promise<void> {
  const dbPath = process.env.HARNDI_DB ?? join(process.cwd(), 'data', 'harndi-dev.sqlite');
  const rateLimitPerMinute = Number(process.env.HARNDI_RATE_LIMIT_PER_MIN ?? 120);
  const app = await createApp({ dbPath, rateLimitPerMinute });
  // Default 3101 (3000 is often taken by other local programs). The web proxy must use the same port.
  const port = Number(process.env.PORT ?? 3101);
  await app.listen(port, '127.0.0.1');
  console.log(`HarnDi API listening on http://127.0.0.1:${port}`);
}

void main();
