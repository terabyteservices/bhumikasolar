import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

function requireEnvOptional(name, fallback = '') {
  const v = process.env[name] || fallback;
  return v;
}

function requireEnv(name) {
  const v = process.env[name];
  if (!v) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return v;
}

let pool;

async function getUnifiedDb() {
  if (pool) return pool;
  pool = mysql.createPool({
    host: requireEnvOptional('DB_HOST', 'localhost'),
    port: Number(requireEnvOptional('DB_PORT', '3306')),
    user: requireEnvOptional('DB_USER', 'root'),
    password: requireEnvOptional('DB_PASSWORD', ''),
    database: requireEnvOptional('DB_NAME', 'solar_unified'),
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
  });
  return pool;
}

// ----------------------------------------------------
// Unified Database Schema - 10 Core Tables
// ----------------------------------------------------

async function ensureColumnExists(db, { tableName, columnName, columnTypeSql }) {
  const [rows] = await db.execute(
    `SELECT COUNT(*) AS cnt
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND COLUMN_NAME = ?`,
    [tableName, columnName]
  );
  const cnt = Number(Array.isArray(rows) ? rows?.[0]?.cnt : 0);
  if (cnt > 0) return;
  await db.execute(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnTypeSql}`);
}

// 1. Users Table (merged users + employee management)
async function ensureUsersTable(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id CHAR(36) PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      email VARCHAR(190) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      role ENUM('ADMIN','MANAGER','CALLING_TEAM','SALES_PERSON','ACCOUNTS','AGENT','INSTALLER') NOT NULL,
      agent_category VARCHAR(40) NULL,
      mobile VARCHAR(20) NULL,
      team_id CHAR(36) NULL,
      status ENUM('ACTIVE','INACTIVE') NOT NULL DEFAULT 'ACTIVE',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_role (role),
      INDEX idx_status (status),
      INDEX idx_team_id (team_id),
      CONSTRAINT fk_users_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE SET NULL
    )
  `);
}

