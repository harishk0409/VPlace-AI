// Sends a morning target reminder and an evening placement-prep performance summary.
module.exports = function startEmailReports(db) {
  const zone = process.env.REPORT_TIMEZONE || 'Asia/Kolkata';
  const morningAt = process.env.REPORT_MORNING_AT || '07:00';
  const eveningAt = process.env.REPORT_EVENING_AT || '21:00';
  const html = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const timeParts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const dateParts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const validTime = s => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  if (!validTime(morningAt) || !validTime(eveningAt)) throw Error('REPORT_MORNING_AT and REPORT_EVENING_AT must use HH:mm');

  function transport() {
    const { SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
    if (!(SMTP_HOST && SMTP_USER && SMTP_PASS)) return null;
    try {
      const nodemailer = require('nodemailer');
      const port = +(process.env.SMTP_PORT || 465);
      return nodemailer.createTransport({ host: SMTP_HOST, port, secure: port === 465, auth: { user: SMTP_USER, pass: SMTP_PASS } });
    } catch (e) {
      console.error('Daily email reports need nodemailer. Run npm install.');
      return null;
    }
  }
  const mail = transport();
  if (!mail) {
    console.log('[reports] disabled: configure SMTP_HOST, SMTP_USER, and SMTP_PASS');
    return;
  }
  const from = process.env.MAIL_FROM || (process.env.SMTP_USER ? `VPlace AI <${process.env.SMTP_USER}>` : 'Not configured');
  let running = false;

  async function reportRows() {
    return (await db.query(`
      with clock as (select (current_timestamp at time zone $1::text)::date today)
      select u.id,u.name,u.email,u.target_role,u.daily_target,u.weekly_target,u.email_morning,u.email_evening,
        rt.company target_company,rt.job_title target_job_title,
        (select a2.topic from attempts a2 where a2.user_id=u.id and a2.kind='mcq' group by a2.topic order by avg(a2.correct::int),count(*) desc limit 1) weak_aptitude_topic,
        (count(a.id) filter (where a.created_at >= (c.today::timestamp at time zone $1::text)) + (select count(*) from mock_interview_answers mi where mi.user_id=u.id and mi.created_at >= (c.today::timestamp at time zone $1::text)))::int today_total,
        count(distinct a.ref_id) filter (where a.kind='coding' and a.created_at >= (c.today::timestamp at time zone $1::text))::int coding_today,
        count(a.id) filter (where a.kind='mcq' and a.created_at >= (c.today::timestamp at time zone $1::text))::int mcq_today,
        count(a.id) filter (where a.kind='mcq' and a.correct and a.created_at >= (c.today::timestamp at time zone $1::text))::int correct_today,
        (count(distinct a.ref_id) filter (where a.kind='interview' and a.created_at >= (c.today::timestamp at time zone $1::text)) + (select count(*) from mock_interview_answers mi where mi.user_id=u.id and mi.created_at >= (c.today::timestamp at time zone $1::text)))::int interviews_today,
        (count(a.id) filter (where a.created_at >= ((c.today-6)::timestamp at time zone $1::text)) + (select count(*) from mock_interview_answers mi where mi.user_id=u.id and mi.created_at >= ((c.today-6)::timestamp at time zone $1::text)))::int week_total,
        (count(a.id) filter (where a.created_at >= ((c.today-1)::timestamp at time zone $1::text) and a.created_at < (c.today::timestamp at time zone $1::text)) + (select count(*) from mock_interview_answers mi where mi.user_id=u.id and mi.created_at >= ((c.today-1)::timestamp at time zone $1::text) and mi.created_at < (c.today::timestamp at time zone $1::text)))::int yesterday_total,
        count(distinct a.ref_id) filter (where a.kind='coding' and a.created_at >= ((c.today-1)::timestamp at time zone $1::text) and a.created_at < (c.today::timestamp at time zone $1::text))::int coding_yesterday,
        count(a.id) filter (where a.kind='mcq' and a.created_at >= ((c.today-1)::timestamp at time zone $1::text) and a.created_at < (c.today::timestamp at time zone $1::text))::int mcq_yesterday,
        count(a.id) filter (where a.kind='mcq' and a.correct and a.created_at >= ((c.today-1)::timestamp at time zone $1::text) and a.created_at < (c.today::timestamp at time zone $1::text))::int correct_yesterday,
        (count(distinct a.ref_id) filter (where a.kind='interview' and a.created_at >= ((c.today-1)::timestamp at time zone $1::text) and a.created_at < (c.today::timestamp at time zone $1::text)) + (select count(*) from mock_interview_answers mi where mi.user_id=u.id and mi.created_at >= ((c.today-1)::timestamp at time zone $1::text) and mi.created_at < (c.today::timestamp at time zone $1::text)))::int interviews_yesterday,
        string_agg(distinct a.topic, ', ') filter (where a.created_at >= (c.today::timestamp at time zone $1::text)) practiced_topics,
        string_agg(distinct a.topic, ', ') filter (where a.kind='mcq' and a.correct=false and a.created_at >= (c.today::timestamp at time zone $1::text)) missed_topics
      from users u cross join clock c
      left join attempts a on a.user_id=u.id and a.created_at >= ((c.today-6)::timestamp at time zone $1::text)
      left join readiness_targets rt on rt.user_id=u.id
      where coalesce(u.role,'student') <> 'admin'
      group by u.id,c.today,rt.company,rt.job_title order by u.id`, [zone])).rows;
  }

  async function claim(userId, date, kind) {
    const r = await db.query(`insert into email_report_log(user_id,send_date,kind,status)
      values($1,$2,$3,'sending') on conflict(user_id,send_date,kind) do update
      set status='sending',attempts=email_report_log.attempts+1,updated_at=now()
      where email_report_log.status='failed' or (email_report_log.status='sending' and email_report_log.updated_at<now()-interval '15 minutes')
      returning user_id`, [userId, date, kind]);
    return r.rowCount > 0;
  }

  async function sendOne(tx, row, date, kind, sentBy = null) {
    if (!row.email) return { status: 'missing_email' };
    if (!(await claim(row.id, date, kind))) return { status: 'already_sent' };
    const daily = row.daily_target || 3, weekly = row.weekly_target || 15;
    const acc = row.mcq_today ? Math.round(100 * row.correct_today / row.mcq_today) : null;
    const name = (row.name || 'there').trim();
    const prepFocus = [row.target_job_title, row.target_company].filter(Boolean).join(' at ') || row.target_role || 'your placement goal';
    const subject = sentBy ? (kind === 'morning' ? 'Placement Cell · Your plan for today' : 'Placement Cell · Your daily performance') : kind === 'morning' ? `Your placement plan for today · ${daily} activities` : `Your VPlace daily progress: ${row.today_total}/${daily}`;
    const todayPlan = [
      { title: 'Coding practice', time: '30 min', detail: `Solve one ${row.target_role || 'target-role'} problem. Explain your approach and note its time and space complexity.` },
      { title: 'Aptitude practice', time: '20 min', detail: row.weak_aptitude_topic ? `Start with ${row.weak_aptitude_topic}, then review every incorrect answer.` : 'Complete a 10-question mixed set and write down the method for any missed question.' },
      { title: 'Interview rehearsal', time: '15 min', detail: `Practise one ${row.target_job_title || row.target_role || 'placement'} answer using a clear situation, action and result.` }
    ].slice(0, Math.max(1, Math.min(daily, 3)));
    const remaining = Math.max(0, weekly - row.week_total),weekPct=Math.min(100,Math.round(100*row.week_total/weekly));
    const yesterday = row.yesterday_total
      ? `Yesterday you logged ${row.yesterday_total} ${row.yesterday_total===1?'activity':'activities'}: ${row.coding_yesterday} coding, ${row.mcq_yesterday} aptitude and ${row.interviews_yesterday} interview.`
      : 'No practice was recorded yesterday. Treat today as a fresh start and begin with whichever activity feels easiest.';
    const lines = kind === 'morning' ? [
      `Good morning, ${name}.`,
      `Your preparation focus: ${prepFocus}.`,
      `TODAY'S PLAN · ${todayPlan.length} focused activities · about ${todayPlan.reduce((n,x)=>n+parseInt(x.time,10),0)} minutes`,
      ...todayPlan.map((x,i)=>`${String(i+1).padStart(2,'0')} · ${x.title} (${x.time})\n${x.detail}`),
      `WEEKLY PROGRESS · ${row.week_total} of ${weekly} activities complete (${remaining} remaining).`,
      yesterday,
      row.mcq_yesterday ? `Yesterday's aptitude accuracy was ${Math.round(100 * row.correct_yesterday / row.mcq_yesterday)}% (${row.correct_yesterday}/${row.mcq_yesterday}).` : '',
      `Choose a realistic time for each block; consistency matters more than doing everything at once.`,
      `Target role: ${row.target_role || 'Software Engineer'}.`
    ].filter(Boolean) : [
      `Hi ${name}, here is your placement-prep report for ${date}.`,
      `Daily target: ${row.today_total}/${daily} activities${row.today_total >= daily ? ' — reached!' : ` — ${daily - row.today_total} to go`}.`,
      `Weekly target: ${row.week_total}/${weekly} activities${row.week_total >= weekly ? ' — reached!' : ` — ${weekly - row.week_total} to go`}.`,
      `Today's activity: ${row.coding_today} coding problems, ${row.mcq_today} aptitude questions, and ${row.interviews_today} interview practices.`,
      row.mcq_today ? `Aptitude accuracy: ${row.correct_today}/${row.mcq_today} correct (${acc}%).` : `Aptitude accuracy: no questions answered today.`,
      row.practiced_topics ? `Topics you practised: ${row.practiced_topics}.` : `Topics practised: none recorded today.`,
      row.missed_topics ? `Topics to revisit from missed aptitude answers: ${row.missed_topics}.` : row.mcq_today ? `You had no missed aptitude answers today; keep that understanding fresh with spaced review.` : `Start tomorrow with a short aptitude set to identify which topics need the most attention.`,
      acc !== null && acc < 60 ? `Next focus: review ${row.missed_topics || 'today’s aptitude topics'} before attempting another timed set; today's accuracy was ${acc}%.` : row.today_total < daily ? `Next focus: plan a ${daily - row.today_total}-activity session tomorrow to close today's target gap.` : `Next focus: keep a steady routine tomorrow and continue preparing for ${row.target_role || 'Software Engineer'}.`
    ];
    const text = lines.join('\n\n');
    const signature = sentBy ? `Prepared by ${sentBy}\nVPlace AI Placement Cell` : 'Your activity summary is based on practice recorded in VPlace AI.';
    const body = kind === 'morning' ? `<div style="margin:0;background:#f3f5f9;padding:28px 12px;font:15px/1.6 Arial,sans-serif;color:#202938"><table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;max-width:640px;margin:auto;background:#fff;border:1px solid #e3e8ef;border-radius:16px;overflow:hidden"><tr><td style="padding:22px 28px;background:#263f5b;color:#fff"><div style="font-size:12px;letter-spacing:1.4px;font-weight:700;color:#c8d9ef">VPLACE AI · DAILY PLACEMENT BRIEF</div><div style="font-size:24px;line-height:1.25;font-weight:700;margin-top:8px">Your plan for today</div></td></tr><tr><td style="padding:26px 28px"><p style="font-size:19px;font-weight:700;margin:0 0 4px">Good morning, ${html(name)}.</p><p style="color:#58677a;margin:0 0 20px">A focused plan for <b>${html(prepFocus)}</b></p><table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;background:#f4f7fb;border-radius:12px"><tr><td style="padding:16px 18px"><div style="font-size:12px;letter-spacing:.8px;color:#65758a;font-weight:700">TODAY’S TARGET</div><div style="font-size:21px;font-weight:700;margin-top:2px">${daily} practice activities</div><div style="font-size:13px;color:#65758a">${todayPlan.reduce((n,x)=>n+parseInt(x.time,10),0)} minutes of guided focus</div></td></tr></table><h3 style="font-size:16px;margin:22px 0 8px">Your suggested plan</h3>${todayPlan.map((x,i)=>`<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 8px;border:1px solid #e6eaf0;border-radius:10px"><tr><td style="width:42px;padding:12px 8px 12px 14px;vertical-align:top"><span style="display:inline-block;background:#e9eff8;color:#294866;border-radius:8px;padding:5px 8px;font-weight:700">${String(i+1).padStart(2,'0')}</span></td><td style="padding:11px 14px 11px 4px"><div style="font-weight:700">${html(x.title)} <span style="font-weight:400;color:#6b7788">· ${html(x.time)}</span></div><div style="font-size:13px;color:#566579;margin-top:3px">${html(x.detail)}</div></td></tr></table>`).join('')}<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-top:20px;background:#f8f9fc;border-radius:10px"><tr><td style="padding:15px 17px"><div style="display:flex;justify-content:space-between;gap:10px;font-size:13px"><b>Your week so far</b><span>${row.week_total}/${weekly} activities · ${remaining} remaining</span></div><div style="height:8px;background:#e3e8ef;border-radius:8px;margin-top:9px"><div style="height:8px;width:${weekPct}%;background:#42698f;border-radius:8px"></div></div></td></tr></table><h3 style="font-size:15px;margin:20px 0 4px">Yesterday</h3><p style="font-size:13px;color:#566579;margin:0">${html(yesterday)}${row.mcq_yesterday?` Aptitude accuracy: ${Math.round(100*row.correct_yesterday/row.mcq_yesterday)}%.`:''}</p><p style="font-size:13px;color:#566579;margin:20px 0 0">Choose a realistic time for each block. Consistency matters more than doing everything at once.</p><p style="font-size:12px;color:#7b8795;border-top:1px solid #e8ecf1;padding-top:14px;margin:20px 0 0;white-space:pre-line">${html(signature)}</p></td></tr></table></div>` : `<div style="margin:0;background:#f3f5f9;padding:28px 12px;font:15px/1.6 Arial,sans-serif;color:#202938"><table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;max-width:640px;margin:auto;background:#fff;border:1px solid #e3e8ef;border-radius:16px"><tr><td style="padding:22px 28px;background:#263f5b;color:#fff;font-size:20px;font-weight:700">VPlace AI · Daily performance</td></tr><tr><td style="padding:26px 28px">${lines.map((line,i)=>`<p style="margin:${i?'12px 0':'0 0 18px'};white-space:pre-line">${html(line)}</p>`).join('')}<p style="font-size:12px;color:#7b8795;border-top:1px solid #e8ecf1;padding-top:14px;margin-top:20px;white-space:pre-line">${html(signature)}</p></td></tr></table></div>`;
    try {
      await tx.sendMail({ from, to: row.email, subject, text: `${text}\n\n${signature}`, html: body });
      await db.query("update email_report_log set status='sent',sent_at=now(),updated_at=now() where user_id=$1 and send_date=$2 and kind=$3", [row.id, date, kind]);
      return { status: 'sent' };
    } catch (e) {
      console.error(`[reports] email failed for user ${row.id}:`, e.message);
      await db.query("update email_report_log set status='failed',updated_at=now() where user_id=$1 and send_date=$2 and kind=$3", [row.id, date, kind]).catch(() => {});
      return { status: 'failed' };
    }
  }

  async function run(kind, date) {
    const tx = mail;
    if (!tx) return { enabled: false, kind, date, sent: 0, failed: 0, skipped: 0 };
    const pref = kind === 'morning' ? 'email_morning' : 'email_evening';
    const rows = (await reportRows()).filter(row => row[pref]);
    let sent = 0, failed = 0, skipped = 0;
    for (let i = 0; i < rows.length; i += 5) {
      const results = await Promise.all(rows.slice(i, i + 5).map(row => sendOne(tx, row, date, kind)));
      for (const result of results) result.status === 'sent' ? sent++ : result.status === 'failed' ? failed++ : skipped++;
    }
    console.log(`[reports] ${kind} reports processed for ${date}: ${sent} sent, ${failed} failed, ${skipped} skipped`);
    return { enabled: true, kind, date, matched: rows.length, sent, failed, skipped };
  }

  async function tick() {
    if (running) return;
    running = true;
    try {
      const now = new Date(), time = timeParts.format(now), date = dateParts.format(now);
      for (const [kind, at] of [['morning', morningAt], ['evening', eveningAt]]) {
        const [h, m] = at.split(':').map(Number), [nh, nm] = time.split(':').map(Number);
        const minute = nh * 60 + nm, scheduled = h * 60 + m;
        if (minute >= scheduled && minute <= scheduled + 10) await run(kind, date);
      }
    } catch (e) { console.error('[reports] scheduler error:', e.message); }
    finally { running = false; }
  }
  // Vercel functions are request-driven; scheduled sends are invoked by Vercel Cron instead.
  if (!process.env.VERCEL) {
    tick();
    setInterval(tick, 30_000).unref();
    console.log(`[reports] enabled for ${zone}: morning ${morningAt}, evening ${eveningAt}`);
  } else {
    console.log(`[reports] Vercel Cron mode for ${zone}: morning ${morningAt}, evening ${eveningAt}`);
  }
  return {
    status: () => ({ enabled: !!mail, sender: from, timezone: zone, morningAt, eveningAt }),
    async runScheduled(kind) {
      if (!['morning', 'evening'].includes(kind)) throw Error('Choose a morning target or evening performance report.');
      return run(kind, dateParts.format(new Date()));
    },
    async sendNow(userIds, kind, adminName) {
      if (!mail) throw Error('Email is not configured. Set SMTP_HOST, SMTP_USER and SMTP_PASS first.');
      if (!['morning', 'evening'].includes(kind)) throw Error('Choose a morning target or evening performance report.');
      const wanted = new Set(userIds.map(Number)), rows = (await reportRows()).filter(x => wanted.has(Number(x.id)));
      let sent = 0, failed = 0, skipped = 0;
      const date = dateParts.format(new Date());
      for (let i = 0; i < rows.length; i += 5) {
        const results = await Promise.all(rows.slice(i, i + 5).map(row => sendOne(mail, row, date, kind, adminName || 'the Placement Cell')));
        for (const result of results) result.status === 'sent' ? sent++ : result.status === 'failed' ? failed++ : skipped++;
      }
      return { date, requested: userIds.length, matched: rows.length, sent, failed, skipped };
    }
  };
};
