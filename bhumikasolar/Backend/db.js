
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '.env.local') });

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

async function getDb() {
  if (pool) return pool;
  pool = mysql.createPool({
    host: requireEnvOptional('DB_HOST', 'localhost'),
    port: Number(requireEnvOptional('DB_PORT', '3306')),
    user: requireEnvOptional('DB_USER', 'root'),
    password: requireEnvOptional('DB_PASSWORD', ''),
    database: requireEnvOptional('DB_NAME', 'solar'),
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
  });
  return pool;
}

// ----------------------------------------------------
// Schema Helpers (Shared across modules)
// ----------------------------------------------------

async function ensureColumnNullable(db, { tableName, columnName }) {
  const [rows] = await db.execute(
    `SELECT IS_NULLABLE AS isNullable
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND LOWER(TABLE_NAME) = LOWER(?)
       AND LOWER(COLUMN_NAME) = LOWER(?)`,
    [tableName, columnName]
  );
  const isNullable = String(Array.isArray(rows) ? rows?.[0]?.isNullable : '').toLowerCase() === 'yes';
  if (isNullable) return;
  await db.execute(`ALTER TABLE ${tableName} MODIFY COLUMN ${columnName} VARCHAR(255) DEFAULT NULL`);
}

async function ensureColumnExists(db, { tableName, columnName, columnTypeSql }) {
  const [rows] = await db.execute(
    `SELECT COUNT(*) AS cnt
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND LOWER(TABLE_NAME) = LOWER(?)
       AND LOWER(COLUMN_NAME) = LOWER(?)`,
    [tableName, columnName]
  );
  const cnt = Number(Array.isArray(rows) ? rows?.[0]?.cnt : 0);
  if (cnt > 0) return;
  await db.execute(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnTypeSql}`);
}

async function ensureColumnDropped(db, { tableName, columnName }) {
  const [rows] = await db.execute(
    `SELECT COUNT(*) AS cnt
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND LOWER(TABLE_NAME) = LOWER(?)
       AND LOWER(COLUMN_NAME) = LOWER(?)`,
    [tableName, columnName]
  );
  const cnt = Number(Array.isArray(rows) ? rows?.[0]?.cnt : 0);
  if (cnt === 0) return;
  await db.execute(`ALTER TABLE ${tableName} DROP COLUMN ${columnName}`);
}

async function ensureColumnType(db, { tableName, columnName, desiredSqlType }) {
  const [rows] = await db.execute(
    `SELECT DATA_TYPE AS dataType
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND LOWER(TABLE_NAME) = LOWER(?)
       AND LOWER(COLUMN_NAME) = LOWER(?)
     LIMIT 1`,
    [tableName, columnName]
  );
  const dataType = String(Array.isArray(rows) ? rows?.[0]?.dataType : '').toLowerCase();
  if (!dataType) return;
  const desired = String(desiredSqlType).trim().toLowerCase();
  if (desired.includes('longtext') && dataType === 'longtext') return;
  if (desired.includes('text') && dataType === 'text') return;
  if (desired.includes('varchar') && dataType === 'varchar') return;
  await db.execute(`ALTER TABLE ${tableName} MODIFY COLUMN ${columnName} ${desiredSqlType}`);
}

async function ensureRoleColumnFlexible(db) {
  const [rows] = await db.execute(
    `SELECT DATA_TYPE AS dataType, COLUMN_TYPE AS columnType
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'users'
       AND COLUMN_NAME = 'role'
     LIMIT 1`
  );
  const dataType = String(Array.isArray(rows) ? rows?.[0]?.dataType : '').toLowerCase();
  if (dataType === 'enum') {
    await db.execute(`ALTER TABLE users MODIFY COLUMN role VARCHAR(50) NULL`);
  }
}

async function ensureProjectSourceColumnFlexible(db) {
  const [rows] = await db.execute(
    `SELECT DATA_TYPE AS dataType
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'projects'
       AND COLUMN_NAME = 'source'
     LIMIT 1`
  );
  const dataType = String(Array.isArray(rows) ? rows?.[0]?.dataType : '').toLowerCase();
  if (dataType === 'enum') {
    await db.execute('ALTER TABLE projects MODIFY COLUMN source VARCHAR(100) NULL');
  }
}

async function ensureUsersSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id INT(10) UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255) DEFAULT NULL,
      password VARCHAR(255) NOT NULL,
      role ENUM('Owner','Admin','Manager','Salesman') DEFAULT 'Salesman',
      status ENUM('Active','Inactive') DEFAULT 'Active',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
      agent_category VARCHAR(100) DEFAULT NULL,
      mobile VARCHAR(20) DEFAULT NULL
    )
  `);

  await ensureRoleColumnFlexible(db);

  // Make email column nullable for existing tables
  await ensureColumnNullable(db, { tableName: 'users', columnName: 'email' });

  // Cleanup: Delete deprecated columns in favor of user_assignments table
  await ensureColumnDropped(db, { tableName: 'users', columnName: 'state' });
  await ensureColumnDropped(db, { tableName: 'users', columnName: 'city' });
  await ensureColumnDropped(db, { tableName: 'users', columnName: 'states' });
  await ensureColumnDropped(db, { tableName: 'users', columnName: 'cities' });

  await ensureColumnDropped(db, { tableName: 'users', columnName: 'team_id' });
}

