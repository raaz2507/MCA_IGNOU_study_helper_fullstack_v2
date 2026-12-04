import { env } from "./config/env.js";
import { initializeDatabase } from "./infrastructure/database/bootstrap.js";
import { seedDatabaseIfEmpty } from "./infrastructure/database/seed.js";
import { qbankDbSyncService } from "./modules/catalog/qbank-db-sync.service.js";
import { createApp } from "./app.js";

async function start() {
	await initializeDatabase();
	const seeded = await seedDatabaseIfEmpty();
	if (seeded) {
		console.log("Seeded initial IGNOU V2 programs, subjects, materials, and canonical questions.");
	}
	const syncResults = await qbankDbSyncService.syncAllAvailableSubjects();
	for (const r of syncResults) {
		if (r.syncedConcepts > 0) {
			console.log(`Synced Q-Bank ${r.subjectCode} -> SQLite (${r.syncedConcepts} concepts, ${r.syncedAnswers} answers).`);
		}
	}
	const app = createApp();
	app.listen(env.port, () => {
		console.log(`GyanPath V2 API listening on port ${env.port}`);
	});
}

start().catch((err) => {
	console.error("Failed to start API server:", err);
	process.exit(1);
});
