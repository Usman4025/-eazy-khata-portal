// Eazy Khata accounts portal (front end). Talks only to Supabase Auth (login + 2-step code) and the ek-portal-api function.
// No third-party scripts. The session lives in this tab only (sessionStorage) and ends after 20 minutes without use.
(() => {
'use strict';
const SB = 'https://npbuiplisvqommyrnina.supabase.co';
const KEY = 'sb_publishable_VqJ-X9edORuRVI5gRI6FsQ_KFqA3Z3_'; // public key: only allows login; all data is behind the portal API
// run the server next to the database (Mumbai) so pages load fast
const API = SB + '/functions/v1/ek-portal-api?forceFunctionRegion=ap-south-1';
const REPORTS_API = SB + '/functions/v1/ek-portal-reports?forceFunctionRegion=ap-south-1';
const MEDIA_API = SB + '/functions/v1/ek-media-worker?forceFunctionRegion=ap-south-1';
const PAY_API = SB + '/functions/v1/ek-portal-payments?forceFunctionRegion=ap-south-1';
const DEMO = !!window.DEMO_API;
if (!DEMO && window.top !== window.self) { document.body.textContent = ''; return; } // never inside someone else's frame

// ---------- helpers ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = (v) => v == null || v === '' ? '' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 });
const n2 = (v) => v == null || v === '' ? '' : Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const d10 = (v) => v ? String(v).slice(0, 10) : '';
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dshow = (v) => { if (!v) return ''; const [, m, d] = d10(v).split('-'); return `${+d} ${MON[m - 1]}`; };
const ts = (v) => v ? new Date(v).toLocaleString('en-GB', { timeZone: 'Asia/Riyadh', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const cls = (v) => Number(v) < 0 ? 'bad' : '';
const sum = (rows, k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
const riyadhNow = () => new Date(Date.now() + 3 * 3600e3);
const today = () => riyadhNow().toISOString().slice(0, 10);
const nowTime = () => riyadhNow().toISOString().slice(11, 16);
let ME = null, CUSTOMERS = [];

function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 4000); }
const dlg = $('#dlg');
function modal(title, html, after) { $('#dlgT').textContent = title; $('#dlgB').innerHTML = html; dlg.showModal(); if (after) after($('#dlgB')); }
$('#dlgX').onclick = () => dlg.close();
const busy = async (btn, fn) => { if (btn) btn.disabled = true; try { return await fn(); } catch (e) { toast(e.message); } finally { if (btn) btn.disabled = false; } };

// ---------- session (this tab only) ----------
const SES = {
  get() { try { return JSON.parse(sessionStorage.getItem('ek_s')); } catch { return null; } },
  set(s) { try { sessionStorage.setItem('ek_s', JSON.stringify({ at: s.access_token, rt: s.refresh_token, exp: Date.now() + (s.expires_in || 3600) * 1000 })); } catch { /* private mode */ } SES.mem = s; },
  clear() { try { sessionStorage.removeItem('ek_s'); } catch { } },
};
async function auth(path, { method = 'POST', body, token } = {}) {
  const r = await fetch(SB + '/auth/v1/' + path, { method, headers: { apikey: KEY, 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = j.msg || j.error_description || j.message || 'login error';
    if (j.error_code === 'weak_password' || /weak|easy to guess|pwned|leaked/i.test(m)) throw new Error('This password is too common (it is on public lists of hacked passwords). Choose another one, for example 3 random words plus a few numbers. Do not use names or simple patterns like 123');
    throw new Error(m);
  }
  return j;
}
async function token() {
  const s = SES.get(); if (!s) return null;
  if (s.exp - Date.now() < 60000) {
    try { const n = await auth('token?grant_type=refresh_token', { body: { refresh_token: s.rt } }); SES.set(n); return n.access_token; }
    catch { SES.clear(); return null; }
  }
  return s.at;
}
let lastUse = Date.now();
['click', 'keydown', 'touchstart'].forEach((e) => addEventListener(e, () => { lastUse = Date.now(); }, { passive: true }));
setInterval(() => { if (ME && Date.now() - lastUse > 20 * 60000) logout('Logged out after 20 minutes without use.'); }, 30000);

async function api(action, body = {}) {
  if (DEMO) return window.DEMO_API(action, body);
  const t = await token();
  if (!t) { showLogin('Please log in.'); throw new Error('not logged in'); }
  const r = await fetch(['report', 'group_move', 'agent_save', 'trace_customer', 'mreview_list', 'mreview_done', 'pending_list', 'pending_confirm', 'tx_remove', 'ask', 'vendor_groups', 'vendor_group_tx', 'vendor_days', 'stmt_list', 'stmt_detail', 'vgroup_list', 'vgroup_ledger', 'link_group', 'set_statement_group'].includes(action) ? REPORTS_API : /^v?pay_/.test(action) ? PAY_API : action.startsWith('media_') ? MEDIA_API : API, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t, apikey: KEY }, body: JSON.stringify({ action, ...body }) });
  const j = await r.json().catch(() => ({ ok: false, error: 'network error' }));
  if (r.status === 401 && j.mfa_required) { if ($('#f-code').hidden || $('#login').hidden) await startCode(); throw new Error('enter the login code'); }
  if (r.status === 401) { SES.clear(); showLogin('Please log in again.'); throw new Error(j.error); }
  if (!j.ok) throw new Error(j.error || 'error');
  return j.data;
}

// ---------- login + 2-step (code sent on Telegram) ----------
const loginErr = (m) => { $('#loginErr').textContent = m || ''; };
function showForm(id) { ['#f-login', '#f-code'].forEach((f) => $(f).hidden = f !== id); }
function showLogin(msg) { ME = null; $('#app').hidden = true; $('#login').hidden = false; showForm('#f-login'); loginErr(msg); }
async function startCode() {
  $('#app').hidden = true; $('#login').hidden = false; showForm('#f-code'); $('#code').value = '';
  try { const r = await api('otp_send'); $('#codeWhere').textContent = `We sent a 6-digit code to ${r.sent_to} from the Eazy Khata bot. It works for 5 minutes.`; }
  catch (e) { loginErr(e.message); }
  $('#code').focus();
}
$('#f-login').onsubmit = (e) => { e.preventDefault(); loginErr(); busy(e.submitter, async () => {
  if (DEMO) { window.__demoIn = true; $('#pw').value = ''; showForm('#f-code'); $('#codeWhere').textContent = 'Demo: type any 6 digits.'; return; }
  try { SES.set(await auth('token?grant_type=password', { body: { email: $('#em').value.trim(), password: $('#pw').value } })); }
  catch { loginErr('Wrong email or password.'); return; } finally { $('#pw').value = ''; }
  await startCode();
}); };
$('#f-code').onsubmit = (e) => { e.preventDefault(); loginErr(); busy(e.submitter, async () => {
  if (DEMO) return showApp(true);
  try { await api('otp_verify', { code: $('#code').value.trim() }); } catch (er) { loginErr(er.message === 'wrong code' ? 'Wrong code. Check Telegram and try again.' : er.message); return; }
  showApp(true);
}); };
$('#resend').onclick = (e) => busy(e.target, () => startCode());
async function logout(msg) {
  const t = SES.get()?.at;
  if (t && !DEMO) { await api('logout').catch(() => {}); auth('logout', { token: t }).catch(() => {}); }
  SES.clear(); ME = null; showLogin(msg);
}
$('#logout').onclick = () => logout();

// ---------- layout ----------
// menu: one heading per department, one department open at a time. 'own' = owner only (the server checks it too).
const DEPTS = [
  ['checks', 'Daily checks', [['check', 'To check'], ['questions', 'Questions'], ['team', 'Team check'], ['changes', 'Changes']]],
  ['customers', 'Customers', [['customers', 'Customers'], ['ledger', 'Ledger']]],
  ['vendors', 'Vendors', [['vendor', 'Statement groups'], ['vgroups', 'Vendor groups']]],
  ['pricing', 'Packages & rates', [['packages', 'Packages'], ['rates', 'Rates']]],
  ['finance', 'Cash & profit', [['agent', 'Agents'], ['expenses', 'Expenses'], ['profit', 'Profit'], ['reports', 'Reports', 'own']]],
  ['admin', 'Admin', [['admin', 'Assistant', 'own'], ['users', 'Users', 'own'], ['logs', 'System log', 'own'], ['trash', 'Deleted items', 'own'], ['backups', 'Backups', 'own'], ['reader', 'Private reader', 'own']]],
];
let badges = {}, openDept = '', navAt = '';
function nav() {
  let cur = (location.hash.slice(1) || 'dashboard').split('-')[0]; if (cur === 'vgroup') cur = 'vgroups';
  const pill = (n) => n ? ` <span class="pill y">${n}</span>` : '';
  const a = ([k, t]) => `<a href="#${k}" class="${cur === k ? 'on' : ''}">${t}${pill(badges[k])}</a>`;
  const depts = DEPTS.map(([id, t, pages]) => [id, t, pages.filter((p) => p[2] !== 'own' || ME?.role === 'owner')]).filter((d) => d[2].length);
  const mine = depts.find((d) => d[2].some((p) => p[0] === cur))?.[0];
  if (navAt !== cur) { navAt = cur; if (mine) openDept = mine; } // a new page opens its department; after that the user's own choice stays
  $('#nav').innerHTML = a(['dashboard', 'Dashboard']) + depts.map(([id, t, pages]) => `<button type="button" class="dept${mine === id ? ' cur' : ''}" data-dept="${id}" aria-expanded="${openDept === id}" aria-controls="dept-${id}"><span>${esc(t)}</span>${pill(pages.reduce((n, p) => n + (badges[p[0]] || 0), 0))}</button>
    <div class="pages" id="dept-${id}"${openDept === id ? '' : ' hidden'}>${pages.map(a).join('')}</div>`).join('')
    + '<span class="sep"></span>' + a(['account', 'Account']);
  const h = document.querySelector('#app header'); if (h) document.documentElement.style.setProperty('--hh', h.offsetHeight + 'px');
  const on = $('#nav a.on'); if (on && window.innerWidth <= 760) on.scrollIntoView({ block: 'nearest', inline: 'center' });
}
$('#nav').addEventListener('click', (e) => {
  const b = e.target.closest('[data-dept]'); if (!b) return;
  openDept = openDept === b.dataset.dept ? '' : b.dataset.dept;
  $$('[data-dept]', $('#nav')).forEach((x) => { const on = x.dataset.dept === openDept; x.setAttribute('aria-expanded', on); x.nextElementSibling.hidden = !on; });
});
function table(cols, rows, opts = {}) {
  if (!rows.length) return `<p class="mute">${opts.empty || 'Nothing yet.'}</p>`;
  const th = cols.map((c) => `<th class="${c.n ? 'n' : ''}">${c.t}</th>`).join('');
  const tr = rows.map((r, i) => `<tr class="${opts.click ? 'click ' : ''}${opts.rowCls ? opts.rowCls(r) : ''}" data-i="${i}">${cols.map((c) => `<td class="${c.n ? 'n' : ''} ${c.c ? c.c(r) : ''}">${c.f ? c.f(r) : esc(r[c.k])}</td>`).join('')}</tr>`).join('');
  const foot = opts.foot ? `<tfoot><tr>${opts.foot.map((f, i) => `<td class="${cols[i]?.n ? 'n' : ''}"><b>${f ?? ''}</b></td>`).join('')}</tr></tfoot>` : '';
  return `<div class="scroll"><table class="${opts.stack === false ? '' : 'stack'}"><thead><tr>${th}</tr></thead><tbody>${tr}</tbody>${foot}</table></div>`;
}
new MutationObserver(() => { for (const c of $$('.stack td:not([data-l])')) { let i = 0, p = c; while ((p = p.previousElementSibling)) i += p.colSpan; c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || ''; } })
  .observe(document.body, { childList: true, subtree: true });
const custOpts = (sel) => CUSTOMERS.map((c) => `<option value="${esc(c.code)}" ${c.code === sel ? 'selected' : ''}>${esc(c.code)} ${esc(c.name)}</option>`).join('');
async function needCustomers() { if (!CUSTOMERS.length) CUSTOMERS = await api('customers'); }
const V = {};

// ---------- add / edit a transaction (used by dashboard, ledger, to-check) ----------
let PACKAGES = null;
async function needPackages() { if (!PACKAGES) PACKAGES = (await api('packages')).list.filter((p) => p.active); }
const isOwner = () => ME?.role === 'owner';
async function addTx(code, kind, pre = {}) {
  await needCustomers(); await needPackages();
  modal('Add missing transaction', `
    <form id="ftx">
      <label for="tc">Customer</label><select id="tc">${custOpts(code)}</select>
      <div class="row"><div><label for="td">Date</label><input id="td" type="date" value="${esc(pre.date || today())}" required></div><div><label for="tt">Time</label><input id="tt" type="time" value="${esc(pre.time || nowTime())}" required></div></div>
      <label for="tk">Type</label><select id="tk"><option value="transfer">Transfer (PKR)</option><option value="package">PK package</option><option value="adjustment">Credit / Debit (SAR)</option></select>
      <div data-k="transfer"><div class="row"><div><label for="tp">PKR amount</label><input id="tp" type="number" min="1" inputmode="numeric" value="${esc(pre.pkr || '')}"></div>
        <div><label for="tr">Rate (empty = rate at that time)</label><input id="tr" type="number" step="0.01" inputmode="decimal"></div></div></div>
      <div data-k="package" hidden><div class="row"><div><label for="tpk">Package</label><select id="tpk">${PACKAGES.map((p) => `<option value="${p.id}">${esc(p.label || p.name)}</option>`).join('')}</select></div>
        <div><label for="tq">Quantity</label><input id="tq" type="number" min="1" value="1"></div><div><label for="tps">Price SAR (empty = plan)</label><input id="tps" type="number" step="0.01"></div></div></div>
      <div data-k="adjustment" hidden><label for="ts">SAR: + credit (raises the due), - debit (lowers the due)</label><input id="ts" type="number" step="0.01"></div>
      <label for="tx">Details (account / what it was)</label><input id="tx" maxlength="200" value="${esc(pre.text || '')}">
      <label for="tw">Reason</label><input id="tw" maxlength="300" placeholder="e.g. customer sent picture only, not written in group" value="${esc(pre.reason || '')}" required>
      <div style="margin-top:14px"><button type="submit">Add to ledger</button></div>
    </form>`, (b) => {
    const k = $('#tk', b); k.onchange = () => $$('[data-k]', b).forEach((d) => d.hidden = d.dataset.k !== k.value);
    if (kind) { k.value = kind; k.onchange(); }
    $('#ftx', b).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => {
      const added = await api('tx_add', { code: $('#tc', b).value, date: $('#td', b).value, time: $('#tt', b).value, kind: k.value, pkr: $('#tp', b).value, rate: $('#tr', b).value,
        package_id: $('#tpk', b).value, qty: $('#tq', b).value, price_sar: $('#tps', b).value, sar: $('#ts', b).value, text: $('#tx', b).value, reason: $('#tw', b).value });
      if (pre.after) await pre.after(added);
      dlg.close(); toast('Added to the ledger'); render();
    }); };
  });
}
// owner 29 Dec (his books): customer entries are CREDIT (raise the due), money paid is DEBIT (lowers the due)
// Credit = PKR and rate -> SAR, or SAR directly; Debit = SAR. Both saved as an adjustment line (+ credit, - debit).
async function creditDebit(code, mode) {
  await needCustomers();
  const c = CUSTOMERS.find((x) => x.code === code) || {}, cr = mode === 'credit';
  modal(`${cr ? 'Credit (raises the due)' : 'Debit (lowers the due)'} · ${esc(code)} ${esc(c.name || '')}`, `
    <form id="fcd">
      <div class="row"><div><label for="cdd">Date</label><input id="cdd" type="date" value="${today()}" required></div><div><label for="cdt">Time</label><input id="cdt" type="time" value="${nowTime()}" required></div></div>
      ${cr ? `<div class="row"><div><label for="cdp">PKR amount</label><input id="cdp" type="number" min="1" step="1" inputmode="numeric"></div>
        <div><label for="cdr">Rate (PKR per SAR)</label><input id="cdr" type="number" min="50" max="120" step="0.01" inputmode="decimal" value="${esc(c.rate || '')}"></div></div>
        <label for="cdx">or SAR amount directly</label><input id="cdx" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="leave empty when you use PKR and rate">
        <p id="cds" class="mute" style="font-size:15px;margin:6px 0">Credit SAR: -</p>`
      : `<label for="cdx">SAR amount paid</label><input id="cdx" type="number" min="0.01" step="0.01" inputmode="decimal" required>`}
      <label for="cdw">Reason</label><input id="cdw" maxlength="200" required placeholder="${cr ? 'e.g. transfer not written in the group' : 'e.g. customer paid cash in the office'}">
      <div style="margin-top:14px"><button type="submit">${cr ? 'Add credit' : 'Add debit'}</button></div>
    </form>`, (b) => {
    const calc = () => { const x = Number($('#cdx', b).value); if (x > 0) return { sar: Math.round(x * 100) / 100 };
      if (!cr) return null; const p = Number($('#cdp', b).value), r = Number($('#cdr', b).value); return p > 0 && r > 0 ? { sar: Math.round(p / r * 100) / 100, p, r } : null; };
    if (cr) { const up = () => { const v = calc(); $('#cds', b).innerHTML = v ? `Credit SAR: <b>${n2(v.sar)}</b>${v.p ? ` <span class="mute">(${n0(v.p)} PKR ÷ ${esc(v.r)})</span>` : ''}` : 'Credit SAR: -'; };
      ['#cdp', '#cdr', '#cdx'].forEach((q) => $(q, b).oninput = up); }
    $('#fcd', b).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => {
      const why = $('#cdw', b).value.trim(), v = calc();
      if (!v) return toast(cr ? 'Write PKR and rate, or the SAR amount' : 'Write the SAR amount');
      const txt = cr ? `Credit: ${v.p ? `${n0(v.p)} PKR ÷ ${v.r} = ` : ''}${n2(v.sar)} SAR · ${why}` : `Debit: ${n2(v.sar)} SAR paid · ${why}`;
      await api('tx_add', { code, date: $('#cdd', b).value, time: $('#cdt', b).value, kind: 'adjustment', sar: cr ? v.sar : -v.sar, text: txt.slice(0, 200), reason: (cr ? 'credit: ' : 'debit: ') + why });
      dlg.close(); toast(cr ? 'Credit added: due is higher' : 'Debit added: due is lower'); render();
    }); };
  });
}
async function editTx(tx) {
  await needPackages();
  const isPkg = tx.kind === 'package', isAdj = tx.kind === 'adjustment';
  modal(`Fix line · ${dshow(tx.business_date)} ${tx.time || ''}`, `
    <p style="margin-top:8px"><b>${esc(tx.text || '')}</b></p>
    ${tx.ai_flag ? `<div class="alert">AI check: ${esc(tx.ai_flag)}${tx.ai_suggested_pkr ? ` · suggests <b>${n0(tx.ai_suggested_pkr)} PKR</b>` : ''}</div>` : ''}
    <form id="fe">
      ${isPkg ? `<div class="row"><div><label for="epk">Package</label><select id="epk"><option value="">choose…</option>${PACKAGES.map((p) => `<option value="${p.id}" ${p.id == tx.package_id ? 'selected' : ''}>${esc(p.label || p.name)}</option>`).join('')}</select></div>
        <div><label for="eq">Qty</label><input id="eq" type="number" min="1" value="${esc(tx.qty || 1)}"></div><div><label for="eps">Price SAR (empty = plan)</label><input id="eps" type="number" step="0.01"></div></div>`
      : isAdj ? `<label for="esar">SAR: + credit (raises the due), - debit (lowers the due)</label><input id="esar" type="number" step="0.01" value="${esc(tx.sar ?? '')}">`
      : `<div class="row"><div><label for="ep">PKR amount</label><input id="ep" type="number" min="1" value="${esc(tx.ai_suggested_pkr || tx.pkr || '')}"></div>
        <div><label for="er">Special rate for this line</label><input id="er" type="number" step="0.01" placeholder="${esc(tx.rate || '')}"></div></div>
        <p class="mute" style="font-size:13px">Now: ${n0(tx.pkr)} PKR ÷ ${esc(tx.rate ?? 'no rate')} = ${n2(tx.sar)} SAR. A special rate changes only this line.</p>`}
      <label for="ew">Reason (the AI learns from it)</label><input id="ew" maxlength="300" required placeholder="e.g. customer wrote 864k but meant 864,000">
      <div class="btns" style="margin-top:14px"><button type="submit">Save change</button>${tx.ai_flag && tx.status !== 'review' ? '<button type="button" class="ghost" id="eok">It is correct</button>' : ''}
        ${tx.status === 'void' ? '<button type="button" class="ghost" id="erst">Restore line</button>' : '<button type="button" class="ghost" id="evoid">Remove (put in bin)</button>'}</div>
      ${tx.status !== 'void' ? '<p class="mute" style="font-size:13px">Remove puts the line in the bin: it leaves the ledger but is never deleted. Restore line brings it back.</p>' : ''}
    </form>`, (b) => {
    const send = (extra) => busy(null, async () => {
      if (!$('#ew', b).value.trim()) return toast('Write the reason first');
      await api('tx_update', { id: tx.id, reason: $('#ew', b).value, ...extra }); dlg.close(); toast('Saved'); render();
    });
    if ($('#eok', b)) $('#eok', b).onclick = () => { if (!$('#ew', b).value.trim()) $('#ew', b).value = 'checked: line is correct'; send({}); };
    $('#fe', b).onsubmit = (e) => { e.preventDefault(); send(isPkg ? { package_id: $('#epk', b).value, qty: $('#eq', b).value, price_sar: $('#eps', b).value }
      : isAdj ? { sar: $('#esar', b).value != tx.sar ? $('#esar', b).value : '' }
      : { pkr: $('#ep', b).value != tx.pkr ? $('#ep', b).value : '', rate: $('#er', b).value }); };
    if ($('#evoid', b)) $('#evoid', b).onclick = () => busy(null, async () => {
      if (!$('#ew', b).value.trim()) return toast('Write the reason first');
      await api('tx_remove', { id: tx.id, reason: $('#ew', b).value }); dlg.close(); toast('Removed: put in the bin. Restore line brings it back.'); render();
    });
    if ($('#erst', b)) $('#erst', b).onclick = () => send({ status: 'active' });
    if ($('#ebin', b)) $('#ebin', b).onclick = () => busy(null, async () => {
      if (!$('#ew', b).value.trim()) return toast('Write the reason first');
      await api('pending_confirm', { id: tx.id, decision: 'not_valid', reason: $('#ew', b).value }); dlg.close(); toast('Put in the bin: not in the ledger. Restore line brings it back.'); render();
    });
  });
}
async function shareStatement(code) {
  modal('Share statement', `
    <form id="fs"><label for="sd">Day</label><input id="sd" type="date" value="${today()}" required>
    <div style="margin-top:14px"><button type="submit">Make statement</button></div></form><div id="sout"></div>`, (b) => {
    $('#fs', b).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => {
      const s = await api('statement', { code, date: $('#sd', b).value });
      const bytes = Uint8Array.from(atob(s.pdf_b64), (c) => c.charCodeAt(0));
      const file = new File([bytes], s.filename, { type: 'application/pdf' });
      const url = URL.createObjectURL(file);
      $('#sout', b).innerHTML = `<pre style="white-space:pre-wrap;background:var(--soft);padding:12px;border-radius:8px;font:14px/1.5 inherit">${esc(s.text)}</pre>
        <div class="btns"><button id="shp" class="y">Share PDF</button><button id="shd" class="ghost">Download PDF</button>
        <a class="pill" style="padding:10px 14px" href="https://wa.me/?text=${encodeURIComponent(s.text)}" target="_blank" rel="noopener">WhatsApp text</a><button id="shc" class="ghost">Copy text</button></div>`;
      $('#shp', b).onclick = async () => {
        try {
          if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: s.filename, text: s.text.split('\n')[0] });
          else await savePdf();
        } catch { /* cancelled */ }
      };
      const savePdf = async () => {
        const dl = window.claude && window.claude.use ? await window.claude.use('downloads').catch(() => null) : null;
        if (dl) { try { await dl.save({ filename: s.filename, data: bytes }); toast('PDF saved'); } catch { toast('Download cancelled'); } return; }
        const a = document.createElement('a'); a.href = url; a.download = s.filename; document.body.appendChild(a); a.click(); a.remove(); toast('PDF downloaded: send it from your files');
      };
      $('#shd', b).onclick = () => savePdf();
      $('#shc', b).onclick = async () => { try { await navigator.clipboard.writeText(s.text); toast('Copied'); } catch { toast('Copy not allowed here'); } };
    }); };
  });
}

