const TZ = 'Asia/Jakarta';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fTime = (d) => d ? new Date(d).toLocaleTimeString('id-ID', { timeZone: TZ, hour12: false }) : '-';
const fDate = (d) => new Date(d + (String(d).length === 10 ? 'T00:00:00' : '')).toLocaleDateString('id-ID', { timeZone: String(d).length === 10 ? undefined : TZ, day: '2-digit', month: 'short', year: 'numeric' });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });

let token = localStorage.getItem('token');
let timer = null;
let routeVersion = 0;

async function api(path, { method = 'GET', body } = {}) {
  const r = await fetch('/api' + path, {
    method, body: body ? JSON.stringify(body) : undefined,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/auth/login') { logout(); throw new Error(data.message || 'Sesi berakhir'); }
  if (!r.ok) throw new Error(data.message || 'Terjadi kesalahan');
  return data;
}

function toast(msg, err) {
  const el = document.createElement('div');
  el.className = `mb-2 px-4 py-2 rounded-lg shadow text-white text-sm ${err ? 'bg-red-600' : 'bg-emerald-600'}`;
  el.textContent = msg; $('#toast').appendChild(el); setTimeout(() => el.remove(), 3500);
}

/* ---------- Modal & form ---------- */
const field = (name, label, val = '', req = false, type = 'text') =>
  `<label class="block text-sm">${label}${req ? ' *' : ''}<input name="${name}" type="${type}" value="${esc(val)}" ${req ? 'required' : ''} class="mt-1 w-full border rounded-lg px-3 py-2"></label>`;
const closeModal = () => ($('#modal').innerHTML = '');
function modal(title, html, onSubmit) {
  $('#modal').innerHTML = `<div class="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
    <form id="mf" class="bg-white rounded-xl w-full max-w-md p-5 space-y-3 max-h-full overflow-auto">
      <h3 class="font-semibold text-lg">${title}</h3>${html}
      <div class="flex justify-end gap-2 pt-2"><button type="button" id="mc" class="px-3 py-2 rounded-lg border">Batal</button>
      <button class="px-3 py-2 rounded-lg bg-indigo-600 text-white">Simpan</button></div></form></div>`;
  $('#mc').onclick = closeModal;
  $('#mf').onsubmit = async (e) => {
    e.preventDefault();
    try { await onSubmit(Object.fromEntries(new FormData(e.target))); closeModal(); } catch (er) { toast(er.message, true); }
  };
}

const badge = (t, c) => `<span class="px-2 py-0.5 rounded-full text-xs font-medium ${c}">${t}</span>`;
const activeBadge = (a) => a ? badge('Aktif', 'bg-emerald-100 text-emerald-700') : badge('Nonaktif', 'bg-slate-200 text-slate-600');
const btn = 'px-2 py-1 rounded-md border text-xs hover:bg-slate-50';
const card = (inner) => `<div class="bg-white rounded-xl shadow-sm p-4">${inner}</div>`;
const th = (...h) => `<thead class="text-left text-slate-500 border-b"><tr>${h.map((x) => `<th class="py-2 pr-3 font-medium">${x}</th>`).join('')}</tr></thead>`;

/* ---------- Dashboard ---------- */
const TAP = { check_in: ['Masuk', 'bg-emerald-100 text-emerald-700'], check_out: ['Pulang', 'bg-sky-100 text-sky-700'] };
async function pageDashboard(version) {
  $('#view').innerHTML = '<div id="dash"></div>';
  const load = async () => {
    try {
      const d = await api('/dashboard');
      if (version !== routeVersion) return;
      const stat = (l, v, c) => card(`<div class="text-sm text-slate-500">${l}</div><div class="text-3xl font-bold ${c}">${v}</div>`);
      $('#dash').innerHTML = `
        <div class="flex items-center justify-between mb-3"><h2 class="text-lg font-semibold">Dashboard · ${fDate(d.date)}</h2>
          <span class="text-xs text-emerald-600">● otomatis diperbarui</span></div>
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          ${stat('Total anggota aktif', d.total, '')}${stat('Sudah absen', d.sudah_absen, 'text-emerald-600')}
          ${stat('Belum absen', d.belum_absen, 'text-amber-600')}${stat('Sudah pulang', d.sudah_pulang, 'text-sky-600')}</div>
        <div class="grid md:grid-cols-3 gap-3">
          <div class="md:col-span-2">${card(`<h3 class="font-semibold mb-2">Belum melakukan absensi (${d.not_yet.length})</h3>
            <div class="overflow-x-auto"><table class="w-full text-sm">${th('No. Identitas', 'Nama', 'Kelas')}<tbody>
            ${d.not_yet.map((m) => `<tr class="border-b last:border-0"><td class="py-2 pr-3">${esc(m.identity_number)}</td><td class="pr-3">${esc(m.full_name)}</td><td>${esc(m.class_name || '-')}</td></tr>`).join('') || '<tr><td colspan="3" class="py-4 text-center text-slate-400">Semua anggota sudah absen 🎉</td></tr>'}
            </tbody></table></div>`)}</div>
          ${card(`<h3 class="font-semibold mb-2">Tap terakhir</h3><ul class="space-y-2 text-sm">
            ${d.recent_taps.map((t) => { const b = TAP[t.result] || ['Ditolak', 'bg-red-100 text-red-700'];
              return `<li class="flex justify-between gap-2"><div><div>${esc(t.members?.full_name || t.card_uid)}</div><div class="text-xs text-slate-400">${esc(t.message || '')}</div></div>
              <div class="text-right">${badge(b[0], b[1])}<div class="text-xs text-slate-400 mt-1">${fTime(t.created_at)}</div></div></li>`; }).join('') || '<li class="text-slate-400">Belum ada tap</li>'}
          </ul>`)}
        </div>`;
    } catch (e) { if (version === routeVersion && token) toast(e.message, true); }
  };
  await load();
  if (version === routeVersion) timer = setInterval(load, 3000);
}

/* ---------- Anggota ---------- */
async function pageMembers(version) {
  $('#view').innerHTML = card(`<div class="flex flex-wrap gap-2 justify-between mb-3">
    <h2 class="text-lg font-semibold">Anggota</h2>
    <div class="flex gap-2"><input id="q" placeholder="Cari nama / identitas" class="border rounded-lg px-3 py-1.5 text-sm">
    <button id="add" class="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-sm">+ Tambah</button></div></div>
    <div class="overflow-x-auto"><table class="w-full text-sm">${th('No. Identitas', 'Nama', 'Kelas', 'Kartu aktif', 'Status', '')}<tbody id="tb"></tbody></table></div>`);
  let rows = [];
  const draw = () => {
    const q = $('#q').value.toLowerCase();
    $('#tb').innerHTML = rows.filter((m) => (m.full_name + m.identity_number).toLowerCase().includes(q)).map((m) => {
      const c = m.rfid_cards.find((x) => x.is_active);
      return `<tr class="border-b last:border-0"><td class="py-2 pr-3">${esc(m.identity_number)}</td><td class="pr-3">${esc(m.full_name)}</td>
        <td class="pr-3">${esc(m.class_name || '-')}</td><td class="pr-3 font-mono text-xs">${c ? esc(c.card_uid) : '<span class="text-slate-400">-</span>'}</td>
        <td class="pr-3">${activeBadge(m.is_active)}</td>
        <td class="text-right whitespace-nowrap"><button class="${btn}" data-e="${m.id}">Edit</button>
        <button class="${btn}" data-t="${m.id}">${m.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button></td></tr>`;
    }).join('') || '<tr><td colspan="6" class="py-6 text-center text-slate-400">Belum ada data</td></tr>';
  };
  const load = async () => { const data = await api('/members'); if (version !== routeVersion) return; rows = data; draw(); };
  const form = (m = {}) => field('identity_number', 'No. Identitas / NIM', m.identity_number, true) + field('full_name', 'Nama lengkap', m.full_name, true) +
    field('class_name', 'Kelas', m.class_name) + field('email', 'Email', m.email, false, 'email') + field('phone', 'No. telepon', m.phone);
  $('#q').oninput = draw;
  $('#add').onclick = () => modal('Tambah anggota', form(), async (b) => { await api('/members', { method: 'POST', body: b }); toast('Anggota ditambahkan'); load(); });
  $('#tb').onclick = async (e) => {
    const id = e.target.dataset.e || e.target.dataset.t; if (!id) return;
    const m = rows.find((x) => x.id === id);
    if (e.target.dataset.e) return modal('Edit anggota', form(m), async (b) => { await api('/members/' + id, { method: 'PUT', body: b }); toast('Data diperbarui'); load(); });
    if (!confirm(m.is_active ? `Nonaktifkan ${m.full_name}? Riwayat absensi tetap tersimpan.` : `Aktifkan ${m.full_name}?`)) return;
    try { await api(`/members/${id}/status`, { method: 'PATCH', body: { is_active: !m.is_active } }); load(); } catch (er) { toast(er.message, true); }
  };
  load();
}

/* ---------- Kartu RFID ---------- */
async function pageCards(version) {
  $('#view').innerHTML = card(`<div class="flex justify-between mb-3"><h2 class="text-lg font-semibold">Kartu RFID</h2>
    <button id="add" class="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-sm">+ Daftarkan kartu</button></div>
    <div class="overflow-x-auto"><table class="w-full text-sm">${th('UID', 'Anggota', 'Status', 'Didaftarkan', '')}<tbody id="tb"></tbody></table></div>`);
  let cards = [], members = [];
  const draw = () => $('#tb').innerHTML = cards.map((c) => `<tr class="border-b last:border-0">
      <td class="py-2 pr-3 font-mono text-xs">${esc(c.card_uid)}</td>
      <td class="pr-3">${esc(c.members?.full_name)} <span class="text-slate-400 text-xs">${esc(c.members?.identity_number)}</span></td>
      <td class="pr-3">${activeBadge(c.is_active)}</td><td class="pr-3">${fDate(c.created_at)}</td>
      <td class="text-right whitespace-nowrap"><button class="${btn}" data-e="${c.id}">Edit</button>
      <button class="${btn}" data-t="${c.id}">${c.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button></td></tr>`).join('')
    || '<tr><td colspan="5" class="py-6 text-center text-slate-400">Belum ada kartu terdaftar</td></tr>';
  const load = async () => { const result = await Promise.all([api('/cards'), api('/members?status=active')]); if (version !== routeVersion) return; [cards, members] = result; draw(); };
  const form = (c = {}) => {
    const withCard = new Set(cards.filter((x) => x.is_active && x.id !== c.id).map((x) => x.member_id));
    const opts = members.filter((m) => !withCard.has(m.id) || m.id === c.member_id)
      .map((m) => `<option value="${m.id}" ${m.id === c.member_id ? 'selected' : ''}>${esc(m.full_name)} (${esc(m.identity_number)})</option>`).join('');
    return `<label class="block text-sm">Anggota *<select name="member_id" required class="mt-1 w-full border rounded-lg px-3 py-2"><option value="">Pilih anggota…</option>${opts}</select></label>
      ${field('card_uid', 'UID kartu *', c.card_uid, true)}
      <button type="button" id="scan" class="text-xs text-indigo-600 underline">Ambil UID dari tap terakhir (kartu belum terdaftar)</button>`;
  };
  const wire = () => $('#scan').onclick = async () => {
    try { const s = await api('/cards/last-scan'); if (!s) return toast('Belum ada tap kartu baru dalam 2 menit terakhir', true);
      document.querySelector('[name=card_uid]').value = s.card_uid; } catch (e) { toast(e.message, true); }
  };
  $('#add').onclick = () => { modal('Daftarkan kartu', form(), async (b) => { await api('/cards', { method: 'POST', body: b }); toast('Kartu terdaftar'); load(); }); wire(); };
  $('#tb').onclick = async (e) => {
    const id = e.target.dataset.e || e.target.dataset.t; if (!id) return;
    const c = cards.find((x) => x.id === id);
    if (e.target.dataset.e) { modal('Edit kartu', form(c), async (b) => { await api('/cards/' + id, { method: 'PUT', body: b }); toast('Kartu diperbarui'); load(); }); return wire(); }
    if (!confirm(c.is_active ? 'Nonaktifkan kartu ini?' : 'Aktifkan kartu ini?')) return;
    try { await api(`/cards/${id}/status`, { method: 'PATCH', body: { is_active: !c.is_active } }); load(); } catch (er) { toast(er.message, true); }
  };
  load();
}

/* ---------- Riwayat ---------- */
async function pageHistory(version) {
  $('#view').innerHTML = card(`<div class="no-print flex flex-wrap gap-2 items-end mb-3">
      <h2 class="text-lg font-semibold mr-auto">Riwayat Absensi</h2>
      <label class="text-xs">Dari<input id="from" type="date" value="${today()}" class="block border rounded-lg px-2 py-1.5 text-sm"></label>
      <label class="text-xs">Sampai<input id="to" type="date" value="${today()}" class="block border rounded-lg px-2 py-1.5 text-sm"></label>
      <input id="q" placeholder="Cari nama / identitas" class="border rounded-lg px-3 py-1.5 text-sm">
      <button id="go" class="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-sm">Tampilkan</button>
      <button id="pdf" class="px-3 py-1.5 rounded-lg border text-sm">Cetak / PDF</button></div>
    <div class="print-only mb-3"><h2 class="text-lg font-bold">Riwayat Absensi</h2><div id="period" class="text-sm"></div></div>
    <div class="overflow-x-auto"><table class="w-full text-sm">${th('Tanggal', 'No. Identitas', 'Nama', 'Masuk', 'Pulang')}<tbody id="tb"></tbody></table></div>`);
  let rows = [];
  const draw = () => {
    const q = $('#q').value.toLowerCase();
    const list = rows.filter((r) => ((r.members?.full_name || '') + (r.members?.identity_number || '')).toLowerCase().includes(q));
    $('#tb').innerHTML = list.map((r) => `<tr class="border-b last:border-0"><td class="py-2 pr-3">${fDate(r.attendance_date)}</td>
      <td class="pr-3">${esc(r.members?.identity_number)}</td><td class="pr-3">${esc(r.members?.full_name)}</td>
      <td class="pr-3">${fTime(r.check_in_at)}</td><td>${r.check_out_at ? fTime(r.check_out_at) : '<span class="text-amber-600">Belum pulang</span>'}</td></tr>`).join('')
      || '<tr><td colspan="5" class="py-6 text-center text-slate-400">Tidak ada data</td></tr>';
  };
  const load = async () => {
    try {
      const f = $('#from').value, t = $('#to').value || f;
      if (f > t) return toast('Tanggal awal tidak boleh melebihi tanggal akhir', true);
      const d = await api(`/attendance?from=${f}&to=${t}`);
      if (version !== routeVersion) return;
      rows = d.rows;
      $('#period').textContent = `Periode: ${fDate(d.from)} – ${fDate(d.to)}`; draw();
    } catch (e) { if (version === routeVersion) toast(e.message, true); }
  };
  $('#go').onclick = load; $('#q').oninput = draw; $('#pdf').onclick = () => window.print();
  load();
}

/* ---------- Router & auth ---------- */
const pages = { dashboard: pageDashboard, members: pageMembers, cards: pageCards, history: pageHistory };
function route() {
  const version = ++routeVersion;
  clearInterval(timer);
  const p = pages[location.hash.slice(1)] ? location.hash.slice(1) : 'dashboard';
  document.querySelectorAll('#nav a').forEach((a) => a.className = 'px-3 py-1.5 rounded-lg ' + (a.dataset.p === p ? 'bg-indigo-50 text-indigo-700 font-medium' : 'text-slate-600 hover:bg-slate-50'));
  closeModal(); pages[p](version);
}
function showApp() { $('#login').classList.add('hidden'); $('#app').classList.remove('hidden'); route(); }
function logout() { token = null; localStorage.removeItem('token'); clearInterval(timer); $('#app').classList.add('hidden'); $('#login').classList.remove('hidden'); }

$('#loginForm').onsubmit = async (e) => {
  e.preventDefault();
  try { const r = await api('/auth/login', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) });
    token = r.token; localStorage.setItem('token', token); e.target.reset(); showApp(); } catch (er) { toast(er.message, true); }
};
$('#logout').onclick = logout;
window.addEventListener('hashchange', () => token && route());
token ? showApp() : logout();
