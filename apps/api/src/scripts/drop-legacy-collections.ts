import 'dotenv/config';
import { apiConfig } from '../config';
import { connectMongo } from '../core/database';

/** Collections written only by the removed /audit and /agents modules. */
export const LEGACY_COLLECTIONS = ['AuditConfig', 'AuditConfigVersion', 'AuditRun', 'agent_runs'] as const;

/**
 * Drops the legacy collections. Dry run by default; pass `--confirm` to actually drop.
 * Usage: npm run db:drop-legacy -w api [-- --confirm]
 */
async function main(): Promise<void> {
  const confirm = process.argv.includes('--confirm');
  const mongo = await connectMongo(apiConfig.mongoUri);
  try {
    const existing = new Set((await mongo.db.listCollections({}, { nameOnly: true }).toArray()).map((item) => item.name));
    for (const name of LEGACY_COLLECTIONS) {
      if (!existing.has(name)) {
        console.log(`${name}: not present`);
        continue;
      }
      const count = await mongo.db.collection(name).countDocuments();
      if (confirm) {
        await mongo.db.collection(name).drop();
        console.log(`${name}: dropped (${count} documents)`);
      } else {
        console.log(`${name}: ${count} documents, would be dropped`);
      }
    }
    if (!confirm) console.log('Dry run only. Re-run with --confirm to drop these collections.');
  } finally {
    await mongo.client.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