// ---------- views ----------
V.dashboard = async () => {
  const [d, pc] = await Promise.all([api('dashboard'), api('pay_count').catch(() => ({ n: 0 }))]); const t = d.days[0] || {}, c = d.to_check || {};
  badges.questions = Number(d.open_questions) || 0; badges.check = (Number(c.review) || 0) + (Number(c.flagged) || 0) + (Number(c.no_rate) || 0) + (Number(pc.n) || 0);
  const chart = d.days.slice(0, 14).reverse(), max = Math.max(1, ...chart.map((r) => Math.abs(Number(r.net_profit_sar) || 0)));
  return `<div class="head"><h2>${t.business_date ? 'Today ' + dshow(t.business_date) : 'Dashboard'}</h2>
    <div class="btns noprint"><button class="y" data-add>+ Add missing transaction</button></div></div>
  ${badges.check ? `<div class="alert"><b>${badges.check} line(s) to check</b>: ${Number(pc.n) ? `${n0(pc.n)} payment(s) to confirm, ` : ''}${n0(c.review)} package order(s) to choose, ${n0(c.flagged)} flagged by the AI check, ${n0(c.no_rate)} without rate. <a href="#check">Open To check</a></div>` : ''}
  <div class="kpis">
    <div class="y"><small>Market due (customers owe)</small><strong>${n0(d.market_due)} SAR</strong></div>
    <div><small>Sale today</small><strong>${n0(t.sale_sar)} SAR</strong><span class="mute" style="font-size:13px">${n0(t.sale_pkr)} PKR</span></div>
    <div><small>Collected today</small><strong>${n0(t.collected_sar)} SAR</strong></div>
    <div><small>Vendor purchase</small><strong>${t.vendor_pkr == null ? '<span class="mute">not posted</span>' : n0(t.vendor_purchase_sar) + ' SAR'}</strong></div>
    <div><small>Gross profit today</small><strong class="${cls(t.gross_profit_sar)}">${n0(t.gross_profit_sar)} SAR</strong></div>
    <div><small>Owed to vendor</small><strong>${n0(t.vendor_balance_sar)} SAR</strong></div>
    <div><small>Agent cash in hand</small><strong class="${Math.abs(t.agent_cash_sar) > 5 ? 'bad' : ''}">${n0(t.agent_cash_sar)} SAR</strong></div>
    <div><small>Open questions</small><strong>${n0(d.open_questions)}</strong></div>
  </div>
  <div class="grid2"><div>
    <h3 style="margin-bottom:10px">Day by day</h3>
    ${table([{ t: 'Day', f: (r) => dshow(r.business_date) }, { t: 'Sale SAR', n: 1, f: (r) => n0(r.sale_sar) }, { t: 'Collected', n: 1, f: (r) => n0(r.collected_sar) },
      { t: 'Vendor SAR', n: 1, f: (r) => n0(r.vendor_purchase_sar) }, { t: 'Expenses', n: 1, f: (r) => n0(r.expenses_sar) },
      { t: 'Net profit', n: 1, f: (r) => n0(r.net_profit_sar), c: (r) => cls(r.net_profit_sar) }, { t: 'Market due', n: 1, f: (r) => n0(r.market_due_sar) }], d.days)}
    <h3 style="margin:24px 0 10px">Net profit, last ${chart.length} days</h3>
    ${chart.map((r) => `<div style="display:grid;grid-template-columns:5em minmax(0,1fr) 6em;gap:8px;align-items:center;font-size:14px;padding:3px 0"><span>${dshow(r.business_date)}</span><i style="display:block;height:14px;background:${Number(r.net_profit_sar) < 0 ? 'var(--bad)' : 'var(--ink)'};width:${Math.abs(Number(r.net_profit_sar) || 0) / max * 100}%"></i><span class="n" style="text-align:right">${n0(r.net_profit_sar)}</span></div>`).join('')}
  </div><div>
    <h3 style="margin-bottom:10px">Biggest dues</h3>
    ${table([{ t: 'Customer', f: (r) => `${esc(r.code)} ${esc(r.customer)}<br><span class="mute">${esc(r.area || '')}</span>` }, { t: 'Due SAR', n: 1, f: (r) => n0(r.balance_due_sar) }], d.top, { click: 1 })}
  </div></div>`;
};
V.dashboard.after = (el) => {
  $('[data-add]', el).onclick = () => addTx();
  $$('tr.click', el).forEach((tr) => tr.onclick = () => location.hash = 'ledger-' + tr.querySelector('td').textContent.trim().split(' ')[0]);
};

V.ledger = async (arg) => {
  await needCustomers();
  const sel = arg || CUSTOMERS[0]?.code || 'V01';
  const opts = `<option value="V01" ${sel === 'V01' ? 'selected' : ''}>V01 Mohsin (vendor)</option>` + custOpts(sel);
  const top = `<div class="head"><h2>Ledger</h2><span class="mute">Every transaction with its own rate · running balance</span></div>
    <div class="row noprint" style="margin-bottom:16px"><div><label for="lsel">Customer or vendor</label><select id="lsel">${opts}</select></div>
    <div class="btns">${sel !== 'V01' ? '<button class="y" data-share>Share</button><button class="ghost" data-add>+ Add</button><button class="ghost" data-credit>+ Credit</button><button class="ghost" data-debit>+ Debit</button><button class="ghost" data-open>Correct opening due</button><button class="ghost" data-rate>Change rate</button>' : ''}<button class="ghost" data-print>Print</button></div></div>`;
  return top + `<div class="khata">${sel === 'V01' ? await vendorKhata('V01') : await customerKhata(sel)}</div>`;
};
V.ledger.after = (el) => {
  const s = $('#lsel', el), code = s.value;
  s.onchange = () => location.hash = 'ledger-' + s.value;
  $('[data-print]', el).onclick = () => { try { window.print(); } catch { } };
  if ($('[data-share]', el)) $('[data-share]', el).onclick = () => shareStatement(code);
  if ($('[data-add]', el)) $('[data-add]', el).onclick = () => addTx(code);
  if ($('[data-rate]', el)) $('[data-rate]', el).onclick = () => changeRate(code);
  if ($('[data-credit]', el)) $('[data-credit]', el).onclick = () => creditDebit(code, 'credit');
  if ($('[data-debit]', el)) $('[data-debit]', el).onclick = () => creditDebit(code, 'debit');
  if ($('[data-open]', el)) $('[data-open]', el).onclick = () => openingDue(code);
  $$('[data-tx]', el).forEach((b) => b.onclick = () => editTx(V.ledger.tx[b.dataset.tx]));
  $$('[data-vrate]', el).forEach((b) => b.onclick = () => vendorRate(b.dataset.vrate, b.dataset.cur));
};

function changeRate(code) {
  modal('Change customer rate', `
    <form id="fr"><div class="row"><div><label for="rr">New rate (PKR per SAR)</label><input id="rr" type="number" step="0.01" inputmode="decimal" required></div></div>
    <div class="row"><div><label for="rd">From date</label><input id="rd" type="date" value="${today()}" required></div><div><label for="rt">From time</label><input id="rt" type="time" value="${nowTime()}" required></div></div>
    <label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="ra"> Also re-price transactions already in the ledger from that time</label>
    <p class="mute" style="font-size:13px">Normally leave this off: the new rate is used for new transactions only, and old lines keep the rate they had. Lines with a special rate are never changed.</p>
    <div style="margin-top:14px"><button type="submit">Save rate</button></div></form>`, (b) => {
    $('#fr', b).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => {
      const r = await api('set_rate', { code, rate: $('#rr', b).value, from_date: $('#rd', b).value, from_time: $('#rt', b).value, apply_existing: $('#ra', b).checked });
      dlg.close(); toast(`Rate saved${r.applied_to_existing_lines ? `, ${r.applied_to_existing_lines} line(s) re-priced` : ''}`); render();
    }); };
  });
}
function vendorRate(date, cur) {
  modal(`Vendor rate · ${dshow(date)}`, `
    <form id="fv"><label for="vr">Vendor rate (PKR per SAR)</label><input id="vr" type="number" step="0.01" value="${esc(cur || '')}" required>
    <label for="vn">Note</label><input id="vn" maxlength="200" placeholder="why it is different">
    <div class="btns" style="margin-top:14px"><button type="submit">Save</button><button type="button" class="ghost" id="vclr">Use the rate from his statement</button></div></form>`, (b) => {
    $('#fv', b).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { await api('set_vendor_rate', { date, rate: $('#vr', b).value, note: $('#vn', b).value }); dlg.close(); toast('Vendor rate saved'); render(); }); };
    $('#vclr', b).onclick = () => busy(null, async () => { await api('set_vendor_rate', { date, clear: true }); dlg.close(); toast('Back to statement rate'); render(); });
  });
}

// Package prices of one customer, closed until the button is pressed. Labels come as "Jazz Monthly Monthly Social":
// split into network, period and name, without saying the period twice. Lists, not tables: the khata hides table columns on phones.
function planPrices(plan) {
  if (!plan.length) return '';
  const nets = new Map();
  for (const p of plan) {
    const label = String(p.label || '').trim();
    const m = label.match(/^(\S+) (Daily|Weekly|Monthly|Yearly) (.+)$/i) || [null, label.split(' ')[0], '', label.split(' ').slice(1).join(' ') || label];
    const [, net, per, full] = m;
    const name = per && full.toLowerCase().startsWith(per.toLowerCase() + ' ') ? full.slice(per.length + 1) : full;
    if (!nets.has(net)) nets.set(net, new Map());
    const g = nets.get(net); if (!g.has(per)) g.set(per, []);
    g.get(per).push({ name, price: p.price_sar });
  }
  const list = ([per, rows]) => `<h4>${esc(per || 'Other')}</h4><ul>${rows.map((r) => `<li><span>${esc(r.name)}</span><b>${n2(r.price)}</b></li>`).join('')}</ul>`;
  return `<details class="plan"><summary><span class="shut">Show package prices (${plan.length})</span><span class="open">Hide package prices</span></summary>
      <p class="mute">${plan[0].plan_name ? esc(plan[0].plan_name) + ' · ' : ''}prices in SAR</p>
      <div class="nets">${[...nets].map(([net, g]) => `<section><h3>${esc(net)}</h3>${[...g].map(list).join('')}</section>`).join('')}</div></details>`;
}

