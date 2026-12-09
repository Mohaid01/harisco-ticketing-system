import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import { Database, open } from 'sqlite';
import sqlite3 from 'sqlite3';

import logger from './utils/logger.ts';

let db: Database<sqlite3.Database, sqlite3.Statement>;

export async function initDb() {
  const dbPath = process.env.DB_PATH || path.resolve(process.cwd(), 'database.sqlite');

  if (process.env.DB_PATH) {
    const dbDir = path.dirname(dbPath);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }
  }

  db = await open({
    filename: dbPath,
    driver: sqlite3.Database,
  });

  // Enable WAL mode for better concurrency (readers don't block writers, writers don't block readers)
  await db.exec('PRAGMA journal_mode = WAL');
  await db.exec('PRAGMA busy_timeout = 30000;');
  await db.exec('PRAGMA foreign_keys = OFF');

  // Create Notices Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS notices (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      authorName TEXT NOT NULL,
      authorRole TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      expiresAt TEXT,
      enTitle TEXT NOT NULL,
      enContent TEXT NOT NULL,
      urTitle TEXT NOT NULL,
      urContent TEXT NOT NULL
    )
  `);

  // Create Users Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE,
      username TEXT UNIQUE NOT NULL,
      role TEXT CHECK(role IN ('it', 'employee', 'manager', 'executive')) NOT NULL,
      avatar TEXT NOT NULL,
      passwordHash TEXT NOT NULL,
      needsPasswordReset INTEGER DEFAULT 1,
      isDepartmentHead INTEGER DEFAULT 0,
      loginEnabled INTEGER DEFAULT 1
    )
  `);

  // Migrate existing users table if email is NOT NULL
  try {
    const tableInfo = await db.all<{ name: string; notnull: number }[]>('PRAGMA table_info(users)');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const emailCol = tableInfo.find((c: any) => c.name === 'email');
    if (emailCol && emailCol.notnull === 1) {
      logger.info('Migrating users table to allow nullable email...');
      await db.exec('ALTER TABLE users RENAME TO users_old');
      await db.exec(`
        CREATE TABLE users (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT UNIQUE,
          username TEXT UNIQUE NOT NULL,
          role TEXT CHECK(role IN ('it', 'employee', 'manager', 'executive')) NOT NULL,
          avatar TEXT NOT NULL,
          passwordHash TEXT NOT NULL,
          needsPasswordReset INTEGER DEFAULT 1
        )
      `);
      await db.exec(
        'INSERT INTO users SELECT id, name, email, username, role, avatar, passwordHash, needsPasswordReset FROM users_old'
      );
      await db.exec('DROP TABLE users_old');
      logger.info('Migration completed.');
    }
    const tableSchema = await db.get<{ sql: string }>(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='users'"
    );
    if (tableSchema && !tableSchema.sql.includes("'executive'")) {
      logger.info('Migrating users table structure...');
      await db.exec('ALTER TABLE users RENAME TO users_old');

      // Re-create the table keeping ALL required columns intact
      await db.exec(`
        CREATE TABLE users (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT UNIQUE,
          username TEXT UNIQUE NOT NULL,
          role TEXT CHECK(role IN ('it', 'employee', 'manager', 'executive')) NOT NULL,
          avatar TEXT NOT NULL,
          passwordHash TEXT NOT NULL,
          needsPasswordReset INTEGER DEFAULT 1,
          isDepartmentHead INTEGER DEFAULT 0,
          loginEnabled INTEGER DEFAULT 1
        )
      `);

      // Determine columns available in old table to prevent crash if they don't exist yet
      const hasDeptHead = tableInfo.some(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (c: any) => c.name === 'isDepartmentHead'
      );
      const hasLoginEnabled = tableInfo.some(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (c: any) => c.name === 'loginEnabled'
      );

      await db.run(
        `
      INSERT INTO users (id, name, email, username, role, avatar, passwordHash, needsPasswordReset, isDepartmentHead, loginEnabled) 
        SELECT 
          id, name, email, username, role, avatar, passwordHash, needsPasswordReset,
          CASE WHEN ? = 1 THEN isDepartmentHead ELSE 0 END,
          CASE WHEN ? = 1 THEN loginEnabled ELSE 1 END
        FROM users_old
      `,
        [hasDeptHead ? 1 : 0, hasLoginEnabled ? 1 : 0]
      );

      await db.exec('DROP TABLE users_old');
      logger.info('Migration completed successfully.');
    }
  } catch (err) {
    logger.error('Migration check failed:', err);
  }

  // Create Tickets Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS tickets (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      type TEXT CHECK(type IN ('hardware', 'software', 'maintenance', 'upgrade', 'email', 'installation', 'others')) NOT NULL,
      status TEXT CHECK(status IN ('open', 'awaiting_it_approval', 'awaiting_manager_approval', 'awaiting_handover', 'closed')) NOT NULL,
      justification TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      reporterId TEXT NOT NULL,
      reporterName TEXT NOT NULL,
      reporterEmail TEXT NOT NULL,
      assigneeId TEXT,
      assigneeName TEXT,
      quotation REAL
    )
  `);

  try {
    await db.exec('ALTER TABLE tickets ADD COLUMN quotation REAL');
  } catch {
    // Column might already exist, ignore error
  }

  // MIGRATION: Update 'type' CHECK constraint for EXISTING databases

  try {
    // Check if existing table definition contains all types (e.g., 'email', 'others', 'installation')
    const ticketTable = await db.get<{ sql: string }>(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='tickets'"
    );

    if (
      ticketTable?.sql &&
      (!ticketTable.sql.includes('email') ||
        !ticketTable.sql.includes('others') ||
        !ticketTable.sql.includes('installation'))
    ) {
      await db.exec(`
      PRAGMA foreign_keys=OFF;
      BEGIN TRANSACTION;

      CREATE TABLE tickets_new (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        type TEXT CHECK(type IN ('hardware', 'software', 'maintenance', 'upgrade', 'email', 'installation', 'others')) NOT NULL,
        status TEXT CHECK(status IN ('open', 'awaiting_it_approval', 'awaiting_manager_approval', 'awaiting_handover', 'closed')) NOT NULL,
        justification TEXT NOT NULL,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL,
        reporterId TEXT NOT NULL,
        reporterName TEXT NOT NULL,
        reporterEmail TEXT NOT NULL,
        assigneeId TEXT,
        assigneeName TEXT,
        quotation REAL
      );

      INSERT INTO tickets_new SELECT * FROM tickets;
      DROP TABLE tickets;
      ALTER TABLE tickets_new RENAME TO tickets;

      COMMIT;
      PRAGMA foreign_keys=ON;
    `);
      logger.info('Migrated tickets table type CHECK constraint to include installation, email, and others.');
    }
  } catch (err) {
    logger.error('Failed to migrate tickets type constraint:', err);
  }

  // MIGRATION: Update 'status' CHECK constraint for EXISTING databases
  // Add 'resolved', 'rejected', 'no_action_needed' while preserving legacy 'closed'
  try {
    const ticketTable = await db.get<{ sql: string }>(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='tickets'"
    );

    if (
      ticketTable?.sql &&
      (!ticketTable.sql.includes("'resolved'") ||
        !ticketTable.sql.includes("'rejected'") ||
        !ticketTable.sql.includes("'no_action_needed'"))
    ) {
      await db.exec(`
      PRAGMA foreign_keys=OFF;
      BEGIN TRANSACTION;

      CREATE TABLE tickets_new (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        type TEXT CHECK(type IN ('hardware', 'software', 'maintenance', 'upgrade', 'email', 'installation', 'others')) NOT NULL,
        status TEXT CHECK(status IN ('open', 'awaiting_it_approval', 'awaiting_manager_approval', 'awaiting_handover', 'resolved', 'rejected', 'no_action_needed', 'closed')) NOT NULL,
        justification TEXT NOT NULL,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL,
        reporterId TEXT NOT NULL,
        reporterName TEXT NOT NULL,
        reporterEmail TEXT NOT NULL,
        assigneeId TEXT,
        assigneeName TEXT,
        quotation REAL,
        asset_id TEXT,
        closure_reason TEXT
      );

      INSERT INTO tickets_new SELECT id, title, description, type, status, justification, createdAt, updatedAt, reporterId, reporterName, reporterEmail, assigneeId, assigneeName, quotation, NULL, NULL FROM tickets;
      DROP TABLE tickets;
      ALTER TABLE tickets_new RENAME TO tickets;

      COMMIT;
      PRAGMA foreign_keys=ON;
    `);
      logger.info(
        'Migrated tickets table status CHECK constraint to include resolved, rejected, and no_action_needed.'
      );
    }
  } catch (err) {
    logger.error('Failed to migrate tickets status constraint:', err);
  }

  try {
    await db.exec('ALTER TABLE users ADD COLUMN needsPasswordReset INTEGER DEFAULT 1');
  } catch {
    // Column might already exist, ignore error
  }

  try {
    await db.exec('ALTER TABLE users ADD COLUMN department TEXT');
  } catch {
    // Column might already exist, ignore error
  }

  try {
    await db.exec('ALTER TABLE users ADD COLUMN designation TEXT');
  } catch {
    // Column might already exist, ignore error
  }

  try {
    await db.exec('ALTER TABLE users ADD COLUMN isDepartmentHead INTEGER DEFAULT 0');
  } catch {
    // Column might already exist, ignore error
  }

  try {
    await db.exec('ALTER TABLE users ADD COLUMN loginEnabled INTEGER DEFAULT 1');
  } catch {
    // Column might already exist, ignore error
  }

  try {
    await db.exec('ALTER TABLE users ADD COLUMN is_active INTEGER DEFAULT 1');
  } catch {
    // Column might already exist, ignore error
  }

  try {
    await db.exec('ALTER TABLE users ADD COLUMN offboarded_at TEXT');
  } catch {
    // Column might already exist, ignore error
  }

  try {
    await db.exec('ALTER TABLE users ADD COLUMN offboarded_by TEXT');
  } catch {
    // Column might already exist, ignore error
  }

  try {
    await db.exec('ALTER TABLE users ADD COLUMN offboard_reason TEXT');
  } catch {
    // Column might already exist, ignore error
  }

  try {
    await db.exec('ALTER TABLE users ADD COLUMN casualLeaves INTEGER DEFAULT 12');
  } catch {
    // Column might already exist, ignore error
  }

  try {
    await db.exec('ALTER TABLE users ADD COLUMN annualLeaves INTEGER DEFAULT 14');
  } catch {
    // Column might already exist, ignore error
  }

  try {
    await db.exec('ALTER TABLE users ADD COLUMN medicalLeaves INTEGER DEFAULT 8');
  } catch {
    // Column might already exist, ignore error
  }

  try {
    await db.exec('ALTER TABLE users ADD COLUMN default_shift TEXT DEFAULT "headquarters"');
  } catch {
    // Column might already exist, ignore error
  }

  // Create Admin Tickets Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS admin_tickets (
      id TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      status TEXT CHECK(status IN ('awaiting_admin_manager', 'awaiting_materials', 'awaiting_technician', 'awaiting_executive', 'resolved', 'rejected')) NOT NULL,
      previousStatus TEXT,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      reporterId TEXT NOT NULL,
      reporterName TEXT NOT NULL,
      reporterEmail TEXT NOT NULL,
      executiveId TEXT,
      executiveName TEXT
    )
  `);

  // Migrate admin_tickets to add rejected status and executive fields if missing
  try {
    const tableSchema = await db.get<{ sql: string }>(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='admin_tickets'"
    );
    if (tableSchema && (!tableSchema.sql.includes('executiveId') || !tableSchema.sql.includes("'rejected'"))) {
      logger.info('Migrating admin_tickets table to add rejected status...');
      await db.exec('ALTER TABLE admin_tickets RENAME TO admin_tickets_old');

      await db.exec(`
        CREATE TABLE admin_tickets (
          id TEXT PRIMARY KEY,
          description TEXT NOT NULL,
          category TEXT NOT NULL,
          status TEXT CHECK(status IN ('awaiting_admin_manager', 'awaiting_materials', 'awaiting_technician', 'awaiting_executive', 'resolved', 'rejected')) NOT NULL,
          createdAt TEXT NOT NULL,
          updatedAt TEXT NOT NULL,
          reporterId TEXT NOT NULL,
          reporterName TEXT NOT NULL,
          reporterEmail TEXT NOT NULL,
          executiveId TEXT,
          executiveName TEXT
        )
      `);

      await db.exec(`
        INSERT INTO admin_tickets (id, description, category, status, createdAt, updatedAt, reporterId, reporterName, reporterEmail, executiveId, executiveName)
        SELECT id, description, category, status, createdAt, updatedAt, reporterId, reporterName, reporterEmail, executiveId, executiveName FROM admin_tickets_old
      `);

      await db.exec('DROP TABLE admin_tickets_old');
      logger.info('admin_tickets migration completed successfully.');
    }
  } catch (err) {
    logger.error('admin_tickets migration check failed:', err);
  }

  // Migrate admin_tickets to add previousStatus column if missing
  try {
    const adminTicketsCols = await db.all<{ name: string }[]>('PRAGMA table_info(admin_tickets)');
    if (!adminTicketsCols.some((c) => c.name === 'previousStatus')) {
      logger.info('Migrating admin_tickets table to add previousStatus column...');
      await db.exec('ALTER TABLE admin_tickets ADD COLUMN previousStatus TEXT');
      logger.info('Added previousStatus column to admin_tickets.');
    }
  } catch (err) {
    logger.error('Failed to add previousStatus column to admin_tickets:', err);
  }

  // Create HSE Tickets Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS hse_tickets (
      id TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      status TEXT CHECK(status IN ('open', 'escalated', 'in_progress', 'rejected', 'closed')) NOT NULL,
      justification TEXT,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      reporterId TEXT NOT NULL,
      reporterName TEXT NOT NULL,
      reporterEmail TEXT NOT NULL,
      assigneeId TEXT,
      assigneeName TEXT,
      executiveId TEXT,
      executiveName TEXT,
      previousStatus TEXT
    )
  `);

  // Create HSE Comments Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS hse_comments (
      id TEXT PRIMARY KEY,
      ticketId TEXT NOT NULL,
      authorId TEXT NOT NULL,
      authorName TEXT NOT NULL,
      authorRole TEXT NOT NULL,
      content TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (ticketId) REFERENCES hse_tickets(id) ON DELETE CASCADE
    )
  `);

  // Create HSE Activity Logs Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS hse_activity_logs (
      id TEXT PRIMARY KEY,
      ticketId TEXT NOT NULL,
      action TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      performedByName TEXT NOT NULL,
      performedByRole TEXT NOT NULL,
      FOREIGN KEY (ticketId) REFERENCES hse_tickets(id) ON DELETE CASCADE
    )
  `);

  // Create Admin Comments Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS admin_comments (
      id TEXT PRIMARY KEY,
      ticketId TEXT NOT NULL,
      authorId TEXT NOT NULL,
      authorName TEXT NOT NULL,
      authorRole TEXT NOT NULL,
      content TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (ticketId) REFERENCES admin_tickets(id) ON DELETE CASCADE
    )
  `);

  // Create Admin Activity Logs Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS admin_activity_logs (
      id TEXT PRIMARY KEY,
      ticketId TEXT NOT NULL,
      action TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      performedByName TEXT NOT NULL,
      performedByRole TEXT NOT NULL,
      FOREIGN KEY (ticketId) REFERENCES admin_tickets(id) ON DELETE CASCADE
    )
  `);

  // Seed initial admin ticket numbering tracker
  try {
    await db.exec('ALTER TABLE admin_tickets ADD COLUMN sequence_num INTEGER DEFAULT 0');
  } catch {
    // Column might already exist, ignore error
  }

  // Create Comments Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      ticketId TEXT NOT NULL,
      authorId TEXT NOT NULL,
      authorName TEXT NOT NULL,
      authorRole TEXT NOT NULL,
      avatar TEXT NOT NULL,
      content TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (ticketId) REFERENCES tickets(id) ON DELETE CASCADE
    )
  `);

  // Create Activity Logs Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      ticketId TEXT NOT NULL,
      action TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      performedByName TEXT NOT NULL,
      performedByRole TEXT NOT NULL,
      FOREIGN KEY (ticketId) REFERENCES tickets(id) ON DELETE CASCADE
    )
  `);

  // Create Factory Users Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS factory_users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE,
      username TEXT UNIQUE NOT NULL,
      role TEXT CHECK(role IN ('factory_employee', 'factory_it', 'factory_manager')) NOT NULL,
      avatar TEXT NOT NULL,
      passwordHash TEXT NOT NULL,
      needsPasswordReset INTEGER DEFAULT 1,
      department TEXT,
      designation TEXT,
      isDepartmentHead INTEGER DEFAULT 0,
      loginEnabled INTEGER DEFAULT 1,
      default_shift TEXT DEFAULT 'general'
    )
  `);

  try {
    await db.exec('ALTER TABLE factory_users ADD COLUMN default_shift TEXT DEFAULT "general"');
  } catch {
    // Column might already exist, ignore error
  }

  try {
    await db.exec('ALTER TABLE factory_users ADD COLUMN is_active INTEGER DEFAULT 1');
  } catch {
    // Column might already exist, ignore error
  }

  try {
    await db.exec('ALTER TABLE factory_users ADD COLUMN offboarded_at TEXT');
  } catch {
    // Column might already exist, ignore error
  }

  try {
    await db.exec('ALTER TABLE factory_users ADD COLUMN offboarded_by TEXT');
  } catch {
    // Column might already exist, ignore error
  }

  try {
    await db.exec('ALTER TABLE factory_users ADD COLUMN offboard_reason TEXT');
  } catch {
    // Column might already exist, ignore error
  }

  // Create User Shift Overrides Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS user_shift_overrides (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      userId TEXT NOT NULL,
      date TEXT NOT NULL,
      shift TEXT NOT NULL,
      createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(userId, date)
    )
  `);

  // Create indexes for factory_users table to improve query performance
  await db.exec('CREATE INDEX IF NOT EXISTS idx_factory_users_username ON factory_users(username)');
  await db.exec('CREATE INDEX IF NOT EXISTS idx_factory_users_role ON factory_users(role)');
  await db.exec('CREATE INDEX IF NOT EXISTS idx_factory_users_email ON factory_users(email)');

  // Create External Users Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS external_users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE,
      username TEXT UNIQUE NOT NULL,
      role TEXT CHECK(role IN ('external')) NOT NULL,
      avatar TEXT NOT NULL,
      passwordHash TEXT NOT NULL,
      needsPasswordReset INTEGER DEFAULT 1,
      department TEXT,
      designation TEXT,
      isDepartmentHead INTEGER DEFAULT 0,
      loginEnabled INTEGER DEFAULT 1,
      is_active INTEGER DEFAULT 1,
      offboarded_at TEXT,
      offboarded_by TEXT,
      offboard_reason TEXT
    )
  `);

  await db.exec('CREATE INDEX IF NOT EXISTS idx_external_users_username ON external_users(username)');
  await db.exec('CREATE INDEX IF NOT EXISTS idx_external_users_email ON external_users(email)');

  // Create Field Users Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS field_users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE,
      username TEXT UNIQUE NOT NULL,
      role TEXT CHECK(role IN ('field_user')) NOT NULL,
      avatar TEXT NOT NULL,
      passwordHash TEXT NOT NULL,
      needsPasswordReset INTEGER DEFAULT 1,
      department TEXT,
      designation TEXT,
      isDepartmentHead INTEGER DEFAULT 0,
      loginEnabled INTEGER DEFAULT 1,
      is_active INTEGER DEFAULT 1,
      offboarded_at TEXT,
      offboarded_by TEXT,
      offboard_reason TEXT
    )
  `);

  await db.exec('CREATE INDEX IF NOT EXISTS idx_field_users_username ON field_users(username)');
  await db.exec('CREATE INDEX IF NOT EXISTS idx_field_users_email ON field_users(email)');

  // Create Non HQ Users Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS non_hq_users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE,
      username TEXT UNIQUE NOT NULL,
      role TEXT CHECK(role IN ('non_hq_user')) NOT NULL,
      avatar TEXT NOT NULL,
      passwordHash TEXT NOT NULL,
      needsPasswordReset INTEGER DEFAULT 1,
      department TEXT,
      designation TEXT,
      isDepartmentHead INTEGER DEFAULT 0,
      loginEnabled INTEGER DEFAULT 1,
      is_active INTEGER DEFAULT 1,
      offboarded_at TEXT,
      offboarded_by TEXT,
      offboard_reason TEXT
    )
  `);

  await db.exec('CREATE INDEX IF NOT EXISTS idx_non_hq_users_username ON non_hq_users(username)');
  await db.exec('CREATE INDEX IF NOT EXISTS idx_non_hq_users_email ON non_hq_users(email)');

  // Create Inventory Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS inventory (
      id TEXT PRIMARY KEY,
      company TEXT NOT NULL,
      entity TEXT NOT NULL CHECK(entity IN ('HQ','Factory','External','Others')),
      category TEXT NOT NULL CHECK(category IN ('Laptop','Monitor','Mouse','Keyboard','Printer','Mobile','AccessPoint','Switch','Router','IPPhones','DoorLocks','Charger')),
      details TEXT NOT NULL,
      device_id TEXT NOT NULL UNIQUE,
      sn_mac_address TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'Stocked' CHECK(status IN ('Stocked','Assigned','Under Repair','Retired','Lost','Disposed')),
      assigned_user_id TEXT,
      assigned_user_name TEXT,
      assignment_scope TEXT CHECK(assignment_scope IN ('user','entity')),
      location TEXT,
      attachment TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  // Self-healing migration: add missing columns to existing inventory tables
  try {
    const inventoryCols = await db.all<{ name: string }[]>('PRAGMA table_info(inventory)');
    const colNames = inventoryCols.map((c) => c.name);
    const requiredCols: Record<string, string> = {
      assigned_user_id: 'TEXT',
      assigned_user_name: 'TEXT',
      assignment_scope: 'TEXT',
      location: 'TEXT',
      attachment: 'TEXT',
      disposal_type: 'TEXT',
      disposed_at: 'TEXT',
    };
    for (const [colName, colType] of Object.entries(requiredCols)) {
      if (!colNames.includes(colName)) {
        await db.exec(`ALTER TABLE inventory ADD COLUMN ${colName} ${colType}`);
      }
    }
    // Backfill assignment_scope for existing rows
    await db.exec(
      "UPDATE inventory SET assignment_scope = 'user' WHERE assigned_user_id IS NOT NULL AND (assignment_scope IS NULL OR assignment_scope = '')"
    );
  } catch {
    // Table may not exist yet or already has all columns
  }

  // Create indexes for inventory table
  await db.exec('CREATE INDEX IF NOT EXISTS idx_inventory_device_id ON inventory(device_id)');
  await db.exec('CREATE INDEX IF NOT EXISTS idx_inventory_sn_mac_address ON inventory(sn_mac_address)');
  await db.exec('CREATE INDEX IF NOT EXISTS idx_inventory_status ON inventory(status)');
  await db.exec('CREATE INDEX IF NOT EXISTS idx_inventory_entity ON inventory(entity)');
  await db.exec('CREATE INDEX IF NOT EXISTS idx_inventory_category ON inventory(category)');

  // Migrate existing inventory data: allow NULL entity and backfill empty/invalid values
  try {
    const tableInfo = await db.all<{ name: string; notnull: number }[]>('PRAGMA table_info(inventory)');
    const entityCol = tableInfo.find((c) => c.name === 'entity');
    if (entityCol && entityCol.notnull === 1) {
      logger.info('Migrating inventory entity column to allow NULL...');
      await db.exec('PRAGMA foreign_keys=OFF;');
      await db.exec('BEGIN TRANSACTION;');
      await db.exec(`
        CREATE TABLE inventory_new (
          id TEXT PRIMARY KEY,
          company TEXT NOT NULL,
          entity TEXT CHECK(entity IN ('HQ','Factory','External','Others')),
          category TEXT NOT NULL CHECK(category IN ('Laptop','Monitor','Mouse','Keyboard','Printer','Mobile','AccessPoint','Switch','Router','IPPhones','DoorLocks','Charger')),
          details TEXT NOT NULL,
          device_id TEXT NOT NULL UNIQUE,
          sn_mac_address TEXT NOT NULL UNIQUE,
          status TEXT NOT NULL DEFAULT 'Stocked' CHECK(status IN ('Stocked','Assigned','Under Repair','Retired','Lost','Disposed')),
          assigned_user_id TEXT,
          assigned_user_name TEXT,
          attachment TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
      await db.exec(`
        INSERT INTO inventory_new (id, company, entity, category, details, device_id, sn_mac_address, status, assigned_user_id, assigned_user_name, attachment, created_at, updated_at)
        SELECT id, company,
          CASE WHEN entity IN ('HQ','Factory','External','Others') THEN entity ELSE NULL END,
          category, details, device_id, sn_mac_address, status, assigned_user_id, assigned_user_name, attachment, created_at, updated_at
        FROM inventory;
      `);
      await db.exec('DROP TABLE inventory;');
      await db.exec('ALTER TABLE inventory_new RENAME TO inventory;');
      await db.exec('COMMIT;');
      await db.exec('PRAGMA foreign_keys=ON;');
      logger.info('inventory entity column migrated to allow NULL.');
    }
  } catch (err) {
    logger.error(
      'Failed to migrate inventory entity column to NULL:',
      err instanceof Error ? err.message : String(err)
    );
  }

  // MIGRATION: Update 'status' CHECK constraint for EXISTING databases
  // Add 'Disposed' status to inventory
  try {
    const inventoryTable = await db.get<{ sql: string }>(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='inventory'"
    );

    if (inventoryTable?.sql && !inventoryTable.sql.includes("'Disposed'")) {
      await db.exec(`
      PRAGMA foreign_keys=OFF;
      BEGIN TRANSACTION;

      CREATE TABLE inventory_new (
        id TEXT PRIMARY KEY,
        company TEXT NOT NULL,
        entity TEXT CHECK(entity IN ('HQ','Factory','External','Others')),
        category TEXT NOT NULL CHECK(category IN ('Laptop','Monitor','Mouse','Keyboard','Printer','Mobile','AccessPoint','Switch','Router','IPPhones','DoorLocks','Charger')),
        details TEXT NOT NULL,
        device_id TEXT NOT NULL UNIQUE,
        sn_mac_address TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'Stocked' CHECK(status IN ('Stocked','Assigned','Under Repair','Retired','Lost','Disposed')),
        assigned_user_id TEXT,
        assigned_user_name TEXT,
        assignment_scope TEXT CHECK(assignment_scope IN ('user','entity')),
        location TEXT,
        attachment TEXT,
        disposal_type TEXT,
        disposed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      INSERT INTO inventory_new (id, company, entity, category, details, device_id, sn_mac_address, status, assigned_user_id, assigned_user_name, assignment_scope, location, attachment, disposal_type, disposed_at, created_at, updated_at)
      SELECT id, company, entity, category, details, device_id, sn_mac_address, status, assigned_user_id, assigned_user_name, assignment_scope, location, attachment, NULL, NULL, created_at, updated_at
      FROM inventory;
      DROP TABLE inventory;
      ALTER TABLE inventory_new RENAME TO inventory;

      COMMIT;
      PRAGMA foreign_keys=ON;
    `);
      logger.info('Migrated inventory status CHECK constraint to include Disposed.');
    }
  } catch (err) {
    logger.error('Failed to migrate inventory status constraint:', err instanceof Error ? err.message : String(err));
  }

  // Backfill empty or invalid entity values to NULL
  try {
    await db.exec("UPDATE inventory SET entity = NULL WHERE entity = '' OR entity NOT IN ('HQ','Factory','External')");
    logger.info('Backfilled invalid inventory entity values to NULL.');
  } catch (err) {
    logger.error('Failed to backfill inventory entity values:', err);
  }

  // Migrate existing inventory data: capitalize manufacturer and category code within device_id
  // Format: HC-{Manufacturer}-{CategoryCode}-{sequence} -> uppercase Manufacturer + CategoryCode segments
  try {
    const rows = await db.all<{ id: string; device_id: string }[]>('SELECT id, device_id FROM inventory');
    for (const row of rows) {
      const parts = row.device_id.split('-');
      if (parts.length >= 4) {
        const catIdx = parts.length - 2;
        const upperedManuf = parts[1].toUpperCase();
        const upperedCat = parts[catIdx].toUpperCase();
        if (upperedManuf !== parts[1] || upperedCat !== parts[catIdx]) {
          parts[1] = upperedManuf;
          parts[catIdx] = upperedCat;
          const newDeviceId = parts.join('-');
          await db.run('UPDATE inventory SET device_id = ? WHERE id = ?', [newDeviceId, row.id]);
        }
      }
    }
    logger.info('Migrated inventory device_id manufacturer and category codes to uppercase.');
  } catch (err) {
    logger.error('Failed to migrate inventory device_id manufacturer and category codes:', err);
  }

  // Migrate existing inventory data: capitalize manufacturer (company) column
  try {
    await db.exec('UPDATE inventory SET company = UPPER(company)');
    logger.info('Migrated inventory manufacturer (company) to uppercase.');
  } catch (err) {
    logger.error('Failed to migrate inventory manufacturer to uppercase:', err);
  }

  // Create Asset Timeline Nodes table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS asset_timeline_nodes (
      id TEXT PRIMARY KEY,
      asset_id TEXT NOT NULL,
      node_type TEXT NOT NULL CHECK(node_type IN ('Stock','Assign','Rotate','Un-Assign','Repair/Maintenance')),
      title TEXT NOT NULL,
      notes TEXT,
      from_user_id TEXT,
      from_user_name TEXT,
      from_location TEXT,
      to_user_id TEXT,
      to_user_name TEXT,
      to_entity TEXT,
      to_location TEXT,
      assignment_scope TEXT CHECK(assignment_scope IN ('user','entity')),
      ticket_id TEXT,
      ticket_category TEXT,
      performed_by_id TEXT NOT NULL,
      performed_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);

  await db.exec(
    'CREATE INDEX IF NOT EXISTS idx_asset_timeline_asset_created ON asset_timeline_nodes(asset_id, created_at DESC)'
  );

  // Self-healing migration: add missing columns to existing asset_timeline_nodes tables
  try {
    const timelineNodeCols = await db.all<{ name: string }[]>('PRAGMA table_info(asset_timeline_nodes)');
    const timelineNodeColNames = timelineNodeCols.map((c) => c.name);
    const requiredTimelineNodeCols: Record<string, string> = {
      notes: 'TEXT',
      from_user_id: 'TEXT',
      from_user_name: 'TEXT',
      from_location: 'TEXT',
      to_user_id: 'TEXT',
      to_user_name: 'TEXT',
      to_entity: 'TEXT',
      to_location: 'TEXT',
      assignment_scope: 'TEXT',
      ticket_id: 'TEXT',
      ticket_category: 'TEXT',
    };
    for (const [colName, colType] of Object.entries(requiredTimelineNodeCols)) {
      if (!timelineNodeColNames.includes(colName)) {
        await db.exec(`ALTER TABLE asset_timeline_nodes ADD COLUMN ${colName} ${colType}`);
      }
    }
  } catch {
    // Table may not exist yet or already has all columns
  }

  // Create Asset Timeline Images table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS asset_timeline_images (
      id TEXT PRIMARY KEY,
      node_id TEXT NOT NULL,
      asset_id TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      uploaded_by_id TEXT NOT NULL,
      uploaded_by_name TEXT NOT NULL,
      uploaded_at TEXT NOT NULL
    )
  `);

  await db.exec('CREATE INDEX IF NOT EXISTS idx_asset_timeline_images_node ON asset_timeline_images(node_id)');

  // Create Ticket Tagged Users table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS ticket_tagged_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      user_username TEXT,
      UNIQUE(ticket_id, user_id)
    )
  `);

  await db.exec('CREATE INDEX IF NOT EXISTS idx_ticket_tagged_users_ticket ON ticket_tagged_users(ticket_id)');
  await db.exec('CREATE INDEX IF NOT EXISTS idx_ticket_tagged_users_user ON ticket_tagged_users(user_id)');

  // Self-healing migration: add asset_id and closure_reason columns to tickets table
  try {
    const ticketCols = await db.all<{ name: string }[]>('PRAGMA table_info(tickets)');
    const ticketColNames = ticketCols.map((c) => c.name);
    const requiredTicketCols: Record<string, string> = {
      asset_id: 'TEXT',
      closure_reason: 'TEXT',
    };
    for (const [colName, colType] of Object.entries(requiredTicketCols)) {
      if (!ticketColNames.includes(colName)) {
        await db.exec(`ALTER TABLE tickets ADD COLUMN ${colName} ${colType}`);
      }
    }
  } catch {
    // Table may not exist yet or already has all columns
  }

  // Startup backfill: create initial Stock/Assign timeline nodes for existing inventory with no timeline nodes
  try {
    const assetsWithoutTimeline = await db.all<
      {
        id: string;
        status: string;
        assigned_user_id: string | null;
        assigned_user_name: string | null;
        assignment_scope: string | null;
        location: string | null;
        entity: string | null;
        created_at: string;
        updated_at: string;
      }[]
    >(
      `SELECT i.id, i.status, i.assigned_user_id, i.assigned_user_name, i.assignment_scope, i.location, i.entity, i.created_at, i.updated_at
       FROM inventory i
       WHERE NOT EXISTS (SELECT 1 FROM asset_timeline_nodes a WHERE a.asset_id = i.id)`
    );

    for (const asset of assetsWithoutTimeline) {
      const timestamp = asset.created_at || new Date().toISOString();

      await db.run(
        `INSERT INTO asset_timeline_nodes (
          id, asset_id, node_type, title, performed_by_id, performed_by_name, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [`atl-stock-${asset.id}`, asset.id, 'Stock', 'Registered in Stock', 'system', 'IT Inventory', timestamp]
      );

      if (asset.status === 'Assigned' || asset.assignment_scope === 'entity') {
        const assignTitle =
          asset.assignment_scope === 'entity'
            ? `Assigned to ${asset.location || 'Entity Pool'}`
            : `Assigned to ${asset.assigned_user_name || 'User'}`;

        await db.run(
          `INSERT INTO asset_timeline_nodes (
            id, asset_id, node_type, title, to_user_id, to_user_name, to_entity, to_location, assignment_scope, performed_by_id, performed_by_name, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            `atl-assign-${asset.id}`,
            asset.id,
            'Assign',
            assignTitle,
            asset.assigned_user_id ?? null,
            asset.assigned_user_name ?? null,
            asset.entity ?? null,
            asset.location ?? null,
            asset.assignment_scope ?? null,
            'system',
            'IT Inventory',
            asset.updated_at || timestamp,
          ]
        );
      }
    }

    if (assetsWithoutTimeline.length > 0) {
      logger.info(`Backfilled initial timeline nodes for ${assetsWithoutTimeline.length} existing inventory asset(s).`);
    }
  } catch (err) {
    logger.error('Failed to backfill initial asset timeline nodes:', err instanceof Error ? err.message : String(err));
  }

  // Create Factory Attendance Logs Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS factory_attendance_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      userId TEXT NOT NULL,
      ioTime TEXT NOT NULL,
      method TEXT NOT NULL,
      status TEXT NOT NULL,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Create Attendance Logs Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS attendance_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      userId TEXT NOT NULL,
      ioTime TEXT NOT NULL,
      method TEXT NOT NULL,
      status TEXT NOT NULL,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Create indexes for attendance tables to improve query performance
  await db.exec('CREATE INDEX IF NOT EXISTS idx_attendance_logs_user_id ON attendance_logs(userId)');
  await db.exec('CREATE INDEX IF NOT EXISTS idx_attendance_logs_user_id_ioTime ON attendance_logs(userId, ioTime)');
  await db.exec('CREATE INDEX IF NOT EXISTS idx_factory_attendance_logs_user_id ON factory_attendance_logs(userId)');
  await db.exec(
    'CREATE INDEX IF NOT EXISTS idx_factory_attendance_logs_user_id_ioTime ON factory_attendance_logs(userId, ioTime)'
  );

  // Create Leave Applications Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS leave_applications (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL,
      userName TEXT NOT NULL,
      category TEXT CHECK(category IN ('annual', 'casual', 'medical')) NOT NULL,
      startDate TEXT NOT NULL,
      endDate TEXT NOT NULL,
      reason TEXT NOT NULL,
      attachment TEXT,
      status TEXT CHECK(status IN ('pending', 'approved', 'rejected')) NOT NULL,
      appliedAt TEXT NOT NULL,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  //migration for existing databases
  try {
    await db.exec('ALTER TABLE leave_applications ADD COLUMN attachment TEXT');
  } catch {
    // Column already exists
  }

  // Create Site Duty Applications Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS site_duty_applications (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL,
      userName TEXT NOT NULL,
      siteName TEXT NOT NULL,
      reason TEXT NOT NULL,
      startDate TEXT NOT NULL,
      endDate TEXT NOT NULL,
      status TEXT CHECK(status IN ('pending', 'approved', 'rejected')) NOT NULL,
      appliedAt TEXT NOT NULL,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // Self-healing migration: rebuild site_duty_applications if its FK is dangling
  // (e.g., points to a non-existent table such as the legacy 'users_old' rename).
  // This can happen on databases that were initialized while a users-table rename
  // migration was mid-flight. SQLite cannot ALTER a FK in place, so we recreate.
  try {
    const sdFks = await db.all<{ table: string }[]>(
      `SELECT "table" FROM pragma_foreign_key_list('site_duty_applications')`
    );
    const hasBadFk = sdFks.some((fk) => fk.table !== 'users');
    if (hasBadFk) {
      logger.warn('Rebuilding site_duty_applications to fix dangling foreign key.');
      await db.exec(`
        PRAGMA foreign_keys=OFF;
        BEGIN TRANSACTION;
        CREATE TABLE site_duty_applications_new (
          id TEXT PRIMARY KEY,
          userId TEXT NOT NULL,
          userName TEXT NOT NULL,
          siteName TEXT NOT NULL,
          reason TEXT NOT NULL,
          startDate TEXT NOT NULL,
          endDate TEXT NOT NULL,
          status TEXT CHECK(status IN ('pending', 'approved', 'rejected')) NOT NULL,
          appliedAt TEXT NOT NULL
        );
        INSERT INTO site_duty_applications_new
          SELECT id, userId, userName, siteName, reason, startDate, endDate, status, appliedAt
          FROM site_duty_applications;
        DROP TABLE site_duty_applications;
        ALTER TABLE site_duty_applications_new RENAME TO site_duty_applications;
        COMMIT;
        PRAGMA foreign_keys=OFF;
      `);
    }
  } catch (err) {
    logger.error('Failed to repair site_duty_applications FK:', err);
  }

  // Create Holidays Table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS holidays (
      date TEXT PRIMARY KEY,
      name TEXT NOT NULL
    )
  `);

  // Create Screen Overrides Table — generic per-screen user access grants
  await db.exec(`
    CREATE TABLE IF NOT EXISTS screen_overrides (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      screen_name TEXT NOT NULL,
      user_id TEXT NOT NULL,
      granted_by TEXT NOT NULL,
      granted_at TEXT NOT NULL,
      UNIQUE(screen_name, user_id)
    )
  `);

  await db.exec('CREATE INDEX IF NOT EXISTS idx_screen_overrides_screen ON screen_overrides(screen_name)');
  await db.exec('CREATE INDEX IF NOT EXISTS idx_screen_overrides_user ON screen_overrides(user_id)');

  // Create Document Generator Tables
  await db.exec(`
    CREATE TABLE IF NOT EXISTS document_sequences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_code TEXT NOT NULL,
      department_code TEXT NOT NULL,
      doc_type_code TEXT NOT NULL,
      year TEXT NOT NULL,
      last_sequence INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(entity_code, department_code, doc_type_code, year)
    )
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS generated_documents (
      id TEXT PRIMARY KEY,
      document_id TEXT UNIQUE NOT NULL,
      entity_code TEXT NOT NULL,
      department_code TEXT NOT NULL,
      doc_type_code TEXT NOT NULL,
      year TEXT NOT NULL,
      sequence_number INTEGER NOT NULL,
      revision TEXT NOT NULL DEFAULT 'Rev 00',
      title TEXT NOT NULL,
      prepared_by_id TEXT NOT NULL,
      prepared_by_name TEXT NOT NULL,
      checked_by_name TEXT,
      approved_by_name TEXT,
      doc_date TEXT NOT NULL,
      content_json TEXT,
      file_name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  await db.exec('CREATE INDEX IF NOT EXISTS idx_gen_docs_entity ON generated_documents(entity_code)');
  await db.exec('CREATE INDEX IF NOT EXISTS idx_gen_docs_dept ON generated_documents(department_code)');
  await db.exec('CREATE INDEX IF NOT EXISTS idx_gen_docs_doctype ON generated_documents(doc_type_code)');
  await db.exec('CREATE INDEX IF NOT EXISTS idx_gen_docs_year ON generated_documents(year)');

  // Create Document Versions table for revision history and file storage
  await db.exec(`
    CREATE TABLE IF NOT EXISTS document_versions (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL,
      revision TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      uploaded_by TEXT NOT NULL,
      uploaded_at TEXT NOT NULL,
      note TEXT,
      prepared_by_name TEXT,
      checked_by_name TEXT,
      approved_by_name TEXT,
      prepared_by_date TEXT,
      checked_by_date TEXT,
      approved_by_date TEXT,
      FOREIGN KEY (document_id) REFERENCES generated_documents(id) ON DELETE CASCADE
    )
  `);

  await db.exec('CREATE INDEX IF NOT EXISTS idx_doc_versions_document ON document_versions(document_id)');
  await db.exec('CREATE INDEX IF NOT EXISTS idx_doc_versions_revision ON document_versions(revision)');

  // Self-healing migration: add sign-off columns to existing document_versions tables
  try {
    const docVerCols = await db.all<{ name: string }[]>('PRAGMA table_info(document_versions)');
    const docVerColNames = docVerCols.map((c) => c.name);
    const requiredVersionCols: Record<string, string> = {
      prepared_by_name: 'TEXT',
      checked_by_name: 'TEXT',
      approved_by_name: 'TEXT',
      prepared_by_date: 'TEXT',
      checked_by_date: 'TEXT',
      approved_by_date: 'TEXT',
    };
    for (const [colName, colType] of Object.entries(requiredVersionCols)) {
      if (!docVerColNames.includes(colName)) {
        await db.exec(`ALTER TABLE document_versions ADD COLUMN ${colName} ${colType}`);
      }
    }
  } catch {
    // Table may not exist yet or already has all columns
  }

  // Self-healing migration: add sign-off date columns to existing generated_documents tables
  try {
    const genDocsCols = await db.all<{ name: string }[]>('PRAGMA table_info(generated_documents)');
    const genDocColNames = genDocsCols.map((c) => c.name);
    const requiredDateCols: Record<string, string> = {
      prepared_by_date: 'TEXT',
      checked_by_date: 'TEXT',
      approved_by_date: 'TEXT',
    };
    for (const [colName, colType] of Object.entries(requiredDateCols)) {
      if (!genDocColNames.includes(colName)) {
        await db.exec(`ALTER TABLE generated_documents ADD COLUMN ${colName} ${colType}`);
      }
    }
  } catch {
    // Table may not exist yet or already has all columns
  }

  // Seed initial admin user if table is empty
  const userCount = await db.get<{ count: number }>('SELECT COUNT(*) as count FROM users');
  if (userCount && userCount.count === 0) {
    const adminPassword = process.env.ADMIN_INITIAL_PASSWORD;
    if (!adminPassword) throw new Error('ADMIN_INITIAL_PASSWORD required');
    const passwordHash = await bcrypt.hash(adminPassword, 10);

    await db.run(
      'INSERT INTO users (id, name, email, username, role, avatar, passwordHash, needsPasswordReset, isDepartmentHead, loginEnabled) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 1)',
      [
        'usr-1',
        'Default User',
        'it@harisco.com',
        'HC-00001',
        'it',
        'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=100&h=100&q=80',
        passwordHash,
      ]
    );
    logger.info('Seeded initial admin user.');
  }

  // No seed tickets — tickets will be created by users through the application
}

export function getDb() {
  if (!db) {
    throw new Error('Database not initialized! Call initDb first.');
  }
  return db;
}
