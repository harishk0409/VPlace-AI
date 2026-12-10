// Initialize a brand-new Render PostgreSQL database from the repository SQL.
// Refuses to run if the core users table already exists, to protect existing data.
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('Set DATABASE_URL to the Render External Database URL (with sslmode=require).');
  process.exit(1);
}

const migrationsDir = path.join(__dirname, '..', 'migrations');
const migrationFiles = fs.readdirSync(migrationsDir)
  .filter(name => /^\d{3}_.+\.sql$/.test(name))
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
const sqlFiles = [path.join(__dirname, '..', 'schema.sql'), ...migrationFiles.map(name => path.join(migrationsDir, name))];

async function main() {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    const existing = await client.query("select to_regclass('public.users') as users");
    if (existing.rows[0].users) {
      throw Error('The database already has a public.users table. This initializer only runs on a brand-new empty database.');
    }
    await client.query('BEGIN');
    for (const file of sqlFiles) {
      console.log(`[db] applying ${path.basename(file)}`);
      await client.query(fs.readFileSync(file, 'utf8'));
    }
    await client.query('COMMIT');
    console.log(`[db] initialized with schema.sql and ${migrationFiles.length} migrations`);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

main().catch(error => {
  console.error('[db] initialization failed:', error.message);
  process.exitCode = 1;
});
