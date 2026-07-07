import { getDb } from './db.js';

async function seedPlantTypes() {
    try {
        console.log('Plant types are not in the new database schema. Skipping...');
        return { ok: true };
    } catch (error) {
        console.error('Error in seedPlantTypes:', error);
    } finally {
        process.exit(0);
    }
}

seedPlantTypes();
