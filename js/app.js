{
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const yy = y => String(y).slice(-2);
const semLong = (y, s) => s == 1 ? `Autumn ${y}` : s == 2 ? `Spring ${+y + 1}` : s == 3 ? `Summer ${+y + 1}` : `Winter ${y}`;
// the semester in full with its academic year, such as "Autumn 26-27": "Spr 26" alone could mean spring of 2026 or of 2026-27
// "1 student", "5 students"
const nStu = n => `${n} student${n === 1 ? '' : 's'}`;
const semAY = (y, s) => `${['', 'Autumn', 'Spring', 'Summer'][s] || 'Winter'} ${yy(y)}-${yy(+y + 1)}`;
const semName = (y, s) => s == 1 ? `Aut ${yy(y)}` : s == 2 ? `Spr ${yy(+y + 1)}` : s == 3 ? `Sum ${yy(+y + 1)}` : `Win ${yy(y)}`;
// the week, after the institute's slot pattern, with each slot drawn once: days run down in the order Mon, Thu, Tue, Fri, Wed,
// the one order where every slot's days sit next to each other, so a slot spans its days instead of repeating.
// Each day is two rows. A slot shared by two days straddles them, with each day's lab on its outer side (L1 above slots 8 and 9, L3 below).
// Columns: 0 is 8:00, 1-6 split 9:30 to 12:30 into half periods (6 and 7 take three each), 7 is lunch, 8-13 split 2:00 to 5:00, 14 is 5:05.
// [slot, from column, to column, from row, to row]
const DAYS_ROW = ['Mon', 'Thu', 'Tue', 'Fri', 'Wed'];
const WEEK = [
  ['XE', 0, 1, 0, 2], ['4', 0, 1, 2, 6], ['5', 0, 1, 6, 10],
  ['1', 1, 3, 0, 6], ['2', 3, 5, 0, 6], ['3', 5, 7, 0, 6], ['L6', 1, 7, 6, 7], ['6', 1, 4, 7, 9], ['7', 4, 7, 7, 9], ['L5', 1, 7, 9, 10],
  ['L1', 8, 14, 0, 1], ['8', 8, 11, 1, 3], ['9', 11, 14, 1, 3], ['L3', 8, 14, 3, 4],
  ['L2', 8, 14, 4, 5], ['10', 8, 11, 5, 7], ['11', 11, 14, 5, 7], ['L4', 8, 14, 7, 8], ['X', 8, 14, 8, 9], ['LX', 8, 14, 9, 10],
  ['12', 14, 15, 0, 6], ['XB', 14, 15, 6, 8], ['XA', 14, 15, 8, 10]];
const HOURS = [['8:00 to 9:25', 0, 1], ['9:30 to 10:25', 1, 3], ['10:35 to 11:30', 3, 5], ['11:35 to 12:30', 5, 7], ['2:00 to 3:25', 8, 11], ['3:30 to 4:55', 11, 14], ['5:05 to 6:00', 14, 15]];
const PLACED = WEEK.map(c => c[0]).sort((a, b) => (isNaN(a) - isNaN(b)) || (+a - +b) || a.localeCompare(b));
const OPTIONAL = new Set(['XE', 'XA', 'XB']);   // quiz slots, kept faint until a course sits there
const WHEN = { 1: 'Mon Tue Thu 9:30', 2: 'Mon Tue Thu 10:35', 3: 'Mon Tue Thu 11:35', 4: 'Tue Thu 8:00', 5: 'Wed Fri 8:00', 6: 'Wed Fri 9:30', 7: 'Wed Fri 11:05',
  8: 'Mon Thu 2:00', 9: 'Mon Thu 3:30', 10: 'Tue Fri 2:00', 11: 'Tue Fri 3:30', 12: 'Mon Tue Thu 5:05', L1: 'Mon 2 to 5', L2: 'Tue 2 to 5', L3: 'Thu 2 to 5',
  L4: 'Fri 2 to 5', L5: 'Wed 9:30 to 12:30', L6: 'Fri 9:30 to 12:30', X: 'Wed 2 to 5', LX: 'Wed 2 to 5', XE: 'Mon 8:00', XA: 'Wed 5:05', XB: 'Fri 5:05' };
// the ASC sync script (js/asc-sync.js): shown in the sync dialog and copied from there; it never runs on this page
let SYNC_SCRIPT = '';

// ---- state ----
// D: the synced ASC data (kept in IndexedDB). WL: the timetable wishlist (kept in localStorage),
// an ordered list of { code, slot, locked, name, credits }; order inside a slot is the card order.
// RAW: the synced file as stored (version 2: every semester; a version 1 file is converted on load).
// D: the semester being viewed, built from RAW in the shape the page draws from; byCode: its courses by code.
// LB: the latest semester's courses by code: the timetable always plans the latest semester, whichever one is viewed.
let RAW = null, D = null, byCode = {}, LB = {}, VIEW_KEY = '', LATEST = '', sel = null, WL = [];
try { WL = JSON.parse(localStorage.getItem('iitb-wl') || '[]'); } catch (e) {}
const saveWL = () => { try { localStorage.setItem('iitb-wl', JSON.stringify(WL)); } catch (e) {} };
// blacklist: course codes the student's department doesn't credit, compared without spaces ("GNR652" = "GNR 652"); an (M) version follows its course
let BLT = [], BL = new Set();   // BLT: the lines as typed; BL: their keys
const blKey = s => s.toUpperCase().replace(/\s+/g, '');
const setBL = lines => { BLT = lines.map(s => s.trim()).filter(Boolean); BL = new Set(BLT.map(blKey)); };
try { setBL(JSON.parse(localStorage.getItem('iitb-bl') || '[]')); } catch (e) {}
const isBl = code => BL.has(blKey(code.replace(/\s*\(M\)$/, '')));
// prerequisite sheet, and the student's own programmes (the checkboxes): rules for other programmes are folded away
// the synced file's rules when it has them (see load), else this built-in copy
// data/prereqs.json: parsed from a PDF of ASC's prerequisite page (12 Dec 2026). progs: programme names;
// rules: code without spaces -> [{t: p|e, x: course expression, d: department scope, c: instructor consent, p: programme indexes | px: all programmes except these}]
let PRE_BUILTIN = { src: 'prerequisite sheet could not be loaded', progs: [], rules: {} };
let PRE = PRE_BUILTIN;
// wait for this before load(), which falls back to PRE_BUILTIN
const preReady = fetch('data/prereqs.json').then(r => { if (!r.ok) throw r.status; return r.json(); })
  .then(d => { PRE = PRE_BUILTIN = d; }).catch(e => console.error('data/prereqs.json did not load', e));
const PCAT = { 'B.Tech.': 'btech', 'Dual Degree (B.Tech. + M.Tech.)': 'ddbm', 'B.S.': 'bs', 'IDDDP': 'idddp', 'DDDP': 'dddp' };
const catOf = name => PCAT[name] || 'other';
let MY = new Set(); try { MY = new Set(JSON.parse(localStorage.getItem('iitb-prog') || '[]')); } catch (e) {}
let PRE_ALL = false;   // show rules for other programmes too

const idb = () => new Promise((res, rej) => { const r = indexedDB.open('iitb-courses', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const idbPut = async v => { try { (await idb()).transaction('kv', 'readwrite').objectStore('kv').put(v, 'data'); } catch (e) {} };
const idbGet = async () => { try { const db = await idb(); return await new Promise(res => { const q = db.transaction('kv').objectStore('kv').get('data'); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }); } catch (e) { return null; } };

// ASC lists each part of a course as its own section: the lectures in one slot, and a tutorial (often a single
// block such as 12A, or XE/XA/XB, which ASC files under slot X), a lab or an extra hour in another. Within one division,
// the lecture section is the course's main slot, the one you plan in; the other parts are marked extra and come along
// with it. Two sections of the same kind and length in different slots (lab batches in L2 and L4) stay as alternatives.
const EXTRA = new Set(['XE', 'XA', 'XB']);
const kindOf = s => /^\d+$/.test(s.slot) ? 0 : /^L/.test(s.slot) ? 1 : s.slot ? 2 : 3;   // lecture slot, lab, X and the rest, none
const minsOf = s => s.times.flatMap(parseT).reduce((a, iv) => a + iv.b - iv.a, 0);
function fixExtras(c) {
  for (const s of c.sections) {
    delete s.extra;
    const t = [...new Set(s.times.map(x => x.match(/^\s*[a-z]+-([0-9A-Z]+)-/i)?.[1] || ''))];
    if (t.length === 1 && EXTRA.has(t[0])) s.slot = t[0];
  }
  const groups = new Map(); for (const s of c.sections) groups.set(s.div || '', [...(groups.get(s.div || '') || []), s]);
  for (const g of groups.values()) {
    if (new Set(g.map(s => s.slot)).size < 2) continue;
    const best = [...g].sort((a, b) => kindOf(a) - kindOf(b) || minsOf(b) - minsOf(a))[0];
    const main = new Set(g.filter(s => s.slot === best.slot || (kindOf(s) === kindOf(best) && minsOf(s) === minsOf(best))).map(s => s.slot));
    for (const s of g) if (!main.has(s.slot)) s.extra = true;
  }
}
const slotsOf = c => [...new Set(c.sections.filter(s => !s.extra).map(s => s.slot || 'None'))];
const extrasOf = c => [...new Set(c.sections.filter(s => s.extra).map(s => s.slot))];
// the extra parts' blocks with their times, such as "12A Mon 17:05"
const extraTimes = c => [...new Map(c.sections.filter(s => s.extra).flatMap(s => s.times.flatMap(t => parseT(t).map(iv => [tagOf(t) + iv.d, `${tagOf(t)} ${fmt(iv.d, iv.a)}`])))).values()];
// an instructor name as the ASC pages give it, minus a leading division tag or dash ("D3 - ", "- ", "– ") and extra spaces
function cleanName(n) { return String(n).replace(/^\s*[A-Z0-9]{1,3}\s*[\p{Pd}\u2212]\s*/u, '').replace(/^[\s\p{Pd}\u2212]+/u, '').replace(/\s+/g, ' ').trim(); }
// a list of instructor names, cleaned, with each instructor once (names compare as norm() does)
function cleanIns(ns) { const seen = new Set(); return ns.map(cleanName).filter(n => { const k = n.toLowerCase().replace(/[^a-z]/g, ''); return k && !seen.has(k) && seen.add(k); }); }
const insOf = c => cleanIns(c.sections.flatMap(s => s.ins));
const norm = s => s.toLowerCase().replace(/[^a-z]/g, '');
const cr = w => (LB[w.code]?.credits ?? w.credits) || 0;
// half semester: '1' first half, '2' second half, 'H' half but which one varies or is unknown, '' full semester
const halfOf = c => { const h = [...new Set(c.sections.map(s => s.half || ''))]; return h.length === 1 && h[0] ? h[0] : h.some(Boolean) || c.half ? 'H' : ''; };
const halfW = w => (LB[w.code] ? halfOf(LB[w.code]) : w.half) || '';
const HALF = { '1': '1st half', '2': '2nd half', H: 'half sem' };
const halfChip = h => h ? `<span class="chip">${HALF[h]}</span>` : '';
const overlap = (a, b) => { const x = halfW(a) + halfW(b); return x !== '12' && x !== '21'; };   // a 1st-half and a 2nd-half course can share a slot
const colOf = slot => WL.filter(w => w.slot === slot).sort((a, b) => b.locked - a.locked); // stable: locked first, then card order

// ---- instructors ----
// PROFS: name key (norm) -> { name, cur: course codes taught now, depts, offs: every graded past section they're listed on }.
// Built from every course in the synced data with past grades: this semester's courses plus pastCourses (files synced before pastCourses existed cover only this semester's courses).
let PROFS = new Map();
function buildProfs() {
  PROFS = new Map();
  const add = n => { n = n.replace(/^[\s\-–]+/, '').replace(/\s+/g, ' ').trim(); const k = norm(n); if (!k) return null; let p = PROFS.get(k); if (!p) PROFS.set(k, p = { k, names: {}, cur: new Set(), other: new Map(), depts: new Set(), offs: [] }); p.names[n] = (p.names[n] || 0) + 1; return p; };
  // cur: what they teach in the semester being viewed; other: course -> the other semesters they taught it in
  for (const v of RAW.sems) for (const [k, o] of Object.entries(RAW.offers[v] || {})) {
    const dp = statOf(k).dept;
    for (const sc of o.sections) for (const n of cleanIns(sc.ins || [])) {
      const p = add(n); if (!p) continue;
      if (dp) p.depts.add(dp);
      if (v === VIEW_KEY) p.cur.add(k); else (p.other.get(k) || p.other.set(k, new Set()).get(k)).add(v);
    }
  }
  for (const [k, hs] of Object.entries(RAW.grades)) {
    const st = statOf(k);
    for (const hh of hs) for (const sc of hh.sections) for (const n of sc.ins) {
      const p = add(n); if (!p) continue;
      if (st.dept) p.depts.add(st.dept);
      p.offs.push({ code: k, cname: st.name || '', type: st.type || '', minor: / \(M\)$/.test(k), y: hh.y, s: hh.s, div: sc.div, slot: sc.slot, ins: sc.ins, g: sc.g });
    }
  }
  for (const p of PROFS.values()) {
    p.name = Object.entries(p.names).sort((a, b) => b[1] - a[1])[0][0];
    p.offs.sort((a, b) => b.y - a.y || b.s - a.s || a.code.localeCompare(b.code));
    p.pool = {}; for (const o of p.offs) for (const [g, n] of Object.entries(o.g)) p.pool[g] = (p.pool[g] || 0) + n;
  }
}
const profLink = n => `<button class="pl" data-prof="${esc(norm(n))}">${esc(n)}</button>`;
const profLinks = ns => ns.map(profLink).join(', ');
const poolBar = g => {
  const tot = Object.values(g).reduce((a, b) => a + b, 0); if (!tot) return '<span class="mt">no grades</span>';
  const ps = parts(g).filter(p => p.n);
  return `<div class="mini" title="${tot} graded: ${esc(ps.map(p => `${p.l} ${Math.round(p.n / tot * 100)}%`).join(', '))}">${ps.map(p => `<span class="k-${p.k}" style="width:${p.n / tot * 100}%;background:${p.c}">${p.n / tot > ({ 1: .13, 2: .19 }[p.p.length] || .45) ? `<i class="gp">${esc(p.p)}</i>` : ''}</span>`).join('')}</div><div class="mt">${nStu(tot)}</div>`;
};
// instructor list: the search box (by name) and the department filter apply
function renderProfs() {
  if (!D) return;
  const q = $('#iq').value.trim().toLowerCase(), fd = $('#iDept').value;
  const ps = [...PROFS.values()].filter(p => (!fd || p.depts.has(fd)) && (!q || p.name.toLowerCase().includes(q))).sort((a, b) => a.name.localeCompare(b.name));
  $('#icnt').textContent = `${ps.length} instructor${ps.length === 1 ? '' : 's'}`;
  $('#ilist').innerHTML = ps.length ? ps.map(p => `<div class="irow${p.k === PF ? ' on' : ''}" data-prof="${esc(p.k)}" tabindex="0"><span><span class="inm">${esc(p.name)}</span>
    <span class="imeta">${esc([...p.depts].sort().join(', '))} · ${p.cur.size} now · ${p.offs.length} past</span></span><span>${poolBar(p.pool)}</span></div>`).join('') : '<div class="empty">No instructors match.</div>';
}
// the popup: pooled grades, then every course and every graded section under it. Nothing is dropped unless a Hide box is ticked.
let PF = null; const PF_HIDE = { co: false, lab: false, m: false, oth: false };
function openProf(k, fromList, quiet) {
  if (!PROFS.has(k)) return;
  PF = k; tab('i');
  if (!fromList) { $('#iq').value = ''; $('#iDept').value = ''; }
  renderProfs(); renderProf();
  if (!fromList) $('#ilist .irow.on')?.scrollIntoView?.({ block: 'nearest' });
  if (narrow() || !fromList) $('#pf').scrollIntoView?.({ block: 'start' });
  if (!quiet) remember('#i=' + encodeURIComponent(k) + semSfx());
}
function renderProf() {
  const p = PROFS.get(PF); if (!p) return;

  const gOf = g => PF_HIDE.oth ? Object.fromEntries(Object.entries(g).filter(([k]) => KNOWN.has(k))) : g;
  const vis = p.offs.filter(o => !(PF_HIDE.co && o.ins.length > 1) && !(PF_HIDE.lab && /lab/i.test(o.type)) && !(PF_HIDE.m && o.minor));
  const pool = arr => { const g = {}; for (const o of arr) for (const [k, n] of Object.entries(gOf(o.g))) g[k] = (g[k] || 0) + n; return g; };
  const bar = g => { const b = gradeBar(g); return b.tot ? b.html : '<p class="none">No grades.</p>'; };
  const tot = g => Object.values(g).reduce((a, b) => a + b, 0);
  const groups = new Map(); for (const o of vis) (groups.get(o.code) || groups.set(o.code, []).get(o.code)).push(o);
  const all = pool(vis), oldest = p.offs.length ? p.offs[p.offs.length - 1] : null;
  const opt = (k, l) => `<label><input type="checkbox" data-pfh="${k}"${PF_HIDE[k] ? ' checked' : ''}> ${l}</label>`;
  $('#pf').innerHTML = ccLegIn(`<button class="back" data-back="#ilist">Back to instructors</button><div class="pfhead"><h2 class="pfn">${esc(p.name)}</h2><!--ccleg--></div><div class="pfnow"><span class="mut">Teaching in ${esc(semAY(D.current.year, D.current.sem))}:</span> ${p.cur.size ? [...p.cur].sort(byNum).map(k => ccBtn(k)).join(' ') : '<span class="mut">nothing</span>'}</div>
    ${p.other.size ? `<div class="pfnow"><span class="mut">Other offerings:</span> ${[...p.other.keys()].sort(byNum).map(k => ccBtn(k)).join(' ')}</div>` : ''}
    <div class="pfopt">Hide: ${opt('co', 'co-taught sections')}${opt('lab', 'labs')}${opt('m', 'minor (M) versions')}${opt('oth', 'other grades (AU, II, PP…)')}</div>
    ${p.offs.length ? '' : '<p class="none">No past grades found for this instructor.</p>'}<div class="pfc"><div class="pfch"><b>All courses pooled</b><span>${groups.size} course${groups.size === 1 ? '' : 's'} · ${vis.length} section${vis.length === 1 ? '' : 's'} · ${nStu(tot(all))}</span>${LEGEND}</div>${vis.length ? bar(all) : '<p class="none">No past grades shown.</p>'}</div>
    ${[...groups].map(([code, os]) => { const g = pool(os); return `<div class="pfc"><div class="pfch">${known(code) ? ccBtn(code) : `<span class="cc">${esc(code)}</span>`}<b class="pfn">${esc(os[0].cname)}</b><span class="pfsub mut">${esc(os[0].type)} · ${os.length} section${os.length === 1 ? '' : 's'} · ${nStu(tot(g))}</span></div>${bar(g)}
      ${os.map((o, i) => { const gg = gOf(o.g), co = o.ins.filter(n => norm(n) !== p.k); return `<div class="gs${i ? '' : ' first'}"><div class="meta"><b class="pfsem">${semAY(o.y, o.s)}</b><span class="chip">Slot ${esc(o.slot || '?')}</span>${o.div ? `<span class="chip" title="Division">Div ${esc(o.div)}</span>` : ''}<span class="pfsub mut">${nStu(tot(gg))}${co.length ? ` · co-taught with ${profLinks(co)}` : ''}</span></div>${bar(gg)}</div>`; }).join('')}</div>`; }).join('')}
    <p class="mut" style="font-size:12px">${D.pastCourses ? 'Covers every course with grades on ASC' : 'Covers past offerings of courses running this semester only (sync again for every course)'}${oldest ? `, back to ${semName(oldest.y, oldest.s)}` : ''}. Grades are per section, so a co-taught section counts in full for each of its instructors.</p>`);
}
$('#pf').addEventListener('change', e => { const k = e.target.dataset.pfh; if (k) { PF_HIDE[k] = e.target.checked; renderProf(); } });

// how old the data is, up front, so the student knows when to resync: amber after 3 days, red after 14
const ago = t => { const m = (Date.now() - t) / 6e4; return m < 2 ? 'just now' : m < 90 ? `${Math.round(m)} min ago` : m < 36 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
function showFresh() {
  if (!D) return;
  const t = new Date(D.syncedAt).getTime(), days = (Date.now() - t) / 864e5;
  $('#status').innerHTML = `<span class="fresh${days > 14 ? ' stale' : days > 3 ? ' old' : ''}" title="${esc(new Date(t).toLocaleString())}">Synced ${ago(t)}${SRC === 'shipped' ? ' (shared copy)' : ''} <button id="bResync">Resync</button></span>`;
  $('#semTxt').textContent = semAY(D.current.year, D.current.sem); $('#cntTxt').textContent = `${D.courses.length} courses`; $('#semBox').hidden = false;
}
setInterval(showFresh, 6e4);
$('#status').addEventListener('click', e => { if (e.target.id === 'bResync') $('#dSync').showModal(); });
// src: 'mine' for the student's own sync or import, 'shipped' for the copy published with the site (data.json)
let SRC = 'mine';
const semKey = (y, s) => `${y}-${s}`;
const baseOf = k => k.replace(/ \(M\)$/, '');
const statOf = k => RAW.courses[baseOf(k)] || {};
const byNum = (a, b) => a.localeCompare(b, undefined, { numeric: true });
// a version 1 file (this semester's courses, plus past grades) in the version 2 shape: one semester
function fromV1(d) {
  const k = semKey(d.current.year, d.current.sem), courses = {}, offers = { [k]: {} }, grades = {};
  for (const c of [...d.courses, ...(d.pastCourses || [])]) {
    const st = courses[baseOf(c.code)] ||= {};
    for (const f of ['name', 'type', 'dept', 'deptName', 'credits', 'ltp', 'half', 'desc', 'prereq']) if (c[f] != null && c[f] !== '' && (st[f] == null || st[f] === '' || !c.minor)) st[f] = c[f];
    if (c.sections) offers[k][c.code] = { cat: c.cat, restr: c.restr || [], sections: c.sections.map(({ times, ...x }) => ({ ...x, t: times || [] })) };
    if (c.history?.length) grades[c.code] = c.history;
  }
  return { version: 2, syncedAt: d.syncedAt, current: d.current, depts: d.depts, sems: [k], slotTimes: {}, courses, offers, grades, restrs: [], divDefs: [], ...(d.prereq && { prereq: d.prereq }) };
}
// the usual times of each slot in semester v: every slotTimes change up to v, in order
function slotDefaults(v) {
  const n = k => k.split('-').map(Number), [y, s] = n(v), out = {};
  for (const k of Object.keys(RAW.slotTimes || {}).sort((a, b) => n(a)[0] - n(b)[0] || n(a)[1] - n(b)[1])) { const [ky, ks] = n(k); if (ky < y || (ky === y && ks <= s)) Object.assign(out, RAW.slotTimes[k]); }
  return out;
}
// one course as the page draws it: its own (static) fields, plus semester v's offering o when it has one
function courseObj(k, o, def) {
  const st = statOf(k), m = / \(M\)$/.test(k);
  const c = { code: k, ...(m && { base: baseOf(k), minor: true }), dept: st.dept || '', deptName: st.deptName || '', name: st.name || '', type: st.type || '', credits: st.credits, ltp: st.ltp || '', half: !!st.half,
    desc: st.desc || '', textRef: st.textRef || '', updated: st.updated || '', prereq: st.prereq || '', history: RAW.grades[k] || [] };
  if (o) Object.assign(c, { cat: o.cat || '', restr: o.restr || RAW.restrs[o.r] || [], sections: o.sections.map(x => ({ div: x.div || '', slot: x.slot || '', ins: cleanIns(x.ins || []), venue: x.venue || '', times: x.t ?? def[x.slot] ?? [], limit: x.limit || '', half: x.half || '', ...((x.divDef || x.dd != null) && { divDef: x.divDef || RAW.divDefs[x.dd] }) })) });
  return c;
}
// semester v, built once per load
const VIEWS = new Map();
function view(v) {
  if (VIEWS.has(v)) return VIEWS.get(v);
  const off = RAW.offers[v] || {}, def = slotDefaults(v), by = {};
  const courses = Object.entries(off).map(([k, o]) => courseObj(k, o, def));
  for (const c of courses) { fixExtras(c); by[c.code] = c; }
  const [y, s] = v.split('-').map(Number);
  const out = { key: v, current: { year: y, sem: s }, syncedAt: RAW.syncedAt, depts: RAW.depts, courses, byCode: by, pastCourses: Object.keys(RAW.grades).filter(k => !off[k]).map(k => courseObj(k)) };
  VIEWS.set(v, out); return out;
}
// semesters each course ran in, newest first; course codes without spaces (as the prerequisite sheet writes them) -> code
let OFF = new Map(), KEYS = new Map(), MKEYS = new Map(), ALL = [];
const known = k => OFF.has(k) || !!RAW?.grades[k];
const inLatest = k => !!RAW?.offers[LATEST]?.[k];
// a course code as a link: in the accent colour when it runs in the latest semester, a quieter shade when it only ran in others
// the legend for course links: one sample of each kind of link the html has, none when it has no links.
// It shows the links themselves, so it reads as a key and not as checkboxes.
const ccLeg = h => {
  const now = /<button class="cc" /.test(h), past = /<button class="cc past"/.test(h);
  return now || past ? `<span class="legend ccl">${now ? `<span class="cc">${CCLEG_NOW}</span>` : ''}${past ? '<span class="cc past">Other semesters</span>' : ''}</span>` : '';
};
// html with its <!--ccleg--> marker replaced by the legend for its links
const ccLegIn = h => h.replace('<!--ccleg-->', ccLeg(h));
const ccBtn = (k, label = k) => `<button class="cc${inLatest(k) ? '' : ' past'}" data-open="${esc(k)}" title="${label !== k ? `${esc(k)}: ` : ''}${inLatest(k) ? `Running in ${esc(semAY(...LATEST.split('-')))}` : 'Ran in other semesters'}">${esc(label)}</button>`;
// a code the prerequisite sheet names when both it and its (M) version exist: a tap asks which to open
const ccPick = (k, m) => `<button class="cc${inLatest(k) || inLatest(m) ? '' : ' past'}" data-pick="${esc(k)}" data-m="${esc(m)}" title="${esc(k)} or ${esc(m)}" aria-haspopup="dialog">${esc(k)}</button>`;
// the mini popup beside it; a second tap on the same code, a tap elsewhere, Escape or scrolling closes it
let PICK_FOR = null;
function hidePick() { const p = $('#pick'); if (p) p.hidden = true; PICK_FOR = null; }
function showPick(b) {
  if (PICK_FOR === b) return hidePick();
  let p = $('#pick'); if (!p) { p = document.createElement('div'); p.id = 'pick'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Choose a course'); document.body.append(p); }
  p.innerHTML = `<span class="mut">Choose:</span> ${ccBtn(b.dataset.pick)} ${ccBtn(b.dataset.m)}`;
  p.hidden = false; PICK_FOR = b;
  const r = b.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
  let x = r.right + 6, y = r.top + r.height / 2 - h / 2;
  if (x + w > innerWidth - 8) x = r.left - 6 - w;
  if (x < 8) { x = Math.max(8, Math.min(r.left, innerWidth - 8 - w)); y = r.bottom + 6; }
  p.style.left = x + 'px'; p.style.top = Math.max(8, y) + 'px';
  p.querySelector('button')?.focus();
}
addEventListener('scroll', e => { if (!e.target.closest?.('#pick')) hidePick(); }, true);
addEventListener('resize', hidePick);
addEventListener('keydown', e => { if (e.key === 'Escape' && PICK_FOR) { const b = PICK_FOR; hidePick(); b.focus(); } });
let CCLEG_NOW = '';
function load(data, src = 'mine') {
  RAW = data.version >= 2 ? data : fromV1(data); SRC = src; VIEWS.clear();
  RAW.sems = (RAW.sems || Object.keys(RAW.offers)).filter(v => RAW.offers[v]).sort((a, b) => b.split('-')[0] - a.split('-')[0] || b.split('-')[1] - a.split('-')[1]);
  LATEST = semKey(RAW.current.year, RAW.current.sem); if (!RAW.offers[LATEST]) LATEST = RAW.sems[0];
  PRE = RAW.prereq ? { ...RAW.prereq, src: `ASC prerequisite page, synced ${new Date(RAW.prereq.fetchedAt).toLocaleDateString()}` } : PRE_BUILTIN;
  // syncs saved before names were cleaned may list one instructor twice, once as "- Name": clean them here
  for (const hs of Object.values(RAW.grades)) for (const h of hs) for (const x of h.sections || []) if (x.ins) x.ins = cleanIns(x.ins);
  // files synced before the sync preferred lecture rows may file a section's grades under its tutorial's slot (MA 412: X, not 11):
  // when that term's offering has a numbered slot for the same division, use it
  for (const [k, hs] of Object.entries(RAW.grades)) for (const h of hs) {
    const o = RAW.offers[semKey(h.y, h.s)]?.[k]; if (!o) continue;
    for (const x of h.sections) if (!/^\d+$/.test(x.slot || '')) {
      const m = o.sections.find(y => (y.div || '') === (x.div === 'M' ? 'M' : x.div || '') && /^\d+$/.test(y.slot || '')) || (o.sections.filter(y => /^\d+$/.test(y.slot || '')).length === 1 ? o.sections.find(y => /^\d+$/.test(y.slot || '')) : null);
      if (m) x.slot = m.slot;
    }
  }
  OFF = new Map(); KEYS = new Map();
  for (const v of RAW.sems) for (const k of Object.keys(RAW.offers[v])) (OFF.get(k) || OFF.set(k, []).get(k)).push(v);
  for (const k of [...OFF.keys(), ...Object.keys(RAW.grades)]) if (!/ \(M\)$/.test(k)) KEYS.set(codeKey(k), k);
  // the (M) versions, by their regular code without spaces: the prerequisite sheet names only the regular code
  MKEYS = new Map();
  for (const k of [...OFF.keys(), ...Object.keys(RAW.grades)]) if (/ \(M\)$/.test(k)) MKEYS.set(codeKey(baseOf(k)), k);
  // every course with data in any semester, for the search box: its newest term, the instructors then, and every instructor it has had
  ALL = [...new Set([...OFF.keys(), ...Object.keys(RAW.grades)])].map(k => {
    const st = statOf(k), vs = OFF.get(k) || [], hs = (RAW.grades[k] || []).slice().sort((a, b) => b.y - a.y || b.s - a.s);
    const insAt = v => (RAW.offers[v][k].sections || []).flatMap(x => x.ins || []);
    const last = vs[0] ? vs[0].split('-').map(Number) : hs[0] ? [hs[0].y, hs[0].s] : null;
    const now = cleanIns(vs[0] ? insAt(vs[0]) : (hs[0]?.sections || []).flatMap(x => x.ins || []));
    const ever = cleanIns([...vs.flatMap(insAt), ...hs.flatMap(h => (h.sections || []).flatMap(x => x.ins || []))]);
    return { code: k, name: st.name || '', dept: st.dept || '', type: st.type || '', credits: st.credits, last, ins: now, ever };
  });
  CCLEG_NOW = `Running in ${esc(semAY(...LATEST.split('-')))}`;
  LB = view(LATEST).byCode;
  // plans saved before this may hold a course in its tutorial's slot (or in X for XE/XA/XB): move it to its main slot
  let moved = false;
  for (const w of WL) {
    const c = LB[w.code]; if (!c || slotsOf(c).includes(w.slot)) continue;
    const ex = c.sections.find(s => s.extra && (s.slot === w.slot || (w.slot === 'X' && EXTRA.has(s.slot)))); if (!ex) continue;
    w.slot = c.sections.find(s => !s.extra && (s.div || '') === (ex.div || ''))?.slot || slotsOf(c)[0]; moved = true;
  }
  if (moved) saveWL();
  $('#semSel').innerHTML = RAW.sems.map(v => `<option value="${v}">${esc(semAY(...v.split('-')))}</option>`).join('');
  $('#semSel').disabled = RAW.sems.length < 2;
  PF = null; $('#pf').innerHTML = '<div class="empty">Pick an instructor to see their past grading.</div>';
  VIEW_KEY = ''; setView(LATEST);
  go(location.hash); window.history.replaceState({ n: navPos }, '');
}
// show semester v everywhere but the timetable: course list and filters, the open course, instructors
function setView(v) {
  if (v === VIEW_KEY || !RAW.offers[v]) return;
  VIEW_KEY = v; D = view(v); byCode = D.byCode;
  if (sel && !byCode[sel]) { sel = null; $('#chead').innerHTML = '<div class="blk empty">Pick a course.</div>'; $('#detail').innerHTML = ''; }
  $('#semSel').value = v;
  showFresh();
  // a reload keeps the filters the student had chosen, where the new data still has them
  const opt = (el, vals, first) => { const was = el.value; el.innerHTML = `<option value="">${first}</option>` + vals.map(v => `<option value="${esc(v[0])}">${esc(v[1])}</option>`).join(''); if (vals.some(v => v[0] === was)) el.value = was; };
  opt($('#fDept'), [...new Map(D.depts.map(d => [d.prefix.split(',')[0], d.name])).entries()].map(([p, n]) => [p, `${p} · ${n}`]), 'All departments');
  const sl = [...new Set(D.courses.flatMap(c => [...slotsOf(c), ...extrasOf(c)]))].sort((a, b) => (isNaN(a) - isNaN(b)) || (+a - +b) || a.localeCompare(b));
  const was = slotSel();
  $('#fSlot').innerHTML = sl.map(s => `<label><input type="checkbox" value="${esc(s)}"${was.includes(s) ? ' checked' : ''}>${esc(s)}</label>`).join(''); slotSum();
  opt($('#fType'), [...new Set(D.courses.map(c => c.type))].filter(Boolean).sort().map(t => [t, t]), 'All types');
  opt($('#fCat'), [...new Set(D.courses.map(c => c.cat))].filter(Boolean).sort().map(t => [t, t.replace(/\.$/, '')]), 'All categories');
  const di = $('#iDept').value; $('#iDept').innerHTML = $('#fDept').innerHTML; $('#iDept').value = di;
  buildProfs(); renderList(); renderProfs(); renderPlan(); if (sel) renderDetail();
  if (PF) PROFS.has(PF) ? renderProf() : (PF = null, $('#pf').innerHTML = '<div class="empty">Pick an instructor to see their past grading.</div>');
}
// the history entry for a course: its code, and the semester when it isn't the latest
const semSfx = () => VIEW_KEY !== LATEST ? `&s=${VIEW_KEY}` : '';
const hashFor = k => `#c=${encodeURIComponent(k)}${semSfx()}`;

// ---- course list ----
// the slot filter picks any number of slots; a course shows if it meets in any of them
const slotSel = () => [...document.querySelectorAll('#fSlot input:checked')].map(i => i.value);
function slotSum() {
  const s = slotSel();
  $('#fSlotS').textContent = !s.length ? 'All slots' : s.length > 4 ? `${s.length} slots` : `Slot${s.length > 1 ? 's' : ''} ${s.join(', ')}`;
  $('#fSlotW').classList.toggle('on', s.length > 0);
}
function setSlots(vals) { document.querySelectorAll('#fSlot input').forEach(i => { i.checked = vals.includes(i.value); }); slotSum(); }
// courses matching the search box and filters, sorted by code
const qHit = (q, code, name, ins) => !q || code.toLowerCase().replace(/\s+/g, '').includes(q.replace(/\s+/g, '')) || name.toLowerCase().includes(q) || ins.some(i => i.toLowerCase().includes(q));
const byCodeNum = (a, b) => a.code.localeCompare(b.code, undefined, { numeric: true });
function shown() {
  const q = $('#q').value.trim().toLowerCase();
  const fd = $('#fDept').value, fs = slotSel(), ft = $('#fType').value, fc = $('#fCat').value;
  return D.courses.filter(c => (!fd || c.dept === fd) && (!fs.length || [...slotsOf(c), ...extrasOf(c)].some(x => fs.includes(x))) && (!ft || c.type === ft) && (!fc || c.cat === fc) &&
    qHit(q, c.code, c.name, insOf(c))).sort(byCodeNum);
}
// with a search, the courses that match it from every other semester (department and type filters still apply; slot and category belong to a semester)
function others() {
  const q = $('#q').value.trim().toLowerCase(); if (!q) return [];
  const fd = $('#fDept').value, ft = $('#fType').value, off = RAW.offers[VIEW_KEY] || {};
  return ALL.filter(c => !off[c.code] && (!fd || c.dept === fd) && (!ft || c.type === ft) && qHit(q, c.code, c.name, c.ever)).sort(byCodeNum);
}
const OTH_MAX = 300;
// short label for the course list's Category column: Advanced, STEM or HASMED
const catShort = t => /hasmed/i.test(t) ? 'HASMED' : /stem/i.test(t) ? 'STEM' : /advanced/i.test(t) ? 'Advanced' : (t || '–').replace(/\.$/, '');
function renderList() {
  if (!D) return;
  const rows = shown(), more = others();
  $('#cnt').textContent = `${rows.length} course${rows.length === 1 ? '' : 's'}${more.length ? ` + ${more.length} elsewhere` : ''}`;
  // other semesters' hits open in the course popup, which lists the semesters each ran in
  const oth = !more.length ? '' : `<div class="osep">Not in ${esc(semAY(...VIEW_KEY.split('-')))}</div>` + more.slice(0, OTH_MAX).map(c => `<div class="row oth" data-open="${esc(c.code)}" tabindex="0">
    <span><b>${esc(c.code)}</b></span>
    <span><span class="nm">${esc(c.name)}</span><span class="ins">${c.ins.length ? profLinks(c.ins) : '–'}</span></span>
    <span title="${c.last ? `Last ran ${esc(semAY(...c.last))}` : ''}">${c.last ? esc(semName(...c.last)) : '–'}</span><span>${c.credits ?? '–'}</span><span></span></div>`).join('')
    + (more.length > OTH_MAX ? `<div class="empty">${more.length - OTH_MAX} more. Narrow the search to see them.</div>` : '');
  const inWL = new Set(VIEW_KEY === LATEST ? WL.map(w => w.code) : []);
  const head = '<div class="rhead"><span>Code</span><span>Course · Instructor</span><span>Category</span><span>Credits</span><span>Slot</span></div>';
  $('#list').innerHTML = head + (rows.length ? rows.map(c => `<div class="row${c.code === sel ? ' on' : ''}${isBl(c.code) ? ' bl' : ''}" data-c="${esc(c.code)}" tabindex="0">
    <span><b>${esc(c.code)}</b>${inWL.has(c.code) ? '<br><span class="chip in">in plan</span>' : ''}</span>
    <span><span class="nm">${esc(c.name)}</span><span class="ins">${insOf(c).length ? profLinks(insOf(c)) : '–'}</span></span>
    <span title="${esc(c.cat || '')}">${esc(catShort(c.cat))}</span><span>${c.credits ?? '–'}</span>
    <span class="sl">${slotsOf(c).map(s => `<span class="chip">${esc(s)}</span>`).join('')}${extrasOf(c).map(s => `<span class="chip ex" title="Also meets: ${esc(extraTimes(c).join(', '))}">+${esc(s)}</span>`).join('')}</span></div>`).join('') : more.length ? '' : '<div class="empty">No courses match.</div>') + oth;
}

// ---- grading bars ----
// grades ASC reports: AA AP AB BB BC CC CD DD FF FR, plus AU (audit) and II (incomplete), which go in Other
// p is the bucket in grade points (AA 10, AB 9, …), shown instead of the letters in colour-blind mode
const BUCKETS = [
  { k: 'top', l: 'AA/AP', p: '10', c: 'var(--b1)', g: ['AA', 'AP'] },
  { k: 'ab', l: 'AB', p: '9', c: 'var(--b2)', g: ['AB'] },
  { k: 'bb', l: 'BB', p: '8', c: 'var(--b3)', g: ['BB'] },
  { k: 'bc', l: 'BC', p: '7', c: 'var(--b4)', g: ['BC'] },
  { k: 'low', l: 'Below', p: '<7', c: 'var(--b5)', g: ['CC', 'CD', 'DD', 'FF', 'FR', 'XX', 'DX'] },
];
const KNOWN = new Set(BUCKETS.flatMap(b => b.g));
const parts = g => {
  const other = Object.entries(g).filter(([k]) => !KNOWN.has(k));
  return [...BUCKETS.map(b => ({ ...b, n: b.g.reduce((a, x) => a + (g[x] || 0), 0) })),
    { k: 'oth', l: `Other${other.length ? ` (${other.map(o => o[0]).join(', ')})` : ''}`, p: 'Other', c: 'var(--b0)', n: other.reduce((a, o) => a + o[1], 0) }];
};
function gradeBar(g) {
  const tot = Object.values(g).reduce((a, b) => a + b, 0);
  const ps = parts(g);
  // the label starts as "14 (12%)"; fitBar() drops it to "14", then to nothing, until it fits. In colour-blind mode it is the
  // grade points, "10", and the counts are in the line under the bar
  const seg = p => {
    const pc = p.n / tot * 100;
    return `<span class="k-${p.k}${p.k === 'low' ? ' r' : ''}" style="width:${pc}%;background:${p.c}" title="${esc(p.l)}: ${p.n} (${pc.toFixed(1)}%)" data-pc="${Math.round(pc)}" data-n="${p.n}" data-p="${esc(p.p)}"><i>${p.n} <span class="pc">(${Math.round(pc)}%)</span></i></span>`;
  };
  const num = p => `<span><b>${esc(p.p)}</b>: ${p.n} <span class="mut">(${Math.round(p.n / tot * 100)}%)</span></span>`;
  const has = ps.filter(p => p.n);
  return { tot, html: `<div class="gbar">${has.map(seg).join('')}</div><div class="gnum">${has.map(num).join('')}</div>${gradeTable(g, tot)}` };
}
// fit each grade bar segment's label: the fullest of "14 (12%)", "14" and nothing whose side margins are
// at least the top and bottom margin. Bars are fitted whenever they get or change size: when drawn, when a fold
// or tab with them opens, when the window resizes.
const cbOn = () => 'cb' in document.documentElement.dataset;
function fitBar(bar) {
  for (const s of bar.children) {
    const t = s.firstElementChild, W = s.clientWidth; if (!t || !W) continue;
    t.textContent = '';
    for (const f of cbOn() ? [esc(s.dataset.p)] : [`${s.dataset.n} <span class="pc">(${s.dataset.pc}%)</span>`, s.dataset.n]) {
      t.innerHTML = f; const r = t.getBoundingClientRect();
      if (r.width + (s.clientHeight - r.height) <= W + 0.5) break;
      t.textContent = '';
    }
  }
}
const barRO = window.ResizeObserver ? new ResizeObserver(es => es.forEach(e => fitBar(e.target))) : null;
if (barRO) new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) (n.matches('.gbar') ? [n] : n.querySelectorAll('.gbar')).forEach(b => barRO.observe(b)); })
  .observe(document.body, { childList: true, subtree: true });
// under every grade bar: a fold with the count of each grade letter, in ASC's order, then any other letters
const GORDER = ['AA', 'AP', 'AB', 'BB', 'BC', 'CC', 'CD', 'DD', 'FR', 'FF'];
const POINTS = { AA: 10, AP: 10, AB: 9, BB: 8, BC: 7, CC: 6, CD: 5, DD: 4, FR: 0, FF: 0 };
function gradeTable(g, tot) {
  const ks = [...GORDER.filter(k => k in g), ...Object.keys(g).filter(k => !GORDER.includes(k)).sort()];
  if (!ks.length) return '';
  const col = k => (BUCKETS.find(b => b.g.includes(k)) || { c: 'var(--b0)' }).c;
  return `<details class="gd"><summary>Show details</summary><div class="scroll"><table>
    <tr><th>Grade</th>${ks.map(k => `<th><i style="background:${col(k)}"></i>${esc(k)}</th>`).join('')}<th>Total</th></tr>
    <tr class="gpr"><td class="mut">Points</td>${ks.map(k => `<td>${POINTS[k] ?? '–'}</td>`).join('')}<td></td></tr>
    <tr><td class="mut">Count</td>${ks.map(k => `<td>${g[k]}</td>`).join('')}<td><b>${tot}</b></td></tr>
    <tr><td class="mut">Share</td>${ks.map(k => `<td>${tot ? (g[k] / tot * 100).toFixed(1) : 0}%</td>`).join('')}<td>100%</td></tr></table></div></details>`;
}
const offerings = c => (c.history || []).map(h => ({ ...h, sections: h.sections.filter(s => Object.keys(s.g).length) })).filter(h => h.sections.length);
const sameProf = (c, s) => { const now = new Set(insOf(c).map(norm)); return s.ins.some(i => now.has(norm(i))); };
const LEGEND = `<span class="legend">${[...BUCKETS, { l: 'Other', p: 'Other', c: 'var(--b0)' }].map(b => `<span><i style="background:${b.c}"></i><span class="gl">${b.l}</span><span class="gp">${esc(b.p)}</span></span>`).join('')}</span>`;
// ---- M versions ----
// "CODE (M)" is ASC's minor version of CODE. They stay separate; a student can combine their past grades
// when every M section runs in the same slot with the same profs as a regular section.
const twin = c => byCode[c.minor ? c.base : c.code + ' (M)'];
const sameSec = (a, b) => a.slot === b.slot && a.ins.length > 0 && a.ins.map(norm).sort().join() === b.ins.map(norm).sort().join();
const pair = c => c.minor ? [twin(c), c] : [c, twin(c)];   // [regular, M]
const canCombine = c => { const [r, m] = pair(c); return !!(r?.sections && m?.sections) && m.sections.every(x => r.sections.some(y => sameSec(x, y))); };
const COMB = new Set();   // regular codes whose grades are shown combined
const isComb = c => COMB.has(pair(c)[0]?.code) && canCombine(c);
// regular offerings, with each M section added into the regular section of the same term, slot and prof
function combined(c) {
  const [r, m] = pair(c), terms = new Map();
  for (const h of offerings(r)) terms.set(h.y + '-' + h.s, { ...h, sections: h.sections.map(x => ({ ...x, g: { ...x.g } })) });
  for (const h of offerings(m)) {
    const t = terms.get(h.y + '-' + h.s) || terms.set(h.y + '-' + h.s, { y: h.y, s: h.s, sections: [] }).get(h.y + '-' + h.s);
    for (const x of h.sections) {
      const y = t.sections.find(y => !y.plusM && sameSec(x, y));
      if (!y) { t.sections.push(x); continue; }
      for (const [g, n] of Object.entries(x.g)) y.g[g] = (y.g[g] || 0) + n;
      y.div = (y.div ? y.div + ' ' : '') + '+ M'; y.plusM = true;
    }
  }
  return [...terms.values()].sort((a, b) => b.y - a.y || b.s - a.s);
}
const pastOf = c => isComb(c) ? combined(c) : offerings(c);
// the last 2 offerings, then the rest folded under "Older"
function history(c) {
  const offs = pastOf(c);
  if (!offs.length) return '<p class="none">No past grades on ASC.</p>';
  const one = h => h.sections.map(s => {
    const b = gradeBar(s.g);
    const prof = !s.ins.length ? '<span class="mut">prof unknown</span>' : !c.sections ? profLinks(s.ins) : sameProf(c, s) ? `<b>${profLinks(s.ins)}</b>` : `${profLinks(s.ins)} <span class="mut">(different prof)</span>`;
    // a combined section's div ends in "+ M": its own division, if any, then a tag for the minor (M) students pooled in
    const dv = (s.div || '').replace(/\s*\+ M$/, '');
    return `<div class="gs"><div class="meta"><b class="pfsem">${semAY(h.y, h.s)}</b><span class="chip">Slot ${esc(s.slot || '?')}</span>${dv ? `<span class="chip" title="Division">Div ${esc(dv)}</span>` : ''}${s.plusM ? '<span class="chip" title="Minor (M) students combined in">+ M</span>' : ''}`
      + `<span class="pfsub"><span class="mut">${nStu(b.tot)}</span> · ${prof}</span></div>${b.html}</div>`;
  }).join('');
  const old = offs.slice(2);
  return offs.slice(0, 2).map(one).join('') + (old.length ? `<details class="older"><summary>Older (${old.length})</summary>${old.map(one).join('')}</details>` : '');
}

// ---- prerequisites ----
const progsOf = r => r.p || PRE.progs.map((_, i) => i).filter(i => !r.px.includes(i));
const applies = r => !MY.size || progsOf(r).some(i => MY.has(catOf(PRE.progs[i])));
const codeKey = s => s.toUpperCase().replace(/\s+/g, '');
// course expression: codes become links for every course with data in any semester, coloured by whether it runs in the latest
const exprHtml = x => `<span class="expr">${x.split(' ').map(t => {
  if (/^(AND|OR|\(|\))$/.test(t)) return `<span class="op">${t === 'AND' ? 'and' : t === 'OR' ? 'or' : t}</span>`;
  const k = KEYS.get(t), m = MKEYS.get(t);
  return k && m ? ccPick(k, m) : k || m ? ccBtn(k || m, k || t.replace(/^([A-Z]+)(\d{3,4})$/, '$1 $2')) : `<span class="cc">${esc(t.replace(/^([A-Z]+)(\d{3,4})$/, '$1 $2'))}</span>`;
}).join(' ')}</span>`;
// programmes behind a fold, greyed: "All except …" when the set covers more than half
const progFold = set => {
  const all = PRE.progs.map((_, i) => i), name = i => MY.has(catOf(PRE.progs[i])) ? `<mark>${esc(PRE.progs[i])}</mark>` : esc(PRE.progs[i]);
  const out = all.filter(i => !set.has(i));
  const txt = set.size > all.length / 2 ? (out.length ? `All except ${out.map(name).join(', ')}` : 'All programmes') : [...set].sort((a, b) => a - b).map(name).join(', ');
  return `<details class="progs"><summary>Programmes (${set.size})</summary>${txt}</details>`;
};
const CONS = [['Required', 'Required', 'req'], ['Not Required', 'Not required', 'no'], ['Conditional', 'Conditional', 'cond']];
// one card per rule in the sheet. Rules for programmes the student didn't tick are left out, or shown faded on request.
function prereqs(c) {
  const rules = PRE.rules[codeKey(c.minor ? c.base : c.code)] || [];
  const asc = c.prereq ? `<p>${esc(c.prereq)}</p>` : '';
  const n = (k, w) => `${k} ${w}${k === 1 ? 'y' : 'ies'}`;
  if (!rules.length) return asc + `<p class="cnts mut">${n(0, 'entr')} found.</p><p class="mut">Not in the prerequisite sheet.</p>`;
  const mine = rules.filter(applies), hid = rules.length - mine.length;
  const order = r => (r.t === 'e') * 10 + CONS.findIndex(x => x[0] === r.c);
  const use = (PRE_ALL ? rules : mine).slice().sort((a, b) => order(a) - order(b));
  const one = r => {
    const cs = CONS.find(x => x[0] === r.c) || [r.c, r.c, ''];
    return `<div class="pcard${applies(r) ? '' : ' bl'}">
      <div class="ph">${r.t === 'e' ? 'Equivalent courses' : 'Prerequisites'}</div>
      <div class="pcourses">${r.x ? exprHtml(r.x) : '<span class="nolist">No courses listed.</span>'}</div>
      <div class="prow"><span class="k">Consent</span><span class="cl ${cs[2]}">${esc(cs[1])}</span></div>
      <div class="prow"><span class="k">Department</span><div><span class="chip">${esc(r.d)}</span></div></div>
      <div class="prow"><span class="k">Programmes</span><div>${progFold(new Set(progsOf(r)))}</div></div></div>`;
  };
  return asc + `<div class="cntrow"><p class="cnts mut">${n(rules.length, 'entr')} found. ${n(use.length, 'entr')} listed.</p><!--ccleg--></div>` + (use.length ? use.map(one).join('') : '<p class="mut">No rule for your programme.</p>') +
    (hid ? `<p class="mut" style="font-size:13px">${hid} rule${hid === 1 ? '' : 's'} for other programmes ${PRE_ALL ? 'shown faded' : 'hidden'}. <button class="lnk" id="bPreAll">${PRE_ALL ? 'Hide' : 'Show'}</button></p>` : '');
}

// division definitions: ASC repeats the course's whole table in every section, so rows are pooled and shown once
function divDefs(c) {
  const seen = new Set(), rows = [];
  for (const s of c.sections) for (const r of s.divDef?.rows || []) { const k = JSON.stringify(r); if (!seen.has(k)) { seen.add(k); rows.push(r); } }
  if (!rows.length) return '<p class="none">No division definition on ASC.</p>';
  const w = Math.max(...rows.map(r => r.length));
  return `<div class="scroll"><table class="dd">${rows.map(r => `<tr>${r.map((x, i) => `<td${i === r.length - 1 && r.length < w ? ` colspan="${w - r.length + 1}"` : ''}>${esc(x).replace(/,(?=\S)/g, ', ')}</td>`).join('')}</tr>`).join('')}</table></div>`;
}

// ---- course detail ----
function renderDetail() {
  const c = byCode[sel]; if (!c) return;
  const pre = prereqs(c);
  const sl = slotsOf(c), inWL = WL.find(w => w.code === c.code);
  const restr = (c.restr || []).map(r => `<tr><td>${esc(r.batch)}</td><td>${esc(r.dept)}</td><td>${esc(r.program)}</td><td>${esc(r.allowed)}</td></tr>`).join('');
  const blk = (title, body, full, cls = '') => `<section class="blk${full ? ' full' : ''} ${cls}"><h3>${title}</h3>${body}</section>`;
  // "See past offerings": the course popup, for a course that ran in another semester or has past grades
  const past = (OFF.get(c.code) || []).some(v => v !== VIEW_KEY) || c.history.length > 0;
  $('#chead').innerHTML = `<section class="blk">${past ? `<button class="pastb" data-pop="${esc(c.code)}">See past offerings</button>` : ''}<button class="back" data-back="#list">Back to courses</button><div class="mut">${esc(c.dept)} · ${esc(c.deptName)}</div>
  <h2${isBl(c.code) ? ' class="bl"' : ''}>${esc(c.code)}</h2>${isBl(c.code) ? '<span class="chip blk">Blacklisted</span>' : ''}<div style="font-size:16px">${esc(c.name)}</div>
  <div class="kv">
    <div><small>Credits</small>${esc(c.credits ?? '–')}</div><div><small>${ltpLabel(c)}</small>${esc(c.ltp || '–')}</div>
    <div><small>Type</small>${esc(c.type || '–')}</div><div><small>Slot</small>${esc(sl.join(', '))}${extrasOf(c).length ? ` <span class="mut">+ ${esc(extraTimes(c).join(', '))}</span>` : ''}</div><div><small>Runs</small>${halfOf(c) ? HALF[halfOf(c)] : 'Full sem'}</div>
    <div class="w"><small>Category</small>${esc(c.cat || '–')}</div><div class="w"><small>Instructor</small>${insOf(c).length ? profLinks(insOf(c)) : '–'}</div>
  </div>
  <div class="hfoot"><div class="add">${VIEW_KEY !== LATEST ? (LB[c.code] ? `<button data-open="${esc(c.code)}" data-sem="${LATEST}">Open in ${esc(semAY(...LATEST.split('-')))}</button>` : `<span class="mut">Not running in ${esc(semAY(...LATEST.split('-')))}</span>`) :
    inWL ? `<span class="chip in">In plan, slot ${esc(inWL.slot)}</span><button data-rm="${esc(c.code)}">Remove</button>` :
    `${sl.length > 1 ? `<select id="addSlot" aria-label="Slot to add in">${sl.map(s => `<option>${esc(s)}</option>`).join('')}</select>` : ''}<button class="pri" id="bAdd">Add to timetable</button>`}</div></div></section>
  ${blk(`${VIEW_KEY === LATEST ? 'Past grading' : 'Grading'} ${pastOf(c).length ? LEGEND : ''}${twin(c) ? `<label class="comb"><input type="checkbox" id="cbComb"${isComb(c) ? ' checked' : ''}${canCombine(c) ? '' : ' disabled'}> Combine with ${esc(twin(c).code)}${canCombine(c) ? '' : ' (slot or prof differs)'}</label>` : ''}`, history(c), false, 'short')}`;
  $('#detail').innerHTML = `
  ${blk('Sections', `<div class="scroll"><table><tr><th>Div</th><th>Slot</th><th>Half</th><th>Instructor</th><th>Timings</th><th>Venue</th><th>Limit</th></tr>
  ${c.sections.map(s => `<tr><td>${esc(s.div || '–')}</td><td>${esc(s.slot || '–')}</td><td>${s.half ? HALF[s.half] : 'Full'}</td><td>${profLinks(s.ins)}</td><td>${s.times.map(esc).join('<br>')}</td><td>${esc(s.venue)}</td><td>${esc(s.limit)}</td></tr>`).join('')}</table></div>`)}
  ${blk(`Fetched from Prerequisites <span class="legend">${esc(PRE.src)}</span>`, ccLegIn(pre), false, 'short')}
  ${blk('Who can register', restr ? `<div class="scroll"><table><tr><th>Batch</th><th>Dept</th><th>Program</th><th>Rule</th></tr>${restr}</table></div>` : '<p class="none">No registration restrictions on ASC.</p>')}
  ${blk('Division definition', divDefs(c))}
  ${blk('Text references', textRefs(c), true)}
  ${blk('Description', c.desc ? `<p>${esc(c.desc)}</p>` : '<p class="none">No description on ASC.</p>', true)}
  ${c.updated ? `<div class="updrow">${updLine(c)}</div>` : ''}`;
}
// a version 1 file stored L-T-P; course pages synced since give L-T-P-S (self study)
const ltpLabel = c => (c.ltp || '').split('-').length === 4 ? 'L-T-P-S' : 'L-T-P';
// ASC gives a timestamp such as "2015-07-07 17:57:12.572149": shown as a date, "7 Jul 2015"
const updDate = u => /^\d{4}-\d\d-\d\d/.test(u) ? new Date(u.slice(0, 10) + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : u;
const updLine = c => c.updated ? `<span class="upd" title="${esc(c.updated)}">Last updated ${esc(updDate(c.updated))}</span>` : '';
const textRefs = c => c.textRef ? `<p class="tref">${esc(c.textRef)}</p>` : '<p class="none">No text references on ASC.</p>';

// ---- course popup ----
// a course that isn't offered in the semester being viewed opens here (and any course, from its header's "See past offerings"): what belongs to the course itself, its grades,
// and the semesters it ran in. Picking a semester closes the popup and opens the course there (a history step, so back returns);
// the cross only closes it.
function openPop(k) {
  if (!known(k)) return;
  const c = courseObj(k), offs = OFF.get(k) || [];
  $('#popBody').innerHTML = `<div class="mut">${esc(c.dept)}${c.deptName ? ` · ${esc(c.deptName)}` : ''}</div><h2>${esc(k)}</h2><div style="font-size:16px">${esc(c.name)}</div>
    <div class="kv"><div><small>Credits</small>${esc(c.credits ?? '–')}</div><div><small>${ltpLabel(c)}</small>${esc(c.ltp || '–')}</div><div><small>Type</small>${esc(c.type || '–')}</div><div><small>Runs</small>${c.half ? 'Half sem' : 'Full sem'}</div></div>
    <div class="popoff"><span class="mut">Offerings:</span> ${offs.length ? offs.map(v => `<button class="cc${v === LATEST ? '' : ' past'}" data-open="${esc(k)}" data-sem="${v}">${esc(semAY(...v.split('-')))}</button>`).join(' ') : '<span class="mut">none synced. This file has only this semester\'s courses; sync again for past semesters.</span>'}</div>
    <section class="blk"><h3>${inLatest(k) ? 'Past grading' : 'Grading'} ${offerings(c).length ? LEGEND : ''}</h3>${history(c)}</section>
    <section class="blk"><h3>Text references</h3>${textRefs(c)}</section>
    <section class="blk"><h3>Description</h3>${c.desc ? `<p>${esc(c.desc)}</p>` : '<p class="none">No description on ASC.</p>'}</section>
    ${updLine(c) ? `<div class="popupd">${updLine(c)}</div>` : ''}`;
  const d = $('#dPop'); if (!d.open) d.showModal(); $('#popBody').scrollTop = 0;
}
$('#bPopX').onclick = () => $('#dPop').close();
$('#dPop').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });

// ---- timetable wishlist ----
function addWL(code, slot) {
  if (WL.some(w => w.code === code)) return;
  const c = LB[code];
  WL.push({ code, slot: slot || slotsOf(c)[0], locked: false, name: c?.name || '', credits: c?.credits || 0, half: c ? halfOf(c) : '' });
  saveWL(); renderPlan(); renderList(); renderDetail();
}
// clashes: two cards clash when their halves overlap and they share a slot, or their class times meet on the same day
// slot overlap graph: each slot's usual class times (those listed by at least half its sections), and an edge
// between two slots whose usual times meet. Courses clash only in the same slot or across an edge.
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const hm = (h, m, ap) => { h = +h; const p = /p/i.test(ap || ''); return (!ap ? (h < 8 ? h + 12 : h) : h === 12 ? (p ? 12 : 0) : p ? h + 12 : h) * 60 + +m; };   // no AM/PM: 1:00-7:59 means PM
// one time string -> [{d, a, b}]. ASC writes "Mon-L1-14:00:00-16:55:00-Class Room : LH 301"; each range applies to the days named since the last one
const parseT = t => {
  const out = []; let days = [], last = -1;
  for (const m of t.matchAll(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b|(\d{1,2})[:.](\d{2})(?::\d{2})?\s*([ap]\.?m\.?)?\s*(?:-|–|to)\s*(\d{1,2})[:.](\d{2})(?::\d{2})?\s*([ap]\.?m\.?)?/gi)) {
    if (m[1]) { days.push(last = DAYS.indexOf(m[1].slice(0, 3).toLowerCase())); continue; }
    const sap = m[4] || (!m[7] ? '' : /p/i.test(m[7]) && (+m[2] === 12 || (+m[5] !== 12 && +m[2] <= +m[5])) ? 'pm' : 'am');   // "11:30 - 12:25 PM", "2:00 - 5:00 PM"
    const a = hm(m[2], m[3], sap), b = hm(m[5], m[6], m[7] || m[4]);
    for (const d of days.length ? days : last >= 0 ? [last] : []) out.push({ d, a, b });
    days = [];
  }
  return out;
};
const fmt = (d, x) => `${DAYS[d][0].toUpperCase()}${DAYS[d].slice(1)} ${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
// ASC tags each class time with its block: "Mon-1A-09:30:00-10:25:00", "Wed-X2-…", "Mon-XE-…" (a tutorial), "Tue-L2-…".
// A block's slot: 8A -> 8, X2 -> X, L2 -> L2, XE -> XE.
const tagOf = t => t.match(/^\s*[a-z]+-([0-9A-Z]+)-/i)?.[1] || '';
const slotOfTag = tag => tag.replace(/^(\d+)[A-Z]$/, '$1').replace(/^X\d$/, 'X');
// a planned course's class times: every time listed for its sections in the slot it was planned in, lectures and tutorials alike
// the planned slot's own sections, plus the extra parts (tutorial, lab) of the same divisions
const blocksOf = w => {
  const ss = LB[w.code]?.sections || [], divs = new Set(ss.filter(s => s.slot === w.slot && !s.extra).map(s => s.div || ''));
  return ss.filter(s => s.extra ? divs.has(s.div || '') : s.slot === w.slot)
    .flatMap(s => s.times.flatMap(t => parseT(t).map(iv => ({ ...iv, tag: tagOf(t) }))));
};
// two courses clash when they share a slot, a tagged block, or class times on the same day (a lab and the slots inside its hours)
const clashAt = (a, b) => {
  if (!overlap(a, b)) return null;
  if (a.slot === b.slot) return 'same slot';
  for (const x of blocksOf(a)) for (const y of blocksOf(b))
    if ((x.tag && x.tag === y.tag) || (x.d === y.d && x.a < y.b && y.a < x.b)) return fmt(x.d, Math.max(x.a, y.a));
  return null;
};
// blocks outside the course's own slot, such as a tutorial in XE
const extraOf = w => [...new Map(blocksOf(w).filter(x => x.tag && slotOfTag(x.tag) !== w.slot).map(x => [x.tag, `${x.tag} ${fmt(x.d, x.a)}`])).values()];
function renderPlan() {
  $('#wlN').textContent = WL.length ? `(${WL.length})` : '';
  const used = new Set(WL.map(w => w.slot));
  const extra = [...used].filter(s => !PLACED.includes(s)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  // top picks: per slot, the first card, plus a card from the other half if the first is half-sem
  const picked = new Set();
  for (const slot of new Set(WL.map(w => w.slot))) { const p = []; for (const w of colOf(slot)) if (p.every(x => !overlap(x, w))) p.push(w); p.forEach(w => picked.add(w)); }
  // for each card, the cards it clashes with; a clash is a problem when both are top picks, or a locked course is pushed out of the picks
  const hits = new Map(WL.map(w => [w, WL.filter(x => x !== w).map(x => ({ x, at: clashAt(w, x) })).filter(h => h.at)]));
  const bad = w => !isBl(w.code) && ((w.locked && !picked.has(w)) || (picked.has(w) && hits.get(w).some(h => picked.has(h.x) && !isBl(h.x.code))));
  const nBad = WL.filter(bad).length;
  const top = [...picked].reduce((a, w) => a + cr(w), 0);
  const line = w => {
    const h = hits.get(w); if (!h.length) return '';
    return `<div class="cx">${picked.has(w) ? '' : '<b>Backup</b> · '}Clashes with ${h.map(z => esc(z.x.code) + (z.at === 'same slot' ? '' : ` (${esc(z.at)})`)).join(', ')}</div>`;
  };
  const card = slot => {
    const items = colOf(slot), sum = items.reduce((a, w) => a + cr(w), 0);
    return `<div class="col" data-slot="${esc(slot)}"><h4><span>Slot ${esc(slot)}</span><span class="mut">${items.length ? `${sum} cr` : ''}</span></h4>${WHEN[slot] ? `<div class="when">${WHEN[slot]}</div>` : ''}
      ${items.some(w => w.locked && hits.get(w).some(h => h.x.slot === slot)) ? '<div class="alert">Clashes with a locked course</div>' : ''}
      ${items.map(w => `<div class="wc${w.locked ? ' lk' : ''}${isBl(w.code) ? ' bl' : ''}${picked.has(w) ? '' : ' bk'}${bad(w) ? ' bad' : ''}" draggable="${!w.locked}" data-c="${esc(w.code)}" data-x="${esc(hits.get(w).map(h => h.x.code).join('|'))}"><b>${esc(w.code)}</b> <span class="mut">${cr(w)} cr</span> ${halfChip(halfW(w))}<div>${esc(LB[w.code]?.name || w.name)}</div>${extraOf(w).length ? `<div class="cx">Also meets: ${esc(extraOf(w).join(', '))}</div>` : ''}${line(w)}
        <div class="acts">${w.locked ? '' : `<button data-mv="-1" data-c="${esc(w.code)}" aria-label="Move ${esc(w.code)} up"${items.findIndex(x => !x.locked) === items.indexOf(w) ? ' disabled' : ''}>↑</button><button data-mv="1" data-c="${esc(w.code)}" aria-label="Move ${esc(w.code)} down"${items.indexOf(w) === items.length - 1 ? ' disabled' : ''}>↓</button>`}<button data-lock="${esc(w.code)}">${w.locked ? 'Unlock' : 'Lock'}</button><button data-open="${esc(w.code)}" data-sem="${LATEST}">Info</button><button data-rm="${esc(w.code)}">Remove</button></div></div>`).join('')}</div>`;
  };
  // the week: each cell shows its slot's top picks; backups are counted, not listed
  const cell = ([slot, from, to, r0, r1]) => {
    const items = colOf(slot), tops = items.filter(w => picked.has(w)), nb = items.length - tops.length;
    // top picks planned elsewhere that also meet here, such as an XE tutorial: dashed, red when they clash with something in this cell
    const ex = [...picked].filter(w => w.slot !== slot && blocksOf(w).some(x => x.tag && slotOfTag(x.tag) === slot));
    const exBad = w => !isBl(w.code) && [...tops, ...ex].some(x => x !== w && !isBl(x.code) && hits.get(w).some(h => h.x === x));
    return `<button class="cell${slot[0] === 'L' ? ' lab' : ''}${OPTIONAL.has(slot) ? ' opt' : ''}${items.length || ex.length ? ' on' : ''}${tops.some(bad) || ex.some(exBad) ? ' bad' : ''}" data-cell="${esc(slot)}" style="grid-column:${from + 2}/${to + 2};grid-row:${r0 + 2}/${r1 + 2}" aria-label="Slot ${esc(slot)}, ${esc(WHEN[slot] || '')}${items.length || ex.length ? ': ' + esc([...tops.map(w => w.code), ...ex.map(w => `${w.code} (also meets here)`)].join(', ')) : ', empty'}">
      <span class="sl"><span>${esc(slot)}</span><i>${esc(WHEN[slot] || '')}</i></span>
      ${tops.length || ex.length ? `<span class="cs">${tops.map(w => `<span class="tchip${w.locked ? ' lk' : ''}${bad(w) ? ' bad' : ''}" data-c="${esc(w.code)}" data-x="${esc(hits.get(w).map(h => h.x.code).join('|'))}">${esc(w.code)}</span>`).join('')}${ex.map(w => `<span class="tchip ex${exBad(w) ? ' bad' : ''}" data-c="${esc(w.code)}" data-x="${esc(hits.get(w).map(h => h.x.code).join('|'))}" title="${esc(w.code)} is planned in slot ${esc(w.slot)} and also meets here">${esc(w.code)}</span>`).join('')}</span>` : ''}
      ${nb ? `<span class="more">+${nb} backup${nb > 1 ? 's' : ''}</span>` : ''}</button>`;
  };
  const head = HOURS.map(([h, a, b]) => `<div class="hd" style="grid-column:${a + 2}/${b + 2};grid-row:1">${h}</div>`).join('') + '<div class="lunch">Lunch</div>';
  const week = DAYS_ROW.map((day, d) => `<div class="dy" style="grid-column:1;grid-row:${2 + d * 2}/span 2">${day}</div>`).join('') + WEEK.map(cell).join('');
  const mine = [...PLACED, ...extra].filter(s => used.has(s));
  $('#grid').innerHTML = `<div class="weekwrap"><div class="week">${head}${week}</div></div>`
    + (extra.length ? `<p class="mut" style="font-size:12px;margin:2px 0">Not in the weekly pattern: slot ${extra.map(esc).join(', ')}.</p>` : '')
    + `<div class="th">Your slots</div>` + (mine.length ? `<div class="slots">${mine.map(card).join('')}</div>`
      : '<p class="mut">Nothing planned yet. Tap a slot above to browse its courses, or add courses from the Courses tab.</p>');
  $('#cAll').textContent = WL.reduce((a, w) => a + cr(w), 0);
  $('#cTop').textContent = top;
  $('#cLock').textContent = WL.filter(w => w.locked).reduce((a, w) => a + cr(w), 0);
  $('#cClash').textContent = nBad;
  $('#cClash').parentElement.classList.toggle('red', nBad > 0);
}
// hovering a card outlines the cards it clashes with
$('#grid').addEventListener('mouseover', e => {
  const c = e.target.closest('[data-x]'), xs = c ? c.dataset.x.split('|') : [];
  document.querySelectorAll('.wc, .tchip').forEach(x => x.classList.toggle('hl', xs.includes(x.dataset.c)));
});
$('#grid').addEventListener('mouseleave', () => document.querySelectorAll('.hl').forEach(x => x.classList.remove('hl')));
// tapping a cell: a planned slot jumps to its cards; an empty one opens the course list filtered to that slot
$('#grid').addEventListener('click', e => {
  const c = e.target.closest('.cell'); if (!c) return;
  const slot = c.dataset.cell, col = [...document.querySelectorAll('#grid .col')].find(x => x.dataset.slot === slot);
  if (col) { col.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); col.classList.add('flash'); setTimeout(() => col.classList.remove('flash'), 1200); return; }
  setView(LATEST);
  if (![...document.querySelectorAll('#fSlot input')].some(i => i.value === slot)) return toast(`No course runs in slot ${slot} this semester.`);
  setSlots([slot]); tab('c'); renderList();
});

function moveWL(code, dir) {
  const w = WL.find(x => x.code === code); if (!w || w.locked) return;
  const col = colOf(w.slot), i = col.indexOf(w), o = col[i + dir];
  if (!o || o.locked) return;
  WL.splice(WL.indexOf(w), 1);
  WL.splice(WL.indexOf(o) + (dir > 0 ? 1 : 0), 0, w);
  saveWL(); renderPlan();
  [...document.querySelectorAll(`.wc [data-mv="${dir}"]`)].find(b => b.dataset.c === code && !b.disabled)?.focus();
}
// drag and drop: a card moves only within its own slot column, and never above a locked card
let dragCode = null;
const dragged = () => WL.find(w => w.code === dragCode);
const sameCol = e => { const col = e.target.closest('.col'), d = dragged(); return col && d && col.dataset.slot === d.slot ? d : null; };
$('#grid').addEventListener('dragstart', e => {
  const c = e.target.closest('.wc'); if (!c) return;
  dragCode = c.dataset.c; c.classList.add('drag');
  e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragCode);
});
$('#grid').addEventListener('dragend', () => { dragCode = null; document.querySelectorAll('.wc').forEach(x => x.classList.remove('drag', 'over')); });
$('#grid').addEventListener('dragover', e => {
  if (!sameCol(e)) return;
  e.preventDefault();
  document.querySelectorAll('.wc.over').forEach(x => x.classList.remove('over'));
  const t = e.target.closest('.wc'); if (t && t.dataset.c !== dragCode) t.classList.add('over');
});
$('#grid').addEventListener('drop', e => {
  const d = sameCol(e); if (!d) return;
  e.preventDefault();
  const tc = e.target.closest('.wc')?.dataset.c;
  if (tc === d.code) return;
  WL.splice(WL.indexOf(d), 1);
  const t = WL.find(w => w.code === tc);
  // drop on a card: go just above it; on a locked card: go just below the locked ones; on empty space: go to the end
  const before = !t ? null : !t.locked ? t : colOf(d.slot).find(w => !w.locked);
  if (before) WL.splice(WL.indexOf(before), 0, d); else WL.push(d);
  saveWL(); renderPlan();
});

// ---- export / import ----
const toast = s => { $('#msg').textContent = s; };
const planRows = () => {
  const slots = [...new Set([...PLACED, ...WL.map(w => w.slot)])];
  return slots.flatMap(s => colOf(s).map((w, i) => {
    const c = LB[w.code];
    return { Slot: w.slot, Position: i + 1, Code: w.code, Name: c?.name || w.name, Credits: cr(w), Half: HALF[halfW(w)] || 'Full', Locked: w.locked ? 'Y' : 'N', Instructors: c ? insOf(c).join(', ') : '', Type: c?.type || '' };
  }));
};
const HEAD = ['Slot', 'Position', 'Code', 'Name', 'Credits', 'Half', 'Locked', 'Instructors', 'Type'];
// Inside claude.ai the page can only save files through the downloads capability; on its own it uses a normal download link.
let downloads;
const getDownloads = () => downloads ??= (window.claude?.use ? claude.use('downloads').catch(() => null) : Promise.resolve('link'));
async function saveFile(name, blob) {
  const dl = await getDownloads();
  if (dl === 'link') { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); return 'ok'; }
  if (!dl) return 'none';
  try { await dl.save({ filename: name, data: blob }); return 'ok'; } catch (e) { return 'cancel'; }
}
$('#bExp').onclick = async () => {
  if (!WL.length) return toast('Plan is empty.');
  if (!window.XLSX) return toast('Excel library failed to load. Reload, or use Copy as table.');
  const ws = XLSX.utils.json_to_sheet(planRows(), { header: HEAD });
  ws['!cols'] = [6, 8, 10, 40, 8, 7, 30, 12].map(wch => ({ wch }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Timetable');
  const blob = new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const r = await saveFile('course-plan.xlsx', blob);
  toast(r === 'ok' ? `Exported ${WL.length} courses.` : r === 'none' ? 'Downloads are off here. Use Copy as table.' : 'Export cancelled.');
};
$('#bCopyT').onclick = async () => {
  if (!WL.length) return toast('Plan is empty.');
  const tsv = [HEAD, ...planRows().map(r => HEAD.map(h => String(r[h]).replace(/\s+/g, ' ')))].map(r => r.join('\t')).join('\n');
  try { await navigator.clipboard.writeText(tsv); toast('Copied. Paste into Excel or Sheets.'); } catch (e) { toast('The browser blocked copying.'); }
};
$('#bImpX').onclick = () => $('#fX').click();
$('#fX').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (!window.XLSX) return toast('Excel library failed to load. Reload the page.');
  try {
    const wb = XLSX.read(await f.arrayBuffer());
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]).filter(r => String(r.Code ?? '').trim());
    if (!rows.length) return toast('No rows with a Code column.');
    const seen = new Set(), got = [];
    for (const r of rows.sort((a, b) => (+a.Position || 0) - (+b.Position || 0))) {
      const code = String(r.Code).trim(); if (seen.has(code)) continue; seen.add(code);
      const c = LB[code];
      got.push({ code, slot: String(r.Slot ?? '').trim() || (c ? slotsOf(c)[0] : 'None'), locked: /^y/i.test(String(r.Locked ?? '')), name: String(r.Name ?? c?.name ?? ''), credits: +r.Credits || c?.credits || 0,
        half: /^1/.test(String(r.Half ?? '')) ? '1' : /^2/.test(String(r.Half ?? '')) ? '2' : /half/i.test(String(r.Half ?? '')) ? 'H' : '' });
    }
    WL = got; saveWL(); renderPlan(); renderList();
    toast(`Imported ${WL.length} courses.`);
  } catch (err) { toast('Could not read that spreadsheet.'); }
};
let clrArm = 0;
$('#bClr').onclick = () => {
  if (Date.now() - clrArm > 3000) { clrArm = Date.now(); return toast('Click Clear again to empty the plan.'); }
  WL = []; saveWL(); renderPlan(); renderList(); toast('Plan cleared.');
};

// ---- events ----
const narrow = () => window.matchMedia ? matchMedia('(max-width: 860px)').matches : innerWidth < 860;
const tab = w => {
  for (const [k, v, t] of [['c', '#vCourses', '#tCourses'], ['i', '#vIns', '#tIns'], ['p', '#vPlan', '#tPlan']]) { $(v).hidden = w !== k; $(t).setAttribute('aria-selected', w === k); }
};
// ---- back and forward ----
// Each course or instructor opened from a list or a link is a browser history entry (#c=CODE, #i=INSTRUCTOR); searching, filtering and switching tabs add none.
// Opening one after going back drops the entries ahead, so forward only works straight after a back.
// so the browser's back and forward buttons, mouse side buttons and Alt+arrows retrace the path; the arrows in the nav do the same.
// Always window.history: inside this block, history() is the past-grading renderer.
let navPos = window.history.state?.n || 0, navTop = Math.max(navPos, +sessionStorage.getItem('navTop') || 0);
const navBtns = () => { $('#hBack').disabled = navPos <= 0; $('#hFwd').disabled = navPos >= navTop; try { sessionStorage.setItem('navTop', navTop); } catch (e) {} };
function remember(h) {
  if (h === location.hash) return;
  // the first one opened takes over the page's bare entry, so back never lands on an empty step
  if (!location.hash) return window.history.replaceState({ n: navPos }, '', h);
  window.history.pushState({ n: ++navPos }, '', h); navTop = navPos; navBtns();
}
// show what a history entry points at, without adding a new entry
// #c=CODE opens a course, #i=NAME an instructor, #s= alone a semester; each in the semester &s= names, else the latest,
// so back and forward also retrace semester changes
function go(h) {
  const q = new URLSearchParams(h.slice(1)), s = q.get('s'), k = q.has('c') ? 'c' : q.has('i') ? 'i' : '', v = q.get(k) || '';
  if (s || k) setView(s && RAW.offers[s] ? s : LATEST);
  if (!k && s) { tab('c'); return; }
  if (k === 'c' && byCode[v]) { sel = v; tab('c'); renderDetail(); renderList(); const l = $('#list'), o = $('#list .row.on'); if (o) l.scrollTop = o.getBoundingClientRect().top - l.getBoundingClientRect().top + l.scrollTop - l.clientHeight / 3; }
  else if (k === 'i' && PROFS.has(v)) openProf(v, false, true);
}
addEventListener('popstate', e => { navPos = e.state?.n || 0; navBtns(); if (D) go(location.hash); });
$('#hBack').onclick = () => window.history.back();
// colour theme, saved in this browser; the browser's own toolbar follows the bar colour
const setTheme = t => { document.documentElement.dataset.th = t; $('#theme').value = t; $('#thmName').textContent = $('#theme').selectedOptions[0]?.text || ''; document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--sea').trim(); };
setTheme(document.documentElement.dataset.th);
// keep the bar on screen: all of it on wide screens, only the tab row on phones; --hh is how much of it shows
const stick = () => {
  const h = $('header'), off = narrow() ? $('nav').getBoundingClientRect().top - h.getBoundingClientRect().top : 0;
  h.style.top = -off + 'px'; document.documentElement.style.setProperty('--hh', h.offsetHeight - off + 'px');
};
if (window.ResizeObserver) new ResizeObserver(stick).observe($('header')); addEventListener('resize', stick); stick();
$('#theme').onchange = e => { setTheme(e.target.value); try { localStorage.setItem('iitb-theme', e.target.value); } catch (err) {} };
// colour-blind mode, saved in this browser like the theme; bars already on screen get their new labels
const setCB = on => { if (on) document.documentElement.dataset.cb = '1'; else delete document.documentElement.dataset.cb; $('#cb').setAttribute('aria-pressed', on); document.querySelectorAll('.gbar').forEach(fitBar); };
setCB(cbOn());
$('#cb').onclick = () => { setCB(!cbOn()); try { localStorage.setItem('iitb-cb', cbOn() ? '1' : '0'); } catch (err) {} };
$('#hFwd').onclick = () => window.history.forward();
navBtns();
document.addEventListener('click', e => {
  const pk = e.target.closest('[data-pick]'); if (pk) return showPick(pk);
  if (e.target.closest('#pick') && !e.target.closest('[data-open]')) return;
  hidePick();
  if (e.target.id === 'bPreAll') { PRE_ALL = !PRE_ALL; return renderDetail(); }
  const pp = e.target.closest('[data-pop]'); if (pp) return openPop(pp.dataset.pop);
  const bk = e.target.closest('[data-back]'); if (bk) return $(bk.dataset.back).scrollIntoView({ behavior: 'smooth', block: 'start' });
  const pf = e.target.closest('[data-prof]'); if (pf && $('#dPop').open) $('#dPop').close();
  if (pf) return openProf(pf.dataset.prof, pf.matches('.irow'));
  const mv = e.target.closest('[data-mv]'); if (mv) return moveWL(mv.dataset.c, +mv.dataset.mv);
  const t = e.target.closest('.row[data-c], [data-rm], [data-lock], [data-open], #bAdd'); if (!t) return;
  if (t.matches('.row[data-c]')) { sel = t.dataset.c; renderDetail(); renderList(); remember(hashFor(sel)); if (narrow()) $('#chead').scrollIntoView({ behavior: 'smooth' }); }
  else if (t.id === 'bAdd') addWL(sel, $('#addSlot')?.value);
  else if (t.dataset.rm) { WL = WL.filter(w => w.code !== t.dataset.rm); saveWL(); renderPlan(); renderList(); renderDetail(); }
  else if (t.dataset.lock) { const w = WL.find(x => x.code === t.dataset.lock); w.locked = !w.locked; saveWL(); renderPlan(); }
  else if (t.dataset.open) {
    // a link to a course: open it in the semester it names, else in the one being viewed, else show the popup
    if ($('#dPop').open && (t.dataset.sem || byCode[t.dataset.open])) $('#dPop').close();
    if (t.dataset.sem) setView(t.dataset.sem);
    if (!byCode[t.dataset.open]) return openPop(t.dataset.open);
    sel = t.dataset.open; tab('c'); renderDetail(); renderList(); $('#list .row.on')?.scrollIntoView?.({ block: 'nearest' }); $('#chead').scrollIntoView?.({ block: 'start' }); remember(hashFor(sel)); }
});
document.querySelectorAll('.mine input').forEach(x => x.checked = MY.has(x.value));
const myProg = () => { $('#myProg').textContent = [...document.querySelectorAll('.mine input:checked')].map(x => x.parentElement.textContent.trim().replace(/ \(.*\)$/, '')).join(', ') || 'not set'; };
myProg();
document.querySelector('.mine').addEventListener('change', () => {
  myProg();
  MY = new Set([...document.querySelectorAll('.mine input:checked')].map(x => x.value));
  try { localStorage.setItem('iitb-prog', JSON.stringify([...MY])); } catch (e) {}
  renderDetail();
});
document.addEventListener('change', e => {
  if (e.target.id !== 'cbComb') return;
  const k = pair(byCode[sel])[0].code; e.target.checked ? COMB.add(k) : COMB.delete(k); renderDetail();
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.row, .irow')) e.target.click(); });
['#q', '#fDept', '#fType', '#fCat'].forEach(s => $(s).addEventListener('input', renderList));
$('#fSlot').addEventListener('change', () => { slotSum(); renderList(); });
$('#fSlotClr').onclick = () => { setSlots([]); renderList(); };
// the slot panel closes on a tap outside it or on Escape
document.addEventListener('click', e => { const m = $('#fSlotW'); if (m.open && !m.contains(e.target)) m.open = false; });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#fSlotW').open) { $('#fSlotW').open = false; $('#fSlotW summary').focus(); } });
['#iq', '#iDept'].forEach(s => $(s).addEventListener('input', renderProfs));
$('#tIns').onclick = () => { tab('i'); renderProfs(); };
$('#tCourses').onclick = () => tab('c');
// the semester pill: view another semester; the open course stays open when it ran then too
$('#semSel').onchange = e => { setView(e.target.value); remember(sel ? hashFor(sel) : `#s=${VIEW_KEY}`); };
$('#tPlan').onclick = () => { tab('p'); renderPlan(); };
$('#bImport').onclick = () => $('#fData').click();
$('#fData').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const d = JSON.parse(await f.text()); if (!okData(d)) throw 0; await preReady; load(d); idbPut(d); }
  catch (err) { $('#status').textContent = 'Not a synced ASC file.'; }
};
fetch('js/asc-sync.js').then(r => { if (!r.ok) throw r.status; return r.text(); })
  .then(t => { $('#scr').textContent = SYNC_SCRIPT = t; })
  .catch(e => { console.error('js/asc-sync.js did not load', e); $('#scr').textContent = 'The sync script did not load. Refresh the page.'; });
