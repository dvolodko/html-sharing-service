import { config } from './config.js';
import { connectDb } from './db.js';
import { createApp } from './app.js';

async function main() {
  const cfg = config();
  await connectDb(cfg.mongoUri);
  const app = createApp();
  app.listen(cfg.port, () => {
    console.log(`HTML Share API on :${cfg.port}`);
    console.log(`  app origin:     ${cfg.appOrigin}`);
    console.log(`  content origin: ${cfg.contentOrigin}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
