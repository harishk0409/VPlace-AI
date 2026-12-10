// Admin tools: announcements (stored + emailed) and student management.
// Mount from server.js, just before app.listen(...):
//     require('./admin-tools')(app, { db, auth, wrap });
// Needs: migrations/008_admin_tools.sql, and `npm install nodemailer` for email.

module.exports = function mountAdminTools(app, { db, auth, wrap, emailReports, aiOn, ask, asJSON }) {
  const AT_RISK_DAYS = 3;
  const SCHOOL_NAMES = [
    'School of Advanced Sciences (SAS)',
    'School of Bio Sciences and Technology (SBST)',
    'School of Civil Engineering (SCE)',
    'School of Computer Science and Engineering (SCOPE)',
    'School of Electrical Engineering (SELECT)',
    'School of Electronics Engineering (SENSE)',
    'School of Mechanical Engineering (SMEC)',
    'School of Social Sciences and Languages (SSL)',
    'VIT Business School (VITBS)',
    'VIT Fashion Institute of Technology (VFIT)',
    'VIT School of Law (VITSOL)',
    'VIT School of Media Arts and Technology (VSMART)'
  ];
  const html = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- helpers ----------
  const adminOnly = async (q, r, n) => {
    try {
      const u = (await db.query('select role from users where id=$1', [q.uid])).rows[0];
      if (u && u.role === 'admin') return n();
      r.status(403).json({ error: 'Admins only' });
    } catch (e) { console.error(e); r.status(500).json({ error: 'Server error' }); }
  };

  // The department column is called different things in different setups; find it once.
  let deptColumn;
  async function getDeptColumn() {
    if (deptColumn !== undefined) return deptColumn;
    const r = await db.query(
      `select column_name from information_schema.columns
       where table_schema='public' and table_name='users' and column_name in ('dept','department','branch')
       order by case column_name when 'dept' then 1 when 'department' then 2 else 3 end limit 1`);
    return (deptColumn = r.rows[0] ? r.rows[0].column_name : null);
  }

  async function listStudents() {
    const col = await getDeptColumn();
    const dept = col ? `nullif(trim(u."${col}"::text),'')` : 'null::text';   // col comes from the catalog whitelist above
    const rows = (await db.query(`
      select u.id, u.name, u.email, ${dept} as dept,
        coalesce((select count(distinct a.ref_id)::int from attempts a where a.user_id=u.id and a.kind='coding'),0) as solved,
        (select round(100*avg(a.correct::int))::int from attempts a where a.user_id=u.id and a.kind='mcq') as apt,
        (select floor(extract(epoch from (now()-max(a.created_at)))/86400)::int from attempts a where a.user_id=u.id) as idle
      from users u
      where coalesce(u.role,'student') <> 'admin'
      order by u.name`)).rows;
    return rows.map(s => ({ ...s, status: s.idle === null || s.idle >= AT_RISK_DAYS ? 'at_risk' : 'active' }));
  }

  function pickAudience(list, audience) {
    if (audience === 'risk') return list.filter(s => s.status === 'at_risk');
    if (audience.startsWith('dept:')) {
      const d = audience.slice(5);
      return list.filter(s => (d === '__none' ? !s.dept : s.dept === d));
    }
    return list;
  }

  // ---------- email ----------
  let transport;
  function mailer() {
    if (transport !== undefined) return transport;
    const { SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
    if (!(SMTP_HOST && SMTP_USER && SMTP_PASS)) return (transport = null);
    try {
      const port = +(process.env.SMTP_PORT || 465);
      transport = require('nodemailer').createTransport({ host: SMTP_HOST, port, secure: port === 465, auth: { user: SMTP_USER, pass: SMTP_PASS } });
    } catch (e) { console.error('Email disabled: run "npm install nodemailer"'); transport = null; }
    return transport;
  }
  const FROM = () => process.env.MAIL_FROM || `VPlace AI <${process.env.SMTP_USER}>`;

  async function sendAll(row, list) {
    const tx = mailer();
    let sent = 0, failed = 0;
    for (let i = 0; i < list.length; i += 5) {
      const results = await Promise.allSettled(list.slice(i, i + 5).map(s => tx.sendMail({
        from: FROM(), to: s.email, subject: row.subject,
        text: `Hi ${s.name},\n\n${row.body}\n\n- VPlace AI Placement Cell`,
        html: `<p>Hi ${html(s.name)},</p><p style="white-space:pre-wrap">${html(row.body)}</p><p style="color:#666">- VPlace AI Placement Cell</p>`
      })));
      for (const x of results) {
        if (x.status === 'fulfilled') sent++; else { failed++; console.error('Mail failed:', x.reason && x.reason.message); }
      }
      await db.query('update announcements set sent=$1, failed=$2 where id=$3', [sent, failed, row.id]).catch(() => {});
    }
    await db.query('update announcements set status=$1 where id=$2', [sent === 0 && failed > 0 ? 'failed' : 'sent', row.id]).catch(() => {});
  }

  // ---------- routes: everyone ----------
  app.get('/api/me/role', auth, wrap(async (q, r) => {
    const u = (await db.query('select role from users where id=$1', [q.uid])).rows[0];
    r.json({ role: (u && u.role) || 'student' });
  }));

  // Announcements a student should see (all, their department, or "at risk" ones if they are)
  async function visibleAnnouncements(uid) {
    const col = await getDeptColumn();
    const dept = col ? `nullif(trim(u."${col}"::text),'')` : 'null::text';
    const me = (await db.query(`select ${dept} dept,
      (select floor(extract(epoch from (now()-max(a.created_at)))/86400)::int from attempts a where a.user_id=u.id) idle
      from users u where u.id=$1`, [uid])).rows[0];
    const student = { dept: me && me.dept, status: !me || me.idle === null || me.idle >= AT_RISK_DAYS ? 'at_risk' : 'active' };
    const rows = (await db.query(`select a.id,a.subject,a.body,a.audience,a.created_at,r.read_at
      from announcements a left join announcement_reads r on r.announcement_id=a.id and r.user_id=$1
      order by a.id desc limit 100`, [uid])).rows;
    return rows.filter(a => pickAudience([student], a.audience).length).map(({ audience, ...a }) => a);
  }
  app.get('/api/announcements', auth, wrap(async (q, r) => r.json(await visibleAnnouncements(q.uid))));
  app.post('/api/announcements/read-all', auth, wrap(async (q, r) => {
    const rows = await visibleAnnouncements(q.uid);
    if (rows.length) await db.query(`insert into announcement_reads(user_id,announcement_id)
      select $1,x from unnest($2::int[]) x on conflict(user_id,announcement_id) do update set read_at=now()`, [q.uid, rows.map(a => a.id)]);
    r.json({ ok: true, read: rows.length });
  }));
  app.post('/api/announcements/:id/read', auth, wrap(async (q, r) => {
    const id = Number(q.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return r.status(400).json({ error: 'Invalid announcement id' });
    if (!(await visibleAnnouncements(q.uid)).some(a => a.id === id)) return r.sendStatus(404);
    await db.query(`insert into announcement_reads(user_id,announcement_id) values($1,$2)
      on conflict(user_id,announcement_id) do update set read_at=now()`, [q.uid, id]);
    r.json({ ok: true, id });
  }));

  // ---------- routes: admin ----------
  app.get('/api/admin/mail-status', auth, adminOnly, (q, r) => r.json({ configured: !!mailer() }));

  app.get('/api/admin/departments', auth, adminOnly, wrap(async (q, r) => {
    const list = await listStudents();
    const names = [...new Set(list.filter(s => s.dept).map(s => s.dept))].sort();
    r.json({ departments: names, schools: SCHOOL_NAMES, hasUnassigned: list.some(s => !s.dept) });
  }));

  app.get('/api/admin/students', auth, adminOnly, wrap(async (q, r) => r.json(await listStudents())));

  app.get('/api/admin/students/:id/detail', auth, adminOnly, wrap(async (q, r) => {
    const id = Number(q.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return r.status(400).json({ error: 'Invalid student id' });
    const col = await getDeptColumn(), dept = col ? `nullif(trim(u."${col}"::text),'')` : 'null::text';
    const [profile, totals, topics, recent, interviews, resume, applications, notes] = await Promise.all([
      db.query(`select u.id,u.name,u.email,u.target_role,${dept} dept,u.programme,u.created_at,rt.company target_company,rt.job_title target_job from users u left join readiness_targets rt on rt.user_id=u.id where u.id=$1 and coalesce(u.role,'student')<>'admin'`, [id]),
      db.query(`select count(*) filter(where kind='coding')::int coding,count(*) filter(where kind='mcq')::int aptitude,count(*) filter(where kind='mcq' and correct)::int correct,max(created_at) last_activity from attempts where user_id=$1`, [id]),
      db.query(`select kind,topic,count(*)::int attempts,round(100*avg(correct::int))::int accuracy,max(created_at) last_at from attempts where user_id=$1 group by kind,topic order by accuracy nulls first,attempts desc limit 16`, [id]),
      db.query(`select * from (
        select a.kind,a.topic,a.correct,a.created_at,coalesce(p.title,m.q,i.q,a.topic,'Practice activity') label
        from attempts a left join problems p on a.kind='coding' and p.id=a.ref_id left join mcq m on a.kind='mcq' and m.id=a.ref_id left join interview i on a.kind='interview' and i.id=a.ref_id where a.user_id=$1
        union all select 'mock interview'::text,s.role,s.id is not null,m.created_at,m.question from mock_interview_answers m join mock_interview_sessions s on s.id=m.session_id and s.user_id=m.user_id where m.user_id=$1
      ) activity order by created_at desc limit 12`, [id]),
      db.query(`select count(*)::int answers,coalesce(round(avg(score),1),0)::numeric average from mock_interview_answers where user_id=$1`, [id]),
      db.query('select role,score,created_at from resumes where user_id=$1 order by created_at desc limit 1', [id]),
      db.query(`select count(*)::int total,count(*) filter(where status='interview')::int interviews,count(*) filter(where status='offer')::int offers,count(*) filter(where follow_up_on<current_date and status not in ('offer','rejected'))::int overdue from applications where user_id=$1`, [id]),
      db.query(`select n.id,n.note_type,n.note,n.follow_up_on,n.status,n.created_at,n.updated_at,u.name admin_name from admin_student_notes n join users u on u.id=n.admin_id where n.student_id=$1 order by (n.status='open') desc,n.follow_up_on nulls last,n.created_at desc limit 30`, [id])
    ]);
    if (!profile.rowCount) return r.sendStatus(404);
    const s=profile.rows[0],t=totals.rows[0],idle=t.last_activity?Math.floor((Date.now()-new Date(t.last_activity))/86400000):null,aptitudeAccuracy=t.aptitude?Math.round(100*t.correct/t.aptitude):null;
    r.json({student:s,metrics:{...t,idle,aptitudeAccuracy},topics:topics.rows,recent:recent.rows,interview:interviews.rows[0],resume:resume.rows[0]||null,applications:applications.rows[0],notes:notes.rows});
  }));

  app.post('/api/admin/students/:id/notes', auth, adminOnly, wrap(async (q, r) => {
    const id=Number(q.params.id),kind=String(q.body.kind||'coaching'),note=String(q.body.note||'').trim(),date=q.body.follow_up_on||null;
    if(!Number.isSafeInteger(id)||id<1)return r.status(400).json({error:'Invalid student id'});
    if(!['coaching','meeting','follow_up','general'].includes(kind))return r.status(400).json({error:'Choose a valid follow-up type'});
    if(note.length<3||note.length>3000)return r.status(400).json({error:'Add a note between 3 and 3,000 characters'});
    if(date){const parsed=new Date(`${date}T00:00:00Z`);if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(+parsed)||parsed.toISOString().slice(0,10)!==date)return r.status(400).json({error:'Use a valid YYYY-MM-DD follow-up date'});}
    if(!(await db.query("select 1 from users where id=$1 and coalesce(role,'student')<>'admin'",[id])).rowCount)return r.sendStatus(404);
    const row=(await db.query(`insert into admin_student_notes(student_id,admin_id,note_type,note,follow_up_on) values($1,$2,$3,$4,$5) returning id,note_type,note,follow_up_on,status,created_at,updated_at`,[id,q.uid,kind,note,date])).rows[0];
    r.status(201).json(row);
  }));

  app.patch('/api/admin/students/:studentId/notes/:noteId', auth, adminOnly, wrap(async (q, r) => {
    const studentId=Number(q.params.studentId),noteId=Number(q.params.noteId),status=String(q.body.status||'');
    if(!Number.isSafeInteger(studentId)||studentId<1||!Number.isSafeInteger(noteId)||noteId<1)return r.status(400).json({error:'Invalid follow-up id'});
    if(!['open','done'].includes(status))return r.status(400).json({error:'Choose open or done'});
    const row=await db.query('update admin_student_notes set status=$3,updated_at=now() where id=$1 and student_id=$2 returning id,status,updated_at',[noteId,studentId,status]);
    if(!row.rowCount)return r.sendStatus(404);r.json(row.rows[0]);
  }));

  app.get('/api/admin/follow-ups', auth, adminOnly, wrap(async (q, r) => r.json((await db.query(`
    select n.id,n.student_id,n.note_type,n.note,n.follow_up_on,n.status,n.created_at,
      s.name student_name,s.email,s.dept,s.programme,a.name admin_name
    from admin_student_notes n join users s on s.id=n.student_id join users a on a.id=n.admin_id
    where n.status='open' and n.follow_up_on is not null and n.follow_up_on<=current_date+7
    order by n.follow_up_on,n.created_at limit 50`)).rows)));

  // Bounded admin agent: aggregate-only observations, suggestions and a draft the admin may edit.
  app.post('/api/admin/agent/plan', auth, adminOnly, wrap(async (q, r) => {
    if (!aiOn || !aiOn()) return r.status(503).json({ error: 'AI is not configured.' });
    const students = await listStudents();
    const departments = {};
    for (const s of students) { const k = s.dept || 'Unassigned'; departments[k] = (departments[k] || 0) + 1; }
    const observed = {
      total: students.length,
      at_risk: students.filter(s => s.status === 'at_risk').length,
      inactive_7d: students.filter(s => s.idle == null || s.idle >= 7).length,
      low_aptitude: students.filter(s => s.apt != null && s.apt < 60).length,
      no_coding_attempts: students.filter(s => !s.solved).length,
      departments
    };
    const system = 'You are a placement-cell operations agent. Use only aggregate evidence. Return ONLY JSON: {"summary":"","priorities":[{"title":"","evidence":"","action":""}],"draft":{"subject":"","message":"","audience":"all|risk|dept:<exact department name>"}}. Give 3-5 practical priorities. Draft an editable, supportive announcement with a clear next step. Never claim unsupported facts, include personal data, promise outcomes, or send/post anything.';
    try {
      const result = asJSON(await ask(system, [{ role: 'user', content: JSON.stringify(observed) }], 1100, true));
      const allowed = new Set(['all', 'risk', ...Object.keys(departments).filter(x => x !== 'Unassigned').map(x => `dept:${x}`), ...(departments.Unassigned ? ['dept:__none'] : [])]);
      const draft = result.draft || {};
      return r.json({ observed, summary: String(result.summary || '').slice(0, 700), priorities: (Array.isArray(result.priorities) ? result.priorities : []).slice(0, 5).map(x => ({ title: String(x.title || '').slice(0, 140), evidence: String(x.evidence || '').slice(0, 220), action: String(x.action || '').slice(0, 300) })), draft: { subject: String(draft.subject || 'Placement preparation update').slice(0, 150), message: String(draft.message || '').slice(0, 3000), audience: allowed.has(draft.audience) ? draft.audience : 'all' } });
    } catch (e) { console.error('Admin agent failed:', e); return r.status(502).json({ error: 'The admin agent could not prepare recommendations. Try again.' }); }
  }));

  app.delete('/api/admin/students/:id', auth, adminOnly, wrap(async (q, r) => {
    const id = +q.params.id;
    if (!Number.isInteger(id)) return r.status(400).json({ error: 'Invalid student id' });
    if (id === q.uid) return r.status(400).json({ error: 'You cannot remove your own account' });
    const target = (await db.query('select id, name, role from users where id=$1', [id])).rows[0];
    if (!target) return r.status(404).json({ error: 'Student not found' });
    if (target.role === 'admin') return r.status(400).json({ error: 'Admin accounts cannot be removed here' });

    const c = await db.connect();
    try {
      await c.query('begin');
      // Remove the student's rows from every table that has a user_id column, then the user itself.
      const tables = (await c.query(`
        select c.table_name from information_schema.columns c
        join information_schema.tables t on t.table_schema=c.table_schema and t.table_name=c.table_name and t.table_type='BASE TABLE'
        where c.table_schema='public' and c.column_name='user_id'`)).rows;
      for (const { table_name } of tables) {
        await c.query(`delete from "${table_name.replace(/"/g, '""')}" where user_id=$1`, [id]);
      }
      await c.query('delete from users where id=$1', [id]);
      await c.query('commit');
    } catch (e) {
      await c.query('rollback').catch(() => {});
      console.error(e);
      return r.status(500).json({ error: 'Could not remove this student (other data still refers to them)' });
    } finally { c.release(); }
    r.json({ ok: true, removed: target.name });
  }));

  app.get('/api/admin/announcements', auth, adminOnly, wrap(async (q, r) =>
    r.json((await db.query('select * from announcements order by id desc limit 50')).rows)));

  app.get('/api/admin/email-reports/status', auth, adminOnly, (q, r) =>
    r.json(emailReports ? emailReports.status() : { enabled: false, sender: '', timezone: '', morningAt: '', eveningAt: '' }));

  app.post('/api/admin/email-reports/send', auth, adminOnly, wrap(async (q, r) => {
    if (!emailReports || !emailReports.status().enabled) return r.status(503).json({ error: 'Email is not configured. Set SMTP_HOST, SMTP_USER and SMTP_PASS first.' });
    const kind = String(q.body.kind || ''), audience = String(q.body.audience || 'all');
    if (!['morning', 'evening'].includes(kind)) return r.status(400).json({ error: 'Choose a morning or evening report.' });
    if (!(audience === 'all' || audience === 'risk' || audience.startsWith('dept:'))) return r.status(400).json({ error: 'Unknown audience' });
    const list = pickAudience(await listStudents(), audience);
    if (!list.length) return r.status(400).json({ error: 'No students match this audience' });
    const admin = (await db.query('select name from users where id=$1', [q.uid])).rows[0];
    r.json(await emailReports.sendNow(list.map(x => x.id), kind, admin?.name || 'the Placement Cell'));
  }));

  app.post('/api/admin/announcements', auth, adminOnly, wrap(async (q, r) => {
    const subject = String(q.body.subject || '').trim();
    const body = String(q.body.message || '').trim();
    const audience = String(q.body.audience || 'all');
    const wantEmail = q.body.email !== false;
    if (!subject || subject.length > 150) return r.status(400).json({ error: 'Enter a subject (up to 150 characters)' });
    if (!body || body.length > 5000) return r.status(400).json({ error: 'Enter a message (up to 5000 characters)' });
    if (!(audience === 'all' || audience === 'risk' || audience.startsWith('dept:'))) return r.status(400).json({ error: 'Unknown audience' });

    const list = pickAudience(await listStudents(), audience);
    if (!list.length) return r.status(400).json({ error: 'No students match this audience' });

    const mail = !wantEmail ? 'off' : mailer() ? 'sending' : 'not_configured';
    const row = (await db.query(
      'insert into announcements(subject, body, audience, created_by, recipients, status) values($1,$2,$3,$4,$5,$6) returning *',
      [subject, body, audience, q.uid, list.length, mail === 'sending' ? 'sending' : mail === 'off' ? 'saved' : 'not_configured'])).rows[0];

    r.json({ announcement: row, recipients: list.length, mail });
    if (mail === 'sending') sendAll(row, list).catch(e => console.error(e));   // runs in the background
  }));

  app.delete('/api/admin/announcements/:id', auth, adminOnly, wrap(async (q, r) => {
    await db.query('delete from announcements where id=$1', [+q.params.id || 0]);
    r.json({ ok: true });
  }));
};