async function ensureTeamsSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS teams (
      id INT(10) UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(150) NOT NULL,
      city VARCHAR(100) DEFAULT NULL,
      state VARCHAR(100) DEFAULT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_team_name (name)
    )
  `);
}

async function ensureTeamMembersSchema(db) {
  // ensureTeamMembersSchema logic moved to ensureUserAssignmentsSchema to avoid duplicates
}

async function ensureUserAssignmentsSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS user_assignments (
      id INT(10) UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      user_id INT(10) UNSIGNED NOT NULL,
      role VARCHAR(50) NOT NULL,
      state VARCHAR(100) DEFAULT NULL,
      city VARCHAR(100) DEFAULT NULL,
      agent_categories JSON DEFAULT NULL,
      team_id INT(10) UNSIGNED DEFAULT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY idx_assign_user (user_id),
      KEY idx_assign_team (team_id)
    )
  `);
}

async function ensureProjectsSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS projects (
      id INT(10) UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      customer_name VARCHAR(150) NOT NULL,
      email VARCHAR(255) DEFAULT NULL,
      address VARCHAR(500) DEFAULT NULL,
      city VARCHAR(100) DEFAULT NULL,
      state VARCHAR(100) DEFAULT NULL,
      mobile VARCHAR(20) DEFAULT NULL,
      assigned_team_id INT(10) UNSIGNED DEFAULT NULL,
      source ENUM('website','referral','facebook','google','agent','other') DEFAULT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY idx_project_mobile (mobile),
      KEY idx_project_team (assigned_team_id),
      CONSTRAINT fk_projects_team FOREIGN KEY (assigned_team_id) REFERENCES teams(id) ON DELETE SET NULL
    )
  `);

  await ensureProjectSourceColumnFlexible(db);

  await ensureColumnExists(db, { tableName: 'projects', columnName: 'email', columnTypeSql: 'VARCHAR(255) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'projects', columnName: 'address', columnTypeSql: 'VARCHAR(500) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'projects', columnName: 'state', columnTypeSql: 'VARCHAR(100) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'projects', columnName: 'sales_person', columnTypeSql: 'VARCHAR(255) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'projects', columnName: 'created_by_user_id', columnTypeSql: 'INT(10) UNSIGNED DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'projects', columnName: 'lead_type', columnTypeSql: 'VARCHAR(100) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'projects', columnName: 'referred_by', columnTypeSql: 'VARCHAR(255) DEFAULT NULL' });

  // Add status column for lead/project tracking
  await ensureColumnExists(db, { tableName: 'projects', columnName: 'status', columnTypeSql: "ENUM('LEAD','PROJECT') DEFAULT 'LEAD'" });

  // Add execution_status column for project progress tracking
  // PENDING = Default / No advance payment
  // ONGOING = Advance payment received
  // COMPLETED = All steps finished
  await ensureColumnExists(db, { tableName: 'projects', columnName: 'execution_status', columnTypeSql: "ENUM('PENDING','ONGOING','COMPLETED') DEFAULT 'PENDING'" });

  // Add workflow_type and capacity_kw if they exist in your schema
  await ensureColumnExists(db, { tableName: 'projects', columnName: 'workflow_type', columnTypeSql: "ENUM('NON_LOAN','LOAN','CASH') DEFAULT NULL" });
  await ensureColumnExists(db, { tableName: 'projects', columnName: 'capacity_kw', columnTypeSql: 'DECIMAL(10,2) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'projects', columnName: 'pending_requests', columnTypeSql: 'JSON DEFAULT NULL' });

  
  // Drop obsolete columns (keep these)
  await ensureColumnDropped(db, { tableName: 'projects', columnName: 'lead_status' });
  await ensureColumnDropped(db, { tableName: 'projects', columnName: 'notes' });
  await ensureColumnDropped(db, { tableName: 'projects', columnName: 'next_follow_up_at' });
}

async function ensureQuotationsSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS quotations (
      id INT(10) UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      lead_id INT(10) UNSIGNED NOT NULL,
      version INT(11) DEFAULT 1,
      total_amount DECIMAL(15,2) DEFAULT 0.00,
      pdf_url VARCHAR(255) DEFAULT NULL,
      status ENUM('Draft','Shared','Accepted','Rejected') DEFAULT 'Draft',
      generated_by INT(10) UNSIGNED NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      KEY fk_quotations_lead (lead_id),
      KEY fk_quotations_user (generated_by),
      CONSTRAINT fk_quotations_lead FOREIGN KEY (lead_id) REFERENCES projects(id) ON DELETE CASCADE,
      CONSTRAINT fk_quotations_user FOREIGN KEY (generated_by) REFERENCES users(id)
    )
  `);
}