$('#bSync').onclick = () => $('#dSync').showModal();
$('#bClose').onclick = () => $('#dSync').close();
$('#bCopy').onclick = async () => {
  if (!SYNC_SCRIPT) { $('#cpMsg').textContent = 'The sync script has not loaded. Refresh the page.'; return; }
  try { await navigator.clipboard.writeText(SYNC_SCRIPT); $('#cpMsg').textContent = 'Copied.'; }
  catch (e) { const r = document.createRange(); r.selectNodeContents($('#scr')); getSelection().removeAllRanges(); getSelection().addRange(r); $('#cpMsg').textContent = 'Selected. Press Ctrl+C.'; }
};
// ---- ask Claude: the filtered courses with their last 2 offerings' grades, plus an editable prompt ----
const ASK_MAX = 150;
const pct = (n, t) => `${Math.round(n / t * 100)}%`;
function askData() {
  const list = shown(), use = list.slice(0, ASK_MAX);
  const lines = use.map(c => {
    const head = [c.code, c.name, c.type, c.credits ? `${c.credits} cr` : '', `slot ${slotsOf(c).join('/')}${extrasOf(c).length ? ` + ${extrasOf(c).join('/')}` : ''}`, HALF[halfOf(c)] || '', `now: ${insOf(c).join(', ') || 'unknown'}`, isBl(c.code) ? 'BLACKLISTED, no credit for me' : ''].filter(Boolean).join(' | ');
    const offs = offerings(c).slice(0, 2).flatMap(h => h.sections.map(s => {
      const t = Object.values(s.g).reduce((a, b) => a + b, 0);
      return `  ${semName(h.y, h.s)}${s.div ? ' ' + s.div : ''}, ${s.ins.join(', ') || 'prof unknown'}${s.ins.length ? (sameProf(c, s) ? ' (same prof)' : ' (different prof)') : ''}, ${t} graded: ` +
        parts(s.g).filter(p => p.n).map(p => `${p.l} ${pct(p.n, t)}`).join(', ');
    }));
    return [head, ...(offs.length ? offs : ['  no past grades'])].join('\n');
  });
  return { n: list.length, used: use.length, text: lines.join('\n') };
}
function askFilters() {
  const f = [$('#fDept').value && `department ${$('#fDept').value}`, slotSel().length && `slot ${slotSel().join(' or ')}`, $('#fType').value && `type ${$('#fType').value}`, $('#fCat').value && `category ${$('#fCat').value}`, $('#q').value.trim() && `matching "${$('#q').value.trim()}"`].filter(Boolean);
  return f.length ? f.join(', ') : 'all departments, slots, types and categories';
}
$('#bAsk').onclick = () => {
  if (!D) return;
  const a = askData();
  $('#akInfo').textContent = `${a.used} courses from your filters (${askFilters()})${a.n > a.used ? `, first ${ASK_MAX} of ${a.n}. Narrow the filters to include the rest` : ''}.`;
  $('#akQ').value = `I'm choosing IIT Bombay courses for ${semName(D.current.year, D.current.sem)}. Below are running courses (${askFilters()}) with grade distributions from their last two offerings, from ASC.

Find the courses with the most lenient grading: a high AA/AP + AB share and a low share below BC. Flag offerings taught by a different prof than now, and small classes where percentages are unreliable. Give a ranked top 10 with one line each.`;
  $('#akMsg').textContent = ''; $('#dAsk').showModal();
};
$('#bAkClose').onclick = () => $('#dAsk').close();
$('#bAkGo').onclick = async () => {
  const full = `${$('#akQ').value.trim()}\n\nCourses:\n${askData().text}`;
  let copied = true; try { await navigator.clipboard.writeText(full); } catch (e) { copied = false; }
  // short prompts go straight into the new chat; long ones need a paste
  const url = full.length < 6000 ? `https://claude.ai/new?q=${encodeURIComponent(full)}` : 'https://claude.ai/new';
  const go = $('#akGo'); go.href = url; go.click();
  if (!copied) { $('#akQ').value = full; $('#akQ').select(); }
  $('#akMsg').textContent = copied ? 'Copied. If the chat box is empty, paste.' : 'Copy was blocked. The full text is in the box above; copy it from there.';
};
$('#bBl').onclick = () => { $('#blQ').value = BLT.join('\n'); $('#dBl').showModal(); };
$('#bBlClose').onclick = () => $('#dBl').close();
$('#bBlSave').onclick = () => {
  setBL($('#blQ').value.split('\n'));
  try { localStorage.setItem('iitb-bl', JSON.stringify(BLT)); } catch (e) {}
  $('#dBl').close(); renderList(); renderPlan(); renderDetail(); toast(`${BL.size} course${BL.size === 1 ? '' : 's'} blacklisted.`);
};
renderPlan();
// start with the student's own data, then the copy shipped with the site (data.json beside this page) if that is newer
const okData = d => d && d.current && d.syncedAt && (d.version >= 2 ? !!d.offers : Array.isArray(d.courses));
idbGet().then(async mine => {
  await preReady;
  if (okData(mine)) load(mine);
  let shipped = null;
  try { const r = await fetch('data.json', { cache: 'no-cache' }); if (r.ok) shipped = await r.json(); } catch (e) {}
  if (okData(shipped) && (!okData(mine) || new Date(shipped.syncedAt) > new Date(mine.syncedAt))) load(shipped, 'shipped');
  else if (!okData(mine)) $('#status').textContent = 'No data yet. Sync from ASC, then import the file.';
});
}