async function customerKhata(code) {
  const [d, tr] = await Promise.all([api('ledger', { code }), api('trace_customer', { code }).catch(() => [])]);
  const TR = {}; tr.forEach((x) => { TR[x.tx_id] = x; });
  const c = d.info, lines = [], txs = [];
  let bal = Number(c.opening_balance) || 0;
  lines.push({ k: 'open', d: d.days[0]?.business_date, t: 'Opening due on 22 Dec (team list)', bal });
  const rec = d.receipts.map((x) => ({ ...x, used: false }));
  const dates = [...new Set([...d.days.map((x) => d10(x.business_date)), ...d.tx.map((x) => d10(x.business_date))])].sort();
  for (const dk of dates) {
    const day = d.days.find((x) => d10(x.business_date) === dk) || {};
    const items = [
      ...d.tx.filter((t) => d10(t.business_date) === dk).map((t) => ({ ...t, sortT: t.time })),
      ...d.payments.filter((p) => d10(p.business_date) === dk).map((p) => ({ k: 'pay', time: p.time, sortT: p.time, sar: p.sar })),
    ].sort((a, b) => String(a.sortT).localeCompare(String(b.sortT)));
    let cnt = 0;
    for (const it of items) {
      if (it.k === 'pay') { bal -= Number(it.sar); lines.push({ k: 'pay', d: dk, time: it.time, t: 'Cash paid to agent A01', cr: Number(it.sar), bal }); continue; }
      const live = it.status === 'active';
      if (live && it.sar != null) bal += Number(it.sar);
      if (live) cnt++;
      const m = it.kind === 'transfer' && live ? rec.find((x) => !x.used && d10(x.business_date) === dk && Number(x.pkr) === Number(it.pkr)) : null;
      if (m) m.used = true;
      txs.push(it);
      const isCr = it.kind === 'adjustment' && Number(it.sar) < 0;
      lines.push({ k: 'tx', d: dk, time: it.time, tx: it, i: txs.length - 1, ok: !!m, pkr: it.kind === 'transfer' ? it.pkr : null, rate: it.kind === 'transfer' ? it.rate : null, dr: live && !isCr ? it.sar : null, cr: live && isCr ? -Number(it.sar) : null, bal });
    }
    if (day.business_date) { bal = Number(day.balance_sar); lines.push({ k: 'day', d: dk, t: `Day total · ${cnt} lines`, pkr: day.pkr, dr: day.sar, cr: day.paid_sar, bal }); }
  }
  V.ledger.tx = txs;
  const sale = sum(lines.filter((l) => l.k === 'day'), 'dr'), paid = sum(lines.filter((l) => l.k === 'day'), 'cr');
  const flagged = txs.filter((t) => t.status === 'active' && (t.ai_flag || (t.kind === 'transfer' && t.rate == null) || t.status === 'review')).length + txs.filter((t) => t.status === 'review').length;
  const det = (l) => {
    const pre = `<span class="lm">${dshow(l.d)}${l.time ? ' ' + esc(l.time) : ''} · </span>`;
    if (l.k !== 'tx') return pre + (l.k === 'pay' ? esc(l.t) : `<b>${esc(l.t)}</b>`) + (l.k === 'day' && l.pkr ? `<span class="lm"><br>${n0(l.pkr)} PKR</span>` : '');
    const t = l.tx;
    let s = t.kind === 'package' ? `Package: ${t.package ? esc(t.package) + ' ×' + esc(t.qty) : '<span class="bad">choose package</span>'} <span class="mute">${esc(String(t.text || '').slice(0, 60))}</span>`
      : t.kind === 'adjustment' ? `${Number(t.sar) < 0 ? '<b>Debit</b>' : '<b>Credit</b>'}: ${esc(String(t.text || t.note || '').replace(/^(Credit|Debit): /, ''))}` : esc(String(t.text || '').replace(/\s+/g, ' ').slice(0, 80));
    if (t.wallet) s += ` <span class="pill">${esc(t.wallet)}</span>`;
    if (t.source === 'portal') s += ' <span class="pill">added</span>';
    if (t.special_rate) s += ' <span class="pill y">special rate</span>';
    if (t.edited_by && t.source !== 'portal') s += ' <span class="pill">fixed</span>';
    if (t.status === 'pending') s += ' <span class="pill y" title="not in the balance until the vendor receipt confirms it">⏳ waiting for vendor receipt</span>';
    if (l.ok) s += ' <span class="good" title="receipt picture read and matches">✓</span>';
    if (t.kind === 'transfer' && t.rate == null && t.status === 'active') s += ' <span class="pill r">no rate</span>';
    if (t.ai_flag && t.status === 'active' && !t.edited_by) s += `<br><span class="bad" style="font-size:13px">AI check: ${esc(t.ai_flag)}${t.ai_suggested_pkr ? ` (suggests ${n0(t.ai_suggested_pkr)})` : ''}</span>`;
    if (t.note && t.edited_by) s += `<br><span class="mute" style="font-size:13px">${esc(t.note)}</span>`;
    if (l.pkr) s += `<span class="lm"><br>${n0(l.pkr)} PKR ÷ ${esc(l.rate ?? '?')}</span>`;
    if (t.kind === 'transfer' && t.status === 'active') {
      const x = TR[t.id];
      if (x && x.cr_status) s += `<span class="lm"><br>↳ Our receipt: ${x.cr_status === 'match' ? '<span class="good">receipt ✓</span>' : x.cr_status === 'differs' ? `<span class="bad">receipt shows ${n0(x.cr_pkr)} PKR</span>` : `<span class="mute">receipt unclear (${n0(x.cr_pkr)})</span>`}</span>`;
      if (x && x.vendor_at) s += `<span class="lm"><br>↳ Vendor: <b>${esc(x.group_name || '')}</b> (${esc(x.vendor_code || '')}) ${ts(x.vendor_at).split(', ').pop()}${x.receipt_at ? ' · <span class="good">vendor receipt ✓</span>' : ' · <span class="bad">no vendor receipt yet</span>'}${x.matched_by === 'account (amount differs)' && x.vendor_pkr ? ` · <span class="bad">vendor amount ${n0(x.vendor_pkr)}</span>` : ''}</span>`;
      else s += `<span class="lm"><br>↳ <span class="mute">not found in a vendor group yet</span></span>`;
    }
    return pre + s + ` <button class="ghost sm noprint" data-tx="${l.i}">Edit</button>`;
  };
  const hist = d.rates.slice(0, 5).map((r) => `${Number(r.rate_per_sar)} from ${ts(r.valid_from)}`).join(' · ');
  return `<div class="box info">
      <div><small class="mute">Customer</small><div><b>${esc(c.code)} ${esc(c.name)}</b></div></div>
      <div><small class="mute">Area</small><div>${esc(c.area || '-')}</div></div>
      <div><small class="mute">WhatsApp group</small><div>${esc(c.group_name || '-')}${c.participants ? ` · ${esc(c.participants)} members` : ''}</div></div>
      <div><small class="mute">Rate now</small><div>${c.rate ? Number(c.rate) + ' PKR per SAR' : '<span class="bad">not set</span>'}</div></div>
      <div style="grid-column:1/-1"><small class="mute">Rate history</small><div style="font-size:14px">${esc(hist || '-')}</div></div>
      ${planPrices(d.plan)}
    </div>
    <div class="kpis"><div><small>Opening due 22 Dec</small><strong>${n0(c.opening_balance)} SAR</strong></div><div><small>Credit (customer entries)</small><strong>${n0(sale)} SAR</strong></div>
      <div><small>Debit (paid)</small><strong>${n0(paid)} SAR</strong></div><div class="y"><small>Remaining due</small><strong>${n0(bal)} SAR</strong></div></div>
    ${flagged ? `<div class="alert">${flagged} line(s) need a look (yellow). Tap <b>Edit</b> to fix the amount, set a special rate or remove a line that is not a transfer.</div>` : ''}` +
    table([
      { t: 'Date', f: (l) => l.k === 'day' || l.k === 'open' ? `<b>${dshow(l.d)}</b>` : dshow(l.d), c: () => 'ld' }, { t: 'Time', f: (l) => esc(l.time || ''), c: () => 'ld' },
      { t: 'Details', f: det }, { t: 'PKR', n: 1, f: (l) => l.pkr ? (l.k === 'day' ? `<b>${n0(l.pkr)}</b>` : n0(l.pkr)) : '' },
      { t: 'Rate', n: 1, f: (l) => l.rate ?? '' },
      { t: 'Credit SAR', n: 1, f: (l) => l.dr != null && l.dr !== '' ? (l.k === 'day' ? `<b>${n2(l.dr)}</b>` : n2(l.dr)) : '' },
      { t: 'Debit SAR (paid)', n: 1, f: (l) => l.cr ? (l.k === 'day' ? `<b>${n2(l.cr)}</b>` : n2(l.cr)) : '' },
      { t: 'Balance SAR', n: 1, f: (l) => l.k === 'day' || l.k === 'open' ? `<b>${n2(l.bal)}</b>` : `<span class="mute">${n2(l.bal)}</span>` },
    ], [...lines].reverse(), { stack: false, rowCls: (l) => l.k === 'day' || l.k === 'open' ? 'dayrow' : l.k === 'tx' && l.tx.status === 'void' ? 'void' : l.k === 'tx' && (l.tx.status === 'review' || (l.tx.ai_flag && !l.tx.edited_by) || (l.tx.kind === 'transfer' && l.tx.rate == null)) ? 'flag' : '',
      foot: ['', '', 'Total', '', '', n2(sale), n2(paid), n2(bal)] }) +
    `<p class="mute" style="font-size:13px">Newest on top. Each transfer: PKR ÷ the customer's rate at that moment = SAR. A later rate change does not change old lines. ✓ = receipt picture read and matches.</p>`;
}

async function vendorKhata(code) {
  const v = await api('vendor_khata', { code });
  if (v.statements_only) {
    const rows = [...v.days].reverse();
    return `<div class="box"><b>${esc(v.vendor.code)} ${esc(v.vendor.name)} · statements</b><div class="mute" style="font-size:14px">Balances read from the statements this vendor posts in his groups. Newest on top.</div></div>` +
      table([{ t: 'Day', f: (r) => dshow(r.business_date) }, { t: 'Group', f: (r) => esc(r.group_name || '-') }, { t: 'Paid SAR', n: 1, f: (r) => r.paid_sar ? n2(r.paid_sar) : '' },
        { t: 'Purchase PKR', n: 1, f: (r) => r.purchase_pkr ? n0(r.purchase_pkr) : '' }, { t: 'Rate', n: 1, f: (r) => r.vendor_rate ?? '' },
        { t: 'Purchase SAR', n: 1, f: (r) => r.purchase_sar ? n2(r.purchase_sar) : '' }, { t: 'Balance SAR', n: 1, f: (r) => `<b>${n2(r.closing_sar)}</b>` }], rows,
        { empty: 'No statement from this vendor has been read yet. When he posts a balance statement in his group it will show here.' });
  }
  const lines = [];
  const start = d10(ME.ledger_start);
  const prev = v.days.filter((x) => d10(x.business_date) < start).pop();
  let bal = prev ? Number(prev.closing_sar) || 0 : 0;
  lines.push({ k: 'open', d: start, t: 'Opening: we owe vendor (last statement before 22 Dec)', bal });
  const dates = [...new Set([...v.transfers.map((t) => d10(t.business_date)), ...v.days.map((x) => d10(x.business_date)).filter((x) => x >= start)])].sort();
  for (const dk of dates) {
    const st = v.days.filter((x) => d10(x.business_date) === dk).pop();
    const rr = v.rates.find((x) => d10(x.business_date) === dk) || {};
    const rate = Number(rr.vendor_rate) || null;
    if (st && Number(st.paid_sar)) { bal -= Number(st.paid_sar); lines.push({ k: 'pay', d: dk, t: 'Paid to vendor (his statement)', dr: Number(st.paid_sar), bal }); }
    let pkrSum = 0, sarSum = 0, pkgSar = 0;
    for (const t of v.transfers.filter((x) => d10(x.business_date) === dk)) {
      let sar, txt;
      if (t.kind === 'package') { sar = t.vendor_cost_pkr && rate ? Number(t.vendor_cost_pkr) * Number(t.qty) / rate : 0; pkgSar += sar; txt = `${t.code} ${t.name} · package ${t.package || ''} ×${t.qty}${t.vendor_cost_pkr ? '' : ' (no vendor cost set)'}`; }
      else { sar = rate ? Number(t.pkr) / rate : 0; pkrSum += Number(t.pkr); txt = `${t.code} ${t.name} · ${String(t.text || '').replace(/\s+/g, ' ').slice(0, 50)}`; }
      sarSum += sar; bal += sar;
      lines.push({ k: 'tx', d: dk, time: t.time, t: txt, pkr: t.kind === 'transfer' ? t.pkr : null, rate, cr: sar, bal });
    }
    if (st && st.purchase_pkr != null) {
      const stSar = Number(st.purchase_sar) + Number(st.package_sar || 0);
      const adj = stSar - sarSum;
      if (Math.abs(adj) > 0.5) { bal += adj; lines.push({ k: 'adj', d: dk, t: `Difference with his statement: he says ${n0(st.purchase_pkr)} PKR + package ${n0(st.package_sar)} SAR, our transfers ${n0(pkrSum)} PKR`, cr: adj, bal, warn: Math.abs(adj) > 50 }); }
      if (st.closing_sar != null && Math.abs(Number(st.closing_sar) - bal) > 1) { lines.push({ k: 'adj', d: dk, t: `His closing balance ${n0(st.closing_sar)} SAR (difference ${n0(Number(st.closing_sar) - bal)})`, bal, warn: 1 }); bal = Number(st.closing_sar); }
      lines.push({ k: 'day', d: dk, t: `Day total · statement ${st.time || ''}`, pkr: st.purchase_pkr, rate, dr: Number(st.paid_sar) || null, cr: stSar, bal, vr: dk, cur: rate, ovr: rr.override_rate });
    } else lines.push({ k: 'day', d: dk, t: 'Day total so far · statement not posted yet', pkr: pkrSum, rate, cr: sarSum, bal, vr: dk, cur: rate, ovr: rr.override_rate });
  }
  const pur = sum(lines.filter((l) => l.k === 'day'), 'cr'), paid = sum(lines.filter((l) => l.k === 'day'), 'dr');
  return `<div class="box"><b>V01 Mohsin · Rates and payments</b><div class="mute" style="font-size:14px">Every customer transfer at the vendor's rate that day = SAR we owe him. Packages at the vendor cost set in Packages. Day totals come from his statement. Tap the rate on a day total to change the vendor rate.</div></div>
    <div class="kpis"><div><small>Opening (we owe)</small><strong>${n0(lines[0].bal)} SAR</strong></div><div><small>Purchase (Cr)</small><strong>${n0(pur)} SAR</strong></div><div><small>Paid (Dr)</small><strong>${n0(paid)} SAR</strong></div>
      <div class="y"><small>We owe vendor now</small><strong>${n0(bal)} SAR</strong></div></div>` +
    table([
      { t: 'Date', f: (l) => l.k === 'day' || l.k === 'open' ? `<b>${dshow(l.d)}</b>` : dshow(l.d), c: () => 'ld' }, { t: 'Time', f: (l) => esc(l.time || ''), c: () => 'ld' },
      { t: 'Details', f: (l) => `<span class="lm">${dshow(l.d)}${l.time ? ' ' + esc(l.time) : ''} · </span>` + (l.k === 'day' || l.k === 'open' ? `<b>${esc(l.t)}</b>` : l.warn ? `<span class="bad">${esc(l.t)}</span>` : l.k === 'adj' ? `<span class="mute">${esc(l.t)}</span>` : esc(l.t))
          + (l.vr ? ` <button class="ghost sm noprint" data-vrate="${l.vr}" data-cur="${esc(l.cur ?? '')}">Rate ${esc(l.cur ?? '?')}${l.ovr ? ' (edited)' : ''}</button>` : '') + (l.pkr ? `<span class="lm"><br>${n0(l.pkr)} PKR ÷ ${esc(l.rate ?? '?')}</span>` : '') },
      { t: 'PKR', n: 1, f: (l) => l.pkr ? (l.k === 'day' ? `<b>${n0(l.pkr)}</b>` : n0(l.pkr)) : '' }, { t: 'Rate', n: 1, f: (l) => l.k === 'tx' || l.k === 'day' ? (l.rate ?? '') : '' },
      { t: 'Paid SAR (Dr)', n: 1, f: (l) => l.dr ? (l.k === 'day' ? `<b>${n2(l.dr)}</b>` : n2(l.dr)) : '' },
      { t: 'Purchase SAR (Cr)', n: 1, f: (l) => l.cr ? (l.k === 'day' ? `<b>${n2(l.cr)}</b>` : n2(l.cr)) : '' },
      { t: 'Balance SAR', n: 1, f: (l) => l.k === 'day' || l.k === 'open' ? `<b>${n2(l.bal)}</b>` : `<span class="mute">${n2(l.bal)}</span>` },
    ], [...lines].reverse(), { stack: false, rowCls: (l) => l.k === 'day' || l.k === 'open' ? 'dayrow' : l.warn ? 'flag' : '', foot: ['', '', 'Total', '', '', n2(paid), n2(pur), n2(bal)] });
}

// payment messages from the staff group and customer groups: the due goes down only after Confirm
const payBox = (pays) => `${table([{ t: 'When', f: (r) => `${dshow(r.date)} ${esc(r.time)}` },
    { t: 'Customer', f: (r) => r.code ? `${esc(r.code)} ${esc(r.name || '')}` : `<select data-pcode="${r.id}" aria-label="Customer" style="min-width:190px"><option value="">Choose customer (${esc(r.who || '?')})</option>${custOpts()}</select>` },
    { t: 'Message', f: (r) => `${esc(String(r.text || '').replace(/\s+/g, ' ').slice(0, 120))}<br><small class="mute">${r.source === 'staff' ? 'Staff group' : 'Customer group'}${r.both_groups ? ' · written in both groups' : ''}${r.sender ? ' · ' + esc(r.sender) : ''}</small>${r.warn ? `<br><span class="bad">${esc(r.warn)}</span>` : ''}` },
    { t: 'Due now', n: 1, f: (r) => r.due == null ? '' : n0(r.due) },
    { t: 'Paid SAR', n: 1, f: (r) => r.warn ? n2(r.sar) : `<input data-psar="${r.id}" type="number" min="0.01" step="0.01" inputmode="decimal" aria-label="Paid SAR" style="width:110px;text-align:right" value="${r.sar == null ? '' : Number(r.sar)}">` },
    { t: '', f: (r) => r.warn ? `<span class="noprint"><button class="sm" data-payundo="${r.id}">Undo my confirm</button></span>`
      : `<span class="noprint" style="white-space:nowrap"><button class="sm" data-payok="${r.id}">Confirm</button> <button class="ghost sm" data-payno="${r.id}">Not a payment</button></span>` }], pays)}`;

const PEND_HELP = 'Confirm it, Set aside if the check is wrong, Open to fix the amount, or Not valid to put a wrong one in the bin (Restore line brings it back).';
const MEDIA_HELP = 'Read by your own server. It may be a request that was never typed: add it, or mark it as not a request.';
const pendWarn = (r) => !!r.ai_flag || r.cr_status === 'differs' || r.cr_status === 'unclear';
const checkLines = (rows) => table([{ t: 'When', f: (r) => `${dshow(r.business_date)} ${esc(r.time)}` }, { t: 'Customer', f: (r) => `${esc(r.code)} ${esc(r.name)}` },
    { t: 'Message', f: (r) => esc(String(r.text || '').replace(/\s+/g, ' ').slice(0, 90)) },
    { t: 'Why', f: (r) => r.status === 'review' ? `${r.note && /package chosen/i.test(r.note) ? esc(r.note) : 'Package order: choose package'}${r.ai_flag ? `<br><span class="bad">${esc(r.ai_flag)}</span>` : ''}` : r.ai_flag ? `<span class="bad">${esc(r.ai_flag)}</span>${r.ai_suggested_pkr ? ` · suggests ${n0(r.ai_suggested_pkr)}` : ''}` : 'No rate for this customer at that time' },
    { t: 'PKR', n: 1, f: (r) => n0(r.pkr) }, { t: '', f: (r, i) => '' }], rows, { click: 1 });
const checkPend = (rows) => table([{ t: 'When', f: (r) => `${dshow(r.business_date)} ${esc(r.time)}<br><small class="mute">${esc(r.hours)} h ago</small>` }, { t: 'Customer', f: (r) => `${esc(r.code)} ${esc(r.name || '')}` },
    { t: 'Message', f: (r) => esc(String(r.text || '').replace(/\s+/g, ' ').slice(0, 90)) },
    { t: 'Why', f: (r) => r.ai_flag ? `<span class="bad">${esc(r.ai_flag)}</span>` : r.cr_status === 'unclear' ? `Receipt unclear (${n0(r.cr_pkr)} PKR)` : r.cr_status === 'differs' ? `<span class="bad">Receipt shows ${n0(r.cr_pkr)} PKR</span>` : 'No matching receipt yet' },
    { t: 'PKR', n: 1, f: (r) => n0(r.pkr) },
    { t: '', f: (r) => `<span class="noprint" style="white-space:nowrap"><button class="sm" data-pok="${r.id}">Confirm</button> <button class="ghost sm" data-pside="${r.id}" title="The check is wrong: count this transaction in the ledger">Set aside</button> <button class="ghost sm" data-pedit="${r.id}">Open</button> <button class="ghost sm" data-pbin="${r.id}" title="Wrong transaction: put it in the bin (can be restored)">Not valid</button></span>` }], rows);
