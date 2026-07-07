import { getDb } from './db.js';

async function fixOffGridPrices() {
    try {
        console.log('Fixing OFF_GRID template prices...');
        const db = await getDb();

        // Check OFF_GRID template items
        const [offGridItems] = await db.execute(`
            SELECT 
                qti.id,
                qti.material_id,
                m.name,
                m.category,
                m.price
            FROM quotation_template_items qti
            JOIN quotation_templates qt ON qt.id = qti.template_id
            JOIN materials m ON m.id = qti.material_id
            WHERE qt.code = 'OFF_GRID' AND qti.is_active = 1
            ORDER BY qti.sort_order
        `);
        
        console.log('\nOFF_GRID template items:');
        offGridItems.forEach(item => {
            console.log(`  - ${item.name} (${item.category}): ₹${item.price} (ID: ${item.material_id})`);
        });

        // Update OFF_GRID template items to use materials with actual prices
        console.log('\nUpdating OFF_GRID template items...');
        
        for (const item of offGridItems) {
            if (item.price == 0) {
                // Find a material with the same name that has a price
                const [priceMatch] = await db.execute(`
                    SELECT id, price
                    FROM materials
                    WHERE name = ? AND price > 0
                    ORDER BY price DESC
                    LIMIT 1
                `, [item.name]);
                
                if (priceMatch.length > 0) {
                    await db.execute(`
                        UPDATE quotation_template_items
                        SET material_id = ?
                        WHERE id = ?
                    `, [priceMatch[0].id, item.id]);
                    
                    console.log(`  Updated ${item.name}: old ID ${item.material_id} (₹${item.price}) -> new ID ${priceMatch[0].id} (₹${priceMatch[0].price})`);
                } else {
                    console.log(`  No price match found for ${item.name}`);
                }
            }
        }

        console.log('\nOFF_GRID template price fixing completed!');
    } catch (error) {
        console.error('Error fixing OFF_GRID prices:', error);
    } finally {
        process.exit(0);
    }
}

fixOffGridPrices();
