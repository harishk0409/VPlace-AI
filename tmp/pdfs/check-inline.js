

    const $ = s => document.querySelector(s);
    let T = localStorage.token, U = JSON.parse(localStorage.user || 'null'), reg = false, CH = [], SCHOOL_DATA = {};

    // Theme management
    const initTheme = () => {
      const saved = localStorage.theme;
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      document.documentElement.dataset.theme = saved || (prefersDark ? 'dark' : 'light');
    };
    const toggleTheme = () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      localStorage.theme = next;
      const btn = $('#themeBtn');
      if (btn) btn.setAttribute('aria-checked', String(next === 'dark'));
    };
    initTheme();

    const api = async (p, m = 'GET', b) => {
      const r = await fetch('/api' + p, {
        method: m,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + T },
        body: b && JSON.stringify(b)
      });
      const j = await r.json().catch(() => ({}));
      if (r.status === 401 && T) { out(); throw Error(j.error); }
      if (!r.ok) {
        const e = Error(j.error || (r.status === 404 ? 'Server is outdated: replace server.js and restart it' : 'Request failed'));
        e.fields = j.errors;
        e.code = j.code;
        throw e;
      }
      return j;
    };

    const out = () => {
      const savedTheme = localStorage.theme;
      localStorage.clear();
      if (savedTheme) localStorage.theme = savedTheme;
      T = U = null;
      boot();
    };

    const greet = () => {
      const h = new Date().getHours();
      return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    };
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    const bindSchoolFields = (schoolId, programmeId, currentSchool = '', currentProgramme = '') => {
      const school = $('#' + schoolId), programme = $('#' + programmeId);
      school.innerHTML = '<option value="">Choose your school</option>' + Object.keys(SCHOOL_DATA).map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
      school.value = currentSchool || '';
      const fillProgrammes = () => {
        const list = SCHOOL_DATA[school.value] || [];
        programme.innerHTML = `<option value="">${list.length ? 'Choose your programme' : 'Choose your school first'}</option>` + list.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
        programme.disabled = !list.length;
        if (currentProgramme && list.includes(currentProgramme)) programme.value = currentProgramme;
        currentProgramme = '';
      };
      school.onchange = () => { fillProgrammes(); if (schoolId === 'school') mark('school', ''); if (programmeId === 'programme') mark('programme', ''); };
      fillProgrammes();
    };

    async function boot() {
      $('#auth').hidden = !!T;
      $('#app').hidden = !T;
      if (!T) {
        try {
          const [roles, schools] = await Promise.all([fetch('/api/roleslist').then(r => r.json()), fetch('/api/schools').then(r => r.json())]);
          SCHOOL_DATA = schools;
          $('#tr').innerHTML = roles.map(r => `<option>${esc(r)}</option>`).join('');
          bindSchoolFields('school', 'programme');
        } catch (_) {}
        return;
      }
      nav();
      show('dash');
    }

    // Auth Mode Switching
    function setAuthMode(isReg) {
      reg = isReg;
      $('#nf').hidden = !reg;
      $('#tabIn').classList.toggle('on', !reg);
      $('#tabUp').classList.toggle('on', reg);
      $('#tabIn').setAttribute('aria-selected', String(!reg));
      $('#tabUp').setAttribute('aria-selected', String(reg));
      $('#authTitle').textContent = reg ? 'Create your account' : 'Welcome back';
      $('#go').textContent = reg ? 'Create account' : 'Sign in';
      $('#amsg').textContent = reg ? 'Tell us a little about yourself and we’ll shape a plan around your goals.' : 'Pick up right where you left off.';
      $('#authAltText').textContent = reg ? 'Already have an account?' : "Don't have an account?";
      $('#authAltBtn').textContent = reg ? 'Sign in' : 'Create one';
      $('#p').autocomplete = reg ? 'new-password' : 'current-password';
      ['n', 'e', 'p'].forEach(i => { mark(i, ''); delete $('#' + i).dataset.t; });
      if ($('#school')) { mark('school', ''); mark('programme', ''); }
      $('#err').textContent = '';
      strength();
    }

    $('#tabIn').onclick = () => setAuthMode(false);
    $('#tabUp').onclick = () => setAuthMode(true);
    $('#authAltBtn').onclick = () => setAuthMode(!reg);

    const RULES = {
      n: v => v.trim() ? '' : 'Name is required',
      e: v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? '' : 'Enter a valid email address',
      p: v => v.length >= 6 ? '' : 'Password must be at least 6 characters',
      school: v => v ? '' : 'Choose your school',
      programme: v => v ? '' : 'Choose your programme'
    };
    const FE = { n: 'en', e: 'ee', p: 'ep', school: 'es', programme: 'epg' }, MAP = { name: 'n', email: 'e', password: 'p', school: 'school', programme: 'programme' };
    const mark = (id, msg) => { $('#' + id).classList.toggle('bad', !!msg); $('#' + FE[id]).textContent = msg; };
    const check = id => { const m = RULES[id]($('#' + id).value); mark(id, m); return m; };

    function strength() {
      const v = $('#p').value;
      const k = [/[a-z]/, /[A-Z]/, /\d/, /[^\w\s]/].filter(x => x.test(v)).length;
      const ok = v.length >= 8 && k >= 3;
      $('#ps').className = 'ps' + (ok ? 1 : 0);
      $('#ps').textContent = !reg || !v ? '' : ok ? 'Strong password' : 'Weak password: use 8+ characters with upper, lower, number, and symbol';
    }

    ['n', 'e', 'p'].forEach(id => {
      const el = $('#' + id);
      el.addEventListener('blur', () => { if (el.value || el.dataset.t) { el.dataset.t = 1; if (reg || id !== 'n') check(id); } });
      el.addEventListener('input', () => { if (el.dataset.t && (reg || id !== 'n')) check(id); if (id === 'p') strength(); });
      el.addEventListener('keydown', ev => { if (ev.key === 'Enter') $('#go').click(); });
    });

    $('#go').onclick = async () => {
      const ids = reg ? ['n', 'school', 'programme', 'e', 'p'] : ['e', 'p'];
      if (ids.map(check).some(Boolean)) { $('#err').textContent = ''; return; }
      const btn = $('#go');
      const prevText = btn.textContent;
      btn.disabled = true;
      btn.textContent = reg ? 'Creating account…' : 'Signing in…';
      try {
        const j = await api(reg ? '/register' : '/login', 'POST', {
          name: $('#n').value,
          email: $('#e').value,
          password: $('#p').value,
          target_role: $('#tr').value,
          school: $('#school').value,
          programme: $('#programme').value
        });
        T = j.token;
        U = j.user;
        localStorage.token = T;
        localStorage.user = JSON.stringify(U);
        boot();
      } catch (x) {
        if (x.code === 'no_user') {
          mark('e', "User doesn't exist");
          $('#err').innerHTML = 'We couldn’t find an account with that email. <a href="#" id="mk">Create an account</a>';
          $('#mk').onclick = ev => { ev.preventDefault(); setAuthMode(true); };
        } else if (x.fields) {
          for (const [k, m] of Object.entries(x.fields)) mark(MAP[k], m);
          $('#err').textContent = '';
        } else {
          $('#err').textContent = x.message;
        }
      } finally {
        btn.disabled = false;
        btn.textContent = prevText;
      }
    };

    const TABS = {
      dash: 'Dashboard',
      code: 'Coding',
      apt: 'Aptitude',
      itv: 'Interview',
      mock: 'AI Mock Interview',
      res: 'Resume',
      roles: 'Roles & Skill Gaps',
      saved: 'Saved Practice'
    };

    function userMenu() {
      let m = $('#userMenu');
      if (m) return m;
      m = document.createElement('div');
      m.id = 'userMenu';
      m.hidden = true;
      m.innerHTML = '<button data-um="profile">Profile</button><button data-um="logout">Log out</button>';
      document.body.appendChild(m);
      m.addEventListener('click', e => {
        const k = e.target.dataset.um;
        if (!k) return;
        m.hidden = true;
        if (k === 'profile') show('profile');
        if (k === 'logout') out();
      });
      document.addEventListener('click', e => {
        if (!e.target.closest('#userBtn') && !e.target.closest('#userMenu')) m.hidden = true;
      });
      return m;
    }

    function nav() {
      const isDark = document.documentElement.dataset.theme === 'dark';
      $('#nav').innerHTML =
        `<span class="brand-mark"><img class="brand-logo" src="vit-logo.png" alt="VIT" onerror="this.outerHTML='<span class=&quot;brand-dot&quot;></span>'">VPlace AI</span>` +
        Object.entries(TABS).map(([k, v]) => `<button class="nav-link" data-k="${k}">${v}</button>`).join('') +
        `<span class="sp"></span>` +
        `<button class="user-pill" id="userBtn" aria-haspopup="true" aria-label="${esc(U.name)} account menu" title="${esc(U.name)}">${esc(U.name)} ▾</button>` +
        `<button class="theme-toggle" id="themeBtn" role="switch" aria-checked="${isDark}" aria-label="Dark mode" title="Switch light / dark theme">` +
          `<svg class="ico sun" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>` +
          `<svg class="ico moon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>` +
          `<span class="knob"></span></button>` +
        '';

      $('#nav').onclick = e => {
        if (e.target.dataset.k) show(e.target.dataset.k);
        if (e.target.id === 'lo') out();
        if (e.target.closest('#themeBtn')) toggleTheme();
        const ub = e.target.closest('#userBtn');
        if (ub) {
          const m = userMenu(), r = ub.getBoundingClientRect();
          m.style.top = (r.bottom + 6) + 'px';
          m.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
          m.hidden = !m.hidden;
        }
      };
    }

    async function show(k) {
      document.querySelectorAll('nav [data-k]').forEach(b => b.classList.toggle('on', b.dataset.k === k));
      CH.forEach(c => c.destroy());
      CH = [];
      $('#main').innerHTML = '<div class="card" role="status" aria-live="polite"><span class="skeleton large"></span><div class="loading-grid"><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span></div><span class="skeleton short"></span></div><div class="grid-2"><div class="card"><span class="skeleton large"></span><span class="skeleton"></span><span class="skeleton short"></span></div><div class="card"><span class="skeleton large"></span><span class="skeleton"></span><span class="skeleton short"></span></div></div>';
      try {
        await V[k]();
      } catch (x) {
        $('#main').innerHTML = `<div class="card" role="alert"><h2>We couldn't load this page</h2><p style="color:var(--bad)">${esc(x.message||'Something went wrong while loading this section.')}</p><button class="btn" id="retryView">Try again</button></div>`;
        $('#retryView').onclick = () => show(k);
      }
    }

    const chart = (id, cfg) => CH.push(new Chart($(id), cfg));
    const LC75_PATTERNS = [
      'Array / String', 'Two Pointers', 'Sliding Window', 'Prefix Sum', 'Hash Map / Set',
      'Stack', 'Queue', 'Linked List', 'Binary Tree - DFS', 'Binary Tree - BFS',
      'Binary Search Tree', 'Graphs - DFS', 'Graphs - BFS', 'Heap / Priority Queue',
      'Binary Search', 'Backtracking', 'DP - 1D', 'DP - Multidimensional',
      'Bit Manipulation', 'Trie', 'Intervals', 'Monotonic Stack'
    ];

    let P = [], APT = 'prac', APT_TOPIC = '', APT_COURSE = '', APT_MODULE = '', APT_MODULES = [], TEST = null, TMR = null;

    const toast = m => {
      let t = $('#toast');
      if (!t) {
        t = document.createElement('div');
        t.id = 'toast';
        t.setAttribute('role', 'alert');
        t.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:var(--bad);color:#fff;padding:10px 18px;border-radius:10px;font-weight:600;font-size:14px;box-shadow:0 8px 24px rgba(0,0,0,.25);z-index:50';
        document.body.appendChild(t);
      }
      t.textContent = m;
      t.style.background = /failed|error|invalid|could not|unable|wrong|missing|not configured/i.test(String(m)) ? 'var(--bad)' : 'var(--ok)';
      t.hidden = false;
      clearTimeout(t._t);
      t._t = setTimeout(() => t.hidden = true, 4000);
    };

    const prog = () => {
      const pat = $('#pat').value;
      const scoped = pat ? P.filter(p => p.topic === pat) : P;
      const solvedAll = P.filter(p => p.solved).length;
      const solvedScoped = scoped.filter(p => p.solved).length;
      const revCount = P.filter(p => p.revision).length;
      const label = pat ? `${pat}: ${solvedScoped}/${scoped.length} solved` : `Overall progress: ${solvedAll}/${P.length} solved`;
      $('#pg').textContent = `${label} · Marked for revision: ${revCount}. Solve on LeetCode, then update status here.`;
    };

    const drawP = () => {
      const pat = $('#pat').value, status = $('#st').value, set = $('#pcset')?.value || '', search = ($('#psrch')?.value || '').trim().toLowerCase();
      prog();
      const filtered = P.filter(p => {
        if (set === 'core' && !p.lc75) return false;
        if (set === 'extended' && p.lc75) return false;
        if (pat && p.topic !== pat) return false;
        if (status === 'todo' && p.solved) return false;
        if (status === 'solved' && !p.solved) return false;
        if (status === 'rev' && !p.revision) return false;
        if (search && !`${p.title} ${p.topic} ${p.lc_no || ''}`.toLowerCase().includes(search)) return false;
        return true;
      });
      $('#pg').textContent += ` Showing ${filtered.length} of ${P.length} problems.`;
      $('#l').innerHTML = filtered.map(p => `
        <div class="row">
          <div>
            <a href="${p.url}" target="_blank" rel="noopener">${p.lc_no ? p.lc_no + '. ' : ''}${esc(p.title)}</a>
            <div><span class="chip">${esc(p.topic)}</span><span class="diff ${p.difficulty}">${p.difficulty}</span></div>
          </div>
          <div class="row-actions">
            <button class="btn alt" data-act="aiprob" data-id="${p.id}" data-t="${esc(p.title)}">Ask AI</button>
            <button class="btn alt" data-act="saveitem" data-kind="coding" data-id="${p.id}" data-saved="${p.saved?1:0}">${p.saved?'★ Saved':'☆ Save'}</button>
            <button class="btn alt btn-rev${p.revision ? ' on' : ''}" data-act="rev" data-id="${p.id}">${p.revision ? 'Marked' : 'Revise later'}</button>
            <button class="${p.solved ? 'chip g' : 'btn alt'}" data-act="solve" data-id="${p.id}" title="Click to toggle">${p.solved ? '✓ Solved' : 'Mark solved'}</button>
          </div>
        </div>`).join('') || '<p class="mut" style="padding:12px 0">Nothing here yet. Try adjusting your filters.</p>';
    };

    const prac = async () => {
      const params = new URLSearchParams();
      if (APT_TOPIC) params.set('topic', APT_TOPIC);
      if (APT_MODULE) params.set('module', APT_MODULE);
      if (APT_COURSE) params.set('course', APT_COURSE);
      const q = await api('/mcq/next' + (params.size ? '?' + params : ''));
      if (!q) { $('#am').innerHTML = '<div class="card"><p class="mut">No aptitude questions are available for this filter yet.</p></div>'; return; }
      $('#am').innerHTML = `
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px">
            <span class="chip">${esc(q.topic)}</span>
            <span class="mut" style="font-size:13px">Placement Practice</span>
          </div>
          <h3>${esc(q.q)}</h3>
          ${q.options.map((o, i) => `<button class="opt" data-act="ans" data-id="${q.id}" data-i="${i}">${esc(o)}</button>`).join('')}
          <div style="margin-top:12px"><button class="btn alt" data-act="hint" data-h="${esc(q.hint || 'No hint available for this question.')}">Show hint</button> <button class="btn alt" data-act="aihint" data-id="${q.id}">Ask AI for a nudge</button></div>
          <button class="btn alt" style="margin-top:6px" data-act="saveitem" data-kind="aptitude" data-id="${q.id}" data-saved="${q.saved?1:0}">${q.saved?'★ Saved':'☆ Save for review'}</button>
          <p id="hx" class="mut" style="margin-top:10px"></p>
          <div id="x"></div>
        </div>`;
    };

    const testIntro = () => {
      $('#am').innerHTML = `
        <div class="card">
          <h3>Timed Aptitude Assessment</h3>
          <p class="mut">Up to 25 randomized questions from your selected syllabus and topic · 10-minute timer. Hints and solutions unlock after you submit; unanswered questions count as incorrect.</p>
          <button class="btn" data-act="start">Begin Assessment</button>
        </div>`;
    };

    const renderTest = () => {
      $('#am').innerHTML =
        `<div class="card" style="display:flex;justify-content:space-between;align-items:center;position:sticky;top:68px;z-index:10">
          <b>Time remaining: <span id="tm" style="font-variant-numeric:tabular-nums;color:var(--pri)">10:00</span></b>
          <span class="mut">${TEST.qs.length} Questions</span>
        </div>` +
        TEST.qs.map((x, n) => `
          <div class="card" data-q="${x.id}">
            <span class="chip" style="margin-bottom:8px">${esc(x.topic)}</span>
            <h3>${n + 1}. ${esc(x.q)}</h3>
            ${x.options.map((o, i) => `<button class="opt" data-act="pick" data-id="${x.id}" data-i="${i}">${esc(o)}</button>`).join('')}
          </div>`).join('') +
        `<div class="card"><span id="answeredCount">0 of ${TEST.qs.length} answered</span><button class="btn" data-act="submit" style="margin-left:12px">Submit Assessment</button></div>`;
    };

    const tick = () => {
      const el = $('#tm');
      if (!el || !TEST) { clearInterval(TMR); return; }
      const s = Math.max(0, Math.round((TEST.end - Date.now()) / 1000));
      el.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
      if (s <= 60) el.style.color = 'var(--bad)';
      if (!s) ACT.submit();
    };

    const ACT = {
      go(b) { show(b.dataset.k); },
      goalEdit() { $('#gf').hidden = !$('#gf').hidden; },
      async goalSave() {
        const n = (id, max) => Math.max(1, Math.min(max, parseInt($(id).value, 10) || 1));
        const goals = { d: n('#gd', 99), w: n('#gw', 999) };
        await api('/targets', 'PUT', { daily: goals.d, weekly: goals.w });
        localStorage.goals = JSON.stringify(goals);
        show('dash');
      },
      async progressReport() {
        const [s, p, g] = await Promise.all([api('/dashboard'), api('/profile'), api('/targets')]);
        const escHTML = v => esc(String(v ?? ''));
        const topics = (s.topics || []).slice().sort((a,b) => b.n - a.n).map(t => `<tr><td>${escHTML(t.topic)}</td><td>${t.n}</td><td>${t.acc ?? 0}%</td></tr>`).join('');
        const activity = (s.last14 || []).map(x => `<tr><td>${escHTML(x.d)}</td><td>${x.c}</td><td><span style="display:block;height:8px;width:${Math.min(100,Math.round(x.c/Math.max(1,...(s.last14||[]).map(y=>y.c))*100))}%;background:#3b5b7a;border-radius:8px"></span></td></tr>`).join('');
        const recent = (s.recent || []).map(x => `<li><b>${escHTML(({coding:'Coding',mcq:'Aptitude',interview:'Interview'})[x.kind]||'Practice')}</b> · ${escHTML(x.label)} · ${new Date(x.created_at).toLocaleDateString()}</li>`).join('');
        const accuracy = s.mcq ? Math.round(100*s.mcqok/s.mcq) : 0;
        const report = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escHTML(p.name)} — VPlace AI Progress Report</title><style>body{font:15px/1.55 Arial,sans-serif;color:#1a2128;max-width:850px;margin:32px auto;padding:0 22px}header{border-bottom:3px solid #3b5b7a;padding-bottom:18px;margin-bottom:24px}h1{margin:0;color:#2b425a}h2{margin:26px 0 8px;color:#2b425a}.mut{color:#5c6670}.score{font-size:38px;font-weight:700;color:#3b5b7a}table{width:100%;border-collapse:collapse;margin:10px 0 20px}td,th{text-align:left;padding:9px;border-bottom:1px solid #dfe5eb}button{padding:10px 16px;border:0;border-radius:8px;background:#3b5b7a;color:white;font-weight:700;cursor:pointer}@media print{button{display:none}body{margin:0 auto}}</style><body><button onclick="window.print()">Print / Save as PDF</button><header><h1>VPlace AI · Student Progress Report</h1><p class="mut">Generated ${new Date().toLocaleString()}</p><h2>${escHTML(p.name)}</h2><p>${escHTML(p.dept)} · ${escHTML(p.programme)}<br>Target role: <b>${escHTML(p.target_role)}</b></p></header><h2>Practice progress snapshot</h2><div class="score">${s.ready}%</div><p class="mut">Activity-based snapshot for coding, aptitude and interview practice. It does not measure every company requirement or predict a hiring outcome. Use the Readiness Roadmap for a broader evidence and gap review.</p><table><tr><th>Area</th><th>Score</th><th>Evidence</th></tr><tr><td>Coding</td><td>${s.components.coding}/50</td><td>${s.coding} problems solved</td></tr><tr><td>Aptitude</td><td>${s.components.aptitude}/30</td><td>${accuracy}% · ${s.mcq} questions answered</td></tr><tr><td>Interview</td><td>${s.components.interview}/20</td><td>${s.itv} practice answers</td></tr></table><h2>Goals and consistency</h2><p>Current streak: <b>${s.streak} days</b> · Best streak: <b>${s.best} days</b><br>Targets: <b>${g.daily}</b> activities daily · <b>${g.weekly}</b> weekly</p><h2>Accuracy by topic</h2><table><tr><th>Topic</th><th>Attempts</th><th>Accuracy</th></tr>${topics||'<tr><td colspan="3">No aptitude activity yet.</td></tr>'}</table><h2>Last 14 days</h2><table><tr><th>Date</th><th>Activities</th><th>Trend</th></tr>${activity}</table><h2>Recent activity</h2><ul>${recent||'<li>No recorded activity yet.</li>'}</ul><p class="mut">Prepared by VPlace AI. Verify details before sharing this report.</p></body></html>`;
        const url=URL.createObjectURL(new Blob([report],{type:'text/html;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='vplace-progress-'+new Date().toISOString().slice(0,10)+'.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);toast('Printable progress report downloaded');
      },
      async solve(b) {
        const j = await api(`/problems/${b.dataset.id}/solve`, 'POST');
        if (typeof j.solved !== 'boolean') throw Error('Server is outdated: replace server.js, stop all node processes and run npm start again');
        P.find(p => p.id == b.dataset.id).solved = j.solved;
        b.className = j.solved ? 'chip g' : 'btn alt';
        b.textContent = j.solved ? '✓ Solved' : 'Mark solved';
        prog();
      },
      async rev(b) {
        const j = await api(`/problems/${b.dataset.id}/revision`, 'POST');
        if (typeof j.revision !== 'boolean') throw Error('Server is outdated: replace server.js, stop all node processes and run npm start again');
        P.find(p => p.id == b.dataset.id).revision = j.revision;
        drawP();
      },
      mode(b) { APT = b.dataset.m; clearInterval(TMR); show('apt'); },
      hint(b) { $('#hx').textContent = 'Hint: ' + b.dataset.h; },
      async ans(b) {
        const c = $('#am .card');
        if (c.dataset.done) return;
        c.dataset.done = 1;
        try {
          const r = await api(`/mcq/${b.dataset.id}/answer`, 'POST', { choice: b.dataset.i });
          const o = document.querySelectorAll('#am .opt');
          o[r.answer].classList.add('ok');
          if (!r.correct) o[b.dataset.i].classList.add('no');
          $('#x').innerHTML = `<div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--line)"><p><b>${r.correct ? 'Well done.' : 'Not quite.'}</b> ${esc(r.expl)}</p><button class="btn" data-act="next">Next Question</button> <button class="btn alt" data-act="aiexp" data-id="${b.dataset.id}" data-choice="${b.dataset.i}">Explain with AI</button></div>`;
        } catch (e) {
          delete c.dataset.done;
          throw e;
        }
      },
      next() { return prac(); },
      async start() {
        const params = new URLSearchParams();
        if (APT_TOPIC) params.set('topic', APT_TOPIC);
        if (APT_MODULE) params.set('module', APT_MODULE);
        if (APT_COURSE) params.set('course', APT_COURSE);
        const qs = await api('/mcq/test' + (params.size ? '?' + params : ''));
        if (!qs.length) { toast('No questions are available for this selection yet.'); return; }
        TEST = { qs, a: {}, end: Date.now() + 600000 };
        renderTest();
        clearInterval(TMR);
        TMR = setInterval(tick, 1000);
      },
      pick(b) {
        TEST.a[b.dataset.id] = +b.dataset.i;
        document.querySelectorAll(`[data-q="${b.dataset.id}"] .opt`).forEach((o, k) => o.classList.toggle('sel', k == b.dataset.i));
        $('#answeredCount').textContent = `${Object.keys(TEST.a).length} of ${TEST.qs.length} answered`;
      },
      async submit() {
        if (!TEST || TEST.done) return;
        TEST.done = 1;
        clearInterval(TMR);
        try {
          const r = await api('/mcq/test/submit', 'POST', { ids: TEST.qs.map(x => x.id), answers: TEST.a });
          $('#am').innerHTML =
            `<div class="card" style="display:flex;justify-content:space-between;align-items:center">
              <div><div class="kpi-label">Assessment Score</div><h2 style="margin:0">${r.score} / ${r.total}</h2></div>
              <button class="btn" data-act="start">Retake Assessment</button>
            </div>` +
            r.results.map(x => `
              <div class="card">
                <b>${esc(x.q)}</b>
                <div style="margin:8px 0">${x.options.map((o, i) => `<div class="${i === x.answer ? 'Easy' : i === x.choice ? 'Hard' : 'mut'}" style="padding:3px 0">${i === x.answer ? '✓' : i === x.choice ? '✗' : '•'} ${esc(o)}</div>`).join('')}</div>
                <p class="mut" style="margin:8px 0 0;padding-top:8px;border-top:1px solid var(--line)">${esc(x.expl)}</p>
              </div>`).join('');
        } catch (e) {
          TEST.done = 0;
          TMR = setInterval(tick, 1000);
          throw e;
        }
      },
      async itv(b) {
        const j = await api(`/interview/${b.dataset.id}/done`, 'POST');
        b.classList.toggle('alt', !j.done);
        b.textContent = j.done ? '✓ Practiced' : 'Mark Practiced';
      }
    };

    const V = {
      async dash() {
        const [s, PR, RL, IV, GT] = await Promise.all([
          api('/dashboard'),
          api('/problems?lc75=1').catch(() => []),
          api('/roles').catch(() => []),
          api('/interview').catch(() => []),
          api('/targets').catch(() => null)
        ]);
        const pct = (a, b) => b ? Math.min(100, Math.round(100 * a / b)) : 0;
        const mini = (label, a, b, col) => `
          <div style="margin-bottom:14px">
            <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600"><span>${esc(label)}</span><span class="mut" style="font-variant-numeric:tabular-nums">${a}/${b}</span></div>
            <div class="bar"><i style="width:${pct(a, b)}%${col ? ';background:' + col : ''}"></i></div>
          </div>`;
        const solvedN = PR.filter(p => p.solved).length;
        const revN = PR.filter(p => p.revision).length;
        const diffs = ['Easy', 'Medium', 'Hard'].map(d => { const a = PR.filter(p => p.difficulty === d); return { d, t: a.length, n: a.filter(p => p.solved).length }; }).filter(x => x.t);
        const DC = { Easy: 'var(--ok)', Medium: 'var(--hot)', Hard: 'var(--bad)' };
        const topRoles = RL.slice().sort((a, b) => b.match - a.match).slice(0, 3);
        const ivDone = IV.filter(i => i.done).length;
        const cats = {};
        IV.forEach(i => { const c = cats[i.category] = cats[i.category] || { t: 0, n: 0 }; c.t++; if (i.done) c.n++; });
        const nextProb = PR.find(p => !p.solved);
        const nextIv = IV.find(i => !i.done);
        const steps = [];
        if (s.weak.length) steps.push({ t: `Revisit ${s.weak[0]}`, d: 'Your accuracy here is under 60%. A short practice round will lift it.', go: 'apt', l: 'Practice' });
        if (nextProb) steps.push({ t: `Solve: ${nextProb.title}`, d: `${nextProb.topic} · ${nextProb.difficulty}. Pick up where you left off.`, url: nextProb.url, l: 'Open problem' });
        if (nextIv) steps.push({ t: 'Rehearse an interview answer', d: nextIv.q, go: 'itv', l: 'Practice' });
        if (!steps.length) steps.push({ t: 'You are all caught up', d: 'Take a timed aptitude test to keep your edge sharp.', go: 'apt', l: 'Start test' });
        const milestones = [
          { label: 'Solve your first coding problem', value: Math.min(s.coding, 1), target: 1, tab: 'code' },
          { label: 'Answer 10 aptitude questions', value: Math.min(s.mcq, 10), target: 10, tab: 'apt' },
          { label: 'Practise 5 interview answers', value: Math.min(s.itv, 5), target: 5, tab: 'itv' },
          { label: 'Build a 5-day practice streak', value: Math.min(s.best, 5), target: 5, tab: 'dash' },
          { label: 'Practise across 3 topics', value: Math.min(new Set(s.topics.map(t => t.topic)).size, 3), target: 3, tab: 'apt' }
        ];
        const earned = milestones.filter(m => m.value >= m.target).length;
        const nextMilestone = milestones.find(m => m.value < m.target);
        let G = (() => { try { return JSON.parse(localStorage.goals || 'null') || { d: 3, w: 15 }; } catch (_) { return { d: 3, w: 15 }; } })();
        if (GT?.configured) { G = { d: GT.daily, w: GT.weekly }; localStorage.goals = JSON.stringify(G); }
        else if (GT) await api('/targets', 'PUT', { daily: G.d, weekly: G.w });
        const l14 = s.last14 || [];
        const todayN = l14.length ? l14[l14.length - 1].c : 0;
        const weekDays = l14.slice(-7);
        const weekN = weekDays.reduce((t, x) => t + x.c, 0);
        const previousWeekN = l14.slice(0, 7).reduce((t, x) => t + x.c, 0);
        const weekDelta = weekN - previousWeekN;
        const yr = new Date().getFullYear();
        const wd = d => { const [m, dd] = String(d).split('-').map(Number); return ['S', 'M', 'T', 'W', 'T', 'F', 'S'][new Date(yr, m - 1, dd).getDay()]; };
        const goalMsg = (n, g, unit) => n >= g ? 'Goal reached. Nice work.' : `${g - n} more to reach your ${unit} goal.`;
        const msg = s.idle === null
          ? 'Welcome aboard! Solve a single problem today and your streak begins.'
          : s.idle >= 2
          ? `It has been ${s.idle} days since your last session. No pressure: one quick question today gets you back on track.`
          : s.idle === 1
          ? 'You have not practiced yet today. A few minutes now will keep your streak going.'
          : '';
        $('#main').innerHTML = `
          <div style="margin-bottom:20px">
            <h2 style="margin:0 0 4px">${greet()}, ${esc((U.name || '').trim() || 'there')}</h2>
            <p class="mut" style="margin:0">${s.streak > 0 ? 'You are on a ' + s.streak + '-day streak. Keep it going.' : 'Here is where your preparation stands today.'}</p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin:-6px 0 18px">
            <button class="btn" data-act="go" data-k="code">Continue coding</button>
            <button class="btn alt" data-act="go" data-k="apt">Aptitude practice</button>
            <button class="btn alt" data-act="go" data-k="itv">Interview questions</button>
            <button class="btn alt" data-act="go" data-k="res">Analyze resume</button>
          </div>
          <div class="card">
            <div class="card-header" style="margin-bottom:8px">
              <div>
                <h3 style="margin:0">Your AI study plan<span class="ai-badge">AI</span></h3>
                <p class="mut" style="margin:2px 0 0">A 5-day plan built from your weak topics, solved problems and role skill gaps.</p>
              </div>
              <button class="btn" id="planBtn" data-act="plan">Generate plan</button>
            </div>
            <div id="planbox"></div>
          </div>
          ${msg ? `<div class="warn">${msg}</div>` : ''}
          ${s.weak.length ? `<div class="warn">Worth a closer look (below 60% accuracy): ${esc(s.weak.join(', '))}</div>` : ''}
          <div class="grid" style="margin-bottom:16px">
            <div class="card kpi-card streak"><div class="kpi-label">Current Streak</div><div><div class="big">🔥 ${s.streak} days</div><span class="mut">Personal best: ${s.best} days</span></div></div>
            <div class="card kpi-card"><div class="kpi-label">Coding Problems</div><div><div class="big">${s.coding}</div><span class="mut">Solved across patterns</span></div></div>
            <div class="card kpi-card"><div class="kpi-label">Aptitude Accuracy</div><div><div class="big">${s.mcq ? Math.round(100 * s.mcqok / s.mcq) : 0}%</div><span class="mut">${s.mcq} questions answered</span></div></div>
            <div class="card kpi-card"><div class="kpi-label">Practice Progress</div><div><div class="big">${s.ready}%</div><div class="bar"><i style="width:${s.ready}%"></i></div><span class="mut" style="font-size:12px">Activity snapshot · Coding ${s.components.coding}/50 · Aptitude ${s.components.aptitude}/30 · Interview ${s.components.interview}/20</span><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn alt" data-act="go" data-k="ready" style="padding:7px 10px;font-size:12px">Full readiness roadmap</button><button class="btn alt" data-act="progressReport" style="padding:7px 10px;font-size:12px">Download report</button></div></div></div>
          </div>
          <div class="card">
            <div class="card-header" style="margin-bottom:12px">
              <div>
                <h3 style="margin:0">Goals and targets</h3>
                <p class="mut" style="margin:2px 0 0">Set a pace you can sustain. Solved problems and answered questions both count.</p>
              </div>
              <button class="btn alt" data-act="goalEdit">Edit targets</button>
            </div>
            <div id="gf" hidden>
              <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin-bottom:16px;padding:14px;background:var(--surface-alt);border-radius:10px">
                <label class="field" style="margin:0">Daily target<input id="gd" type="number" min="1" max="99" value="${G.d}" style="width:120px"></label>
                <label class="field" style="margin:0">Weekly target<input id="gw" type="number" min="1" max="999" value="${G.w}" style="width:120px"></label>
                <button class="btn" data-act="goalSave">Save targets</button>
              </div>
            </div>
            <div class="grid-2" style="margin-bottom:6px">
              <div>${mini('Today', todayN, G.d)}<span class="mut">${goalMsg(todayN, G.d, 'daily')}</span></div>
              <div>${mini('Last 7 days', weekN, G.w)}<span class="mut">${goalMsg(weekN, G.w, 'weekly')}</span><div class="mut" style="font-size:12px;margin-top:5px;color:${weekDelta>0?'var(--ok)':weekDelta<0?'var(--hot)':'var(--mut)'}">${weekDelta>0?'↑ '+weekDelta+' more':weekDelta<0?'↓ '+Math.abs(weekDelta)+' fewer':'No change'} vs previous 7 days</div></div>
            </div>
            <div style="display:flex;gap:8px;margin-top:14px">
              ${weekDays.map(x => `<div style="flex:1;text-align:center"><div class="mut" style="font-size:12px">${wd(x.d)}</div><div title="${esc(x.d)}: ${x.c} activities" style="margin-top:4px;height:38px;border-radius:8px;display:flex;align-items:center;justify-content:center;border:1px solid ${x.c ? 'var(--hot)' : 'var(--line)'};background:${x.c ? 'var(--hot-soft)' : 'transparent'}">${x.c ? '🔥' : ''}</div></div>`).join('')}
            </div>
          </div>
          <div class="grid-2">
            <div class="card"><h3>14-Day Activity</h3><canvas id="c1"></canvas></div>
            <div class="card"><h3>Accuracy by Topic</h3>${s.topics.length ? '<canvas id="c2"></canvas>' : '<p class="mut">Answer a few aptitude questions and your topic-wise accuracy will appear here.</p>'}</div>
          </div>
          <div class="grid-2" style="margin-top:16px">
            <div class="card"><h3>Recent activity</h3><p class="mut" style="margin:0 0 8px">Your six latest recorded practice actions</p>
              ${(s.recent || []).map(a => `<div class="row" style="padding:9px 0;border-radius:0"><div><b>${esc(({coding:'Coding',mcq:'Aptitude',interview:'Interview'})[a.kind]||'Practice')} · ${esc(a.topic||'General')}</b><div class="mut" style="font-size:12px">${esc(String(a.label||'').slice(0,96))}${String(a.label||'').length>96?'…':''}</div></div><div style="text-align:right;white-space:nowrap"><span class="chip${a.kind==='mcq'?(a.correct?' g':''):''}">${a.kind==='mcq'?(a.correct?'Correct':'Review'):a.kind==='coding'?'Solved':'Practised'}</span><div class="mut" style="font-size:11px;margin-top:3px">${new Date(a.created_at).toLocaleDateString()}</div></div></div>`).join('') || '<p class="mut">Your practice history will appear here after your first activity.</p>'}
            </div>
            <div class="card"><h3>Small wins <span class="mut" style="font:500 13px Inter,sans-serif">${earned}/${milestones.length} milestones</span></h3><p class="mut" style="margin:0 0 10px">Clear, reachable steps that build a placement routine.</p>
              ${nextMilestone ? `<b>${esc(nextMilestone.label)}</b>${mini('Progress', nextMilestone.value, nextMilestone.target)}<button class="btn alt" data-act="go" data-k="${nextMilestone.tab}">Keep going</button>` : '<p class="chip g">Starter milestones complete</p><p class="mut">Keep your weekly target steady and set a tougher goal when you are ready.</p>'}
              <div class="mut" style="font-size:12px;margin-top:10px">Completed: ${milestones.filter(m => m.value >= m.target).map(m => esc(m.label)).join(' · ') || 'Your first milestone is waiting.'}</div>
            </div>
          </div>
          <div class="grid-2" style="margin-top:16px">
            <div class="card">
              <h3>Coding progress</h3>
              <p class="mut" style="margin:0 0 14px">LeetCode 75 · ${revN} marked for revision</p>
              ${mini('Overall', solvedN, PR.length)}
              ${diffs.map(x => mini(x.d, x.n, x.t, DC[x.d])).join('') || '<p class="mut">Problems will appear here once your list loads.</p>'}
              <button class="btn alt" data-act="go" data-k="code">Open practice list</button>
            </div>
            <div class="card">
              <h3>Best role matches</h3>
              <p class="mut" style="margin:0 0 14px">Based on your resume and solved problems</p>
              ${topRoles.length ? topRoles.map(r => mini(r.role + ' · ' + r.match + '% match', r.match, 100)).join('').replace(/>(\d+)\/100</g, '>$1%<') : '<p class="mut">Analyze your resume to see which roles fit you best.</p>'}
              <button class="btn alt" data-act="go" data-k="roles">See all roles and gaps</button>
            </div>
          </div>
          <div class="grid-2">
            <div class="card">
              <h3>Recommended next steps</h3>
              <p class="mut" style="margin:0 0 6px">Small, specific actions for today</p>
              ${steps.slice(0, 3).map(x => `
                <div class="row" style="padding:12px 0;border-radius:0">
                  <div><div style="font-weight:600">${esc(x.t)}</div><div class="mut" style="font-size:13px">${esc(x.d)}</div></div>
                  <div class="row-actions">${x.url ? `<a class="btn alt" href="${x.url}" target="_blank" rel="noopener" style="text-decoration:none">${x.l}</a>` : `<button class="btn alt" data-act="go" data-k="${x.go}">${x.l}</button>`}</div>
                </div>`).join('')}
            </div>
            <div class="card">
              <h3>Interview preparation</h3>
              <p class="mut" style="margin:0 0 14px">${ivDone} of ${IV.length} questions practiced</p>
              ${mini('Overall', ivDone, IV.length)}
              ${Object.entries(cats).slice(0, 4).map(([k, v]) => mini(k, v.n, v.t)).join('')}
              <button class="btn alt" data-act="go" data-k="itv">Practice questions</button>
            </div>
          </div>`;

        const col = getComputedStyle(document.documentElement).getPropertyValue('--pri').trim();
        chart('#c1', {
          type: 'bar',
          data: { labels: s.last14.map(x => x.d), datasets: [{ label: 'Activities', data: s.last14.map(x => x.c), backgroundColor: col, borderRadius: 4 }] },
          options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
        });
        if (s.topics.length) {
          chart('#c2', {
            type: 'bar',
            data: { labels: s.topics.map(x => x.topic), datasets: [{ label: 'Accuracy %', data: s.topics.map(x => x.acc), backgroundColor: col, borderRadius: 4 }] },
            options: { indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { max: 100, beginAtZero: true }, y: { ticks: { autoSkip: false } } } }
          });
        }
      },

      async code() {
        P = await api('/problems?lc75=1');
        const fromData = [...new Set(P.map(p => p.topic).filter(Boolean))];
        const patterns = [...new Set([...LC75_PATTERNS, ...fromData])];
        $('#main').innerHTML = `
          <div class="card">
            <h2>Coding Problem Bank</h2>
            <p class="mut" id="pg" style="margin-bottom:16px">LeetCode 75 core set plus an advanced extension with additional patterns.</p>
            <label class="field">Search problems<input id="psrch" type="search" placeholder="Title, number, or pattern"></label>
            <div class="grid" style="margin-bottom:12px">
              <label class="field">Problem set<select id="pcset"><option value="">All sets (${P.length})</option><option value="core">LeetCode 75 (${P.filter(p=>p.lc75).length})</option><option value="extended">Advanced extension (${P.filter(p=>!p.lc75).length})</option></select></label>
              <label class="field">Pattern
                <select id="pat">
                  <option value="">All Patterns (${P.length})</option>
                  ${patterns.map(t => { const cnt = P.filter(x => x.topic === t).length; return `<option value="${esc(t)}">${esc(t)}${cnt ? ` (${cnt})` : ''}</option>`; }).join('')}
                </select>
              </label>
              <label class="field">Status
                <select id="st">
                  <option value="">All Status</option>
                  <option value="todo">Unsolved</option>
                  <option value="solved">Solved</option>
                  <option value="rev">Marked for Revision</option>
                </select>
              </label>
            </div>
            <div id="l"></div>
          </div>`;
        $('#pcset').onchange = $('#pat').onchange = $('#st').onchange = drawP;
        $('#psrch').oninput = drawP;
        drawP();
      },

      async apt() {
        APT = 'prac';
        APT_MODULES = await api('/mcq/modules').catch(() => []);
        if (!APT_MODULES.some(m => m.id === APT_MODULE)) APT_MODULE = APT_MODULES[0]?.id || '';
        $('#main').innerHTML = `
          <div class="card">
            <div class="card-header" style="margin-bottom:0">
              <div>
                <h2>Aptitude</h2>
                <p class="mut" style="margin:0">Choose a course title and practise by topic.</p>
              </div>
              <div style="display:flex;gap:8px">
                <button class="btn" id="ap-prac">Practice Mode</button>
                <button class="btn alt" id="ap-test">Timed Test (10m)</button>
              </div>
            </div>
            <div class="grid-2" style="margin-top:16px">
              <label class="field">Course title<select id="aptmodule"></select></label>
              <label class="field">Focus topic<select id="aptopic"></select></label>
            </div>
          </div>
          <div id="am"></div>`;
        const fillSyllabus = () => {
          const current = APT_MODULES.find(m => m.id === APT_MODULE) || APT_MODULES[0];
          if (current) { APT_MODULE = current.id; APT_COURSE = current.course; }
          $('#aptmodule').innerHTML = APT_MODULES.map(m => `<option value="${esc(m.id)}"${m.id===APT_MODULE?' selected':''}>${esc(m.title)}</option>`).join('');
          const topics = [...new Set(current?.topics || [])].sort((a,b)=>a.localeCompare(b));
          if (!topics.includes(APT_TOPIC)) APT_TOPIC = '';
          $('#aptopic').innerHTML = `<option value="">All topics</option>` + topics.map(t => `<option value="${esc(t)}"${t===APT_TOPIC?' selected':''}>${esc(t)}</option>`).join('');
        };
        $('#aptmodule').onchange = () => { APT_MODULE = $('#aptmodule').value; APT_COURSE = APT_MODULES.find(m => m.id === APT_MODULE)?.course || ''; APT_TOPIC = ''; fillSyllabus(); if (APT === 'prac') prac(); };
        $('#aptopic').onchange = () => { APT_TOPIC = $('#aptopic').value; if (APT === 'prac') prac(); };
        fillSyllabus();
        $('#ap-prac').onclick = () => {
          APT = 'prac';
          $('#ap-prac').className = 'btn';
          $('#ap-test').className = 'btn alt';
          prac();
        };
        $('#ap-test').onclick = () => {
          APT = 'test';
          $('#ap-test').className = 'btn';
          $('#ap-prac').className = 'btn alt';
          testIntro();
        };
        prac();
      },

      async aptitude() { return this.apt(); },

      async itv() {
        const I = window.__interviewRows = await api('/interview');
        const categories = [...new Set(I.map(i => i.category).filter(Boolean))].sort();
        $('#main').innerHTML = `
          <div class="card">
            <h2>Interview Question Bank</h2>
            <p class="mut" style="margin-bottom:16px">Try answering out loud first, then compare with the reference answer. It builds real confidence.</p>
            <div class="grid-2"><label class="field">Search questions<input id="itvsearch" type="search" placeholder="Search a question or tip"></label><label class="field">Category<select id="itvcategory"><option value="">All categories (${I.length})</option>${categories.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select></label></div>
            <p id="itvcount" class="mut" style="margin:0"></p>
          </div><div id="itvlist"></div>`;
        const draw = () => {
          const term = $('#itvsearch').value.trim().toLowerCase(), category = $('#itvcategory').value;
          const filtered = I.filter(i => (!category || i.category === category) && (!term || `${i.q} ${i.tip} ${i.category}`.toLowerCase().includes(term)));
          $('#itvcount').textContent = `${filtered.length} of ${I.length} questions · ${I.filter(i => i.done).length} practiced`;
          $('#itvlist').innerHTML = filtered.map(i => `
            <div class="card">
              <div class="row" style="display:block">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
                  <div>
                    <span class="chip" style="margin-bottom:6px">${esc(i.category)}</span>
                    <div style="font-weight:600;margin-bottom:4px">${esc(i.q)}</div>
                    <span class="mut">Tip: ${esc(i.tip)}</span><div style="margin-top:7px"><button class="btn alt" data-act="saveitem" data-kind="interview" data-id="${i.id}" data-saved="${i.saved?1:0}">${i.saved?'★ Saved':'☆ Save for review'}</button></div>
                  </div>
                  <button class="btn${i.done ? '' : ' alt'}" data-act="itv" data-id="${i.id}" style="flex-shrink:0">${i.done ? '✓ Practiced' : 'Mark Practiced'}</button>
                </div>
                <details><summary>View reference answer</summary><p style="margin:8px 0 0">${esc(i.answer || 'Reference answer coming soon.')}</p></details>
              </div>
            </div>`).join('') || '<div class="card"><p class="mut">No questions match those filters. Try another search.</p></div>';
        };
        $('#itvsearch').oninput = draw;
        $('#itvcategory').onchange = draw;
        draw();
      },

      async res() {
        const R = await api('/roles').catch(() => []);
        $('#main').innerHTML = `
          <div class="card">
            <h2>AI Resume Analyzer</h2>
            <p class="mut" style="margin-bottom:16px">Evaluate your resume against target role requirements and receive keyword recommendations.</p>
            <label class="field">Target Role
              <select id="ro">${R.map(r => `<option ${(r.role || r) === U.target_role ? 'selected' : ''}>${esc(r.role || r)}</option>`).join('')}</select>
            </label>
            <label class="field">Upload Resume (PDF or DOCX, max 5 MB)
              <input id="rf" type="file" accept=".pdf,.docx">
            </label>
            <button class="btn" id="up">Analyze Resume</button>
            <details style="margin-top:16px">
              <summary>Or paste resume plain text</summary>
              <textarea id="rt" rows="8" placeholder="Paste your resume content here..." style="margin-top:8px"></textarea>
              <button class="btn alt" id="an" style="margin-top:8px">Analyze Pasted Text</button>
            </details>
            <div id="out" style="margin-top:16px"></div>
          </div>

          <div class="card">
            <h2>Quick Resume Builder</h2>
            <p class="mut" style="margin-bottom:16px">Generate a clean, ATS-friendly PDF draft.</p>
            <div class="grid-2">
              <div>
                <label class="field">Full Name<input id="b1" value="${esc(U.name)}"></label>
                <label class="field">Contact &amp; Links<input id="b2" placeholder="Email · Phone · LinkedIn · GitHub"></label>
                <label class="field">Technical Skills<input id="b3" placeholder="Java, Python, SQL, React, System Design"></label>
              </div>
              <div>
                <label class="field">Education<textarea id="b4" rows="3" placeholder="B.Tech CSE, VIT Vellore — CGPA: 8.9"></textarea></label>
                <label class="field">Key Projects<textarea id="b5" rows="3" placeholder="Project Title — Tech stack and measurable impact"></textarea></label>
                <label class="field">Experience &amp; Internships<textarea id="b6" rows="3" placeholder="Role, organization, dates, contribution and result"></textarea></label>
                <label class="field">Certifications &amp; Achievements<textarea id="b7" rows="2" placeholder="Relevant certification, award or competition result"></textarea></label>
                <label class="field">Leadership &amp; Activities<textarea id="b8" rows="2" placeholder="Club, team or volunteer role and your contribution"></textarea></label>
              </div>
            </div>
            <button class="btn" id="pr" style="margin-top:8px">Export / Print PDF</button>
          </div>`;

        const showRes = r => {
          const L = a => '<ul style="margin:6px 0 12px;padding-left:20px">' + (a || []).map(x => `<li>${esc(x)}</li>`).join('') + '</ul>';
          const a = r.ai;
          $('#out').innerHTML = `
            <div style="padding-top:16px;border-top:1px solid var(--line)">
              <div style="display:flex;justify-content:space-between;align-items:baseline">
                <h3 style="margin:0">ATS Match Score</h3>
                <b style="font-size:1.25rem;color:var(--pri)">${r.score} / 100</b>
              </div>
              <div class="bar" style="margin-bottom:14px"><i style="width:${r.score}%"></i></div>
              <p><b>Matched Skills:</b> ${r.found.map(s => `<span class="chip g">${esc(s)}</span>`).join(' ') || '<span class="mut">None detected</span>'}</p>
              <p><b>Missing Keywords:</b> ${r.missing.map(s => `<span class="chip">${esc(s)}</span>`).join(' ') || '<span class="mut">None</span>'}</p>
              ${r.tips.length ? '<b>Immediate Improvements</b>' + L(r.tips) : ''}
              ${a && a.error ? `<p style="color:var(--bad)">${esc(a.error)}</p>` : a ? `
                <h3>AI Diagnostic Feedback</h3>
                <p class="mut">${esc(a.summary || '')}</p>
                <b>Strengths</b>${L(a.strengths)}
                <b>Areas to Strengthen</b>${L(a.weaknesses)}
                <b>Actionable Suggestions</b>${L(a.suggestions)}
                <b>Recommended Keywords</b>${L(a.keywords_to_add)}` : ''}
            </div>`;
        };

        $('#an').onclick = async () => {
          const btn = $('#an');
          btn.disabled = true;
          btn.textContent = 'Analyzing…';
          try {
            const r = await api('/resume/analyze', 'POST', { text: $('#rt').value, role: $('#ro').value });
            showRes(r);
          } finally {
            btn.disabled = false;
            btn.textContent = 'Analyze Pasted Text';
          }
        };

        $('#up').onclick = async () => {
          const f = $('#rf').files[0];
          if (!f) return toast('Please choose a PDF or DOCX file to continue');
          const btn = $('#up');
          btn.disabled = true;
          btn.textContent = 'Analyzing…';
          $('#out').innerHTML = '<p class="mut">Reading your resume and preparing feedback. This usually takes 10 to 20 seconds…</p>';
          const fd = new FormData();
          fd.append('role', $('#ro').value);
          fd.append('resume', f);
          try {
            const res = await fetch('/api/resume/upload', {
              method: 'POST',
              headers: { Authorization: 'Bearer ' + T },
              body: fd
            });
            const r = await res.json().catch(() => ({}));
            if (res.status === 401) { out(); return; }
            if (!res.ok) throw Error(r.error || (res.status === 404 ? 'Server is outdated: replace server.js and restart it' : 'Upload failed'));
            showRes(r);
          } catch (x) {
            $('#out').innerHTML = '';
            toast(x.message);
          } finally {
            btn.disabled = false;
            btn.textContent = 'Analyze Resume';
          }
        };

        $('#pr').onclick = () => {
          const v = i => esc($('#b' + i).value);
          $('#print').innerHTML = `<div id="cv"><h1 style="margin:0 0 4px">${v(1)}</h1><div style="color:#555;margin-bottom:16px">${v(2)}</div><b>SKILLS</b>\n${v(3)}\n\n<b>EDUCATION</b>\n${v(4)}\n\n<b>PROJECTS</b>\n${v(5)}\n\n<b>EXPERIENCE & INTERNSHIPS</b>\n${v(6)}\n\n<b>CERTIFICATIONS & ACHIEVEMENTS</b>\n${v(7)}\n\n<b>LEADERSHIP & ACTIVITIES</b>\n${v(8)}</div>`;
          $('#print').hidden = false;
          print();
          $('#print').hidden = true;
        };
      },

      async roles() {
        const R = await api('/roles');
        const PAL = ['#3b5b7a', '#4f7a5a', '#b0863a', '#7a6a8f', '#a65a5a', '#5f7f86'];
        const SK = {
          'sql':'SQL','oop':'OOP','aws':'AWS','css':'CSS','html':'HTML','rest':'REST','ci/cd':'CI/CD','c++':'C++','dsa':'DSA',
          'data structures':'DSA','algorithms':'DSA','data structures and algorithms':'DSA',
          'javascript':'JavaScript','typescript':'TypeScript','mongodb':'MongoDB','postgres':'PostgreSQL','node':'Node.js',
          'react':'React','power bi':'Power BI','tensorflow':'TensorFlow','scikit-learn':'Scikit-learn','api testing':'API Testing',
          'jira':'Jira','postman':'Postman','git':'Git','java':'Java','python':'Python','excel':'Excel','tableau':'Tableau',
          'numpy':'NumPy','pandas':'Pandas','linux':'Linux','docker':'Docker','kubernetes':'Kubernetes','jenkins':'Jenkins',
          'terraform':'Terraform','bash':'Bash','selenium':'Selenium'
        };
        const fmtSkill = s => {
          const k = String(s).trim().toLowerCase();
          return SK[k] || k.replace(/(^|[\s-])([a-z])/g, (m, p, c) => p + c.toUpperCase());
        };
        $('#main').innerHTML = `
          <div class="card">
            <h2>Role Compatibility &amp; Skill Gaps</h2>
            <p class="mut" style="margin-bottom:16px">Calculated from your analyzed resume and solved coding problems. Highlighted tags indicate priority skills to acquire.</p>
            ${R.map((r, idx) => {
              const col = PAL[idx % PAL.length];
              const tags = [...new Set(r.missing.slice(0, 6).map(fmtSkill))];
              return `
                <div class="role-item" style="--r-col:${col}">
                  <div class="role-head">
                    <b>${esc(r.role)}</b>
                    <span class="role-pct">${r.match}% match</span>
                  </div>
                  <div class="bar"><i style="width:${r.match}%"></i></div>
                  <div class="role-chips">${tags.length ? tags.map(s => `<span class="skill-tag">${esc(s)}</span>`).join('') : '<span class="mut" style="font-size:12.5px">You cover all the core skills</span>'}</div>
                </div>`;
            }).join('')}
          </div>`;
      }
    };

    const EYE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
    const OFF = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
    $('#tg').onclick = () => {
      const p = $('#p'), s = p.type === 'password';
      p.type = s ? 'text' : 'password';
      $('#tg').innerHTML = s ? OFF : EYE;
      $('#tg').setAttribute('aria-label', s ? 'Hide password' : 'Show password');
    };

    $('#main').addEventListener('click', async e => {
      const b = e.target.closest('[data-act]');
      if (!b || b.disabled) return;
      try {
        await ACT[b.dataset.act](b);
      } catch (x) {
        toast(x.message);
      }
    });

    /* ===== Profile ===== */
    V.profile = async function () {
      const [s, roles, profile, schools] = await Promise.all([api('/dashboard'), fetch('/api/roleslist').then(r => r.json()), api('/profile'), api('/schools')]);
      SCHOOL_DATA = schools;
      Object.assign(U, profile);
      localStorage.user = JSON.stringify(U);
      const acc = s.mcq ? Math.round(100 * s.mcqok / s.mcq) : 0;
      const init = (U.name || '?').trim().charAt(0).toUpperCase();
      $('#main').innerHTML = `
        <div class="card">
          <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap">
            <div class="avatar">${esc(init)}</div>
            <div><h2 style="margin:0">${esc(profile.name)}</h2><span class="mut">${esc(profile.email || '')}</span></div>
          </div>
        </div>
        <div class="grid" style="margin-bottom:16px">
          <div class="card kpi-card streak"><div class="kpi-label">Current Streak</div><div class="big">🔥 ${s.streak}d</div><span class="mut">Best: ${s.best} days</span></div>
          <div class="card kpi-card"><div class="kpi-label">Coding Solved</div><div class="big">${s.coding}</div></div>
          <div class="card kpi-card"><div class="kpi-label">Aptitude Accuracy</div><div class="big">${acc}%</div><span class="mut">${s.mcq} answered</span></div>
          <div class="card kpi-card"><div class="kpi-label">Practice progress</div><div class="big">${s.ready}%</div><p class="mut">Activity snapshot; use the roadmap for broader evidence and company-specific gaps.</p><button class="btn alt" data-act="go" data-k="ready">Open readiness roadmap</button></div>
        </div>
        <div class="card">
          <h3>Account</h3>
          <div class="grid-2">
            <label class="field">Name<input id="pfName" value="${esc(profile.name)}" maxlength="100" required></label>
            <label class="field">Email<input value="${esc(profile.email || '')}" disabled></label>
          </div>
          <div class="grid-2"><label class="field">School<select id="pfSchool"><option value="">Choose your school</option></select></label><label class="field">Programme<select id="pfProgramme" disabled><option value="">Choose your school first</option></select></label></div>
          <label class="field" style="max-width:420px">Target role
            <select id="pfRole">${roles.map(r => `<option ${r === U.target_role ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>
          </label>
          <div style="margin:6px 0 16px;padding:14px;background:var(--surface-alt);border:1px solid var(--line);border-radius:10px"><h3 style="margin:0 0 4px;font-size:1rem">Automatic email reports</h3><p class="mut" style="margin:0 0 8px">Choose which scheduled emails you receive. Placement Cell emails sent manually may still reach you.</p><label style="display:flex;gap:9px;align-items:center;margin:8px 0"><input id="pfMorning" type="checkbox" ${profile.email_morning?'checked':''} style="width:auto;margin:0"> Morning target and study plan</label><label style="display:flex;gap:9px;align-items:center;margin:8px 0"><input id="pfEvening" type="checkbox" ${profile.email_evening?'checked':''} style="width:auto;margin:0"> Evening daily performance report</label></div>
          <button class="btn" data-act="pfsave">Save changes</button>
          <span class="mut" id="pfMsg" style="margin-left:10px"></span>
          <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--line)">
            <button class="btn alt" data-act="pflogout" style="color:var(--bad)">Log out</button>
          </div>
        </div>`;
      bindSchoolFields('pfSchool', 'pfProgramme', profile.dept || '', profile.programme || '');
    };
    V.saved = async function () {
      const items = await api('/saved');
      $('#main').innerHTML = `<div class="card"><h2>Saved Practice</h2><p class="mut">A review list for coding problems, aptitude questions and interview prompts.</p><b>${items.length} saved item${items.length===1?'':'s'}</b></div>${items.map(x=>`<div class="card"><div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start"><div><span class="chip">${esc(x.topic||x.kind)}</span><span class="mut" style="margin-left:8px">${esc(x.kind)}</span><h3 style="margin:8px 0">${esc(x.question||'Saved item unavailable')}</h3></div><button class="btn alt" data-act="saveitem" data-kind="${esc(x.kind)}" data-id="${x.id}" data-saved="1">Remove</button></div>${x.kind==='aptitude'&&x.options?`<details><summary>Review solution</summary><p><b>Answer:</b> ${esc(x.options[x.answer]||'')}</p><p>${esc(x.expl||'')}</p></details>`:''}${x.kind==='interview'?`<details><summary>Reference answer</summary><p>${esc(x.interview_answer||'')}</p></details>`:''}${x.url?`<a class="btn alt" href="${esc(x.url)}" target="_blank" rel="noopener" style="display:inline-block;text-decoration:none;margin-top:8px">Open problem</a>`:''}</div>`).join('')||'<div class="card"><p class="mut">Nothing saved yet. Save a problem or question while practising to build your review list.</p></div>'}`;
    };
    Object.assign(ACT, {
      async saveitem(b) {
        const saved=b.dataset.saved==='1',kind=b.dataset.kind,id=b.dataset.id;
        await api(`/saved/${kind}/${id}`,saved?'DELETE':'POST');
        if(saved&&document.querySelector('#nav [data-k="saved"].on')){await show('saved');return;}
        b.dataset.saved=saved?'0':'1';b.textContent=saved?'☆ Save':'★ Saved';
        const data=kind==='coding'?P:kind==='interview'?window.__interviewRows:window.__aptRows;
        const item=data&&data.find(x=>String(x.id)===String(id));if(item)item.saved=!saved;
      },
      async pfsave() {
        const saved = await api('/profile', 'PUT', { name: $('#pfName').value.trim(), school: $('#pfSchool').value, programme: $('#pfProgramme').value, target_role: $('#pfRole').value, email_morning: $('#pfMorning').checked, email_evening: $('#pfEvening').checked });
        Object.assign(U, saved);
        localStorage.user = JSON.stringify(U);
        $('#userBtn').textContent = U.name + ' ▾';
        $('#main h2').textContent = U.name;
        $('.avatar').textContent = (U.name || '?').trim().charAt(0).toUpperCase();
        $('#pfMsg').textContent = 'Saved.';
      },
      pflogout() { out(); }
    });

    /* ===== AI features ===== */
    const aiAsk = async (body, box, label) => {
      const d = document.createElement('div');
      d.style.cssText = 'margin-top:12px';
      d.innerHTML = (label ? `<div class="mut" style="font-weight:600">You: ${esc(label)}</div>` : '') + '<div class="ai-text mut">Thinking…</div>';
      box.appendChild(d);
      const t = d.lastChild;
      try {
        const j = await api('/ai/explain', 'POST', body);
        t.className = 'ai-text';
        t.textContent = j.reply;
      } catch (e) {
        t.className = 'ai-text';
        t.style.color = 'var(--bad)';
        t.textContent = e.message;
      }
    };

    const openAI = (title, body) => {
      let m = $('#aim');
      if (!m) {
        m = document.createElement('div');
        m.id = 'aim';
        m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:60;display:flex;align-items:center;justify-content:center;padding:16px';
        m.addEventListener('click', e => { if (e.target === m || e.target.dataset.close) m.hidden = true; });
        document.body.appendChild(m);
      }
      m.hidden = false;
      m.innerHTML = `<div class="card" style="max-width:560px;width:100%;max-height:85vh;overflow:auto;margin:0">
        <div class="card-header" style="margin-bottom:8px"><h3 style="margin:0">${esc(title)}<span class="ai-badge">AI</span></h3><button class="btn alt" data-close="1">Close</button></div>
        <div id="aib"></div>
        <div style="display:flex;gap:8px;margin-top:14px"><input id="aif" placeholder="Ask a follow-up…" style="margin:0"><button class="btn" id="ais">Ask</button></div>
      </div>`;
      aiAsk(body, $('#aib'));
      const send = () => {
        const v = $('#aif').value.trim();
        if (!v) return;
        $('#aif').value = '';
        aiAsk({ ...body, mode: 'followup', followup: v }, $('#aib'), v);
      };
      $('#ais').onclick = send;
      $('#aif').onkeydown = e => { if (e.key === 'Enter') send(); };
    };

    // Live one-on-one AI video interview. Camera stays in the browser; only the
    // student's speech transcript is sent for feedback and saved to history.
    let MK = null;
    const mkNew = () => ({ role: U.target_role, kind: 'Mixed', history: [], scores: [], q: '', fb: null, busy: false, draft: '', sessionId: null, stream: null, recognition: null, listening: false, faceTask: null, gazeTimer: null, gazeSamples: 0, gazeLooking: 0, faceSeen: 0, finished: false });
    const mkStopCamera = () => { if (MK?.recognition) { try { MK.recognition.stop(); } catch {} MK.recognition = null; } if (MK?.gazeTimer) { clearInterval(MK.gazeTimer); MK.gazeTimer = null; } if (MK?.faceTask) { try { MK.faceTask.close(); } catch {} MK.faceTask = null; } if (MK?.stream) { MK.stream.getTracks().forEach(t => t.stop()); MK.stream = null; } if (MK) MK.listening = false; };
    const mkSpeak = text => { if (!('speechSynthesis' in window) || !text) return; speechSynthesis.cancel(); const utterance = new SpeechSynthesisUtterance(text); utterance.rate = .96; speechSynthesis.speak(utterance); };
    const mkStartGazeCheck = async video => {
      try {
        if (!MK.stream || !video) return;
        const { FaceLandmarker, FilesetResolver } = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/vision_bundle.mjs');
        if (!MK.stream || !$('#mkroot')) return;
        const vision = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm');
        const faceTask = await FaceLandmarker.createFromOptions(vision, { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task', delegate: 'CPU' }, runningMode: 'VIDEO', numFaces: 1 });
        if (!MK.stream || !$('#mkroot')) { faceTask.close(); return; }
        MK.faceTask = faceTask;
        MK.gazeTimer = setInterval(() => {
          if (!MK?.faceTask || !video.videoWidth || video.readyState < 2) return;
          try {
            const result = MK.faceTask.detectForVideo(video, performance.now()), face = result.faceLandmarks?.[0];
            MK.gazeSamples++;
            if (!face) return;
            MK.faceSeen++;
            const iris = ids => ids.reduce((a, id) => ({ x: a.x + face[id].x / ids.length, y: a.y + face[id].y / ids.length }), { x: 0, y: 0 });
            const centered = (eye, left, right) => { const l=face[left],r=face[right],p=iris(eye),dx=r.x-l.x,dy=r.y-l.y,len=dx*dx+dy*dy;if(!len)return false;const pos=((p.x-l.x)*dx+(p.y-l.y)*dy)/len;return pos>=.22&&pos<=.78; };
            if(centered([468,469,470,471,472],33,133)&&centered([473,474,475,476,477],362,263))MK.gazeLooking++;
          } catch {}
        }, 700);
      } catch (e) { MK.gazeUnavailable = true; }
    };

    const mkDraw = () => {
      if (!$('#mkroot')) return;
      const avg = MK.scores.length ? (MK.scores.reduce((a, b) => a + b, 0) / MK.scores.length).toFixed(1) : null;
      if (!MK.q) {
        $('#mkroot').innerHTML = `
          <div class="card">
            <h2>Live One-on-One Video Interview<span class="ai-badge">AI</span></h2>
            <p class="mut" style="margin-bottom:16px">Join a live, interactive practice interview with an AI interviewer. It asks one question at a time, listens to your spoken answer, evaluates it and follows up naturally.</p>
            <div class="grid" style="margin-bottom:12px">
              <label class="field">Role<select id="mkRole">${MK.roles.map(r => `<option ${r === MK.role ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></label>
              <label class="field">Round<select id="mkKind">${['Mixed', 'Technical', 'HR'].map(k => `<option ${k === MK.kind ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
            </div>
            <p class="mut" style="font-size:13px">The camera gives you a live self-preview and stays in your browser; no video is recorded or uploaded. Your spoken answer is transcribed for AI coaching and saved as text. Allow camera and microphone access for the full live experience.</p>
            <button class="btn" data-act="mkstart" ${MK.busy ? 'disabled' : ''}>${MK.busy ? 'Joining…' : 'Join live interview'}</button>
          </div>`;
        return;
      }
      const L = s => esc(s || '');
      $('#mkroot').innerHTML = `
          <div class="card">
          <div class="card-header" style="margin-bottom:0">
            <div><h2 style="margin:0">${esc(MK.role)} · ${esc(MK.kind)}<span class="ai-badge">AI</span></h2>
              <span class="mut">Live one-on-one session · ${MK.scores.length} answered${avg ? ' · average ' + avg + '/10' : ''}</span></div>
            <button class="btn alt" data-act="mkend">End interview</button>
          </div>
        </div>
        <div class="card" style="display:grid;grid-template-columns:minmax(220px,.85fr) minmax(260px,1.15fr);gap:16px;align-items:start">
          <div><div style="aspect-ratio:4/3;background:#101820;border-radius:12px;overflow:hidden;display:grid;place-items:center;border:1px solid var(--line)"><video id="mkVideo" autoplay muted playsinline style="width:100%;height:100%;object-fit:cover;${MK.stream?'':'display:none'}"></video><span id="mkCamOff" class="mut" style="color:#fff;${MK.stream?'display:none':''}">Camera is off</span></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn alt" data-act="mkcamera">${MK.stream?'Turn camera off':'Turn camera on'}</button><button class="btn alt" data-act="mkspeak" ${MK.busy?'disabled':''}>${MK.listening?'Listening…':'Answer aloud'}</button></div><div id="mkSpeechStatus" class="mut" style="font-size:13px;margin-top:7px">${MK.listening?'Listening. Speak clearly, then press Stop answering.':'Your microphone is used only while recording an answer.'}</div>${MK.listening?'<button class="btn" data-act="mkstop" style="margin-top:8px">Stop answering</button>':''}</div>
          <div><span class="chip" style="margin:0 0 8px">Question ${MK.scores.length + 1}</span><div class="ai-q">${esc(MK.q)}</div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn alt" data-act="mkread">${'Hear question'}</button></div><label class="field" style="margin-top:12px">Speech transcript (review or edit before AI evaluation)<textarea id="mkAns" rows="5" placeholder="Your spoken answer will appear here…" style="margin-top:6px" ${MK.busy||MK.listening?'disabled':''}>${esc(MK.draft)}</textarea></label><button class="btn" data-act="mksubmit" style="margin-top:4px" ${MK.busy||MK.listening?'disabled':''}>${MK.busy ? 'Evaluating spoken answer…' : 'Evaluate answer'}</button></div>
        </div>
        ${MK.fb ? `<div class="fb-box">
          <div class="fb-score">${L(MK.fb.score)}/10</div>
          <p style="margin:8px 0 4px"><b>What worked:</b> ${L(MK.fb.good)}</p>
          <p style="margin:4px 0"><b>To improve:</b> ${L(MK.fb.improve)}</p>
          <details><summary>Model answer</summary><p class="ai-text" style="margin:8px 0 0">${L(MK.fb.ideal)}</p></details>
        </div>` : ''}
        `;
      const video = $('#mkVideo');
      if (video && MK.stream) { if (video.srcObject !== MK.stream) video.srcObject = MK.stream; if (!MK.faceTask && !MK.gazeTimer && !MK.gazeUnavailable) mkStartGazeCheck(video); }
      if (MK.finished) {
        const answerMark = MK.scores.length ? (MK.scores.reduce((a,b)=>a+b,0)/MK.scores.length).toFixed(1) : '0.0';
        const gazeMark = MK.gazeSamples ? Math.round(10*MK.gazeLooking/MK.gazeSamples) : null;
        const notes = [...new Set(MK.feedbacks.flatMap(f=>[f.good,f.improve]).filter(Boolean))].slice(0,8);
        $('#mkroot').innerHTML = `<div class="card"><span class="chip">Interview complete</span><h2 style="margin-top:10px">Your interview review</h2><p class="mut">Marks are coaching indicators from this practice session, not a hiring decision.</p><div class="grid"><div class="card kpi-card"><div class="kpi-label">Answer quality</div><div class="big">${answerMark}<span style="font-size:16px">/10</span></div><span class="mut">Average AI score across ${MK.scores.length} answer${MK.scores.length===1?'':'s'}</span></div><div class="card kpi-card"><div class="kpi-label">Estimated camera gaze</div><div class="big">${gazeMark===null?'Not available':gazeMark+'/10'}</div><span class="mut">${gazeMark===null?'No usable local gaze samples were collected.':'Approximate on-device estimate; lighting, camera angle and accessibility affect it.'}</span></div></div><h3>What went well and what to improve</h3>${notes.length?`<ul>${notes.map(n=>`<li>${esc(n)}</li>`).join('')}</ul>`:'<p class="mut">Complete at least one answer to get personalized feedback.</p>'}<p class="mut" style="font-size:13px">Eye contact is optional and culturally varied. This estimate is shown separately and does not change your answer score. No video was recorded or sent to the AI.</p><button class="btn" data-act="mkagain">Start another interview</button></div>`;
      }
    };

    const mkCall = async ans => {
      const answeredQuestion = MK.q;
      if (ans !== null) MK.history.push({ role: 'user', content: ans });
      MK.busy = true;
      mkDraw();
      try {
        const j = await api('/ai/interview', 'POST', { role: MK.role, kind: MK.kind, history: MK.history });
        MK.history.push({ role: 'assistant', content: JSON.stringify(j) });
        MK.fb = j.feedback || null;
        if(!MK.feedbacks)MK.feedbacks=[];
        if(ans!==null&&MK.fb)MK.feedbacks.push(MK.fb);
        if(ans !== null && MK.fb && MK.sessionId){try{await api(`/mock-interviews/${MK.sessionId}/answers`,'POST',{question:answeredQuestion,answer:ans,score:Number(MK.fb.score),feedback:MK.fb})}catch(e){toast('Interview feedback could not be saved: '+e.message)}}
        if (MK.fb && Number.isFinite(+MK.fb.score)) MK.scores.push(+MK.fb.score);
        MK.q = j.next_question || '';
        MK.draft = '';
        if(MK.q)mkSpeak(MK.q);
      } catch (e) {
        if (ans !== null) MK.history.pop();
        toast(e.message);
      }
      MK.busy = false;
      mkDraw();
    };

    V.mock = async function () {
      const roles = await (await fetch('/api/roleslist')).json();
      if (!MK) MK = mkNew();
      MK.roles = roles;
      $('#main').innerHTML = '<div id="mkroot"></div><div id="mkHistory"></div>';
      mkDraw();
      const sessions=await api('/mock-interviews').catch(()=>[]),box=$('#mkHistory');
      if(box)box.innerHTML=sessions.length?`<div class="card"><h3>Previous mock interviews</h3><p class="mut">Your last 20 sessions, scores and feedback.</p>${sessions.map(s=>`<details style="padding:10px 0;border-top:1px solid var(--line)"><summary><b>${esc(s.role)} · ${esc(s.round)}</b><span class="mut"> · ${new Date(s.created_at).toLocaleString()} · ${s.answers} answers${s.average===null?'':' · average '+s.average+'/10'}</span></summary>${(s.details||[]).map((a,i)=>`<div class="fb-box" style="margin-top:10px"><b>Q${i+1}. ${esc(a.question)}</b><p><b>Your answer:</b> ${esc(a.answer)}</p><p><b>Score:</b> ${esc(a.score)}/10 · <b>What worked:</b> ${esc(a.good||'')}</p><p><b>Improve:</b> ${esc(a.improve||'')}</p><details><summary>Model answer</summary><p>${esc(a.ideal||'')}</p></details></div>`).join('')||'<p class="mut">No answers saved in this session.</p>'}</details>`).join('')}</div>`:'<div class="card"><h3>Previous mock interviews</h3><p class="mut">Completed mock interview answers and feedback will appear here.</p></div>';
    };

    Object.assign(ACT, {
      async mkstart() {
        MK.role = $('#mkRole').value;
        MK.kind = $('#mkKind').value;
        mkStopCamera();MK.role = $('#mkRole').value;
        MK.history = []; MK.scores = []; MK.feedbacks=[]; MK.fb = null;MK.sessionId=null;MK.gazeSamples=0;MK.gazeLooking=0;MK.faceSeen=0;MK.gazeUnavailable=false;MK.finished=false;
        if (navigator.mediaDevices?.getUserMedia) { try { MK.stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); } catch (e) { toast('Camera unavailable or permission denied. You can continue with audio only.'); } }
        const session=await api('/mock-interviews','POST',{role:MK.role,round:MK.kind});MK.sessionId=session.id;
        const result = await mkCall(null); const video=$('#mkVideo'); if(video&&MK.stream)video.srcObject=MK.stream; return result;
      },
      mksubmit() {
        const v = $('#mkAns').value.trim();
        MK.draft = v;
        if (v.length < 5) return toast('Record or enter a spoken-answer transcript first');
        return mkCall(v);
      },
      async mkcamera() { if(MK.stream){MK.stream.getTracks().forEach(t=>t.stop());MK.stream=null;mkDraw();return}try{MK.stream=await navigator.mediaDevices.getUserMedia({video:true,audio:false});mkDraw();const video=$('#mkVideo');if(video)video.srcObject=MK.stream}catch(e){toast('Camera permission was denied or no camera was found.')} },
      mkspeak() { const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR)return toast('Speech recognition is not supported in this browser. Try Chrome or Edge, or enter your spoken-answer transcript.');const recognition=new SR();recognition.lang='en-IN';recognition.continuous=true;recognition.interimResults=true;let finalText=MK.draft||'';recognition.onresult=e=>{let interim='';for(let i=e.resultIndex;i<e.results.length;i++){const part=e.results[i][0].transcript;if(e.results[i].isFinal)finalText+=(finalText?' ':'')+part;else interim+=part}MK.draft=(finalText+(interim?' '+interim:'')).trim();const field=$('#mkAns');if(field)field.value=MK.draft};recognition.onerror=e=>{MK.listening=false;MK.recognition=null;mkDraw();toast(e.error==='not-allowed'?'Allow microphone access to answer aloud.':'Speech recognition stopped. Review the transcript and try again.')} ;recognition.onend=()=>{if(MK.listening){MK.listening=false;MK.recognition=null;mkDraw()}};try{MK.recognition=recognition;MK.listening=true;recognition.start();mkDraw()}catch(e){MK.listening=false;MK.recognition=null;toast('Could not start microphone recognition.')} },
      mkstop() { if(MK.recognition){MK.listening=false;try{MK.recognition.stop()}catch{}MK.recognition=null}mkDraw() },
      mkread() { mkSpeak(MK.q) },
      async mkend() {
        const roles = MK.roles;
        mkStopCamera();if('speechSynthesis'in window)speechSynthesis.cancel();
        if(MK.sessionId)await api(`/mock-interviews/${MK.sessionId}/end`,'PATCH',{}).catch(()=>{});
        MK.finished=true;MK.stream=null;MK.faceTask=null;MK.gazeTimer=null;MK.recognition=null;MK.listening=false;
        mkDraw();
      },
      async mkagain(){const roles=MK.roles;MK=mkNew();MK.roles=roles;mkDraw()},
      aiexp(b) {
        openAI('Explain this question', { type: 'mcq', id: +b.dataset.id, choice: +b.dataset.choice, mode: 'explain' });
      },
      async aihint(b) {
        const box = $('#hx');
        box.textContent = 'Thinking…';
        try {
          const j = await api('/ai/explain', 'POST', { type: 'mcq', id: +b.dataset.id, mode: 'hint' });
          box.textContent = 'AI nudge: ' + j.reply;
        } catch (e) { box.textContent = ''; throw e; }
      },
      aiprob(b) {
        openAI(b.dataset.t, { type: 'problem', id: +b.dataset.id, mode: 'explain' });
      },
      async plan(b) {
        b.disabled = true;
        b.textContent = 'Building your plan…';
        try {
          const p = await api('/ai/plan');
          $('#planbox').innerHTML = `
            <p style="font-weight:600;margin:4px 0 8px">${esc(p.headline || '')}</p>
            ${(p.days || []).map(d => `<div class="plan-day"><b>${esc(d.day)}</b> · <span class="mut">${esc(d.focus)}</span><ul>${(d.tasks || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>`).join('')}
            ${p.advice ? `<p class="mut" style="margin:10px 0 0">${esc(p.advice)}</p>` : ''}`;
          b.textContent = 'Regenerate';
        } catch (e) {
          b.textContent = 'Generate plan';
          throw e;
        } finally { b.disabled = false; }
      }
    });

    // Floating coach chat
    const CHAT = [];
    function coachSync() {
      let fab = $('#coachFab');
      if (!T) { if (fab) { fab.hidden = true; $('#coachPanel').hidden = true; } return; }
      if (fab) { fab.hidden = false; return; }
      fab = document.createElement('button');
      fab.id = 'coachFab';
      fab.className = 'btn';
      fab.textContent = 'Ask AI Coach';
      const panel = document.createElement('div');
      panel.id = 'coachPanel';
      panel.hidden = true;
      panel.innerHTML = `
        <div style="padding:12px 14px;border-bottom:1px solid var(--line);font-weight:700">VPlace Coach<span class="ai-badge">AI</span></div>
        <div id="coachLog"><div class="msg a">Hi! Ask me about coding patterns, aptitude tricks, interview answers, or your resume.</div></div>
        <form id="coachForm"><input id="coachIn" placeholder="Ask anything…" autocomplete="off"><button class="btn" type="submit">Send</button></form>`;
      document.body.append(panel, fab);
      fab.onclick = () => { panel.hidden = !panel.hidden; if (!panel.hidden) $('#coachIn').focus(); };
      $('#coachForm').onsubmit = async ev => {
        ev.preventDefault();
        const v = $('#coachIn').value.trim();
        if (!v) return;
        $('#coachIn').value = '';
        const log = $('#coachLog');
        const add = (cls, txt) => { const d = document.createElement('div'); d.className = 'msg ' + cls; d.textContent = txt; log.appendChild(d); log.scrollTop = log.scrollHeight; return d; };
        add('u', v);
        CHAT.push({ role: 'user', content: v });
        const w = add('a', 'Thinking…');
        try {
          const j = await api('/ai/chat', 'POST', { messages: CHAT });
          CHAT.push({ role: 'assistant', content: j.reply });
          w.textContent = j.reply;
        } catch (e) {
          CHAT.pop();
          w.style.color = 'var(--bad)';
          w.textContent = e.message;
        }
        log.scrollTop = log.scrollHeight;
      };
    }
    const _boot = boot;
    boot = async function () { await _boot(); coachSync(); };

    boot();
  

