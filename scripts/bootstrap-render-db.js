// Initialize a brand-new Render PostgreSQL database from the repository SQL.
// Refuses to run if the core users table already exists, to protect existing data.
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline/promises');
const { stdin, stdout } = require('node:process');
const { Client } = require('pg');

function validateConnectionString(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw Error('That is not a valid database URL. Paste the full Render External Database URL.');
  }
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || !parsed.hostname || parsed.hostname === 'base') {
    throw Error('That does not look like a PostgreSQL connection URL. Copy Render’s full External Database URL.');
  }
  return parsed;
}

async function getConnectionString() {
  const current = process.env.DATABASE_URL;
  if (current) {
    try {
      validateConnectionString(current);
      return current;
    } catch {
      console.log('[db] DATABASE_URL is invalid; I will ask for the URL directly.');
    }
  }

  const prompt = readline.createInterface({ input: stdin, output: stdout });
  try {
    while (true) {
      const value = (await prompt.question('Paste the full Render External Database URL: ')).trim();
      try {
        const parsed = validateConnectionString(value);
        if (parsed.searchParams.get('sslmode') !== 'require') {
          console.log('[db] Note: Render external connections require SSL; adding sslmode=require.');
          parsed.searchParams.set('sslmode', 'require');
          return parsed.toString();
        }
        return value;
      } catch (error) {
        console.error(`[db] ${error.message}`);
      }
    }
  } finally {
    prompt.close();
  }
}

const migrationsDir = path.join(__dirname, '..', 'migrations');
const migrationFiles = fs.readdirSync(migrationsDir)
  .filter(name => /^\d{3}_.+\.sql$/.test(name))
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
const sqlFiles = [path.join(__dirname, '..', 'schema.sql'), ...migrationFiles.map(name => path.join(migrationsDir, name))];

async function main() {
  const connectionString = await getConnectionString();
  const host = new URL(connectionString).hostname;
  console.log(`[db] connecting to Render PostgreSQL host ${host}...`);
  const client = new Client({ connectionString, connectionTimeoutMillis: 15000 });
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
