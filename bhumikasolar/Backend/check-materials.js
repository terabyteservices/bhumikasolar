import { getDb, ensureMaterialsSchema } from './db.js';

async function checkMaterials() {
    try {
        console.log('Checking materials...');
        const db = await getDb();
        await ensureMaterialsSchema(db);

        const normSql = "UPPER(REPLACE(REPLACE(REPLACE(category,' ',''),'-',''),'_',''))";

        // Show material categories (top 25)
        const [categories] = await db.execute(
            'SELECT category, COUNT(*) as cnt FROM materials GROUP BY category ORDER BY cnt DESC, category ASC LIMIT 25'
        );
        console.log('\nTop material categories (first 25):');
        categories.forEach(c => {
            console.log(`  - ${c.category}: ${c.cnt}`);
        });

        // Show examples of categories that look like Ata/Atta Chakki
        const [attaCats] = await db.execute(
            `SELECT id, name, category, gst, is_active AS isActive
             FROM materials
             WHERE category LIKE 'Atta%' OR category LIKE 'Aata%' OR category LIKE 'Ata%'
                OR ${normSql} LIKE 'ATTACHAKKI%' OR ${normSql} LIKE 'ATACHAKKI%' OR ${normSql} LIKE 'AATACHAKKI%'
             ORDER BY category ASC, name ASC
             LIMIT 20`
        );

        console.log('\nExample ATA/ATTA/AATA Chakki materials (max 20):');
        if (!attaCats.length) {
            console.log('  (none found)');
        } else {
            attaCats.forEach(m => {
                console.log(`  - [${m.isActive ? 'ACTIVE' : 'INACTIVE'}] ${m.name} | ${m.category} | GST ${m.gst}`);
            });
        }

        // Count what /api/quotation-templates/ATTA_CHAKKI would match
        const [attaCountRows] = await db.execute(
            `SELECT COUNT(*) as cnt
             FROM materials
             WHERE is_active = 1 AND (
               category LIKE 'Atta%' OR category LIKE 'Aata%'
               OR ${normSql} LIKE 'ATTACHAKKI%' OR ${normSql} LIKE 'ATACHAKKI%'
             )`
        );
        console.log(`\nATTA_CHAKKI filter matches active materials: ${attaCountRows?.[0]?.cnt ?? 0}`);

    } catch (error) {
        console.error('Error checking materials:', error);
    } finally {
        process.exit(0);
    }
}

checkMaterials();