// 2. Teams Table (team management)
async function ensureTeamsTable(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS teams (
      id CHAR(36) PRIMARY KEY,
      name VARCHAR(140) NOT NULL,
      state VARCHAR(80) NULL,
      city VARCHAR(80) NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_city (city),
      INDEX idx_state (state),
      INDEX idx_is_active (is_active)
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS team_members (
      team_id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (team_id, user_id),
      CONSTRAINT fk_team_members_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
      CONSTRAINT fk_team_members_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
}

// 5. Leads Table
async function ensureLeadsTable(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS leads (
      id CHAR(36) PRIMARY KEY,
      lead_code VARCHAR(40) NOT NULL UNIQUE,
      name VARCHAR(160) NOT NULL,
      phone VARCHAR(30) NOT NULL,
      city VARCHAR(80) NULL,
      state VARCHAR(80) NULL,
      team_id CHAR(36) NULL,
      source VARCHAR(80) NULL,
      status ENUM('NEW','CONTACTED','QUALIFIED','LOST') NOT NULL DEFAULT 'NEW',
      notes TEXT NULL,
      next_follow_up_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_leads_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE SET NULL,
      INDEX idx_status (status),
      INDEX idx_city (city),
      INDEX idx_state (state),
      INDEX idx_team_id (team_id)
    )
  `);
}

// 4. Projects Table (merged projects + project workflow)
async function ensureProjectsTable(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS projects (
      id CHAR(36) PRIMARY KEY,
      project_code VARCHAR(40) NOT NULL UNIQUE,
      customer_name VARCHAR(160) NOT NULL,
      phone VARCHAR(30) NULL,
      email VARCHAR(120) NULL,
      city VARCHAR(80) NOT NULL,
      state ENUM('Uttarakhand','Uttar Pradesh','Other') NOT NULL,
      workflow_type ENUM('NON_LOAN','LOAN','CASH') NOT NULL,
      system_type ENUM('ON_GRID','OFF_GRID','HYBRID','ATTA_CHAKKI','COMMERCIAL') NULL,
      current_step_code VARCHAR(50) NULL,
      status ENUM('PENDING','ONGOING','COMPLETED','CANCELLED') NOT NULL DEFAULT 'PENDING',
      quotation JSON NULL,
      payments JSON NULL,
      workflow_steps JSON NULL,
      pending_requests JSON NULL,
      assigned_team_id CHAR(36) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_projects_team FOREIGN KEY (assigned_team_id) REFERENCES teams(id) ON DELETE SET NULL,
      INDEX idx_customer_name (customer_name),
      INDEX idx_city (city),
      INDEX idx_state (state),
      INDEX idx_workflow_type (workflow_type),
      INDEX idx_system_type (system_type),
      INDEX idx_status (status),
      INDEX idx_current_step_code (current_step_code),
      INDEX idx_assigned_team_id (assigned_team_id),

          )
  `);

  }

// 5. Materials Table (materials + options)
async function ensureMaterialsTable(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS materials (
      id CHAR(36) PRIMARY KEY,
      name VARCHAR(200) NOT NULL,
      category VARCHAR(80) NOT NULL,
      price DECIMAL(12,2) NOT NULL DEFAULT 0,
      gst_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_category (category),
      INDEX idx_is_active (is_active),
      INDEX idx_price (price)
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS material_options (
      id CHAR(36) PRIMARY KEY,
      material_id CHAR(36) NOT NULL,
      name VARCHAR(120) NOT NULL,
      price DECIMAL(12,2) NULL DEFAULT 0,
      rate_per_watt DECIMAL(10,2) NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_material_options_material FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE,
      INDEX idx_material_id (material_id),
      INDEX idx_is_active (is_active)
    )
  `);
}

// 6. Quotations Table
async function ensureQuotationsTable(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS quotations (
      id CHAR(36) PRIMARY KEY,
      project_id CHAR(36) NOT NULL,
      quotation_number VARCHAR(40) NOT NULL UNIQUE,
      system_type ENUM('ON_GRID','OFF_GRID','HYBRID','ATTA_CHAKKI','COMMERCIAL') NOT NULL,
      total_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      gst_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      final_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      discount_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
      discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      status ENUM('DRAFT','SENT','APPROVED','REJECTED','ACCEPTED') NOT NULL DEFAULT 'DRAFT',
      items JSON NULL,
      terms TEXT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_quotations_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      INDEX idx_project_id (project_id),
      INDEX idx_quotation_number (quotation_number),
      INDEX idx_system_type (system_type),
      INDEX idx_status (status)
    )
  `);
}

// 7. Plant Types Table (for system types)
async function ensurePlantTypesTable(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS plant_types (
      id CHAR(36) PRIMARY KEY,
      code VARCHAR(64) NOT NULL UNIQUE,
      name VARCHAR(120) NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_code (code),
      INDEX idx_is_active (is_active)
    )
  `);
}

// 8. Quotation Templates Table
async function ensureQuotationTemplatesTable(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS quotation_templates (
      id CHAR(36) PRIMARY KEY,
      code ENUM('ON_GRID','OFF_GRID','HYBRID','ATTA_CHAKKI','COMMERCIAL') NOT NULL UNIQUE,
      name VARCHAR(120) NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_code (code),
      INDEX idx_is_active (is_active)
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS quotation_template_items (
      id CHAR(36) PRIMARY KEY,
      template_id CHAR(36) NOT NULL,
      material_id CHAR(36) NOT NULL,
      option_id CHAR(36) NULL,
      quantity DECIMAL(12,3) NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_qti_template FOREIGN KEY (template_id) REFERENCES quotation_templates(id) ON DELETE CASCADE,
      CONSTRAINT fk_qti_material FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE RESTRICT,
      CONSTRAINT fk_qti_option FOREIGN KEY (option_id) REFERENCES material_options(id) ON DELETE SET NULL,
      INDEX idx_template_id (template_id),
      INDEX idx_material_id (material_id),
      INDEX idx_option_id (option_id),
      INDEX idx_sort_order (sort_order),
      INDEX idx_is_active (is_active)
    )
  `);
}

