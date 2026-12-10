// Admin mode: an admin account sees only the Placement Cell, not the student pages
// (dashboard, coding, aptitude, mock interview, profile, AI coach).
// Load this AFTER engine-ui.js:  <script src="admin-mode.js"></script>
(function () {
  const st = document.createElement('style');
  st.textContent =
    'body.is-admin #coachFab, body.is-admin #coachPanel { display:none !important; }' +
    'body.is-admin #userMenu [data-um="profile"] { display:none; }';
  document.head.appendChild(st);

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const isAdmin = async () => {
    try {
      const r = await fetch('/api/me/role', { headers: { Authorization: 'Bearer ' + T } });
      return r.ok && (await r.json()).role === 'admin';
    } catch (_) { return false; }
  };

  let saved = null; // the full tab list, kept so a student can log in after an admin on the same page
  const restore = () => {
    if (!saved) return;
    Object.keys(TABS).forEach(k => delete TABS[k]);
    Object.assign(TABS, saved);
    saved = null;
  };

  async function adminMode() {
    document.body.classList.remove('is-admin');
    if (!T || saved) return;
    if (!(await isAdmin())) return;

    // engine-ui.js adds the Placement Cell tab; wait up to 5 s for it to appear
    let key = null;
    for (let i = 0; i < 20 && !key; i++) {
      key = Object.keys(TABS).find(k => /placement cell|admin/i.test(TABS[k]));
      if (!key) await sleep(250);
    }
    if (!key) return;

    saved = { ...TABS };
    document.body.classList.add('is-admin');
    Object.keys(TABS).forEach(k => { if (k !== key) delete TABS[k]; });
    nav();
    $('#main').innerHTML = '<div class="card"><p class="mut" style="margin:0">Opening the placement cell…</p></div>';
    // the normal boot() already started loading the student dashboard; let it finish, then replace it
    await sleep(700);
    show(key);
  }

  const _boot = boot;
  boot = async function () { restore(); await _boot(); await adminMode(); };
  adminMode();
})();
