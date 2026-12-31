/* IITB course viewer: ASC sync. Run in the DevTools console on any asc.iitb.ac.in page while logged in.
   Pulls every semester's running courses, each course's own page and grading stats, then downloads asc-courses-YEAR-SEM.json. */
(async () => {
  const PAST_YEARS = 4;   // academic years before this one to pull (running courses and grades)
  const CONC = 8;         // parallel requests
  // progress goes to the console, and to a box on the page when the page can show one (ASC's menu page is a frameset, which can't)
  let ui = null;
  if (document.body && document.body.tagName !== 'FRAMESET') {
    ui = document.createElement('div');
    ui.style.cssText = 'position:fixed;z-index:999999;right:16px;bottom:16px;background:#0a2540;color:#fff;font:14px/1.4 system-ui;padding:14px 18px;border-radius:10px;box-shadow:0 6px 24px #0006;max-width:360px';
    document.body.appendChild(ui);
  }
  const say = (s, log = true) => { if (ui) ui.textContent = 'ASC sync: ' + s; if (log) console.log('ASC sync: ' + s); };
  const P = (t) => new DOMParser().parseFromString(t, 'text/html');
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  // r.text() always decodes as UTF-8, and ASC pages are mostly Windows-1252: their curly quotes, dashes and bullets came out as "�".
  // Decode with the charset the server names; if it names none or the bytes are not valid in it, use Windows-1252.
  const decode = (buf, type) => {
    const cs = (/charset=["']?([\w-]+)/i.exec(type || '') || [])[1];
    try { return new TextDecoder(cs || 'utf-8', { fatal: true }).decode(buf); } catch (e) { return new TextDecoder('windows-1252').decode(buf); }
  };
  const get = async (u, tries = 3) => {
    for (let i = 0; i < tries; i++) {
      try { const r = await fetch(u, { credentials: 'include' }); if (r.ok) return decode(await r.arrayBuffer(), r.headers.get('content-type')); } catch (e) {}
      await new Promise(r => setTimeout(r, 500 * (i + 1)));
    }
    return '';
  };
  const pool = async (items, fn, label) => {
    let done = 0, i = 0; const out = new Array(items.length);
    const w = async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); done++; if (done % 5 === 0 || done === items.length) say(`${label} ${done}/${items.length}`, done === items.length || done % Math.ceil(items.length / 10) === 0); } };
    await Promise.all(Array.from({ length: CONC }, w));
    return out;
  };

  // 1. departments and current semester
  say('reading department list…');
  const allD = P(await get('/academic/utility/allDept.jsp'));
  const m = allD.body.textContent.match(/Running courses for year (\d{4})-\d{4} and semester (\d)/);
  if (!m || !allD.querySelector('a[href*="RunningCourses"]')) { say('could not read the department list. Log in, open Academic > All About Courses > Running Courses in the menu, then run this again.'); return; }
  const CUR = { year: +m[1], sem: +m[2] };
  const depts = [...allD.querySelectorAll('a[href*="RunningCourses"]')].map(a => {
    const tr = a.closest('tr'); const cells = tr ? [...tr.cells].map(txt) : [];
    return { prefix: txt(a), name: cells.find(c => c && c !== txt(a) && !/^\d+$/.test(c)) || '' };
  });

  // parse one RunningCourses page into rows
  const parseRunning = (html) => {
    const d = P(html);
    // the course table is the one whose own header row has a Course Code and a Slot cell (restriction tables nested in it have no Slot)
    const hr = [...d.querySelectorAll('tr')].find(r => r.cells.length >= 8 && [...r.cells].some(c => /Course Code/i.test(txt(c))) && [...r.cells].some(c => /^Slot/i.test(txt(c))));
    if (!hr) return [];
    const rows = [...hr.closest('table').rows], hi = rows.indexOf(hr);
    const H = [...hr.cells].map(txt);
    const col = (re) => H.findIndex(h => re.test(h));
    const C = { code: col(/Course Code/i), name: col(/Course Name/i), type: col(/^Course Type/i), cat: col(/category/i),
      ins: col(/Instructor/i), venue: col(/Venue/i), slot: col(/^Slot/i), div: col(/Division$/i), lim: col(/Limit/i), res: col(/Restriction/i),
      ddef: col(/Division\s*Definition/i), pre: col(/Pre.?req/i) };
    const out = [];
    for (const r of rows.slice(hi + 1)) {
      const c = r.cells; if (!c[C.code]) continue;
      const code = txt(c[C.code]); if (!/^[A-Z]{2,4}\s?\d/.test(code)) continue;
      let slot = '', times = [];
      const slotCell = c[C.slot];
      if (slotCell) {   // "slot <hr> time<br>time…"; lab slots read "L" with "-L1-" in the times
        const parts = slotCell.innerHTML.split(/<hr\s*\/?>/i);
        slot = P(parts[0]).body.textContent.trim();
        times = (parts[1] ? P(parts[1].replace(/<br\s*\/?>/gi, '\n')).body.textContent : '').split('\n').map(s => s.trim()).filter(Boolean);
        if (slot === 'L') { const lm = times.join(' ').match(/-(L[0-9A-Z]+)-/); if (lm) slot = lm[1]; }
      }
      const ins = c[C.ins] ? c[C.ins].innerHTML.split(/<br\s*\/?>/i).map(s => P(s).body.textContent.replace(/^\s*[A-Z0-9]{1,3}\s*[\p{Pd}\u2212]\s*/u, '').replace(/^[\s\p{Pd}\u2212]+/u, '').replace(/\s+/g, ' ').trim()).filter(s => /[a-z]/i.test(s))
        .filter((s, i, a) => a.findIndex(t => t.toLowerCase().replace(/[^a-z]/g, '') === s.toLowerCase().replace(/[^a-z]/g, '')) === i) : [];
      let restr = [];
      if (C.res >= 0 && c[C.res]) {
        restr = [...c[C.res].querySelectorAll('tr')].map(t => [...t.cells].map(txt)).filter(a => a.length >= 5 && a[0] && !/Course Code/i.test(a[0]))
          .map(a => ({ batch: a[1], dept: a[2], program: a[3], allowed: a[4], override: a[5] || '' }));
      }
      const det = c[C.code].querySelector('a[href*="crsedetail"]') || r.querySelector('a[href*="crsedetail"]');
      // "Division Definition" cell: its "View" link (javascript:show1(n)) only unhides a div in the same cell,
      // so the definition is already here: keep the rows of that div's innermost tables, minus the "Section Detail for Course" title
      let ddef = null;
      const dv = C.ddef >= 0 && c[C.ddef] ? c[C.ddef].querySelector('div.placea, div[id*="place"]') : null;
      if (dv) {
        const dr = [...dv.querySelectorAll('table')].filter(t => !t.querySelector('table'))
          .flatMap(t => [...t.rows].map(x => [...x.cells].map(txt))).filter(a => a.some(Boolean) && !/^Section Detail for Course/i.test(a.join(' ')));
        if (dr.length) ddef = { rows: dr };
      }
      const when = C.venue >= 0 && c[C.venue] ? txt(c[C.venue]) : '';   // venue cell ends with FullSemester, FirstHalf or SecondHalf
      const half = /First\s*Half/i.test(when) ? '1' : /Second\s*Half/i.test(when) ? '2' : '';
      out.push({ code: code.replace(/\s+/g, ' '), name: txt(c[C.name]), type: txt(c[C.type]), cat: C.cat >= 0 ? txt(c[C.cat]) : '',
        ins, venue: C.venue >= 0 && c[C.venue] ? P(c[C.venue].innerHTML.split(/<br\s*\/?>/i)[0]).body.textContent.replace(/\s+/g, ' ').replace(/^\s*Class Room\s*:\s*/i, '').trim() : '', slot, times, div: C.div >= 0 ? txt(c[C.div]) : '', limit: C.lim >= 0 ? txt(c[C.lim]) : '',
        restr, half, det: det ? new URL(det.getAttribute('href'), location.origin + '/academic/utility/').href : '', ddef,
        pre: C.pre >= 0 && c[C.pre] ? txt(c[C.pre]).replace(/^none listed$/i, '') : '' });
    }
    return out;
  };
  const runUrl = (dp, y, s) => `/academic/utility/RunningCourses.jsp?deptcd=${encodeURIComponent(dp)}&year=${y}&semester=${s}`;

  // 2. running courses of every semester: this one and the past PAST_YEARS academic years (summer terms left out).
  // Each semester keeps, per course, what its running-courses table says: category, restrictions and sections.
  // Division "M" is ASC's minor version of a course (same code, often a different slot or prof): it gets its own entry "CODE (M)".
  const norm = s => s.toLowerCase().replace(/[^a-z]/g, '');   // prof names compare lowercased, punctuation stripped
  const keyOf = (code, div) => div === 'M' ? `${code} (M)` : code;
  const sk = sm => `${sm.y}-${sm.s}`;
  const SEMS = [];   // newest first
  for (let y = CUR.year; y >= CUR.year - PAST_YEARS; y--) for (const s of [2, 1]) if (y < CUR.year || s <= CUR.sem) SEMS.push({ y, s });
  const jobs = SEMS.flatMap(sm => depts.map(d => ({ sm, d })));
  const pages = await pool(jobs, async ({ sm, d }) => ({ sm, d, rows: parseRunning(await get(runUrl(d.prefix, sm.y, sm.s))) }), 'running courses');
  const offers = {};  // "y-s" -> course key -> { cat, restr, pre, sections }
  const meta = {};    // base code -> { name, type, dept, deptName, det } from its latest listing (pages run newest first)
  const past = {};    // base code -> "y-s" -> div -> { slot, ins }, past terms only: matches grades to their sections
  for (const { sm, d, rows } of pages) {
    const o = (offers[sk(sm)] ||= {});
    for (const r of rows) {
      const mt = (meta[r.code] ||= { name: '', type: '', dept: d.prefix.split(',')[0], deptName: d.name, det: '' });
      mt.name ||= r.name; mt.type ||= r.type; mt.det ||= r.det;
      // per division, the lecture row's slot (a numbered one) wins over a tutorial's (X, L…): grades are filed under it
      if (sk(sm) !== sk(CUR)) { const pd = ((past[r.code] ||= {})[sk(sm)] ||= {}), was = pd[r.div || '-'];
        if (!was || (!/^\d+$/.test(was.slot) && /^\d+$/.test(r.slot))) pd[r.div || '-'] = { slot: r.slot, ins: r.ins.length ? r.ins : was?.ins || [] }; }
      const c = (o[keyOf(r.code, r.div)] ||= { cat: '', restr: [], pre: '', sections: [] });
      // ASC lists a course's lecture and its tutorial (slot X) as separate rows, and often only the lecture row carries the
      // category, restrictions and prerequisites (MA 412, many 8-credit courses): take each from whichever row has it
      if (!c.cat && r.cat) c.cat = r.cat;
      if (!c.restr.length && r.restr.length) c.restr = r.restr;
      if (!c.pre && r.pre) c.pre = r.pre;
      // a course listed under two departments (e.g. GP courses) shows up on both pages; keep each section once
      if (!c.sections.some(s => s.div === r.div && s.slot === r.slot && s.ins.map(norm).join() === r.ins.map(norm).join()))
        c.sections.push({ div: r.div, slot: r.slot, ins: r.ins, venue: r.venue, times: r.times, limit: r.limit, half: r.half, ...(r.ddef && { divDef: r.ddef }) });
    }
  }
  for (const k of Object.keys(offers)) if (!Object.keys(offers[k]).length) delete offers[k];
  const codes = Object.keys(offers[sk(CUR)] || {});
  say(`${codes.length} courses this semester, ${Object.keys(meta).length} across ${Object.keys(offers).length} semesters.`);

  // 2c. prerequisite sheet (/academic/Prereq/): one server-rendered table of every rule; DataTables only pages it in the browser.
  // Stored as { fetchedAt, progs: [programme names], rules: { CODE-without-spaces: [{ t: p|e, x: course expression, d: departments, c: consent, p | px: programme indexes }] } }
  say('reading prerequisites…');
  let prereq = null;
  {
    const d = P(await get('/academic/Prereq/'));
    const hr = [...d.querySelectorAll('tr')].find(r => /Course\s*Code/i.test(txt(r)) && /Consent/i.test(txt(r)));
    if (hr) {
      const H = [...hr.cells].map(txt), col = re => H.findIndex(h => re.test(h));
      const C = { code: col(/Course\s*Code/i), type: col(/^Type/i), x: col(/^Courses/i), d: col(/Department/i), p: col(/program/i), c: col(/Consent/i) };
      const raw = [];
      for (const r of hr.closest('table').querySelectorAll('tr')) {
        const c = r.cells; if (!c[C.code] || c[C.code].tagName === 'TH') continue;
        const code = txt(c[C.code]); if (!/^[A-Z]{2,4}\s?\d/.test(code)) continue;
        const progs = c[C.p] ? c[C.p].innerHTML.split(/<br\s*\/?>/i).map(s => P(s).body.textContent.replace(/\s+/g, ' ').replace(/^\s*-\s*/, '').trim()).filter(Boolean) : [];
        const x = (txt(c[C.x]).replace(/\s+/g, '').match(/\(|\)|AND|OR|[A-Z]{2,4}\d{3,4}/g) || []).join(' ');
        raw.push({ k: code.replace(/\s+/g, ''), t: /equiv/i.test(txt(c[C.type])) ? 'e' : 'p', x, d: txt(c[C.d]), c: txt(c[C.c]), progs });
      }
      const freq = {}; for (const r of raw) for (const p of r.progs) freq[p] = (freq[p] || 0) + 1;
      const progs = Object.keys(freq).sort((a, b) => freq[b] - freq[a]), ix = Object.fromEntries(progs.map((p, i) => [p, i]));
      const rules = {};
      for (const r of raw) {
        const ps = [...new Set(r.progs.map(p => ix[p]))].sort((a, b) => a - b), rule = { t: r.t, x: r.x, d: r.d, c: r.c };
        if (ps.length > progs.length / 2) rule.px = progs.map((_, i) => i).filter(i => !ps.includes(i)); else rule.p = ps;
        (rules[r.k] ||= []).push(rule);
      }
      if (raw.length) prereq = { fetchedAt: new Date().toISOString(), progs, rules };
      say(`prerequisites: ${raw.length} rules for ${Object.keys(rules).length} courses.`);
    } else say('could not read the prerequisite page; the viewer will use its built-in copy.');
  }

  // 3. course pages: what belongs to the course itself, whatever the semester: name, credits, L-T-P-S, half semester,
  // text references, description and when ASC last updated the page. Fetched once per course, for every course offered in any semester.
  const statics = {};   // base code -> static fields
  const brText = el => el ? P(el.innerHTML.replace(/<br\s*\/?>/gi, '\n')).body.textContent.split('\n').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n') : '';
  let shown = false;
  await pool(Object.keys(meta), async b => {
    const m = meta[b], st = statics[b] = { name: m.name, type: m.type, dept: m.dept, deptName: m.deptName };
    if (!m.det) return;
    const doc = P(await get(m.det)), f = {}, el = {};
    for (const tr of doc.querySelectorAll('tr')) { const a = [...tr.cells]; if (a.length >= 2 && txt(a[0])) { f[txt(a[0])] = txt(a[1]); el[txt(a[0])] = a[1]; } }
    if (!shown && Object.keys(f).length) { shown = true; console.log('ASC sync: course page fields (' + b + '): ' + Object.keys(f).join(' | ')); }
    const key = re => Object.keys(f).find(x => re.test(x));
    const nm = key(/^course\s*name/i); if (nm && f[nm]) st.name = f[nm];
    st.credits = parseFloat(f[key(/total\s*credit/i)]) || 0;
    st.ltp = [/^lecture/i, /^tutorial/i, /^practical/i, /self/i].map(re => String(parseFloat(f[key(re)]) || 0)).join('-');
    st.half = /^y/i.test(f[key(/half\s*sem/i)] || '');
    const tr = key(/text|reference/i); if (tr) st.textRef = brText(el[tr]).slice(0, 2000);
    st.desc = (f[key(/^description/i)] || '').slice(0, 2000);
    const pre = key(/pre.?req/i); if (pre && f[pre]) st.prereq = f[pre];
    const up = key(/updat/i);
    const upd = up ? f[up] : ((doc.body?.textContent || '').match(/last\s*updated\s*(?:on)?\s*[:\-]?\s*([^\n]{4,40}?)\s*(?:\n|$)/i) || [])[1];
    if (upd) st.updated = upd.trim();
  }, 'course pages');
  // prerequisites from the running-courses table, for courses whose own page has none
  for (const k of Object.keys(offers).sort().reverse()) for (const [ck, o] of Object.entries(offers[k])) {
    const st = statics[ck.replace(/ \(M\)$/, '')]; if (st && !st.prereq && o.pre) st.prereq = o.pre;
    delete o.pre;
  }

  // 5. grading stats for each past offering, one entry per section
  const grades = {}; // course key -> graded offerings, newest first
  const gj = []; for (const k of Object.keys(past)) for (const ys of Object.keys(past[k])) gj.push({ k, ys });
  await pool(gj, async ({ k, ys }) => {
    const [y, s] = ys.split('-');
    const d = P(await get(`/academic/Grading/statistics/gradstatforcrse.jsp?year=${y}&semester=${s}&txtcrsecode=${encodeURIComponent(k.replace(/\s+/g, ''))}&submit=Submit`));
    const secs = [];
    for (const tb of d.querySelectorAll('table')) {
      const rows = [...tb.rows].map(r => [...r.cells].map(txt));
      if (rows.length < 2 || rows[0].length !== 2) continue;
      const hm = rows[0][0].match(/Given for\s*(?:section\s+(\S+))?\s*are/i); if (!hm) continue;
      const g = {}; for (const [a, b] of rows.slice(1)) if (a !== 'Total' && /^\d+$/.test(b)) g[a || '(blank)'] = +b;   // ASC counts some students with no grade letter
      secs.push({ div: hm[1] || '', g });
    }
    if (!secs.length) return;
    if (!Object.keys(past[k][ys]).some(dv => dv !== 'M')) for (const x of secs) if (!x.div) x.div = 'M';   // a term where only the M version ran
    // slot and prof of each graded section, from that term's running-courses rows.
    // A division with none listed (often "M" in past terms) takes them from the regular divisions when those all agree.
    const ofr = past[k][ys], main = Object.entries(ofr).filter(([dv]) => dv !== 'M').map(e => e[1]);
    const only = main.length === 1 ? main[0] : null;
    const taught = main.filter(o => o.ins.length);
    const same = (f) => taught.length && taught.every(o => f(o) === f(taught[0]));
    const info = (div) => {
      const o = ofr[div || '-'] || ofr[div] || (div === 'M' ? null : only) || {};
      if ((o.ins && o.ins.length) || !same(o => o.ins.map(norm).join('|'))) return o;
      return { slot: o.slot || (same(o => o.slot) ? taught[0].slot : ''), ins: taught[0].ins };
    };
    // the "section M" table goes to the M course, the rest to the regular one
    for (const mk of [false, true]) {
      const key = keyOf(k, mk ? 'M' : ''), part = secs.filter(x => (x.div === 'M') === mk);
      if (!part.length) continue;
      (grades[key] ||= []).push({ y: +y, s: +s, sections: part.map(x => ({ ...x, slot: info(x.div).slot || '', ins: info(x.div).ins || [] })) });
    }
  }, 'grading stats');
  for (const h of Object.values(grades)) h.sort((a, b) => b.y - a.y || b.s - a.s);

  // 6. compact: most sections meet at their slot's usual times, so each semester's usual times per slot are stored once
  // (slotTimes: from a semester on, only the slots whose usual times changed), and a section's own times only when they differ.
  // Restriction lists and division tables repeat across semesters: each distinct one is stored once and referred to by number.
  const DAYO = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
  const bare = t => (t.match(/^[A-Za-z]+-[0-9A-Z]*-\d\d:\d\d(?::\d\d)?-\d\d:\d\d(?::\d\d)?-?/) || [t])[0];   // minus the room ASC appends
  const tsort = ts => ts.map(bare).sort((a, b) => (DAYO[a.slice(0, 3)] ?? 9) - (DAYO[b.slice(0, 3)] ?? 9) || a.localeCompare(b));
  const roomOk = s => s.times.every(t => { const x = t.slice(bare(t).length).replace(/^\s*Class Room\s*:\s*/i, '').trim(); return !x || x === s.venue; });
  const slotTimes = {}, run = {}, restrs = [], divDefs = [], rIx = new Map(), dIx = new Map();
  const ix = (arr, m, v) => { const k = JSON.stringify(v); if (!m.has(k)) { m.set(k, arr.length); arr.push(v); } return m.get(k); };
  for (const k of Object.keys(offers).sort((a, b) => a.split('-')[0] - b.split('-')[0] || a.split('-')[1] - b.split('-')[1])) {
    const cnt = {};
    for (const o of Object.values(offers[k])) for (const s of o.sections) if (s.times.length) { const t = tsort(s.times).join('|'); ((cnt[s.slot] ||= {})[t] = (cnt[s.slot][t] || 0) + 1); }
    const usual = {};
    for (const [sl, ts] of Object.entries(cnt)) { const [t, n] = Object.entries(ts).sort((a, b) => b[1] - a[1])[0]; if (n >= 2) usual[sl] = t; }
    const ch = {}; for (const [sl, t] of Object.entries(usual)) if (run[sl] !== t) { ch[sl] = t.split('|'); run[sl] = t; }
    if (Object.keys(ch).length) slotTimes[k] = ch;
    for (const o of Object.values(offers[k])) {
      if (o.restr.length) o.r = ix(restrs, rIx, o.restr);
      delete o.restr; if (!o.cat) delete o.cat;
      o.sections = o.sections.map(s => {
        const x = { ins: s.ins };
        for (const f of ['div', 'slot', 'venue', 'limit', 'half']) if (s[f]) x[f] = s[f];
        if (!(roomOk(s) && usual[s.slot] && tsort(s.times).join('|') === usual[s.slot])) x.t = s.times;
        if (s.divDef) x.dd = ix(divDefs, dIx, s.divDef);
        return x;
      });
    }
  }

  const data = { version: 2, syncedAt: new Date().toISOString(), current: CUR, depts, sems: Object.keys(offers).sort().reverse(), slotTimes, courses: statics, offers, grades, restrs, divDefs, ...(prereq && { prereq }) };
  window.__ascData = data;
  if (window.__ascNoDownload) { say(`done, ${codes.length} courses.`); return data; }
  say(`${Object.keys(grades).length} courses have past grades.`);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  a.download = `asc-courses-${CUR.year}-${CUR.sem}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  say(`done, ${codes.length} courses. File downloaded; import it in the viewer.`);
  if (ui) setTimeout(() => ui.remove(), 15000);
})();
'ASC sync started. Progress shows below; the file downloads when it finishes.';