const checkMedia = (rows) => table([{ t: 'When', f: (r) => `${dshow(r.date)} ${esc(r.time)}` }, { t: 'Customer', f: (r) => `${esc(r.code)} ${esc(r.name || '')}` },
    { t: 'Type', f: (r) => r.kind === 'voice' ? '🎤 Voice note' : r.kind === 'agent' ? '💵 Agent cash' : '🖼 Picture' },
    { t: 'What it says', f: (r) => `<span style="font-size:13px">${esc(String(r.read_text || '').replace(/\s+/g, ' ').slice(0, 220))}</span>${r.account ? `<br><small class="mute">Account: ${esc(r.account)}</small>` : ''}` },
    { t: 'Amount heard', n: 1, f: (r) => r.suggested_pkr ? n0(r.suggested_pkr) : '' },
    { t: '', f: (r, i) => r.kind === 'agent' ? `<span class="noprint"><button class="ghost sm" data-mno="${r.message_id}">Done (fixed by hand)</button></span>`
      : `<span class="noprint" style="white-space:nowrap"><button class="sm" data-madd="${r.message_id}">Add</button> <button class="ghost sm" data-mno="${r.message_id}">Not a request</button></span>` }], rows);

// To check: every open item is in exactly one category. One button per category, only the chosen list shows.
// "from" says which request fills the category: when that request fails the button shows "!" instead of a false 0.
const CHECK_CATS = [
  { k: 'pay', from: 'pays', t: 'Payments to confirm', h: "Payment messages found in the staff group and customer groups. The customer's due goes down only after you press Confirm.", draw: payBox },
  { k: 'pkg', from: 'rows', t: 'Package orders', h: 'Tap a line to choose the package.', is: (r) => r.status === 'review', draw: checkLines },
  { k: 'warn', from: 'rows', t: 'Ledger warnings', h: 'Already in the ledger, but the AI check or the receipt picture does not agree. Tap a line to open it.', is: (r) => r.status !== 'review' && r.ai_flag, draw: checkLines },
  { k: 'rate', from: 'rows', t: 'No rate', h: 'The customer had no rate at that time. Tap a line to open it.', is: (r) => r.status !== 'review' && !r.ai_flag, draw: checkLines },
  { k: 'wait', from: 'pend', t: 'No vendor receipt', h: `Not in the ledger yet: no matching receipt picture after 2 hours (same number, same amount, successful; 2-3 receipts that add up also count). ${PEND_HELP}`, is: (r) => !pendWarn(r), draw: checkPend },
  { k: 'pwarn', from: 'pend', t: 'Waiting, with a warning', h: `Not in the ledger yet, and the receipt is different or unclear, or the self-check found a problem. ${PEND_HELP}`, is: (r) => pendWarn(r), draw: checkPend },
  { k: 'voice', from: 'media', t: 'Voice notes', h: MEDIA_HELP, is: (r) => r.kind === 'voice', draw: checkMedia },
  { k: 'norq', from: 'media', t: 'Receipts without request', h: `The vendor sent a receipt, but no request for it is in the ledger. ${MEDIA_HELP}`, is: (r) => r.kind !== 'voice' && r.kind !== 'agent' && /^Vendor receipt/i.test(r.reason || ''), draw: checkMedia },
  { k: 'pic', from: 'media', t: 'Pictures and missed requests', h: MEDIA_HELP, is: (r) => r.kind !== 'voice' && r.kind !== 'agent' && !/^Vendor receipt/i.test(r.reason || ''), draw: checkMedia },
  { k: 'agent', from: 'media', t: 'Agent cash', h: 'Agent cash that is probably on the wrong customer. Fix it by hand, then press Done.', is: (r) => r.kind === 'agent', draw: checkMedia },
];
V.check = async () => {
  const or = (a) => api(a).catch(() => null);
  const [rows, media, pend, pays] = await Promise.all([api('to_check'), or('mreview_list'), or('pending_list'), or('pay_list')]);
  if (pays?.some((p) => !p.code)) await needCustomers();
  V.check.media = media || []; V.check.pend = pend || [];
  const src = { rows, media, pend, pays };
  const cats = V.check.cats = CHECK_CATS.map((c) => ({ ...c, rows: src[c.from] && (c.is ? src[c.from].filter(c.is) : src[c.from]) }));
  // the chosen category stays after Confirm, Add and so on; the first visit opens the first one with items
  if (!V.check.cat) V.check.cat = (cats.find((c) => c.rows?.length) || cats[0]).k;
  const on = (c) => c.k === V.check.cat, total = cats.reduce((x, c) => x + (c.rows?.length || 0), 0);
  return `<div class="head"><h2>To check</h2><span class="mute">${n0(total)} item(s) open. Choose a category.</span></div>
  <div class="cats noprint">${cats.map((c) => `<button type="button" class="ghost" data-cat="${c.k}" aria-pressed="${on(c)}"><span>${c.t}</span><b class="${c.rows ? '' : 'bad'}">${c.rows ? n0(c.rows.length) : '!'}</b></button>`).join('')}</div>
  <div class="btns noprint" style="margin-bottom:22px"><button class="y" data-add>+ Add missing transaction</button></div>
  ${cats.map((c) => `<section data-catlist="${c.k}"${on(c) ? '' : ' hidden'}><div class="head"><h3>${c.t}${c.rows ? ` (${n0(c.rows.length)})` : ''}</h3><span class="mute">${c.h}</span></div>
    ${!c.rows ? '<p class="bad">Could not load this list. Open this page again.</p>' : c.rows.length ? c.draw(c.rows) : '<p class="mute">Nothing here. 👍</p>'}</section>`).join('')}`;
};
V.check.after = (el) => {
  $$('[data-cat]', el).forEach((bt) => bt.onclick = () => { V.check.cat = bt.dataset.cat;
    $$('[data-cat]', el).forEach((x) => x.setAttribute('aria-pressed', x === bt));
    $$('[data-catlist]', el).forEach((x) => { x.hidden = x.dataset.catlist !== bt.dataset.cat; }); });
  $$('[data-payok]', el).forEach((bt) => bt.onclick = () => { const id = Number(bt.dataset.payok), sar = Number($(`[data-psar="${id}"]`, el).value), sel = $(`[data-pcode="${id}"]`, el);
    if (sel && !sel.value) return toast('Choose the customer first');
    if (!(sar > 0)) return toast('Type the amount in SAR first');
    busy(bt, async () => { await api('pay_confirm', { id, sar, code: sel ? sel.value : undefined }); toast('Confirmed: the due is lower now'); render(); }); });
  $$('[data-payno]', el).forEach((bt) => bt.onclick = () => {
    if (bt.dataset.sure !== '1') { bt.dataset.sure = '1'; bt.textContent = 'Tap again: not a payment'; return; }
    busy(bt, async () => { await api('pay_dismiss', { id: Number(bt.dataset.payno) }); toast('Taken off the list'); render(); }); });
  $$('[data-payundo]', el).forEach((bt) => bt.onclick = () => busy(bt, async () => { await api('pay_undo', { id: Number(bt.dataset.payundo) }); toast('Undone: the confirm is in the bin'); render(); }));
  $('[data-add]', el).onclick = () => addTx();
  $$('[data-pok]', el).forEach((bt) => bt.onclick = (e) => { e.stopPropagation();
    busy(bt, async () => { await api('pending_confirm', { id: Number(bt.dataset.pok), reason: 'confirmed by accountant (no matching vendor receipt)' }); toast('Confirmed: added to the ledger'); render(); }); });
  $$('[data-pside]', el).forEach((bt) => bt.onclick = (e) => { e.stopPropagation();
    busy(bt, async () => { await api('pending_confirm', { id: Number(bt.dataset.pside), decision: 'set_aside', reason: 'set aside by accountant: the receipt check was wrong, transaction is correct' }); toast('Set aside: counted in the ledger'); render(); }); });
  $$('[data-pbin]', el).forEach((bt) => bt.onclick = (e) => { e.stopPropagation();
    if (bt.dataset.sure !== '1') { bt.dataset.sure = '1'; bt.textContent = 'Tap again: to bin'; return; }
    busy(bt, async () => { await api('pending_confirm', { id: Number(bt.dataset.pbin), decision: 'not_valid', reason: 'not valid: wrong transaction (accountant)' }); toast('Put in the bin: not in the ledger. Restore line brings it back.'); render(); }); });
  $$('[data-pedit]', el).forEach((bt) => bt.onclick = (e) => { e.stopPropagation(); const r = V.check.pend.find((x) => String(x.id) === bt.dataset.pedit);
    editTx({ ...r, kind: 'transfer', status: 'pending', qty: 1 }); });
  $$('tr.click', el).forEach((tr) => tr.onclick = () => { const r = V.check.cats.find((c) => c.k === tr.closest('[data-catlist]').dataset.catlist).rows[tr.dataset.i]; editTx({ ...r, qty: 1 }); });
  $$('[data-madd]', el).forEach((bt) => bt.onclick = (e) => { e.stopPropagation(); const r = V.check.media.find((x) => String(x.message_id) === bt.dataset.madd);
    addTx(r.code, 'transfer', { date: r.date, time: r.time, pkr: r.suggested_pkr ? Math.round(r.suggested_pkr) : '', text: String(r.account || r.read_text || '').slice(0, 200),
      reason: r.kind === 'voice' ? 'customer asked in a voice note' : 'customer sent account details as a picture',
      after: async (added) => { await api('mreview_done', { message_id: r.message_id, result: 'added', tx_id: added && added.id }); } }); });
  $$('[data-mno]', el).forEach((bt) => bt.onclick = (e) => { e.stopPropagation(); const r = V.check.media.find((x) => String(x.message_id) === bt.dataset.mno);
    busy(bt, async () => { await api('mreview_done', { message_id: r.message_id, result: 'dismissed' }); toast(r.kind === 'agent' ? 'Marked as done' : 'Marked: not a request'); render(); }); });
};

V.customers = async () => {
  CUSTOMERS = await api('customers');
  const areas = [...new Set(CUSTOMERS.map((c) => c.area).filter(Boolean))].sort();
  return `<div class="head"><h2>Customers</h2><span class="mute">${CUSTOMERS.length} customers · tap one for the ledger</span></div>
  <div class="row noprint" style="margin-bottom:14px"><div><label for="cq">Search</label><input id="cq" placeholder="Code or name"></div>
    <div><label for="ca">Area</label><select id="ca"><option value="">All areas</option>${areas.map((a) => `<option>${esc(a)}</option>`).join('')}</select></div>
    <div><label for="cd">Show</label><select id="cd"><option value="">All customers</option><option value="due">Only with due</option></select></div></div><div id="clist"></div>`;
};
V.customers.after = () => {
  const draw = () => {
    const q = $('#cq').value.trim().toLowerCase(), a = $('#ca').value, due = $('#cd').value;
    const rows = CUSTOMERS.filter((c) => (!q || (c.code + ' ' + c.name).toLowerCase().includes(q)) && (!a || c.area === a) && (!due || Number(c.balance_due_sar) > 0.5));
    $('#clist').innerHTML = table([{ t: 'Code', k: 'code' }, { t: 'Customer', k: 'name' }, { t: 'Area', k: 'area' }, { t: 'Rate now', n: 1, f: (r) => r.rate ? Number(r.rate) : '<span class="bad">none</span>' },
      { t: 'Opening 22 Dec', n: 1, f: (r) => n0(r.opening_balance) }, { t: 'Credit SAR', n: 1, f: (r) => n0(r.total_sar) }, { t: 'Debit SAR (paid)', n: 1, f: (r) => n0(r.total_paid_sar) },
      { t: 'Due SAR', n: 1, f: (r) => `<b>${n0(r.balance_due_sar)}</b>`, c: (r) => cls(r.balance_due_sar) }], rows,
      { click: 1, foot: ['', 'Total', '', '', n0(sum(rows, 'opening_balance')), n0(sum(rows, 'total_sar')), n0(sum(rows, 'total_paid_sar')), n0(sum(rows, 'balance_due_sar'))] });
    $$('#clist tr.click').forEach((tr) => tr.onclick = () => location.hash = 'ledger-' + rows[tr.dataset.i].code);
  };
  ['cq', 'ca', 'cd'].forEach((i) => $('#' + i).oninput = draw); draw();
};

// ---------- Statement groups: one per vendor. Each statement group adds up the daily dues of the vendor groups linked to it, minus what we paid. ----------
V.vendor = async (arg) => {
  if (!arg) {
    const [d, vp] = await Promise.all([api('stmt_list'), api('vpay_list')]); V.vendor.list = d.list;
    // paid = what the accountant typed (before 2 Jan 2027: the vendor's own statement)
    d.list.forEach((v) => { v.paid = vp.paid.filter((p) => p.code === v.code).reduce((x, p) => x + Number(p.sar), 0); v.remaining = Number(v.opening || 0) + Number(v.due || 0) - v.paid; });
    const tot = (k) => d.list.reduce((x, v) => x + (Number(v[k]) || 0), 0);
    return `<div class="head"><h2>Statement groups</h2><span class="mute">One per vendor · it adds up all his vendor groups · tap to open</span></div>
    <div class="kpis"><div><small>Total due since ${dshow(d.start)}</small><strong>${n0(tot('opening') + tot('due'))} SAR</strong><small>old due ${n0(tot('opening'))} + groups ${n0(tot('due'))}</small></div>
      <div><small>Paid</small><strong>${n0(tot('paid'))} SAR</strong></div><div class="y"><small>Remaining due</small><strong>${n0(tot('remaining'))} SAR</strong></div></div>
    <div class="btns noprint" style="margin-bottom:12px"><button class="ghost" data-newv>+ New statement group</button><a class="pill" style="padding:8px 12px;text-decoration:none" href="#vgroups">Vendor groups →</a></div>` +
    table([{ t: 'Statement group', f: (v) => `<b>${esc(v.code)} ${esc(v.name)}</b><br><span class="mute" style="font-size:13px">${v.statement_group ? 'WhatsApp: ' + esc(v.statement_group) : 'no WhatsApp statement group linked'} · ${v.groups} vendor group(s)</span>` },
      { t: 'Rate', n: 1, f: (v) => v.rate ?? '' }, { t: 'Old due', n: 1, f: (v) => n0(v.opening) }, { t: 'Groups due', n: 1, f: (v) => n0(v.due) },
      { t: 'Paid', n: 1, f: (v) => n0(v.paid) },
      { t: 'Remaining due', n: 1, f: (v) => `<b>${n0(v.remaining)}</b>${v.his_remaining != null ? `<br><span class="mute" style="font-size:12px">his statement ${dshow(v.his_date)}: ${n0(v.his_remaining)}</span>` : ''}` }], d.list,
      { click: 1, foot: ['Total', '', n0(tot('opening')), n0(tot('due')), n0(tot('paid')), n0(tot('remaining'))] }) +
    `<p class="mute" style="font-size:13px">"Groups due" = the receipt pictures he sent in his vendor groups, at the vendor rate, plus his packages. Remaining due = old due + groups due − paid. Payments are typed by the accountant: open a vendor and press "Add payment".</p>`;
  }
  const [d, vp] = await Promise.all([api('stmt_detail', { code: arg }), api('vpay_list')]); V.vendor.d = d;
  const paidOn = (k) => vp.paid.filter((p) => p.code === d.vendor.code && p.d === k).reduce((x, p) => x + Number(p.sar), 0);
  const pays = vp.entries.filter((p) => p.code === d.vendor.code);
  const work = d.groups.filter((g) => !g.statement_only), stg = d.groups.filter((g) => g.statement_only);
  if (d.days.some((x) => x.dues.some((y) => y.gid === '__packages'))) work.push({ group_id: '__packages', group_name: 'Packages (at his package rates)' });
  let bal = d.opening; const rows = [];
  for (const day of d.days) {
    const due = day.dues.reduce((x, y) => x + Number(y.due || 0), 0), paid = paidOn(day.d);
    const open = bal; bal = Math.round((bal + due - paid) * 100) / 100;
    const hisTotal = day.statement ? Number(day.statement.purchase_sar || 0) + Number(day.statement.package_sar || 0) : null;
    rows.push({ ...day, open, due, paid, bal, his: day.statement?.closing_sar ?? null, hisOpen: day.statement?.opening_sar ?? null, hisTotal, gap: hisTotal != null ? hisTotal - due : null, pkr: day.dues.reduce((x, y) => x + Number(y.pkr || 0), 0) });
  }
  const T = (k) => rows.reduce((x, r) => x + (Number(r[k]) || 0), 0);
  const lastHis = [...rows].reverse().find((r) => r.his != null), found = T('hisTotal') ? Math.round(T('due') / T('hisTotal') * 100) : null;
  return `<div class="head"><h2><a href="#vendor">Statement groups</a> › ${esc(d.vendor.code)} ${esc(d.vendor.name)}</h2>
    <span class="mute">${stg.length ? 'WhatsApp statement group: ' + stg.map((g) => esc(g.group_name)).join(', ') : 'No WhatsApp statement group linked yet'}</span></div>
  <div class="kpis"><div><small>Old due ${dshow(d.days[0]?.d)}</small><strong>${n0(d.opening)} SAR</strong></div>
    <div><small>His total (all groups)</small><strong>${T('hisTotal') ? n0(T('hisTotal')) + ' SAR' : '-'}</strong><small>${found != null ? `our vendor ledger: ${n0(T('due'))} SAR (${found}%)` : `groups due ${n0(T('due'))} SAR`}</small></div>
    <div><small>Paid</small><strong>${n0(T('paid'))} SAR</strong></div>
    <div class="y"><small>Remaining due</small><strong>${n0(bal)} SAR</strong>${lastHis ? `<small>his statement ${dshow(lastHis.d)}: ${n0(lastHis.his)}</small>` : ''}</div></div>
  <div class="btns noprint" style="margin-bottom:12px"><button class="sm" data-vpay="${esc(d.vendor.code)}">+ Add payment</button><button class="ghost sm" data-renv>Rename</button><button class="ghost sm" data-full>Full ledger</button></div>
  <h3 style="margin:0 0 10px">Daily statement</h3>` +
  table([{ t: 'Day', f: (r) => dshow(r.d) }, { t: 'Rate', n: 1, f: (r) => r.rate ?? '' }, { t: 'Old due', n: 1, f: (r) => n0(r.open) },
    ...work.map((g) => ({ t: esc(g.group_name), n: 1, f: (r) => { const x = r.dues.find((y) => y.gid === g.group_id); return x ? (g.group_id === '__packages' ? n0(x.due) : `<a href="#vgroup-${encodeURIComponent(g.group_id)}">${n0(x.due)}</a>`) : ''; } })),
    { t: 'Groups total', n: 1, f: (r) => `<b>${n0(r.due)}</b>` },
    { t: 'His total today', n: 1, f: (r) => r.hisTotal != null ? n0(r.hisTotal) : '' },
    { t: 'Difference', n: 1, f: (r) => r.gap == null ? '' : `<span class="${Math.abs(r.gap) > 5 ? 'bad' : 'good'}">${n0(r.gap)}</span>` },
    { t: 'Paid', n: 1, f: (r) => n0(r.paid) },
    { t: 'Remaining due', n: 1, f: (r) => `<b>${n0(r.bal)}</b>${r.his != null ? `<br><span class="mute" style="font-size:12px">his: ${n0(r.his)}</span>` : ''}` }],
    [...rows].reverse(), { foot: ['Total', '', '', ...work.map((g) => n0(rows.reduce((x, r) => x + Number((r.dues.find((y) => y.gid === g.group_id) || {}).due || 0), 0))), n0(T('due')), n0(T('hisTotal')), n0(T('gap')), n0(T('paid')), n0(bal)] }) +
  `<p class="mute" style="font-size:13px">Each group's daily due = the receipt pictures the vendor sent there that day ÷ the vendor rate (tap a number to open that group's ledger). "His total today" is what his statement charges for all groups.
    "Difference" = his total − our vendor ledger. Remaining due = old due + groups total − paid. Paid amounts before 2 Jan come from his statement; from 2 Jan only what the accountant typed counts.</p>
  <h3 style="margin:24px 0 10px">Payments to this vendor</h3>` +
  table([{ t: 'Day', f: (p) => dshow(p.d) }, { t: 'SAR', n: 1, f: (p) => p.status === 'confirmed' ? n2(p.sar) : `<s>${n2(p.sar)}</s>` }, { t: 'How', f: (p) => esc(p.method) }, { t: 'Note', f: (p) => esc(p.notes || '') },
    { t: 'By', f: (p) => esc(String(p.created_by || '').replace('portal:', '')) }, { t: '', f: (p) => p.status === 'confirmed' ? `<button class="ghost sm noprint" data-vcancel="${esc(p.id)}">Cancel</button>` : '<span class="bad">cancelled</span>' }], pays, { empty: 'No payment typed yet.' }) + `
  <div id="fullledger"></div>`;
};
V.vendor.after = (el) => {
  if (!V.vendor.d) { /* list */ }
  const code = location.hash.split('-')[1] ? decodeURIComponent(location.hash.slice(1).split('-').slice(1).join('-')) : '';
  if (!code) {
    $$('tr.click', el).forEach((tr) => tr.onclick = () => location.hash = 'vendor-' + V.vendor.list[tr.dataset.i].code);
    $('[data-newv]', el).onclick = () => modal('New statement group', `<form id="fnv"><label for="vn">Vendor name</label><input id="vn" maxlength="80" required>
      <p class="mute" style="font-size:13px">Then on Vendor groups: set his WhatsApp statement group and link his vendor groups to it.</p>
      <div style="margin-top:14px"><button type="submit">Create</button></div></form>`, (b) => {
      $('#fnv', b).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { const r = await api('vendor_save', { name: $('#vn', b).value }); dlg.close(); toast('Statement group ' + r.code + ' created'); location.hash = 'vgroups'; }); };
    });
    return;
  }
  V.vendor.d = null;
  $('[data-vpay]', el).onclick = () => { const key = crypto.randomUUID(); modal('Payment to vendor', `<form id="fvp"><div class="row"><div><label for="vpd">Date</label><input id="vpd" type="date" value="${today()}" max="${today()}" required></div>
      <div><label for="vps">Paid (SAR)</label><input id="vps" type="number" min="0.01" step="0.01" inputmode="decimal" required></div></div>
      <label for="vpm">How</label><select id="vpm"><option value="cash">Cash</option><option value="bank">Bank</option><option value="wallet">Wallet</option><option value="other">Other</option></select>
      <label for="vpn">Note</label><input id="vpn" maxlength="300"><div style="margin-top:14px"><button type="submit">Save payment</button></div></form>`, (b) => {
    $('#fvp', b).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { await api('vpay_add', { code, date: $('#vpd', b).value, sar: $('#vps', b).value, method: $('#vpm', b).value, note: $('#vpn', b).value, key }); dlg.close(); toast('Payment saved'); render(); }); };
  }); };
  $$('[data-vcancel]', el).forEach((x) => x.onclick = () => modal('Cancel payment', `<form id="fvc"><p>The payment stays in the list but is not counted.</p><label for="vcr">Reason</label><input id="vcr" maxlength="200" required>
    <div style="margin-top:14px"><button type="submit">Cancel payment</button></div></form>`, (b) => {
    $('#fvc', b).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { await api('vpay_cancel', { id: x.dataset.vcancel, reason: $('#vcr', b).value }); dlg.close(); toast('Payment cancelled'); render(); }); };
  }));
  const fl = $('[data-full]', el); if (fl) fl.onclick = () => busy(fl, async () => { $('#fullledger', el).innerHTML = `<h3 style="margin:24px 0 10px">Full ledger</h3><div class="khata">${await vendorKhata(code)}</div>`;
    $$('[data-vrate]', el).forEach((b) => b.onclick = () => vendorRate(b.dataset.vrate, b.dataset.cur)); $('#fullledger', el).scrollIntoView({ behavior: 'smooth' }); });
  $('[data-renv]', el).onclick = () => modal('Rename', `<form id="frv"><label for="vn2">Name</label><input id="vn2" maxlength="80" required>
    <div style="margin-top:14px"><button type="submit">Save</button></div></form>`, (b) => {
    $('#frv', b).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { await api('vendor_save', { code, name: $('#vn2', b).value }); dlg.close(); toast('Saved'); render(); }); };
  });
};

