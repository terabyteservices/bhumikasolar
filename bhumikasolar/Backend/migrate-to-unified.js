import { getUnifiedDb, initializeUnifiedDatabase } from './unified-db.js';
import mysql from 'mysql2/promise';

// Connection to old databases
async function getOldDb(dbName) {
    return mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT || '3306'),
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: dbName,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
    });
}

async function migrateUsers() {
    console.log('🔄 Migrating users...');
    const unifiedDb = await getUnifiedDb();
    const oldDb = await getOldDb('solar');
    
    try {
        // Get users from old database
        const [oldUsers] = await oldDb.execute('SELECT * FROM users');
        
        for (const user of oldUsers) {
            await unifiedDb.execute(`
                INSERT IGNORE INTO users 
                (id, name, email, password_hash, role, agent_category, city, state, mobile, status, created_by_user_id, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                user.id,
                user.name,
                user.email,
                user.password_hash,
                user.role,
                user.agent_category,
                user.city,
                user.state,
                user.mobile,
                user.status,
                user.created_by_user_id,
                user.created_at,
                user.updated_at
            ]);
        }
        
        console.log(`✓ Migrated ${oldUsers.length} users`);
    } catch (error) {
        console.log('⚠️ Users migration failed or no users found:', error.message);
    }
    
    await oldDb.end();
}

async function migrateTeams() {
    console.log('🔄 Migrating teams...');
    const unifiedDb = await getUnifiedDb();
    const oldDb = await getOldDb('solar');
    
    try {
        // Get teams from old database
        const [oldTeams] = await oldDb.execute('SELECT * FROM teams');
        
        for (const team of oldTeams) {
            await unifiedDb.execute(`
                INSERT IGNORE INTO teams 
                (id, name, state, city, is_active, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `, [
                team.id,
                team.name,
                team.state,
                team.city,
                team.is_active,
                team.created_at,
                team.updated_at
            ]);
        }
        
        // Get team members
        const [teamMembers] = await oldDb.execute('SELECT * FROM team_members');
        
        for (const member of teamMembers) {
            await unifiedDb.execute(`
                INSERT IGNORE INTO team_members 
                (team_id, user_id, created_at)
                VALUES (?, ?, ?)
            `, [
                member.team_id,
                member.user_id,
                member.created_at
            ]);
        }
        
        console.log(`✓ Migrated ${oldTeams.length} teams and ${teamMembers.length} team members`);
    } catch (error) {
        console.log('⚠️ Teams migration failed or no teams found:', error.message);
    }
    
    await oldDb.end();
}

async function migrateLeads() {
    console.log('🔄 Migrating leads...');
    const unifiedDb = await getUnifiedDb();
    const oldDb = await getOldDb('solar');
    
    try {
        const [oldLeads] = await oldDb.execute('SELECT * FROM leads');
        
        for (const lead of oldLeads) {
            await unifiedDb.execute(`
                INSERT IGNORE INTO leads 
                (id, lead_code, name, phone, city, state, team_id, source, status, notes, next_follow_up_at, created_by_user_id, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                lead.id,
                lead.lead_code,
                lead.name,
                lead.phone,
                lead.city,
                lead.state || 'Uttarakhand', // Default state if null
                lead.team_id,
                lead.source,
                lead.status,
                lead.notes,
                lead.next_follow_up_at,
                lead.created_by_user_id,
                lead.created_at,
                lead.updated_at
            ]);
        }
        
        console.log(`✓ Migrated ${oldLeads.length} leads`);
    } catch (error) {
        console.log('⚠️ Leads migration failed or no leads found:', error.message);
    }
    
    await oldDb.end();
}

async function migrateMaterials() {
    console.log('🔄 Migrating materials...');
    const unifiedDb = await getUnifiedDb();
    const oldDb = await getOldDb('solar');
    
    try {
        // Get materials
        const [oldMaterials] = await oldDb.execute('SELECT * FROM materials');
        
        for (const material of oldMaterials) {
            await unifiedDb.execute(`
                INSERT IGNORE INTO materials 
                (id, name, category, price, gst_percent, is_active, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                material.id,
                material.name,
                material.category,
                material.price,
                material.gst_percent,
                material.is_active,
                material.created_at,
                new Date() // Set updated_at
            ]);
        }
        
        // Get material options
        const [materialOptions] = await oldDb.execute('SELECT * FROM material_options');
        
        for (const option of materialOptions) {
            await unifiedDb.execute(`
                INSERT IGNORE INTO material_options 
                (id, material_id, name, price, rate_per_watt, is_active, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                option.id,
                option.material_id,
                option.name,
                option.price || 0,
                option.rate_per_watt,
                option.is_active,
                option.created_at,
                new Date() // Set updated_at
            ]);
        }
        
        console.log(`✓ Migrated ${oldMaterials.length} materials and ${materialOptions.length} material options`);
    } catch (error) {
        console.log('⚠️ Materials migration failed or no materials found:', error.message);
    }
    
    await oldDb.end();
}

async function migrateProjects() {
    console.log('🔄 Migrating projects...');
    const unifiedDb = await getUnifiedDb();
    const oldDb = await getOldDb('solar');
    
    try {
        const [oldProjects] = await oldDb.execute('SELECT * FROM projects_store');
        
        for (const project of oldProjects) {
            const payload = typeof project.payload === 'string' ? JSON.parse(project.payload) : project.payload;
            
            await unifiedDb.execute(`
                INSERT IGNORE INTO projects 
                (id, project_code, customer_name, phone, email, city, state, workflow_type, system_type, current_step_code, status, quotation, payments, workflow_steps, pending_requests, created_by_user_id, assigned_team_id, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                project.id,
                project.project_code,
                project.customer_name,
                payload.phone || null,
                payload.email || null,
                payload.city || project.city,
                project.state,
                project.workflow_type,
                payload.quotation?.systemType || null,
                payload.currentStepCode || null,
                payload.status || 'PENDING',
                JSON.stringify(payload.quotation || {}),
                JSON.stringify(payload.payments || {}),
                JSON.stringify(payload.steps || []),
                JSON.stringify(payload.pendingRequests || []),
                null, // created_by_user_id - not available in old schema
                null, // assigned_team_id - not available in old schema
                project.created_at,
                project.updated_at
            ]);
        }
        
        console.log(`✓ Migrated ${oldProjects.length} projects`);
    } catch (error) {
        console.log('⚠️ Projects migration failed or no projects found:', error.message);
    }
    
    await oldDb.end();
}

async function migrateQuotationTemplates() {
    console.log('🔄 Migrating quotation templates...');
    const unifiedDb = await getUnifiedDb();
    const oldDb = await getOldDb('solar');
    
    try {
        // Get templates
        const [templates] = await oldDb.execute('SELECT * FROM quotation_templates');
        
        for (const template of templates) {
            await unifiedDb.execute(`
                INSERT IGNORE INTO quotation_templates 
                (id, code, name, is_active, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
            `, [
                template.id,
                template.code,
                template.name,
                template.is_active,
                template.created_at,
                new Date() // Set updated_at
            ]);
        }
        
        // Get template items
        const [templateItems] = await oldDb.execute('SELECT * FROM quotation_template_items');
        
        for (const item of templateItems) {
            await unifiedDb.execute(`
                INSERT IGNORE INTO quotation_template_items 
                (id, template_id, material_id, option_id, quantity, sort_order, is_active, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                item.id,
                item.template_id,
                item.material_id,
                item.option_id,
                item.quantity,
                item.sort_order,
                item.is_active,
                item.created_at,
                new Date() // Set updated_at
            ]);
        }
        
        console.log(`✓ Migrated ${templates.length} quotation templates and ${templateItems.length} template items`);
    } catch (error) {
        console.log('⚠️ Quotation templates migration failed or no templates found:', error.message);
    }
    
    await oldDb.end();
}

async function migrateLocations() {
    console.log('🔄 Migrating locations...');
    const unifiedDb = await getUnifiedDb();
    const oldDb = await getOldDb('solar');
    
    try {
        const [locations] = await oldDb.execute('SELECT * FROM locations');
        
        for (const location of locations) {
            await unifiedDb.execute(`
                INSERT IGNORE INTO locations 
                (id, state, city, team_id, team_name, is_active, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                location.id,
                location.state,
                location.city,
                location.team_id,
                location.team_name,
                location.is_active,
                location.created_at,
                new Date() // Set updated_at
            ]);
        }
        
        console.log(`✓ Migrated ${locations.length} locations`);
    } catch (error) {
        console.log('⚠️ Locations migration failed or no locations found:', error.message);
    }
    
    await oldDb.end();
}

async function extractWorkflowSteps() {
    console.log('🔄 Extracting workflow steps from projects...');
    const unifiedDb = await getUnifiedDb();
    
    try {
        const [projects] = await unifiedDb.execute('SELECT id, workflow_steps FROM projects WHERE workflow_steps IS NOT NULL');
        
        let totalSteps = 0;
        
        for (const project of projects) {
            const steps = typeof project.workflow_steps === 'string' ? JSON.parse(project.workflow_steps) : project.workflow_steps;
            
            if (Array.isArray(steps)) {
                for (const step of steps) {
                    const [stepId] = await unifiedDb.query('SELECT UUID() as id');
                    const id = stepId?.[0]?.[0]?.id;
                    
                    await unifiedDb.execute(`
                        INSERT IGNORE INTO workflow_steps 
                        (id, project_id, step_code, step_name, status, notes, assigned_to_user_id, completed_at, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    `, [
                        id,
                        project.id,
                        step.stepCode,
                        step.stepName || step.stepCode,
                        step.status,
                        step.notes || null,
                        step.assignedTo || null,
                        step.updatedAt || null,
                        step.createdAt || new Date(),
                        step.updatedAt || new Date()
                    ]);
                    
                    totalSteps++;
                }
            }
        }
        
        console.log(`✓ Extracted ${totalSteps} workflow steps from ${projects.length} projects`);
    } catch (error) {
        console.log('⚠️ Workflow steps extraction failed:', error.message);
    }
}

async function runMigration() {
    console.log('🚀 Starting migration to unified database...');
    
    try {
        // Initialize unified database
        await initializeUnifiedDatabase();
        
        // Run migrations in order
        await migrateUsers();
        await migrateTeams();
        await migrateLocations();
        await migrateLeads();
        await migrateMaterials();
        await migrateQuotationTemplates();
        await migrateProjects();
        await extractWorkflowSteps();
        
        console.log('🎉 Migration completed successfully!');
        console.log('');
        console.log('📋 Summary of unified database tables:');
        console.log('1. users - User and employee management');
        console.log('2. teams - Team management');
        console.log('3. team_members - Team member relationships');
        console.log('4. locations - Team locations');
        console.log('5. leads - Lead management');
        console.log('6. projects - Project and workflow management');
        console.log('7. workflow_steps - Individual workflow steps');
        console.log('8. materials - Materials with pricing');
        console.log('9. material_options - Material options and variants');
        console.log('10. quotations - Quotation management');
        console.log('11. plant_types - System type definitions');
        console.log('12. quotation_templates - Quotation templates');
        console.log('13. quotation_template_items - Template items');
        console.log('');
        console.log('🔧 Update your .env file to use DB_NAME=solar_unified');
        
    } catch (error) {
        console.error('❌ Migration failed:', error);
        process.exit(1);
    }
}

// Run migration if this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
    runMigration();
}

export { runMigration };
