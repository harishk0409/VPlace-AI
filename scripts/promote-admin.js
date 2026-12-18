// Promote an existing account in the selected PostgreSQL database to admin.
// Run locally and provide the Render External Database URL when prompted.
const readline = require('node:readline/promises');
const { stdin, stdout } = require('node:process');
const { Client } = require('pg');

async function main() {
  const prompt = readline.createInterface({ input: stdin, output: stdout });
  let client;
  try {
    const connectionString = (await prompt.question('Paste the Render External Database URL: ')).trim();
    let parsed;
    try { parsed = new URL(connectionString); }
    catch { throw Error('That is not a valid URL. Copy the full External Database URL from Render.'); }
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || !parsed.hostname || parsed.hostname === 'base') {
      throw Error('That is not a PostgreSQL URL. Copy Render’s full External Database URL.');
    }
    if (!parsed.searchParams.has('sslmode')) parsed.searchParams.set('sslmode', 'require');
    else if (parsed.searchParams.get('sslmode') === 'disable') parsed.searchParams.set('sslmode', 'require');

    const email = (await prompt.question('Email of the account you registered on the site: ')).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error('Enter a valid account email.');

    console.log(`[admin] Connecting to database host ${parsed.hostname}...`);
    client = new Client({ connectionString: parsed.toString(), connectionTimeoutMillis: 15000 });
    await client.connect();
    const result = await client.query(
      "UPDATE users SET role='admin' WHERE lower(email)=lower($1) RETURNING name,email,role",
      [email]
    );
    if (!result.rowCount) {
      console.log('[admin] No account has that email. Register it on the deployed site, then run this helper again.');
      return;
    }
    console.log(`[admin] Admin access enabled for ${result.rows[0].email}. Log out and sign in again on the site.`);
  } finally {
    prompt.close();
    if (client) await client.end().catch(() => {});
  }
}

main().catch(error => {
  console.error('[admin] Could not promote account:', error.message);
  process.exitCode = 1;
});