// ---------- Vendor groups: every working group on its own, each linked to one statement group ----------
V.vgroups = async () => {
  const [gs, sl] = await Promise.all([api('vgroup_list'), api('stmt_list')]); V.vgroups.d = { gs, sl: sl.list };
  const owner = ME?.role === 'owner';
  const opts = (sel) => `<option value="">— not linked —</option>${sl.list.map((v) => `<option value="${esc(v.code)}" ${sel === v.code ? 'selected' : ''}>${esc(v.code)} ${esc(v.name)}</option>`).join('')}`;
  const work = gs.filter((g) => !g.statement_only), stmt = gs.filter((g) => g.statement_only);
  const loose = work.filter((g) => !g.vendor_code), linked = work.filter((g) => g.vendor_code);
  const row = (g) => owner ? `<div class="btns noprint"><select data-lk="${esc(g.group_id)}" aria-label="Statement group for ${esc(g.group_name)}">${opts(g.vendor_code)}</select>
      <button class="ghost sm" data-st="${esc(g.group_id)}" title="This WhatsApp group is a vendor's statement group (totals, paid, remaining)">It is a statement group</button></div>` : esc(g.vendor_code || '');
  const cols = [{ t: 'Vendor group', f: (g) => `<a href="#vgroup-${encodeURIComponent(g.group_id)}"><b>${esc(g.group_name)}</b></a>` },
    { t: 'Today due', n: 1, f: (g) => n0(g.due_today) }, { t: 'Transactions', n: 1, f: (g) => n0(g.tx) }, { t: 'PKR', n: 1, f: (g) => n0(g.pkr) },
    { t: 'Total due SAR', n: 1, f: (g) => `<b>${n0(g.due)}</b>` }, { t: 'Statement group', f: row }];
  return `<div class="head"><h2>Vendor groups</h2><span class="mute">Each WhatsApp vendor group has its own ledger · tap a group to open it</span></div>
  <div class="kpis"><div><small>Vendor groups</small><strong>${work.length}</strong></div><div class="y"><small>Due today, all groups</small><strong>${n0(sum(work, 'due_today'))} SAR</strong></div>
    <div><small>Not linked to a statement group</small><strong class="${loose.length ? 'bad' : ''}">${loose.length}</strong></div></div>` +
  `<h3 style="margin:0 0 10px">Linked to a statement group</h3>` + table(cols, linked, { empty: 'None yet.', foot: ['Total', n0(sum(linked, 'due_today')), n0(sum(linked, 'tx')), n0(sum(linked, 'pkr')), n0(sum(linked, 'due')), ''] }) +
  (loose.length ? `<h3 style="margin:24px 0 10px">Not linked yet</h3><p class="mute" style="font-size:14px">Choose the statement group each of these belongs to.</p>` + table(cols, loose) : '') +
  `<h3 style="margin:24px 0 10px">Statement groups on WhatsApp</h3><p class="mute" style="font-size:14px">These only carry the vendor's totals (rate, total, paid, remaining). They have no ledger of their own.</p>` +
  table([{ t: 'WhatsApp group', f: (g) => esc(g.group_name) }, { t: 'Statement of', f: (g) => `${esc(g.vendor_code || '')} ${esc(g.vendor || '')}` },
    { t: '', f: (g) => owner ? `<button class="ghost sm noprint" data-unst="${esc(g.group_id)}" data-code="${esc(g.vendor_code || '')}">Make it a vendor group</button>` : '' }], stmt, { empty: 'None yet.' });
};
V.vgroups.after = (el) => {
  $$('[data-lk]', el).forEach((s2) => s2.onchange = () => busy(s2, async () => { await api('link_group', { group_id: s2.dataset.lk, code: s2.value || null }); toast(s2.value ? 'Linked to ' + s2.value : 'Unlinked'); render(); }));
  $$('[data-st]', el).forEach((b) => b.onclick = () => { const sel = $(`[data-lk="${CSS.escape(b.dataset.st)}"]`, el);
    if (!sel.value) return toast('First choose whose statement group it is (the list on the left)');
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to confirm'; return; }
    busy(b, async () => { await api('set_statement_group', { group_id: b.dataset.st, code: sel.value }); toast('Set as statement group of ' + sel.value); render(); }); });
  $$('[data-unst]', el).forEach((b) => b.onclick = () => busy(b, async () => { await api('link_group', { group_id: b.dataset.unst, code: b.dataset.code || null }); toast('Now a vendor group'); render(); }));
};

// ---------- one vendor group: its own ledger, like a customer ledger ----------
V.vgroup = async (arg) => {
  const d = await api('vgroup_ledger', { group_id: arg }); const g = d.group;
  const days = {}; d.tx.forEach((t) => { (days[t.d] = days[t.d] || { tx: [], miss: [] }).tx.push(t); }); d.missing.forEach((m) => { (days[m.d] = days[m.d] || { tx: [], miss: [] }).miss.push(m); });
  const keys = Object.keys(days).sort().reverse(); const lines = [];
  for (const k of keys) {
    const x = days[k], due = x.tx.reduce((a, t) => a + Number(t.due || 0), 0), pkr = x.tx.reduce((a, t) => a + Number(t.pkr || 0), 0);
    lines.push({ k: 'day', d: k, pkr, due, n: x.tx.length, miss: x.miss.length, rate: x.tx[0]?.rate });
    const all = [...x.tx.map((t) => ({ k: 'tx', ...t })), ...x.miss.map((m) => ({ k: 'miss', ...m }))].sort((a, b) => (b.time || '').localeCompare(a.time || ''));
    lines.push(...all);
  }
  const totDue = d.tx.reduce((a, t) => a + Number(t.due || 0), 0);
  return `<div class="head"><h2><a href="#vgroups">Vendor groups</a> › ${esc(g.group_name)}</h2>
    <span class="mute">${g.vendor_code ? `Linked to statement group <a href="#vendor-${esc(g.vendor_code)}">${esc(g.vendor_code)} ${esc(g.vendor || '')}</a>` : '<span class="bad">Not linked to a statement group</span>'}</span></div>
  <div class="kpis"><div><small>Transactions</small><strong>${n0(d.tx.length)}</strong></div><div><small>PKR</small><strong>${n0(sum(d.tx, 'pkr'))}</strong></div>
    <div class="y"><small>Total due (at vendor rate)</small><strong>${n0(totDue)} SAR</strong></div>
    <div><small>Receipts to check (not counted)</small><strong class="${d.missing.length ? 'bad' : ''}">${d.missing.length}</strong></div></div>
  <div class="btns noprint" style="margin-bottom:10px"><button class="ghost sm" id="vgp">Print</button></div>` +
  table([{ t: 'Time', f: (l) => l.k === 'day' ? `<b>${dshow(l.d)}</b>` : esc(l.time || '') },
    { t: 'Customer', f: (l) => l.k === 'day' ? `<b>Day total · ${l.n} transaction(s)${l.miss ? ` · <span class="bad">${l.miss} to check</span>` : ''}</b>` : l.k === 'tx' ? (l.code ? `<a href="#ledger-${esc(l.code)}">${esc(l.code)} ${esc(l.customer || '')}</a>` : '<span class="mute">customer not linked yet</span>') : '<span class="bad">to check</span>' },
    { t: 'Details', f: (l) => l.k === 'day' ? '' : `<span style="font-size:14px">${esc(l.text || '')}</span>${l.k === 'tx' && l.matched_by === 'account (amount differs)' && l.vendor_pkr ? ` <span class="pill r">group shows ${n0(l.vendor_pkr)}</span>` : ''}` },
    { t: 'PKR', n: 1, f: (l) => l.k === 'miss' ? n0(l.amt) : `${l.k === 'day' ? '<b>' : ''}${n0(l.pkr)}${l.k === 'day' ? '</b>' : ''}` },
    { t: 'Vendor rate', n: 1, f: (l) => l.k === 'miss' ? '' : (l.rate ?? '') },
    { t: 'Due SAR', n: 1, f: (l) => l.k === 'day' ? `<b>${n2(l.due)}</b>` : l.k === 'tx' ? n2(l.due) : '' },
    { t: 'Receipt', f: (l) => l.k === 'tx' ? (l.receipt_at ? '<span class="good">✓</span>' : '<span class="mute">-</span>') : '' }], lines,
    { stack: false, rowCls: (l) => l.k === 'day' ? 'dayrow' : l.k === 'miss' ? 'flag' : '', empty: 'No transactions yet.', foot: ['', 'Total', '', n0(sum(d.tx, 'pkr')), '', n2(totDue), ''] }) +
  `<p class="mute" style="font-size:13px">Each row is one receipt picture the vendor sent in this group. Due SAR = PKR ÷ vendor rate of that day. Yellow rows are receipts with an unclear amount: they are not counted until someone checks them.</p>`;
};
V.vgroup.after = () => { $('#vgp').onclick = () => print(); };

