import { getDb, ensureMaterialsSchema } from './db.js';

async function fixTemplatePrices() {
    try {
        console.log('Template prices fixing is not applicable for the new schema. Only materials schema ensured...');
        const db = await getDb();
        await ensureMaterialsSchema(db);
        return { ok: true };
    } catch (error) {
        console.error('Error fixing template prices:', error);
    } finally {
        process.exit(0);
    }
}

fixTemplatePrices();