async function ensureMaterialsSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS materials (
      id INT(10) UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(200) NOT NULL,
      category VARCHAR(80) NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await ensureColumnExists(db, { tableName: 'materials', columnName: 'gst', columnTypeSql: 'DECIMAL(5,2) NOT NULL DEFAULT 0' });
  await ensureColumnExists(db, { tableName: 'materials', columnName: 'quantity', columnTypeSql: 'INT NOT NULL DEFAULT 1' });

  await db.execute(`
    CREATE TABLE IF NOT EXISTS material_options (
      id INT(10) UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      material_id INT(10) UNSIGNED NOT NULL,
      name VARCHAR(120) NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      price DECIMAL(12,2) DEFAULT NULL,
      rate_per_watt DECIMAL(10,2) DEFAULT NULL,
      KEY fk_material_options_material (material_id),
      CONSTRAINT fk_material_options_material FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
    )
  `);
}

async function ensureProjectExecutionSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS project_execution (
        id INT(10) UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        project_id INT(10) UNSIGNED NOT NULL UNIQUE,

        site_survey_done ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL,
        quotation_generated ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL,

        registration_done ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL,
        ppa_va_prepared ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL,
        ppa_va_notary_done ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL,
        va_portal_uploaded ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL,
        ppa_signed_received ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL,
        ppa_saved_client_folder ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL,

        advance_payment_verified ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL,
        meter_paper_ready ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL,
        material_dispatch ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL,
        accounts_approval ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL,

        plant_installation_date ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL,
        plant_installation_technician_name VARCHAR(255) DEFAULT NULL,
        plant_inspection_done ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL,
        meter_receipt_generated ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL,
        meter_installed ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL,

        final_payment_received ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL,
        inc_details_checked VARCHAR(50) DEFAULT NULL,
        jir_submitted VARCHAR(50) DEFAULT NULL,
        subsidy_redeemed VARCHAR(50) DEFAULT NULL,

        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  await ensureColumnExists(db, { tableName: 'project_execution', columnName: 'advance_amount_received', columnTypeSql: 'DECIMAL(12,2) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_execution', columnName: 'advance_payment_mode', columnTypeSql: 'VARCHAR(50) DEFAULT NULL' });

  await ensureColumnExists(db, { tableName: 'project_execution', columnName: 'payment_80_status', columnTypeSql: "ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL" });
  await ensureColumnExists(db, { tableName: 'project_execution', columnName: 'special_approval_granted', columnTypeSql: "ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL" });
  await ensureColumnExists(db, { tableName: 'project_execution', columnName: 'cash_10_verified', columnTypeSql: "ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL" });
  await ensureColumnExists(db, { tableName: 'project_execution', columnName: 'loan_disbursement_60_verified', columnTypeSql: "ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL" });
  await ensureColumnExists(db, { tableName: 'project_execution', columnName: 'loan_second_installment_verified', columnTypeSql: "ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL" });
  await ensureColumnExists(db, { tableName: 'project_execution', columnName: 'loan_payment_30_verified', columnTypeSql: "ENUM('Yes', 'No', 'Later', 'Issue', 'Remarks') DEFAULT NULL" });

  // Older DBs might not have this column even though it's used by the workflow.
  await ensureColumnExists(db, { tableName: 'project_execution', columnName: 'inc_details_checked', columnTypeSql: 'VARCHAR(50) DEFAULT NULL' });

  await ensureColumnExists(db, { tableName: 'project_execution', columnName: 'plant_installation_technician_name', columnTypeSql: 'VARCHAR(255) DEFAULT NULL' });

  // Cleanup and ensure uniqueness if not already done
  await ensureExecutionUniqueConstraint(db);
}