V.agent = async (arg) => {
  V.agent.code = arg;
  if (!arg) {
    const list = await api('agents'); V.agent.list = list;
    return `<div class="head"><h2>Agents</h2><span class="mute">Collection agents · tap one to see all details</span></div>
    <div class="kpis"><div><small>Collected since 22 Dec</small><strong>${n0(sum(list, 'collected_sar'))} SAR</strong></div><div><small>Collected today</small><strong>${n0(sum(list, 'today_sar'))} SAR</strong></div>
      <div class="y"><small>Cash with agents now</small><strong>${n0(sum(list, 'cash_in_hand_sar'))} SAR</strong></div></div>` +
    (ME?.role === 'owner' ? `<div class="btns noprint" style="margin-bottom:12px"><button class="ghost" data-newa>+ New agent</button></div>` : '') +
    table([{ t: 'Agent', f: (a) => `<b>${esc(a.code)} ${esc(a.name)}</b>` }, { t: 'Today SAR', n: 1, f: (a) => n0(a.today_sar) }, { t: 'Collected SAR', n: 1, f: (a) => n0(a.collected_sar) },
      { t: 'Handed over SAR', n: 1, f: (a) => n0(a.handed_over_sar) }, { t: 'Cash in hand', n: 1, f: (a) => `<b>${n0(a.cash_in_hand_sar)}</b>`, c: (a) => Math.abs(a.cash_in_hand_sar) > 5 ? 'bad' : 'good' }], list,
      { click: 1, empty: 'No agents yet.', foot: ['Total', n0(sum(list, 'today_sar')), n0(sum(list, 'collected_sar')), n0(sum(list, 'handed_over_sar')), n0(sum(list, 'cash_in_hand_sar'))] });
  }
  const d = await api('agent', { code: arg }); V.agent.d = d;
  return `<div class="head"><h2><a href="#agent">Agents</a> › ${esc(d.agent.code)} ${esc(d.agent.name)}</h2><span class="mute">should hold 0 at day end · newest on top</span></div>
  <div class="box noprint"><h3>Cash received from the agent</h3><p class="mute" style="font-size:14px;margin:4px 0 0">What you counted is the official handover for that day (it replaces what the agent wrote).</p>
    <form id="fcr" class="row"><div><label for="cd1">Date</label><input id="cd1" type="date" value="${today()}" required></div><div><label for="ct1">Time</label><input id="ct1" type="time" value="${nowTime()}"></div>
    <div><label for="ca1">Amount SAR</label><input id="ca1" type="number" step="0.01" min="0.01" required></div><div style="flex-basis:220px"><label for="cn1">Note</label><input id="cn1" maxlength="200" placeholder="e.g. received by Kashif"></div><button type="submit">Save</button></form></div>
  ${table([{ t: 'Day', f: (r) => dshow(r.business_date) }, { t: 'Payments', n: 1, k: 'payments' }, { t: 'Collected SAR', n: 1, f: (r) => n0(r.collected_sar) },
    { t: 'Agent wrote handover', n: 1, f: (r) => n0(r.agent_posted_sar) }, { t: 'You received', n: 1, f: (r) => r.received_sar == null ? '<span class="mute">-</span>' : n0(r.received_sar) },
    { t: 'Cash in hand', n: 1, f: (r) => `<b>${n0(r.cash_in_hand_sar)}</b>`, c: (r) => Math.abs(r.cash_in_hand_sar) > 5 ? 'bad' : 'good' }], d.days)}
  <h3 style="margin:24px 0 10px">Received entries</h3>
  ${table([{ t: 'Day', f: (r) => `${dshow(r.business_date)} ${esc(r.time || '')}` }, { t: 'SAR', n: 1, f: (r) => n0(r.amount) }, { t: 'Type', f: (r) => r.status === 'received' ? 'counted by accountant' : r.status },
    { t: 'By', f: (r) => esc(String(r.confirmed_by || '').replace('portal:', '')) }, { t: 'Note', k: 'note' },
    { t: '', f: (r) => isOwner() && String(r.confirmed_by || '').startsWith('portal:') ? `<button class="ghost sm" data-del="${esc(r.id)}">Delete</button>` : '' }], d.received, { empty: 'No entries yet.' })}
  <h3 style="margin:24px 0 10px">Agent group lines</h3><div class="row noprint" style="margin-bottom:10px"><div><label for="aq">Search</label><input id="aq"></div></div><div id="alines"></div>`;
};
V.agent.after = (el) => {
  if (!V.agent.code) {
    $$('tr.click', el).forEach((tr) => tr.onclick = () => location.hash = 'agent-' + V.agent.list[tr.dataset.i].code);
    const na = $('[data-newa]', el); if (na) na.onclick = () => modal('New collection agent', `<form id="fna"><label for="an">Agent name</label><input id="an" maxlength="80" required>
      <p class="mute" style="font-size:13px">Then put his WhatsApp group under him on the Vendors page (Groups not under a vendor → Move to → the agent).</p>
      <div style="margin-top:14px"><button type="submit">Create</button></div></form>`, (b) => {
      $('#fna', b).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { const r = await api('agent_save', { name: $('#an', b).value }); dlg.close(); toast('Agent ' + r.code + ' created'); render(); }); };
    });
    return;
  }
  const d = V.agent.d;
  $('#fcr').onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { await api('cash_received', { agent: d.agent.code, date: $('#cd1').value, time: $('#ct1').value, amount: $('#ca1').value, note: $('#cn1').value }); toast('Saved'); render(); }); };
  $$('[data-del]').forEach((b) => b.onclick = () => { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again'; return; } busy(b, async () => { await api('cash_received_delete', { id: b.dataset.del }); toast('Deleted'); render(); }); });
  const draw = () => { const q = $('#aq').value.trim().toLowerCase(); const rows = d.lines.filter((r) => !q || `${r.name} ${r.code} ${r.customer_name}`.toLowerCase().includes(q));
    $('#alines').innerHTML = table([{ t: 'Day', f: (r) => dshow(r.business_date) }, { t: 'Time', k: 'time' }, { t: 'Type', f: (r) => ({ collected: 'paid', due: 'due posted', handover: 'handover' }[r.line_type] || r.line_type) },
      { t: 'Name', k: 'name' }, { t: 'Customer', f: (r) => r.code ? `${esc(r.code)} ${esc(r.customer_name)}` : (r.line_type === 'collected' ? '<span class="bad">not matched</span>' : '') }, { t: 'SAR', n: 1, f: (r) => n0(r.sar) }], rows.slice(0, 300)); };
  $('#aq').oninput = draw; draw();
};

// ----- packages: 1) categories + products  2) rate plans (customer SAR / vendor PKR) with all products, assigned to customers or vendors -----
V.packages = async (arg) => {
  const d = await api('packages'); V.packages.d = d; V.packages.arg = arg; PACKAGES = d.list.filter((p) => p.active);
  const tabs = `<div class="btns noprint" style="margin-bottom:14px"><a class="pill ${!arg ? 'y' : ''}" href="#packages" style="padding:8px 14px">1 · Categories & products</a>
    <a class="pill ${arg && arg !== 'products' ? 'y' : ''}" href="#packages-plans" style="padding:8px 14px">2 · Rate plans</a></div>`;
  const vname = (c) => { const v = d.vendors.find((x) => x.code === c); return v ? `${v.code} ${v.name}` : c; };
  if (!arg) {
    const cats = d.categories;
    return `<div class="head"><h2>PK packages</h2><span class="mute">First make categories, then add products under them. Prices are set in rate plans.</span></div>${tabs}
    <div class="box noprint"><h3>New category</h3><form id="fcat" class="row"><div style="flex-basis:220px"><label for="cnm">Category name</label><input id="cnm" maxlength="60" placeholder="e.g. Jazz monthly" required></div><button type="submit">Add category</button></form></div>
    <div class="box noprint"><h3>Add or change a product</h3>
      ${cats.length ? `<form id="fpk" class="row"><input type="hidden" id="pid">
        <div><label for="pct">Category</label><select id="pct">${cats.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
        <div style="flex-basis:200px"><label for="pnm">Product name</label><input id="pnm" maxlength="80" placeholder="e.g. 200GB 30 days" required></div>
        <div><label for="pvd">Supplied by</label><select id="pvd">${d.vendors.map((v) => `<option value="${esc(v.code)}">${esc(v.code)} ${esc(v.name)}</option>`).join('')}</select></div>
        <div style="flex-basis:200px"><label for="pdt">Details</label><input id="pdt" maxlength="200"></div><button type="submit">Save product</button></form>`
      : '<p class="mute">Add a category first.</p>'}</div>
    ${cats.length ? cats.map((c) => { const items = d.list.filter((p) => p.category_id === c.id);
      return `<h3 style="margin:20px 0 8px">${esc(c.name)} <span class="mute" style="font-size:14px">· ${items.length} product(s)</span> <button class="ghost sm noprint" data-cre="${c.id}">Rename</button></h3>` +
        table([{ t: 'Product', k: 'name' }, { t: 'Details', k: 'details' }, { t: 'Supplied by', f: (r) => esc(vname(r.vendor_code)) }, { t: 'Active', f: (r) => r.active ? 'yes' : '<span class="mute">no</span>' },
          { t: '', f: (r) => `<button class="ghost sm noprint" data-pe="${r.id}">Edit</button> <button class="ghost sm noprint" data-pa="${r.id}">${r.active ? 'Stop' : 'Start'}</button>` }], items, { empty: 'No products in this category yet.' }); }).join('')
      : '<p class="mute">No categories yet. Start with "New category" above.</p>'}
    ${d.list.filter((p) => !p.category_id).length ? '<h3 style="margin:20px 0 8px">Without category</h3>' + table([{ t: 'Product', f: (r) => esc(r.label) }, { t: '', f: (r) => `<button class="ghost sm" data-pe="${r.id}">Edit</button>` }], d.list.filter((p) => !p.category_id)) : ''}`;
  }
  if (arg === 'plans') {
    const row = (kind) => table([{ t: 'Rate plan', f: (r) => `<b>${esc(r.name)}</b>${r.active ? '' : ' <span class="pill">stopped</span>'}` },
      { t: 'Products priced', n: 1, f: (r) => d.prices.filter((x) => x.plan_id === r.id).length + ' / ' + PACKAGES.length },
      { t: kind === 'vendor' ? 'Vendors' : 'Customers', n: 1, f: (r) => kind === 'vendor' ? esc(r.vendors || '-') : r.customers }], d.plans.filter((p) => p.kind === kind),
      { click: 1, empty: kind === 'vendor' ? 'No vendor plan yet.' : 'No customer plan yet.' });
    return `<div class="head"><h2>Rate plans</h2><span class="mute">A plan lists every product with its price. Make as many as you need and give each plan to customers or vendors.</span></div>${tabs}
    ${PACKAGES.length ? '' : '<div class="alert">Add your products first (tab 1), then make plans.</div>'}
    <div class="box noprint"><form id="fnp" class="row"><div style="flex-basis:200px"><label for="npn">New plan name</label><input id="npn" maxlength="60" placeholder="e.g. Wholesale A" required></div>
      <div><label for="npk">For</label><select id="npk"><option value="customer">Customers (price in SAR)</option><option value="vendor">Vendor (cost in PKR)</option></select></div><button type="submit">Create plan</button></form></div>
    <h3 style="margin:18px 0 8px">Customer plans (SAR)</h3>${row('customer')}
    <h3 style="margin:22px 0 8px">Vendor plans (PKR)</h3>${row('vendor')}
    <p class="mute" style="font-size:13px">When a package order comes in a customer group, its SAR price comes from that customer's plan. The vendor cost is the vendor plan's PKR price ÷ the vendor rate of that day, and goes in the vendor ledger and profit. Changing a price later does not change old lines.</p>`;
  }
  const plan = d.plans.find((p) => String(p.id) === String(arg)); if (!plan) return tabs + '<p class="bad">Plan not found.</p>';
  const vend = plan.kind === 'vendor', cur = vend ? 'PKR' : 'SAR';
  const priceOf = (pid) => d.prices.find((x) => x.plan_id === plan.id && x.package_id === pid)?.price;
  const who = vend ? d.vendors : d.customers;
  return `<div class="head"><h2><a href="#packages-plans">Rate plans</a> › ${esc(plan.name)}</h2><span class="mute">${vend ? 'Vendor plan · cost in PKR' : 'Customer plan · price in SAR'}</span></div>${tabs}
    <div class="btns noprint" style="margin-bottom:12px"><button class="ghost" data-pren>Rename</button></div>
    <form id="fpr">${d.categories.map((c) => { const items = PACKAGES.filter((p) => p.category_id === c.id); if (!items.length) return '';
      return `<h3 style="margin:16px 0 8px">${esc(c.name)}</h3><div class="scroll"><table><thead><tr><th>Product</th><th class="n">Price ${cur}</th></tr></thead><tbody>${items.map((p) =>
        `<tr><td>${esc(p.name)}${p.details ? ` <span class="mute" style="font-size:13px">${esc(p.details)}</span>` : ''}</td><td class="n"><input class="pp" data-pk="${p.id}" type="number" step="${vend ? '1' : '0.01'}" min="0" value="${priceOf(p.id) ?? ''}" style="max-width:130px;text-align:right"></td></tr>`).join('')}</tbody></table></div>`; }).join('')
      || '<p class="mute">No products yet.</p>'}
      <div class="btns" style="margin-top:12px"><button type="submit" class="y">Save all prices</button><span class="mute" style="font-size:13px">Leave a box empty to take that product out of this plan.</span></div></form>
    <h3 style="margin:26px 0 8px">Give this plan to ${vend ? 'vendors' : 'customers'}</h3>
    <div class="row noprint" style="margin-bottom:8px">${vend ? '' : '<div><label for="asq">Search</label><input id="asq"></div>'}<div class="btns"><button class="ghost sm" type="button" data-all>Select all</button><button class="ghost sm" type="button" data-none>Select none</button></div></div>
    <div id="aslist" class="box" style="max-height:340px;overflow:auto">${who.map((c) => `<label class="ck" data-s="${esc((c.code + ' ' + c.name + ' ' + (c.area || '')).toLowerCase())}" style="display:flex;gap:10px;align-items:center;padding:6px 0">
      <input type="checkbox" value="${esc(c.code)}" ${c.package_plan_id === plan.id ? 'checked' : ''}> ${esc(c.code)} ${esc(c.name)}
      <span class="mute" style="font-size:13px">${c.package_plan_id && c.package_plan_id !== plan.id ? 'now: ' + esc(d.plans.find((x) => x.id === c.package_plan_id)?.name || '') : ''}</span></label>`).join('')}</div>
    <div class="btns" style="margin-top:10px"><button class="y" data-assign>Give plan to ticked</button><button class="ghost" data-unassign>Take plan off ticked</button></div>`;
};
V.packages.after = (el) => {
  const d = V.packages.d, arg = V.packages.arg;
  if (!arg) {
    $('#fcat').onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { await api('category_save', { name: $('#cnm').value }); toast('Category added'); render(); }); };
    if ($('#fpk')) $('#fpk').onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => {
      await api('package_save', { id: $('#pid').value || undefined, category_id: $('#pct').value, name: $('#pnm').value, vendor_code: $('#pvd').value, details: $('#pdt').value }); PACKAGES = null; toast('Product saved'); render(); }); };
    $$('[data-pe]', el).forEach((b) => b.onclick = () => { const p = d.list.find((x) => String(x.id) === b.dataset.pe);
      $('#pid').value = p.id; if (p.category_id) $('#pct').value = p.category_id; $('#pnm').value = p.name; $('#pvd').value = p.vendor_code || 'V01'; $('#pdt').value = p.details || ''; $('#pnm').focus(); });
    $$('[data-pa]', el).forEach((b) => b.onclick = () => { const p = d.list.find((x) => String(x.id) === b.dataset.pa);
      busy(b, async () => { await api('package_save', { id: p.id, category_id: p.category_id, name: p.name, vendor_code: p.vendor_code, details: p.details, active: !p.active }); PACKAGES = null; toast(p.active ? 'Product stopped' : 'Product started'); render(); }); });
    $$('[data-cre]', el).forEach((b) => b.onclick = () => { const c = d.categories.find((x) => String(x.id) === b.dataset.cre);
      modal('Rename category', `<form id="frc"><label for="rcn">Name</label><input id="rcn" maxlength="60" required value="${esc(c.name)}"><div style="margin-top:14px"><button type="submit">Save</button></div></form>`, (m) => {
        $('#frc', m).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { await api('category_save', { id: c.id, name: $('#rcn', m).value }); dlg.close(); toast('Saved'); render(); }); }; }); });
    return;
  }
  if (arg === 'plans') {
    $('#fnp').onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { const r = await api('plan_save', { name: $('#npn').value, kind: $('#npk').value }); toast('Plan created: now add prices'); location.hash = 'packages-' + r.id; }); };
    const tables = $$('table', el); const lists = [d.plans.filter((p) => p.kind === 'customer'), d.plans.filter((p) => p.kind === 'vendor')];
    tables.forEach((tb, i) => $$('tr.click', tb).forEach((tr) => tr.onclick = () => location.hash = 'packages-' + lists[i][tr.dataset.i].id));
    return;
  }
  const plan = d.plans.find((p) => String(p.id) === String(arg)); if (!plan) return;
  $('#fpr').onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => {
    const prices = $$('.pp', el).map((i) => ({ package_id: i.dataset.pk, price: i.value }));
    const r = await api('plan_prices_save', { plan_id: plan.id, prices }); toast(r.changed ? `${r.changed} price(s) saved` : 'Nothing changed'); render(); }); };
  $('[data-pren]', el).onclick = () => modal('Rename plan', `<form id="frp"><label for="rpn">Name</label><input id="rpn" maxlength="60" required value="${esc(plan.name)}"><div style="margin-top:14px"><button type="submit">Save</button></div></form>`, (m) => {
    $('#frp', m).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { await api('plan_save', { id: plan.id, name: $('#rpn', m).value, kind: plan.kind }); dlg.close(); toast('Saved'); render(); }); }; });
  const boxes = () => $$('#aslist input[type=checkbox]');
  if ($('#asq')) $('#asq').oninput = () => { const q = $('#asq').value.trim().toLowerCase(); $$('#aslist .ck').forEach((l) => l.hidden = !!q && !l.dataset.s.includes(q)); };
  $('[data-all]', el).onclick = () => boxes().forEach((b) => { if (!b.closest('.ck').hidden) b.checked = true; });
  $('[data-none]', el).onclick = () => boxes().forEach((b) => b.checked = false);
  const ticked = () => boxes().filter((b) => b.checked).map((b) => b.value);
  const target = plan.kind === 'vendor' ? 'vendor' : 'customer';
  $('[data-assign]', el).onclick = (e) => { const codes = ticked(); if (!codes.length) return toast('Tick at least one');
    busy(e.target, async () => { const r = await api('plan_assign', { plan_id: plan.id, codes, target }); toast(`Plan given to ${r.assigned}`); render(); }); };
  $('[data-unassign]', el).onclick = (e) => { const codes = ticked().filter((c) => (plan.kind === 'vendor' ? d.vendors : d.customers).find((x) => x.code === c)?.package_plan_id === plan.id);
    if (!codes.length) return toast('Tick who has this plan');
    busy(e.target, async () => { await api('plan_assign', { plan_id: null, codes, target }); toast('Plan taken off'); render(); }); };
};

