import { getDb, ensureMaterialsSchema } from './db.js';
import { seedDefaultMaterialsAndTemplatesIfEmpty } from './seeds.js';

async function seedTemplates() {
    try {
        console.log('Seeding templates...');
        const db = await getDb();
        await ensureMaterialsSchema(db);

        // Templates and plant types are not in the new schema
        console.log('Materials schema ensured for templates');
        return { ok: true };
    } catch (error) {
        console.error('Error seeding templates:', error);
        throw error;
    }
}

seedTemplates().catch(console.error);