// 9. Workflow Steps Table (for project workflow management)
async function ensureWorkflowStepsTable(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS workflow_steps (
      id CHAR(36) PRIMARY KEY,
      project_id CHAR(36) NOT NULL,
      step_code VARCHAR(50) NOT NULL,
      step_name VARCHAR(120) NOT NULL,
      status ENUM('PENDING','YES','NO','LATER','ISSUE') NOT NULL DEFAULT 'PENDING',
      notes TEXT NULL,
      assigned_to_user_id CHAR(36) NULL,
      completed_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_workflow_steps_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      CONSTRAINT fk_workflow_steps_assigned_to FOREIGN KEY (assigned_to_user_id) REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE KEY uniq_project_step (project_id, step_code),
      INDEX idx_project_id (project_id),
      INDEX idx_step_code (step_code),
      INDEX idx_status (status),
      INDEX idx_assigned_to_user_id (assigned_to_user_id)
    )
  `);
}

// 10. Locations Table (for team locations)
async function ensureLocationsTable(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS locations (
      id CHAR(36) PRIMARY KEY,
      state VARCHAR(80) NOT NULL,
      city VARCHAR(80) NOT NULL,
      team_id CHAR(36) NULL,
      team_name VARCHAR(140) NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_state_city (state, city),
      CONSTRAINT fk_locations_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE SET NULL,
      INDEX idx_state (state),
      INDEX idx_city (city),
      INDEX idx_team_id (team_id),
      INDEX idx_is_active (is_active)
    )
  `);
}

// Initialize all tables
async function initializeUnifiedDatabase() {
  const db = await getUnifiedDb();

  console.log('Initializing unified database schema...');

  await ensureUsersTable(db);
  console.log('✓ Users table created');

  await ensureTeamsTable(db);
  console.log('✓ Teams table created');

  await ensureLocationsTable(db);
  console.log('✓ Locations table created');

  await ensurePlantTypesTable(db);
  console.log('✓ Plant types table created');

  await ensureMaterialsTable(db);
  console.log('✓ Materials table created');

  await ensureQuotationTemplatesTable(db);
  console.log('✓ Quotation templates table created');

  await ensureLeadsTable(db);
  console.log('✓ Leads table created');

  await ensureProjectsTable(db);
  console.log('✓ Projects table created');

  await ensureQuotationsTable(db);
  console.log('✓ Quotations table created');

  await ensureWorkflowStepsTable(db);
  console.log('✓ Workflow steps table created');

  console.log('🎉 Unified database initialization complete!');
}

// Seed default data
async function seedDefaultData() {
  const db = await getUnifiedDb();

  console.log('Seeding default data...');

  // Seed plant types
  const plantTypes = [
    { code: 'ON_GRID', name: 'On-Grid' },
    { code: 'OFF_GRID', name: 'Off-Grid' },
    { code: 'HYBRID', name: 'Hybrid' },
    { code: 'ATTA_CHAKKI', name: 'Aata Chakki' },
    { code: 'COMMERCIAL', name: 'Commercial' }
  ];

  for (const pt of plantTypes) {
    const [idRows] = await db.query('SELECT UUID() as id');
    const id = idRows?.[0]?.[0]?.id;
    await db.execute(
      'INSERT IGNORE INTO plant_types (id, code, name, is_active) VALUES (?, ?, ?, 1)',
      [id, pt.code, pt.name]
    );
  }
  console.log('✓ Plant types seeded');

  // Seed default admin user (password: admin123)
  const [adminIdRows] = await db.query('SELECT UUID() as id');
  const adminId = adminIdRows?.[0]?.[0]?.id;
  await db.execute(`
        INSERT IGNORE INTO users (id, name, email, password_hash, role, status) 
        VALUES (?, 'System Admin', 'admin@solar.com', '$2b$10$rOzJqQjQjQjQjQjQjQjQjOzJqQjQjQjQjQjQjQjQjQjQjQjQjQjQjQjQ', 'ADMIN', 'ACTIVE')
    `, [adminId]);
  console.log('✓ Default admin user seeded');

  console.log('🎉 Default data seeding complete!');
}

export {
  getUnifiedDb,
  initializeUnifiedDatabase,
  seedDefaultData,
  ensureColumnExists
};