// ---------- Reports (owner): position + profit - expenses for any period ----------
let RF = { preset: 'month', group: 'day', from: '', to: '' };
const isoDay = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
function rangeOf(preset) {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Riyadh' })), y = now.getFullYear(), m = now.getMonth();
  const d = (yy, mm, dd) => isoDay(new Date(yy, mm, dd));
  if (preset === 'today') return [isoDay(now), isoDay(now)];
  if (preset === 'yesterday') { const t = new Date(now); t.setDate(t.getDate() - 1); return [isoDay(t), isoDay(t)]; }
  if (preset === '7d') { const t = new Date(now); t.setDate(t.getDate() - 6); return [isoDay(t), isoDay(now)]; }
  if (preset === 'month') return [d(y, m, 1), isoDay(now)];
  if (preset === 'lastmonth') return [d(y, m - 1, 1), d(y, m, 0)];
  if (preset === 'year') return [d(y, 0, 1), isoDay(now)];
  if (preset === 'all') return ['', ''];
  return [RF.from, RF.to];
}
V.reports = async () => {
  const [from, to] = RF.preset === 'custom' ? [RF.from, RF.to] : rangeOf(RF.preset);
  const d = await api('report', { from, to, group: RF.group });
  const P = d.position, T = d.totals, label = (x) => RF.group === 'month' ? new Date(x + '-01T12:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : dshow(x);
  const presets = [['today', 'Today'], ['yesterday', 'Yesterday'], ['7d', 'Last 7 days'], ['month', 'This month'], ['lastmonth', 'Last month'], ['year', 'This year'], ['all', 'All'], ['custom', 'Custom']];
  const diff = Number(P.difference_sar);
  return `<div class="head"><h2>Reports</h2><span class="mute">${dshow(d.from)} – ${dshow(d.to)}${d.from === d.ledger_start ? ' (books start ' + dshow(d.ledger_start) + ')' : ''}</span></div>
  <div class="box noprint" style="margin-bottom:18px">
    <div class="btns" style="margin-bottom:10px">${presets.map(([k, t]) => `<button class="${RF.preset === k ? '' : 'ghost'} sm" data-rp="${k}">${t}</button>`).join('')}</div>
    <form id="rf" class="row" ${RF.preset === 'custom' ? '' : 'hidden'}><div><label for="rfrom">From</label><input id="rfrom" type="date" value="${esc(d.from)}" min="${esc(d.ledger_start)}"></div>
      <div><label for="rto">To</label><input id="rto" type="date" value="${esc(d.to)}" min="${esc(d.ledger_start)}"></div><button type="submit">Show</button></form>
    <div class="btns" style="margin-top:6px"><span class="mute" style="align-self:center">Show by:</span><button class="${RF.group === 'day' ? '' : 'ghost'} sm" data-rg="day">Day</button><button class="${RF.group === 'month' ? '' : 'ghost'} sm" data-rg="month">Month</button>
      <button class="ghost sm" id="rprint" style="margin-left:auto">Print / PDF</button></div>
  </div>
  <h3 style="margin:0 0 10px">Position on ${dshow(P.as_of)}</h3>
  <div class="kpis">
    <div><small>Customers owe us</small><strong>${n0(P.customers_owe_sar)} SAR</strong></div>
    <div><small>We owe vendors (pending)</small><strong>${n0(P.vendors_pending_sar)} SAR</strong></div>
    <div class="y"><small>Difference (customers − vendors)</small><strong>${diff < 0 ? '−' : ''}${n0(Math.abs(diff))} SAR</strong></div>
    <div><small>Cash with agents</small><strong>${n0(P.agent_cash_sar)} SAR</strong></div>
  </div>
  <p class="mute" style="font-size:13px;margin-top:-14px">${diff >= 0 ? 'Customers owe you more than you owe vendors' : 'You owe vendors more than customers owe you'} by ${n0(Math.abs(diff))} SAR.
    ${d.vendors_without_statement.length ? `Vendors without a statement yet (counted as 0): ${esc(d.vendors_without_statement.join(', '))}.` : ''}</p>
  <h3 style="margin:22px 0 10px">Profit for this period</h3>
  <div class="kpis">
    <div><small>Sale</small><strong>${n0(T.sale_sar)} SAR</strong><small>${n0(T.pkr)} PKR sent</small></div>
    <div><small>Collected from customers</small><strong>${n0(T.collected_sar)} SAR</strong></div>
    <div><small>Gross profit</small><strong>${n2(T.gross_profit_sar)} SAR</strong></div>
    <div><small>Expenses</small><strong>${n2(T.expenses_sar)} SAR</strong></div>
    <div class="y"><small>Remaining profit (profit − expenses)</small><strong>${n2(T.net_profit_sar)} SAR</strong></div>
  </div>
  <h3 style="margin:22px 0 10px">By ${RF.group}</h3>
  ${table([{ t: RF.group === 'month' ? 'Month' : 'Day', f: (r) => label(r.period) }, { t: 'PKR sent', n: 1, f: (r) => n0(r.pkr) }, { t: 'Sale SAR', n: 1, f: (r) => n0(r.sale_sar) },
    { t: 'Collected', n: 1, f: (r) => n0(r.collected_sar) }, { t: 'Vendor purchase', n: 1, f: (r) => n0(r.vendor_purchase_sar) }, { t: 'Paid to vendor', n: 1, f: (r) => n0(r.paid_to_vendor_sar) },
    { t: 'Gross profit', n: 1, f: (r) => n2(r.gross_profit_sar), c: (r) => cls(r.gross_profit_sar) }, { t: 'Expenses', n: 1, f: (r) => n2(r.expenses_sar) },
    { t: 'Remaining profit', n: 1, f: (r) => `<b>${n2(r.net_profit_sar)}</b>`, c: (r) => cls(r.net_profit_sar) },
    { t: 'Customers owe (end)', n: 1, f: (r) => n0(r.market_due_end) }], d.rows,
    { empty: 'No data in this period.', foot: ['Total', n0(T.pkr), n0(T.sale_sar), n0(T.collected_sar), n0(T.vendor_purchase_sar), n0(T.paid_to_vendor_sar), n2(T.gross_profit_sar), n2(T.expenses_sar), n2(T.net_profit_sar), ''] })}
  <div class="grid2" style="margin-top:22px">
    <div><h3 style="margin:0 0 10px">Vendors pending on ${dshow(P.as_of)}</h3>
      ${table([{ t: 'Vendor', f: (r) => `${esc(r.code)} ${esc(r.name)}` }, { t: 'Statement date', f: (r) => r.business_date ? dshow(r.business_date) : '<span class="mute">no statement</span>' },
        { t: 'We owe SAR', n: 1, f: (r) => r.closing_sar == null ? '' : n0(r.closing_sar) }], d.vendors, { foot: ['Total', '', n0(P.vendors_pending_sar)] })}
      <h3 style="margin:22px 0 10px">Expenses by category</h3>
      ${table([{ t: 'Category', k: 'category' }, { t: 'Entries', n: 1, k: 'n' }, { t: 'SAR', n: 1, f: (r) => n2(r.amount) }], d.expenses_by_category, { empty: 'No expenses in this period.', foot: ['Total', '', n2(T.expenses_sar)] })}</div>
    <div><h3 style="margin:0 0 10px">Biggest customer dues on ${dshow(P.as_of)}</h3>
      ${table([{ t: 'Customer', f: (r) => `<a href="#ledger-${esc(r.code)}">${esc(r.code)} ${esc(r.name)}</a>${r.area ? `<br><span class="mute">${esc(r.area)}</span>` : ''}` }, { t: 'Due SAR', n: 1, f: (r) => n0(r.due) }], d.top_dues)}</div>
  </div>`;
};
V.reports.after = () => {
  $$('[data-rp]').forEach((b) => b.onclick = () => { RF.preset = b.dataset.rp; if (RF.preset === 'custom') { $('#rf').hidden = false; return; } render(); });
  $$('[data-rg]').forEach((b) => b.onclick = () => { RF.group = b.dataset.rg; render(); });
  $('#rf').onsubmit = (e) => { e.preventDefault(); RF.preset = 'custom'; RF.from = $('#rfrom').value; RF.to = $('#rto').value; render(); };
  $('#rprint').onclick = () => print();
};

V.profit = async () => {
  const d = await api('profit');
  return `<div class="head"><h2>Profit</h2><span class="mute">Profit = vendor rate − customer rate. Example: vendor 73.8, customer 72.8 → 1 PKR profit on every SAR.</span></div>
  ${table([{ t: 'Day', f: (r) => dshow(r.business_date) }, { t: 'PKR sent', n: 1, f: (r) => n0(r.pkr) }, { t: 'Vendor rate', n: 1, f: (r) => r.vendor_rate ?? '' },
    { t: 'Sale SAR', n: 1, f: (r) => n0(r.sale_sar) }, { t: 'Cost SAR', n: 1, f: (r) => n0(r.cost_sar) }, { t: 'Profit PKR', n: 1, f: (r) => n0(r.profit_pkr) },
    { t: 'Profit SAR', n: 1, f: (r) => n2(r.gross_profit_sar), c: (r) => cls(r.gross_profit_sar) }, { t: 'Expenses', n: 1, f: (r) => n2(r.expenses_sar) },
    { t: 'Net SAR', n: 1, f: (r) => `<b>${n2(r.net_profit_sar)}</b>`, c: (r) => cls(r.net_profit_sar) }], d.days,
    { foot: ['Total', n0(sum(d.days, 'pkr')), '', n0(sum(d.days, 'sale_sar')), n0(sum(d.days, 'cost_sar')), n0(sum(d.days, 'profit_pkr')), n2(sum(d.days, 'gross_profit_sar')), n2(sum(d.days, 'expenses_sar')), n2(sum(d.days, 'net_profit_sar'))] })}
  <h3 style="margin:24px 0 10px">Profit by customer since 22 Dec</h3>
  ${table([{ t: 'Customer', f: (r) => `${esc(r.code)} ${esc(r.customer)}` }, { t: 'PKR', n: 1, f: (r) => n0(r.pkr) }, { t: 'Customer rate', n: 1, f: (r) => r.customer_rate ?? '' },
    { t: 'Vendor rate', n: 1, f: (r) => r.vendor_rate ?? '' }, { t: 'Difference', n: 1, f: (r) => r.customer_rate && r.vendor_rate ? (Number(r.vendor_rate) - Number(r.customer_rate)).toFixed(2) : '' },
    { t: 'Profit PKR', n: 1, f: (r) => n0(r.profit_pkr) }, { t: 'Profit SAR', n: 1, f: (r) => `<b>${n2(r.profit_sar)}</b>`, c: (r) => cls(r.profit_sar) }], d.customers)}
  <p class="mute" style="font-size:13px">Profit SAR = what the customer pays (PKR ÷ his rate) − what the vendor charges (PKR ÷ vendor rate). Lines without a customer rate are left out until a rate is set.</p>`;
};

V.expenses = async () => {
  const rows = await api('expenses');
  return `<div class="head"><h2>Expenses</h2><span class="mute">Taken off profit on their day</span></div>
  <div class="box noprint"><form id="fex" class="row"><div><label for="exd">Date</label><input id="exd" type="date" value="${today()}" required></div>
    <div><label for="exc">Category</label><select id="exc"><option>Salary</option><option>Rent</option><option>Transport</option><option>Food</option><option>Mobile & internet</option><option>Bank charges</option><option>Other</option></select></div>
    <div><label for="exa">Amount SAR</label><input id="exa" type="number" step="0.01" min="0.01" required></div><div style="flex-basis:220px"><label for="exn">Note</label><input id="exn" maxlength="300"></div><button type="submit">Add</button></form></div>
  ${table([{ t: 'Day', f: (r) => dshow(r.business_date) }, { t: 'Category', k: 'category' }, { t: 'Note', k: 'description' }, { t: 'SAR', n: 1, f: (r) => n2(r.amount) },
    { t: 'By', f: (r) => esc(String(r.created_by || '').replace('portal:', '')) }, { t: '', f: (r) => isOwner() && String(r.created_by || '').startsWith('portal:') ? `<button class="ghost sm" data-del="${esc(r.id)}">Delete</button>` : '' }],
    rows, { empty: 'No expenses yet.', foot: ['Total', '', '', n2(sum(rows, 'amount')), '', ''] })}`;
};
V.expenses.after = () => {
  $('#fex').onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { await api('add_expense', { date: $('#exd').value, category: $('#exc').value, amount: $('#exa').value, description: $('#exn').value }); toast('Added'); render(); }); };
  $$('[data-del]').forEach((b) => b.onclick = () => { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again'; return; } busy(b, async () => { await api('delete_expense', { id: b.dataset.del }); toast('Deleted'); render(); }); });
};

V.rates = async () => {
  const rows = await api('rates'); CUSTOMERS = CUSTOMERS.length ? CUSTOMERS : rows;
  return `<div class="head"><h2>Rates</h2><span class="mute">Read automatically from "New Rate" messages in each group · a new rate applies from its time onward</span></div>
  ${table([{ t: 'Code', k: 'code' }, { t: 'Customer', k: 'name' }, { t: 'Area', k: 'area' }, { t: 'Rate', n: 1, f: (r) => r.rate ? `<b>${Number(r.rate)}</b>` : '<span class="bad">none</span>' },
    { t: 'Since', f: (r) => ts(r.valid_from) }, { t: 'Source', f: (r) => esc(String(r.created_by || '').replace('portal:', 'portal · ')) }, { t: '', f: (r) => `<button class="ghost sm" data-rc="${esc(r.code)}">Change</button>` }], rows)}`;
};
V.rates.after = () => $$('[data-rc]').forEach((b) => b.onclick = () => changeRate(b.dataset.rc));

V.questions = async () => {
  const [rows] = await Promise.all([api('questions'), needCustomers()]);
  const open = rows.filter((q) => ['new', 'asked'].includes(q.status));
  badges.questions = open.length;
  const opts = custOpts();
  const form = (q) => q.kind === 'agent_name' ? `<div class="row"><div><label>Which customer is "${esc(q.name)}"?</label><select data-f="code">${opts}</select></div><button data-mode="customer">Link</button></div>`
    : q.kind === 'agent_gap' ? `<div class="row"><div><label>Handed over but not written (SAR)</label><input data-f="amount" type="number" step="0.01"></div><button data-mode="handover">Save</button></div>`
    : q.kind === 'rate' ? `<div class="row"><div><label>Rate (PKR per SAR)</label><input data-f="rate" type="number" step="0.01"></div><button data-mode="rate">Save rate</button></div>` : '';
  return `<div class="head"><h2>Questions</h2><span class="mute">Things the system could not match on its own · also sent to the owner on Telegram</span></div>
  ${open.length ? open.map((q) => `<div class="box" data-q="${esc(q.id)}"><p style="margin:0 0 6px"><span class="pill y">#${esc(q.id)}</span> <span class="mute">${dshow(q.business_date)}</span></p>
    <p style="margin:0 0 10px;white-space:pre-line">${esc(q.question)}</p>${form(q)}
    <div class="row" style="margin-top:8px"><div><label>Or answer with a note</label><input data-f="note" maxlength="500"></div><button class="ghost" data-mode="note">Close with note</button></div></div>`).join('') : '<p class="good">No open questions.</p>'}
  <h3 style="margin:24px 0 10px">Answered</h3>
  ${table([{ t: '#', k: 'id' }, { t: 'Day', f: (r) => dshow(r.business_date) }, { t: 'Question', f: (r) => esc(String(r.question).split('\n')[0]) }, { t: 'Answer', k: 'answer' }], rows.filter((q) => !['new', 'asked'].includes(q.status)))}`;
};
V.questions.after = () => $$('[data-q] button').forEach((b) => b.onclick = () => {
  const box = b.closest('[data-q]'), body = { id: box.dataset.q, mode: b.dataset.mode };
  $$('[data-f]', box).forEach((f) => body[f.dataset.f] = f.value);
  busy(b, async () => { await api('answer', body); toast('Saved, question closed'); render(); });
});

V.team = async () => {
  const d = await api('team', {});
  return `<div class="head"><h2>Team check · ${dshow(d.date)}</h2><span class="mute">Our count vs your team's evening statement pictures</span></div>
  ${table([{ t: 'Customer', k: 'code' }, { t: 'Our PKR', n: 1, f: (r) => n0(r.my_pkr) }, { t: 'Team PKR', n: 1, f: (r) => n0(r.team_pkr) },
    { t: 'Difference', n: 1, f: (r) => n0(r.diff_pkr), c: (r) => Math.abs(r.diff_pkr) > 1000 ? 'bad' : '' }, { t: 'Team rate', n: 1, f: (r) => r.team_rate ? Number(r.team_rate) : '' },
    { t: 'Team SAR', n: 1, f: (r) => n0(r.team_sar) }, { t: 'Team total', n: 1, f: (r) => n0(r.team_total_sar) }], d.rows, { empty: 'No team statements read for this day yet.' })}`;
};

V.changes = async () => {
  const rows = await api('changes'); V.changes.rows = rows;
  return `<div class="head"><h2>Changes</h2><span class="mute">Every change made in the portal or by the owner on Telegram · made a mistake? tap Undo (last 7 days)</span></div>
  ${table([{ t: 'When', f: (r) => ts(r.changed_at) }, { t: 'By', f: (r) => esc(String(r.changed_by).replace('portal:', '')) }, { t: 'What', f: (r) => esc(r.table_name.replace(/_/g, ' ') + ' · ' + r.action) },
    { t: 'Details', f: (r) => `<span class="mute" style="font-size:13px">${esc(JSON.stringify(r.new_data || {}).slice(0, 180))}</span>` },
    { t: '', f: (r) => r.undone_at ? `<span class="pill">undone ${esc(ts(r.undone_at))}</span>` : r.can_undo ? `<button class="ghost sm noprint" data-undo="${esc(r.id)}">Undo</button>` : '' }],
    rows, { empty: 'No changes yet.', rowCls: (r) => r.undone_at ? 'void' : '' })}`;
};
V.changes.after = (el) => $$('[data-undo]', el).forEach((b) => b.onclick = () => {
  if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to undo'; return; }
  busy(b, async () => { await api('undo', { id: b.dataset.undo }); toast('Undone: data is back as before'); render(); });
});

// ----- owner only -----
let CHAT = [];
V.admin = async () => `<div class="head"><h2>Assistant</h2><span class="mute">Ask for a summary or what changed · reads the whole system (read-only)</span></div>
  <div class="btns noprint" style="margin-bottom:12px">${['Give me today\'s summary', 'What changed in the system today and who changed it?', 'Which customers owe the most and since when?', 'Any errors or problems in the last 24 hours?']
    .map((q) => `<button class="ghost sm" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
  <div class="chat" id="chat">${CHAT.map((m) => `<div class="${m.role === 'user' ? 'u' : 'a'}">${esc(m.content)}</div>`).join('') || '<p class="mute">Ask anything about the business or the system.</p>'}</div>
  <form id="fa" class="row"><div><label for="aq2">Your question</label><input id="aq2" maxlength="1000" placeholder="e.g. summary of 24 Dec for 808" required></div><button type="submit">Ask</button></form>`;
V.admin.after = () => {
  const ask = (q, btn) => busy(btn, async () => {
    CHAT.push({ role: 'user', content: q }); $('#chat').insertAdjacentHTML('beforeend', `<div class="u">${esc(q)}</div><div class="a mute" id="thinking">Thinking…</div>`);
    try { const r = await api('ask', { question: q, history: CHAT.slice(-7, -1) }); CHAT.push({ role: 'assistant', content: r.answer }); }
    catch (e) { CHAT.pop(); toast(e.message); }
    render();
  });
  $('#fa').onsubmit = (e) => { e.preventDefault(); const q = $('#aq2').value.trim(); if (q) ask(q, e.submitter); };
  $$('[data-q]').forEach((b) => b.onclick = () => ask(b.dataset.q, b));
};

V.users = async () => {
  const rows = await api('users');
  return `<div class="head"><h2>Users</h2><span class="mute">Accountant sub-users · each needs password + Telegram code</span></div>
  <div class="box noprint"><h3>Create accountant login</h3>
    <form id="fu" class="row"><div><label for="un">Name</label><input id="un" maxlength="80"></div><div><label for="ue">Email</label><input id="ue" type="email" required></div>
    <div><label for="up">Temporary password</label><input id="up" type="password" minlength="12" autocomplete="new-password" required></div><button type="submit">Create</button></form>
    <p class="mute" style="font-size:13px">At least 12 characters with small and capital letters and a number. Give it to the accountant yourself (not on WhatsApp). Until their Telegram is linked, their login codes come to your Telegram. Use Link Telegram so codes go to them directly.</p></div>
  ${table([{ t: 'User', f: (r) => `<b>${esc(r.name || '')}</b> ${esc(r.email)}` }, { t: 'Role', f: (r) => r.role === 'owner' ? 'owner (admin)' : 'accountant' },
    { t: 'Status', f: (r) => r.active ? '<span class="good">active</span>' : '<span class="bad">blocked</span>' }, { t: 'Login codes', f: (r) => r.telegram_linked ? 'own Telegram' : '<span class="bad">to owner\'s Telegram</span>' },
    { t: 'Last login', f: (r) => ts(r.last_sign_in_at) }, { t: 'Last used', f: (r) => ts(r.last_seen) },
    { t: '', f: (r) => r.role === 'owner' ? `<div class="btns"><button class="ghost sm" data-u="${esc(r.email)}" data-a="edit" data-n="${esc(r.name || '')}" data-o="1">Edit name</button></div>` : `<div class="btns"><button class="ghost sm" data-u="${esc(r.email)}" data-a="edit" data-n="${esc(r.name || '')}">Edit</button><button class="ghost sm" data-u="${esc(r.email)}" data-a="${r.active ? 'block' : 'unblock'}">${r.active ? 'Block' : 'Unblock'}</button><button class="ghost sm" data-u="${esc(r.email)}" data-a="link">Link Telegram</button><button class="ghost sm" data-u="${esc(r.email)}" data-a="mfa">Unlink Telegram</button><button class="ghost sm" data-u="${esc(r.email)}" data-a="pw">New password</button></div>` }], rows)}`;
};
V.users.after = () => {
  $('#fu').onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { await api('user_create', { name: $('#un').value, email: $('#ue').value, temp_password: $('#up').value }); $('#up').value = ''; toast('Accountant login created'); render(); }); };
  $$('[data-u]').forEach((b) => b.onclick = () => {
    const email = b.dataset.u, a = b.dataset.a;
    if (a === 'link') return busy(b, async () => { const r = await api('user_update', { email, telegram_link: true }); linkInfo(r.link_code, email, r.bot); });
    if (a === 'edit') return modal('Edit user', `<form id="fed"><label for="en">Name</label><input id="en" maxlength="80" value="${esc(b.dataset.n || '')}">
      ${b.dataset.o ? '' : `<label for="ee" style="margin-top:12px;display:block">Email (login)</label><input id="ee" type="email" maxlength="120" value="${esc(email)}" required>
      <p class="mute" style="font-size:13px">If you change the email, they log in with the new email and the same password. They are logged out now.</p>`}
      <div style="margin-top:14px"><button type="submit">Save</button></div></form>`,
      (bx) => { $('#fed', bx).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => {
        const ne = $('#ee', bx) ? $('#ee', bx).value.trim().toLowerCase() : '';
        await api('user_update', { email, name: $('#en', bx).value, ...(ne && ne !== email ? { new_email: ne } : {}) }); dlg.close(); toast('Saved'); render(); }); }; });
    if (a === 'pw') return modal('New temporary password', `<form id="fpw"><label for="np2">Password for ${esc(email)}</label><input id="np2" type="password" minlength="12" autocomplete="new-password" required><div style="margin-top:14px"><button type="submit">Set</button></div></form>`,
      (bx) => { $('#fpw', bx).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { await api('user_update', { email, temp_password: $('#np2', bx).value }); dlg.close(); toast('Password set'); }); }; });
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to confirm'; return; }
    busy(b, async () => { await api('user_update', { email, ...(a === 'mfa' ? { reset_two_step: true } : { active: a === 'unblock' }) }); toast('Done'); render(); });
  });
};

V.logs = async (arg) => {
  const area = arg || '';
  const d = await api('logs', { area });
  return `<div class="head"><h2>System log</h2><span class="mute">${n0(d.summary.errors_24h)} error(s) and ${n0(d.summary.changes_24h)} change(s) in the last 24 hours</span></div>
  <div class="btns noprint" style="margin-bottom:12px">${[['', 'All'], ['change', 'Changes'], ['portal', 'Portal'], ['login', 'Logins'], ['job', 'Jobs'], ['question', 'Questions'], ['bot change', 'Bot'], ['telegram', 'Telegram']]
    .map(([k, t]) => `<a class="pill ${k === area ? 'y' : ''}" style="padding:8px 12px;text-decoration:none" href="#logs${k ? '-' + encodeURIComponent(k) : ''}">${t}</a>`).join('')}</div>
  ${table([{ t: 'When', f: (r) => ts(r.at) }, { t: 'Area', k: 'area' }, { t: 'What', k: 'what' }, { t: 'Status', f: (r) => r.status === 'error' ? '<span class="bad">error</span>' : esc(r.status) },
    { t: 'Who', f: (r) => esc(String(r.who || '').replace('portal:', '')) }, { t: 'Detail', f: (r) => `<span class="mute" style="font-size:13px">${esc(String(r.detail || '').slice(0, 200))}</span>` }], d.rows)}`;
};

V.account = async () => `<div class="head"><h2>Account</h2></div>
  <div class="box" style="max-width:520px"><p style="margin-top:0">Logged in as <b>${esc(ME.email)}</b> (${ME.role === 'owner' ? 'owner / admin' : 'accountant'})</p>
  <p>Login codes go to: <b>${ME.telegram ? 'your Telegram' : "the owner's Telegram"}</b> <button class="ghost sm" id="mylink">Link my Telegram</button></p>
  <form id="fpw2"><label for="np">New password (at least 12 characters, small + capital letters + number)</label><input id="np" type="password" minlength="12" autocomplete="new-password" required>
  <div style="margin-top:12px"><button type="submit">Change password</button></div></form></div>`;
const BOT = 'eazykhata_reports_bot'; // the Eazy Khata Telegram bot
function linkInfo(code, email, bot) {
  bot = bot || BOT;
  const url = bot ? `https://t.me/${encodeURIComponent(bot)}?start=${encodeURIComponent(code)}` : '';
  const who = email ? `<b>${esc(email)}</b>` : 'you';
  modal('Link Telegram for login codes', `
    ${url ? `<p style="margin-top:0">${email ? `Send this link to ${who} (WhatsApp is fine). It` : 'Open this link on the phone that has your Telegram. It'} opens the right bot straight away, no searching needed.</p>
    <p><a class="btn" href="${url}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:var(--acc);color:#141414;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:500">Open the bot in Telegram</a>
    <button class="ghost" id="copyLink" type="button" style="margin-left:6px">Copy link</button></p>
    <p style="word-break:break-all;font-size:14px" class="mute">${esc(url)}</p>
    <ol style="padding-left:20px;line-height:1.7"><li>Tap the link on the phone that has Telegram.</li><li>Telegram opens the bot <b>@${esc(bot)}</b>. Press <b>START</b> at the bottom.</li><li>The bot answers "Linked". From the next login the code comes there.</li></ol>
    <p class="mute" style="font-size:14px">If the link does not open: in Telegram search <b>@${esc(bot)}</b> (with the @), open it and send <b>/start ${esc(code)}</b>.</p>`
    : `<ol style="padding-left:20px;line-height:1.7"><li>Open Telegram${email ? ' on ' + who + '\'s phone' : ''}.</li><li>Open the Eazy Khata bot (the same bot that sends the reports).</li><li>Send: <b style="font-size:20px">/start ${esc(code)}</b></li></ol>`}
    <p class="mute">This link works for 30 minutes. Make a new one any time.</p>`);
  const cb = $('#copyLink');
  if (cb) cb.onclick = async () => { try { await navigator.clipboard.writeText(url); cb.textContent = 'Copied'; } catch (e) { cb.textContent = 'Select the link below and copy'; } };
}
V.account.after = () => {
  $('#mylink').onclick = (e) => busy(e.target, async () => { const r = await api('my_telegram_link'); linkInfo(r.code, null, r.bot); });
  $('#fpw2').onsubmit = (e) => { e.preventDefault(); const pw = $('#np').value;
    if (pw.length < 12 || !/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw)) return toast('Use at least 12 characters with small and capital letters and a number');
    busy(e.submitter, async () => { if (!DEMO) await auth('user', { method: 'PUT', token: await token(), body: { password: pw } }); $('#np').value = ''; toast('Password changed'); }); };
};