async function ensureExecutionUniqueConstraint(db) {
  try {
    // 1. Clean up duplicate rows - keep the latest one for each project
    await db.execute(`
        DELETE e1 FROM project_execution e1
        INNER JOIN project_execution e2 
        WHERE e1.project_id = e2.project_id 
        AND e1.id < e2.id
    `);

    // 2. Try to add UNIQUE constraint to project_id if it doesn't exist
    const [indexes] = await db.execute(`
        SHOW INDEX FROM project_execution WHERE Column_name = 'project_id' AND Non_unique = 0
    `);

    if (Array.isArray(indexes) && indexes.length === 0) {
      console.log('[DB] Adding unique constraint to project_execution.project_id');
      await db.execute('ALTER TABLE project_execution ADD UNIQUE KEY uq_project_execution_project_id (project_id)');
    }
  } catch (error) {
    console.warn('[DB] Error ensuring execution uniqueness:', error.message);
  }
}


async function ensureProjectSurveysSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS project_surveys (
      id INT AUTO_INCREMENT PRIMARY KEY,
      project_id INT(10) UNSIGNED NOT NULL,

      payment_type VARCHAR(50) DEFAULT NULL,

      aadhaar_number VARCHAR(50) DEFAULT NULL,
      pan_number VARCHAR(50) DEFAULT NULL,

      aadhaar_card VARCHAR(255) DEFAULT NULL,
      pan_card VARCHAR(255) DEFAULT NULL,
      electricity_bill VARCHAR(255) DEFAULT NULL,
      bank_passbook VARCHAR(255) DEFAULT NULL,
      google_location VARCHAR(255) DEFAULT NULL,
      plant_type VARCHAR(255) DEFAULT NULL,

      roof_type VARCHAR(255) DEFAULT NULL,
      roof_area VARCHAR(255) DEFAULT NULL,
      roof_direction VARCHAR(255) DEFAULT NULL,
      monthly_units VARCHAR(255) DEFAULT NULL,
      system_capacity VARCHAR(255) DEFAULT NULL,
      
      final_quotation_pdf VARCHAR(1000) DEFAULT NULL,

      customer_site_pictures TEXT DEFAULT NULL,

      customer_sign LONGTEXT DEFAULT NULL,

      custom_structure_remarks TEXT DEFAULT NULL,

      building_floors VARCHAR(50) DEFAULT NULL,
      site_dimension_length VARCHAR(50) DEFAULT NULL,
      site_dimension_width VARCHAR(50) DEFAULT NULL,
      site_dimension_unit VARCHAR(20) DEFAULT NULL,

      advance_amount_received DECIMAL(12,2) DEFAULT NULL,
      advance_payment_mode VARCHAR(50) DEFAULT NULL,

      latitude VARCHAR(50) DEFAULT NULL,
      longitude VARCHAR(50) DEFAULT NULL,

      draft_remarks TEXT DEFAULT NULL,

      digital_signature LONGTEXT DEFAULT NULL,
      other_documents LONGTEXT DEFAULT NULL,

      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'payment_type', columnTypeSql: 'VARCHAR(50) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'aadhaar_number', columnTypeSql: 'VARCHAR(50) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'pan_number', columnTypeSql: 'VARCHAR(50) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'aadhaar_card', columnTypeSql: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'aadhaar_card_front', columnTypeSql: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'aadhaar_card_back', columnTypeSql: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'witness_aadhaar_card_front', columnTypeSql: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'witness_aadhaar_card_back', columnTypeSql: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'pan_card', columnTypeSql: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'electricity_bill', columnTypeSql: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'bank_passbook', columnTypeSql: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'google_location', columnTypeSql: 'VARCHAR(255) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'plant_type', columnTypeSql: 'VARCHAR(255) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'roof_type', columnTypeSql: 'VARCHAR(255) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'roof_area', columnTypeSql: 'VARCHAR(255) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'roof_direction', columnTypeSql: 'VARCHAR(255) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'monthly_units', columnTypeSql: 'VARCHAR(255) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'system_capacity', columnTypeSql: 'VARCHAR(255) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'final_quotation_pdf', columnTypeSql: 'VARCHAR(1000) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'customer_site_pictures', columnTypeSql: 'TEXT DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'customer_sign', columnTypeSql: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'custom_structure_remarks', columnTypeSql: 'TEXT DEFAULT NULL' });

  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'building_floors', columnTypeSql: 'VARCHAR(50) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'site_dimension_length', columnTypeSql: 'VARCHAR(50) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'site_dimension_width', columnTypeSql: 'VARCHAR(50) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'site_dimension_unit', columnTypeSql: 'VARCHAR(20) DEFAULT NULL' });

  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'advance_amount_received', columnTypeSql: 'DECIMAL(12,2) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'advance_payment_mode', columnTypeSql: 'VARCHAR(50) DEFAULT NULL' });

  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'latitude', columnTypeSql: 'VARCHAR(50) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'longitude', columnTypeSql: 'VARCHAR(50) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'draft_remarks', columnTypeSql: 'TEXT DEFAULT NULL' });

  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'digital_signature', columnTypeSql: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'other_documents', columnTypeSql: 'LONGTEXT DEFAULT NULL' });

  // Add JSON column for local dual-storage file paths
  await ensureColumnExists(db, { tableName: 'project_surveys', columnName: 'local_file_paths', columnTypeSql: 'JSON DEFAULT NULL' });

  // Existing DBs may have these as VARCHAR/TEXT from earlier versions.
  // Base64 images + JSON arrays can exceed VARCHAR(255) and TEXT limits.
  await ensureColumnType(db, { tableName: 'project_surveys', columnName: 'aadhaar_card', desiredSqlType: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnType(db, { tableName: 'project_surveys', columnName: 'aadhaar_card_front', desiredSqlType: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnType(db, { tableName: 'project_surveys', columnName: 'aadhaar_card_back', desiredSqlType: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnType(db, { tableName: 'project_surveys', columnName: 'witness_aadhaar_card_front', desiredSqlType: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnType(db, { tableName: 'project_surveys', columnName: 'witness_aadhaar_card_back', desiredSqlType: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnType(db, { tableName: 'project_surveys', columnName: 'pan_card', desiredSqlType: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnType(db, { tableName: 'project_surveys', columnName: 'electricity_bill', desiredSqlType: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnType(db, { tableName: 'project_surveys', columnName: 'bank_passbook', desiredSqlType: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnType(db, { tableName: 'project_surveys', columnName: 'customer_site_pictures', desiredSqlType: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnType(db, { tableName: 'project_surveys', columnName: 'customer_sign', desiredSqlType: 'LONGTEXT DEFAULT NULL' });

  await ensureColumnType(db, { tableName: 'project_surveys', columnName: 'digital_signature', desiredSqlType: 'LONGTEXT DEFAULT NULL' });
  await ensureColumnType(db, { tableName: 'project_surveys', columnName: 'other_documents', desiredSqlType: 'LONGTEXT DEFAULT NULL' });

  // Cleanup and ensure uniqueness
  await ensureSurveyUniqueConstraint(db);
}

async function ensureSurveyUniqueConstraint(db) {
  try {
    // 1. Clean up duplicate rows - keep the latest one for each project
    await db.execute(`
        DELETE s1 FROM project_surveys s1
        INNER JOIN project_surveys s2 
        WHERE s1.project_id = s2.project_id 
        AND s1.id < s2.id
    `);

    // 2. Try to add UNIQUE constraint to project_id if it doesn't exist
    const [indexes] = await db.execute(`
        SHOW INDEX FROM project_surveys WHERE Column_name = 'project_id' AND Non_unique = 0
    `);

    if (Array.isArray(indexes) && indexes.length === 0) {
      console.log('[DB] Adding unique constraint to project_surveys.project_id');
      await db.execute('ALTER TABLE project_surveys ADD UNIQUE KEY uq_project_surveys_project_id (project_id)');
    }
  } catch (error) {
    console.warn('[DB] Error ensuring survey uniqueness:', error.message);
  }
}


async function ensureProjectStepDatesSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS project_step_dates (
      id INT(10) UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      project_id INT(10) UNSIGNED NOT NULL,
      step_code VARCHAR(64) NOT NULL,
      start_date DATETIME DEFAULT NULL,
      end_date DATETIME DEFAULT NULL,
      remarks TEXT DEFAULT NULL,
      updated_by VARCHAR(120) DEFAULT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_project_step (project_id, step_code),
      KEY idx_project_step_dates_project (project_id),
      CONSTRAINT fk_step_dates_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    )
  `);

  await ensureColumnExists(db, { tableName: 'project_step_dates', columnName: 'remarks', columnTypeSql: 'TEXT DEFAULT NULL' });
}

async function ensureCapacitiesSchema(db) {
  // Legacy table: `capacity` (exact mapping of capacity->price).
  // Extended to support range-based rule rows for additional security and lumpsum discount.
  await db.execute(`
    CREATE TABLE IF NOT EXISTS capacity (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      capacity INT NOT NULL,
      price DECIMAL(10,2) NOT NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id)
    )
  `);

  await ensureColumnExists(db, { tableName: 'capacity', columnName: 'end_capacity', columnTypeSql: 'INT DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'capacity', columnName: 'per_kw_price', columnTypeSql: 'DECIMAL(10,2) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'capacity', columnName: 'lumpsum_discount', columnTypeSql: 'DECIMAL(10,2) DEFAULT NULL' });
  await ensureColumnExists(db, { tableName: 'capacity', columnName: 'rule_type', columnTypeSql: "VARCHAR(50) NOT NULL DEFAULT 'additional_security'" });
  await ensureColumnExists(db, { tableName: 'capacity', columnName: 'is_active', columnTypeSql: 'TINYINT(1) NOT NULL DEFAULT 1' });
  await ensureColumnExists(db, { tableName: 'capacity', columnName: 'updated_at', columnTypeSql: 'TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP' });
}

export {
  getDb,
  requireEnv,
  requireEnvOptional,
  ensureUsersSchema,
  ensureTeamsSchema,
  ensureTeamMembersSchema,
  ensureProjectsSchema,
  ensureQuotationsSchema,
  ensureMaterialsSchema,
  ensureProjectExecutionSchema,
  ensureProjectSurveysSchema,
  ensureProjectStepDatesSchema,
  ensureUserAssignmentsSchema,
  ensureCapacitiesSchema,
  ensureColumnExists,
  ensureExecutionUniqueConstraint,
  ensureSurveyUniqueConstraint
};
