// These idempotent account and practice-content migrations are safe on startup.
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ override: true });
const { Pool } = require('pg');

const db = new Pool({ connectionString: process.env.DATABASE_URL || 'postgres://placement:placement@localhost:5432/placement' });
async function main() {
  try {
    for (const file of ['010_email_reports.sql', '011_student_programme.sql', '012_practice_content.sql', '013_aptitude_syllabus.sql', '014_learning_tools.sql', '015_advanced_question_bank.sql', '016_mock_interviews.sql', '017_announcement_reads.sql', '018_email_preferences.sql', '019_agent_runs.sql', '020_readiness_targets.sql', '021_admin_followups.sql', '022_password_reset.sql', '023_video.sql']) {
      const sql = fs.readFileSync(path.join(__dirname, '..', 'migrations', file), 'utf8');
      await db.query(sql);
    }
    console.log('[db] account, practice, password reset and video interview schemas are ready');
  } catch (e) {
    console.error('[db] could not prepare application schema:', e.message);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}
main();