async function openingDue(code) {
  await needCustomers();
  const c = CUSTOMERS.find((x) => x.code === code) || {};
  modal(`Opening due · ${code} ${c.name || ''}`, `<form id="fod">
    <p class="mute" style="margin-top:6px">The amount this customer owed when the books started (22 Dec). Changing it moves every balance after it. The old amount is kept in Changes and can be undone.</p>
    <p>Now: <b>${n2(c.opening_balance)} SAR</b></p>
    <label for="oda">Correct opening due (SAR)</label><input id="oda" type="number" step="0.01" required value="${esc(c.opening_balance ?? '')}">
    <label for="odr">Reason</label><input id="odr" maxlength="300" required placeholder="e.g. team list showed 2,046 not 2,064">
    <div style="margin-top:14px"><button type="submit">Save opening due</button></div></form>`, (b) => {
    $('#fod', b).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => {
      await api('set_opening', { code, amount: $('#oda', b).value, reason: $('#odr', b).value }); CUSTOMERS = []; dlg.close(); toast('Opening due saved'); render(); }); };
  });
}

// ---------- admin: kept deleted items + backups ----------
V.trash = async () => {
  const rows = await api('trash'); V.trash.rows = rows;
  return `<div class="head"><h2>Deleted items</h2><span class="mute">Nothing is ever lost: everything removed from the system is kept here and can be put back</span></div>
  ${table([{ t: 'Removed', f: (r) => ts(r.deleted_at) }, { t: 'What', f: (r) => esc(r.table_name.replace(/_/g, ' ')) }, { t: 'By', f: (r) => esc(String(r.deleted_by || '').replace('portal:', '')) },
    { t: 'Data', f: (r) => `<span class="mute" style="font-size:12px">${esc(r.preview)}</span>` },
    { t: '', f: (r) => r.restored_at ? `<span class="pill">restored ${esc(ts(r.restored_at))}</span>` : `<button class="ghost sm" data-rs="${esc(r.id)}">Restore</button>` }], rows,
    { empty: 'Nothing has been removed.' })}`;
};
V.trash.after = (el) => $$('[data-rs]', el).forEach((b) => b.onclick = () => {
  if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to restore'; return; }
  busy(b, async () => { await api('trash_restore', { id: b.dataset.rs }); toast('Restored'); render(); });
});
// ---------- Private reader (owner): our own server reads receipts + voice notes ----------
V.reader = async () => {
  const d = await api('media_status');
  const wait = (k) => Number((d.backlog.find((x) => x.kind === k) || {}).waiting || 0);
  const done = (k, f = 'done') => Number((d.done.find((x) => x.kind === k) || {})[f] || 0);
  const seen = d.last_seen ? new Date(d.last_seen) : null, online = seen && Date.now() - seen.getTime() < 5 * 60000;
  return `<div class="head"><h2>Private reader</h2><span class="mute">Your own server reads receipt pictures and voice notes, so no outside AI company sees them</span></div>
  <div class="kpis">
    <div class="${online ? 'y' : ''}"><small>Your server</small><strong>${!d.paired ? 'not paired' : online ? 'online' : 'offline'}</strong><small>${seen ? 'last seen ' + ts(d.last_seen) : ''}</small></div>
    <div><small>Pictures waiting</small><strong>${n0(wait('image'))}</strong><small>read by your server: ${n0(done('image'))} (${n0(done('image', 'done_24h'))} today)</small></div>
    <div><small>Voice notes waiting</small><strong>${n0(wait('voice'))}</strong><small>read by your server: ${n0(done('voice'))} (${n0(done('voice', 'done_24h'))} today)</small></div>
    <div><small>Outside reader (Groq)</small><strong>${d.groq_reader_on ? 'ON' : 'OFF'}</strong><small>${d.groq_reader_on ? 'pictures/voice still go to Groq' : 'only your server reads'}</small></div>
  </div>
  <div class="box"><h3 style="margin-top:0">1. Set-up code (once)</h3>
    <p>Press the button. You get a short set-up text with a one-time code inside. Paste it in Hetzner's <b>Cloud config</b> box when you create the server, and the server sets itself up (15–30 minutes).</p>
    <div class="btns"><button id="mkcode">Make set-up code</button>${d.paired ? '<button class="ghost" id="unpair">Unpair server</button>' : ''}</div><div id="codebox"></div>
    <p class="mute" style="font-size:13px">The code works once, for 30 minutes, and only your server can then download the reader program. It closes every incoming port (no SSH), turns on automatic security updates and runs the readers as a locked-down user.</p></div>
  <div class="box"><h3 style="margin-top:0">3. Switch off the outside reader</h3>
    <p>When your server shows <b>online</b> and the waiting numbers go down, switch Groq off so pictures and voice notes only go to your server.</p>
    <div class="btns">${d.groq_reader_on ? `<button id="mode" data-m="local" ${online ? '' : 'disabled title="Pair your server first"'}>Use only my server</button>` : '<button class="ghost" id="mode" data-m="groq">Turn Groq back on</button>'}</div></div>
  <p class="mute" style="font-size:13px">Unclear pictures (the amount could not be confirmed by the second reader) are marked for checking.</p>`;
};
V.reader.after = () => {
  $('#mkcode').onclick = (e) => busy(e.target, async () => { const r = await api('media_pair_code');
    const url = 'https://npbuiplisvqommyrnina.supabase.co/functions/v1/ek-media-worker?install=' + r.code;
    const cfg = '#!/bin/bash\ncurl -fsSL "' + url + '" | bash > /var/log/ek-setup.log 2>&1';
    $('#codebox').innerHTML = `<p style="margin-top:14px"><b>Cloud config</b> text (paste it when creating the server):</p>
      <pre style="white-space:pre-wrap;word-break:break-all;background:#f4f4f4;padding:10px;border-radius:8px;font-size:13px">${esc(cfg)}</pre>
      <div class="btns"><button class="ghost sm" id="cpcfg">Copy</button></div>
      <p class="mute" style="font-size:13px">Already have a server? In its web console type: <code style="word-break:break-all">curl -fsSL "${esc(url)}" | bash</code><br>Works once, for 30 minutes. Don't send it to anyone.</p>`;
    $('#cpcfg').onclick = async (ev) => { try { await navigator.clipboard.writeText(cfg); ev.target.textContent = 'Copied'; } catch (_) { ev.target.textContent = 'Select and copy'; } }; });
  const u = $('#unpair'); if (u) u.onclick = () => { if (u.dataset.sure !== '1') { u.dataset.sure = '1'; u.textContent = 'Tap again to unpair'; return; } busy(u, async () => { await api('media_unpair'); toast('Server unpaired'); render(); }); };
  const m = $('#mode'); if (m) m.onclick = () => busy(m, async () => { await api('media_mode', { mode: m.dataset.m }); toast(m.dataset.m === 'local' ? 'Only your server reads now' : 'Groq reader is on again'); render(); });
};

V.backups = async () => {
  const d = await api('backups'); V.backups.d = d;
  const ok = d.list.filter((x) => x.status === 'ok');
  return `<div class="head"><h2>Backups</h2><span class="mute">A full copy of the whole system is made every night at 03:17</span></div>
  <div class="kpis"><div class="y"><small>Last backup</small><strong>${ok[0] ? ts(ok[0].created_at) : 'none yet'}</strong></div><div><small>Backups kept</small><strong>${ok.length}</strong></div>
    <div><small>Encrypted + copy to Telegram</small><strong>${d.encrypted_ready ? 'yes' : 'not yet'}</strong></div></div>
  ${d.encrypted_ready ? '' : '<div class="alert">Backups are saved in your private storage but are not encrypted yet and no copy goes to Telegram. Add a backup password as the secret <b>EK_BACKUP_KEY</b> in Supabase to turn both on.</div>'}
  <p class="mute" style="font-size:13px">Supabase also keeps its own automatic daily backups of the whole database (Pro plan). Old backups are never deleted.</p>
  <div class="btns noprint" style="margin-bottom:12px"><button class="ghost" data-bnow>Make a backup now</button></div>
  ${table([{ t: 'When', f: (r) => ts(r.created_at) }, { t: 'Tables', n: 1, k: 'tables' }, { t: 'Rows', n: 1, f: (r) => n0(r.rows) }, { t: 'Size', n: 1, f: (r) => r.size_bytes ? (r.size_bytes / 1e6).toFixed(1) + ' MB' : '' },
    { t: 'Encrypted', f: (r) => r.encrypted ? 'yes' : 'no' }, { t: 'Telegram copy', f: (r) => r.sent_telegram ? 'yes' : 'no' },
    { t: 'Status', f: (r) => r.status === 'ok' ? '<span class="good">ok</span>' : `<span class="bad">${esc(r.status)}: ${esc(r.note || '')}</span>` },
    { t: '', f: (r) => r.status === 'ok' ? `<button class="ghost sm" data-bdl="${esc(r.id)}">Download</button>` : '' }], d.list, { empty: 'No backups yet.' })}`;
};
V.backups.after = (el) => {
  $('[data-bnow]', el).onclick = (e) => busy(e.target, async () => { await api('backup_now'); toast('Backup started: it appears here in about a minute'); setTimeout(render, 60000); });
  $$('[data-bdl]', el).forEach((b) => b.onclick = () => busy(b, async () => { const r = await api('backup_link', { id: b.dataset.bdl }); window.open(r.url, '_blank', 'noopener'); }));
};

// ---------- router ----------
async function render() {
  const [view, ...rest] = (location.hash.slice(1) || 'dashboard').split('-');
  const adminView = ['reports', 'admin', 'users', 'logs', 'trash', 'backups', 'reader'].includes(view);
  const key = V[view] && (!adminView || ME?.role === 'owner') ? view : 'dashboard', arg = decodeURIComponent(rest.join('-'));
  nav(); const main = $('#main');
  main.innerHTML = '<p class="loading">Loading…</p>';
  try {
    main.innerHTML = await V[key](arg);
    if (V[key].after) V[key].after(main);
    nav();
    if (key !== 'dashboard') Promise.all([api('dashboard'), api('pay_count').catch(() => ({ n: 0 }))]).then(([d, pc]) => { const c = d.to_check || {}; badges.questions = Number(d.open_questions) || 0; badges.check = (Number(c.review) || 0) + (Number(c.flagged) || 0) + (Number(c.no_rate) || 0) + (Number(pc.n) || 0); nav(); }).catch(() => {});
  } catch (e) { main.innerHTML = `<p class="bad">${esc(e.message)}</p>`; }
}
async function showApp(fresh) {
  try { ME = await api('me'); } catch (e) { if (!$('#login').hidden) return; return showLogin(e.message); }
  $('#login').hidden = true; $('#app').hidden = false;
  $('#who').textContent = ME.name || ME.email; $('#roleName').textContent = ME.role === 'owner' ? 'admin' : 'accounts';
  lastUse = Date.now(); render(); askBar();
}
// question bar on every page (owner + accountant): Claude answers about Eazy Khata only, read-only
let ASK = [];
function askBar() {
  const bar = $('#askbar'); if (!bar || bar.dataset.on) return; bar.dataset.on = '1'; bar.hidden = false;
  const panel = $('#askpanel');
  const paint = () => { panel.hidden = !ASK.length; panel.innerHTML = ASK.map((m) => `<div class="${m.role === 'user' ? 'q' : 'a'}">${esc(m.content)}</div>`).join(''); panel.scrollTop = panel.scrollHeight; };
  $('#askclear').onclick = () => { ASK = []; paint(); };
  $('#askform').onsubmit = async (e) => {
    e.preventDefault(); const q = $('#askq').value.trim(); if (!q) return;
    $('#askq').value = ''; ASK.push({ role: 'user', content: q }); ASK.push({ role: 'assistant', content: 'Checking…' }); paint();
    try { const r = await api('ask', { question: q, history: ASK.slice(0, -2).slice(-6) }); ASK[ASK.length - 1].content = r.answer; }
    catch (err) { ASK[ASK.length - 1].content = '⚠ ' + err.message; }
    paint();
  };
}
addEventListener('hashchange', () => ME && render());
// show / hide the menu: laptop remembers the choice; phone opens it as a slide-out
(function menuToggle() {
  const shell = document.querySelector('.shell'), btn = $('#menuBtn');
  if (!shell || !btn) return;
  const phone = () => window.innerWidth <= 760;
  let hidden = false; try { hidden = localStorage.getItem('ekMenuHidden') === '1'; } catch (e) {}
  const paint = () => {
    shell.classList.toggle('hide', !phone() && hidden);
    btn.setAttribute('aria-expanded', phone() ? String(shell.classList.contains('open')) : String(!hidden));
  };
  btn.addEventListener('click', () => {
    if (phone()) { const hb = document.querySelector('#app header').getBoundingClientRect().bottom; document.documentElement.style.setProperty('--mt', Math.max(0, hb) + 'px'); shell.classList.toggle('open'); }
    else { hidden = !hidden; try { localStorage.setItem('ekMenuHidden', hidden ? '1' : '0'); } catch (e) {} }
    paint();
  });
  shell.addEventListener('click', (e) => { if (phone() && shell.classList.contains('open') && (e.target.closest('nav a') || !e.target.closest('nav'))) { shell.classList.remove('open'); paint(); } });
  addEventListener('resize', paint); paint();
})();
if (DEMO) { window.__demoIn ? showApp() : showLogin(); }
else (SES.get() ? (async () => { try { const t = await token(); if (!t) return showLogin(); const m = await api('me'); if (!m.verified) return startCode(); showApp(); } catch { showLogin(); } })() : showLogin());
})();
