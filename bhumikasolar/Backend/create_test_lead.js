import { getDb } from './db.js';

async function createTestLead() {
  try {
    const db = await getDb();
    
    // Create a test lead with created_by_user_id set
    const [result] = await db.execute(`
      INSERT INTO projects (customer_name, email, address, city, state, mobile, assigned_team_id, sales_person, source, status, created_by_user_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      'Test Customer',
      'test@example.com',
      '123 Test Street',
      'Test City',
      'Test State',
      '9999999999',
      null,
      '26',
      'website',
      'LEAD',
      '26'  // created_by_user_id pointing to user id 26
    ]);
    
    console.log('Test lead created with ID:', result.insertId);
    
    // Verify the created lead
    const [rows] = await db.execute('SELECT * FROM projects WHERE id = ?', [result.insertId]);
    console.log('Created lead:');
    console.table(rows);
  } catch (e) {
    console.error('Create test lead failed:', e.message);
  }
  process.exit(0);
}

createTestLead();
