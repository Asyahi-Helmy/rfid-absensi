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
  const requestVersion = routeVersion;
  const r = await fetch('/api' + path, {
    method, body: body ? JSON.stringify(body) : undefined,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
  });
  if (requestVersion !== routeVersion) {
    const stale = new Error('STALE_ROUTE');
    stale.staleRoute = true;
    throw stale;
  }
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/auth/login') { logout(); throw new Error(data.message || 'Sesi berakhir'); }
  if (!r.ok) throw new Error(data.message || 'Terjadi kesalahan');
  return data;
}

function toast(msg, err) {
  const el = document.createElement('div');
  el.className = `animate-fade mb-2 px-4 py-2.5 rounded-xl shadow-lg text-white text-xs font-semibold flex items-center gap-2 ${err ? 'bg-rose-600' : 'bg-slate-900'}`;
  el.innerHTML = `<span class="w-2 h-2 rounded-full ${err ? 'bg-rose-200' : 'bg-emerald-400'}"></span><span>${esc(msg)}</span>`;
  $('#toast').appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

/* ---------- Modal & form ---------- */
const field = (name, label, val = '', req = false, type = 'text') =>
  `<label class="block text-xs font-semibold text-slate-600">${label}${req ? ' <span class="text-rose-500">*</span>' : ''}
    <input name="${name}" type="${type}" value="${esc(val)}" ${req ? 'required' : ''}
      class="mt-1 w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-normal text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition">
  </label>`;

const closeModal = () => ($('#modal').innerHTML = '');
function modal(title, html, onSubmit) {
  $('#modal').innerHTML = `<div class="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade">
    <form id="mf" class="bg-white rounded-2xl shadow-2xl border border-slate-200/80 w-full max-w-md p-6 space-y-4 max-h-full overflow-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <h3 class="font-bold text-base text-slate-900">${title}</h3>
        <button type="button" id="mx" class="text-slate-400 hover:text-slate-600 text-lg leading-none cursor-pointer">&times;</button>
      </div>
      <div class="space-y-3">${html}</div>
      <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
        <button type="button" id="mc" class="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer">Batal</button>
        <button class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition cursor-pointer">Simpan</button>
      </div>
    </form>
  </div>`;
  $('#mc').onclick = closeModal;
  $('#mx').onclick = closeModal;
  $('#mf').onsubmit = async (e) => {
    e.preventDefault();
    try { await onSubmit(Object.fromEntries(new FormData(e.target))); closeModal(); } catch (er) { toast(er.message, true); }
  };
}

const badge = (t, c) => `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${c}">${t}</span>`;
const activeBadge = (a) => a ? badge('Aktif', 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20') : badge('Nonaktif', 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-500/20');
const btn = 'px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition cursor-pointer';
const card = (inner, extra = '') => `<div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5 animate-fade ${extra}">${inner}</div>`;
const th = (...h) => `<thead class="bg-slate-50/90 text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200"><tr>${h.map((x) => `<th class="py-3 px-3.5 font-semibold">${x}</th>`).join('')}</tr></thead>`;
const avatar = (name) => {
  const ch = esc((name || '?').trim().charAt(0).toUpperCase());
  return `<span class="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 font-bold text-xs inline-flex items-center justify-center shrink-0 border border-indigo-100">${ch}</span>`;
};

/* ---------- Dashboard ---------- */
const TAP = {
  check_in: ['Masuk', 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'],
  check_out: ['Pulang', 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20'],
};

async function pageDashboard() {
  const pageVersion = routeVersion;
  const statBox = (id, l, c, bgIcon, svg) => `
    <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4 sm:p-5 flex items-center justify-between gap-3">
      <div>
        <div class="text-xs font-medium text-slate-500">${l}</div>
        <div id="${id}" class="text-2xl sm:text-3xl font-bold mt-1 ${c}">-</div>
      </div>
      <div class="w-10 h-10 rounded-xl ${bgIcon} flex items-center justify-center shrink-0">${svg}</div>
    </div>`;

  // Kerangka halaman dirender SEKALI saja agar tidak kedip-kedip
  $('#view').innerHTML = `
    <div class="animate-fade">
      <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h2 id="dash-title" class="text-lg sm:text-xl font-bold text-slate-900">Dashboard</h2>
          <p class="text-xs text-slate-500">Pemantauan kehadiran anggota secara real-time</p>
        </div>
        <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-xs font-semibold">
          <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span> Auto-Sync 3 dtk
        </span>
      </div>

      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        ${statBox('st-total', 'Total Anggota Aktif', 'text-slate-900', 'bg-indigo-50 text-indigo-600',
          '<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>')}
        ${statBox('st-hadir', 'Sudah Absen', 'text-emerald-600', 'bg-emerald-50 text-emerald-600',
          '<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>')}
        ${statBox('st-belum', 'Belum Absen', 'text-amber-600', 'bg-amber-50 text-amber-600',
          '<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>')}
        ${statBox('st-pulang', 'Sudah Pulang', 'text-sky-600', 'bg-sky-50 text-sky-600',
          '<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/></svg>')}
      </div>

      <div class="grid lg:grid-cols-3 gap-4">
        <div class="lg:col-span-2">
          ${card(`
            <div class="flex items-center justify-between mb-3">
              <h3 class="font-bold text-sm sm:text-base text-slate-900">Belum Melakukan Absensi</h3>
              <span id="not-yet-count" class="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold">0 Orang</span>
            </div>
            <div class="overflow-x-auto rounded-xl border border-slate-200/80">
              <table class="w-full text-xs sm:text-sm">
                ${th('No. Identitas', 'Nama Anggota', 'Kelas / Divisi')}
                <tbody id="not-yet-body" class="divide-y divide-slate-100"></tbody>
              </table>
            </div>`, '')}
        </div>

        <div>
          ${card(`
            <div class="flex items-center justify-between mb-3">
              <h3 class="font-bold text-sm sm:text-base text-slate-900">Tap Terakhir</h3>
              <span class="text-[11px] text-slate-400">Live Feed</span>
            </div>
            <ul id="recent-taps-list" class="divide-y divide-slate-100 text-xs sm:text-sm"></ul>`, '')}
        </div>
      </div>
    </div>`;

  // Hilangkan kelas animate-fade dari 2 kartu di atas agar tidak re-trigger
  $('#view').querySelectorAll('.animate-fade').forEach((el, i) => { if (i > 0) el.classList.remove('animate-fade'); });

  let lastHash = '';
  const load = async () => {
    try {
      const d = await api('/dashboard');
      const currentHash = JSON.stringify(d);
      if (currentHash === lastHash) return; // Tidak ada data berubah -> jangan sentuh DOM
      lastHash = currentHash;

      $('#dash-title').textContent = `Dashboard · ${fDate(d.date)}`;
      $('#st-total').textContent = d.total;
      $('#st-hadir').textContent = d.sudah_absen;
      $('#st-belum').textContent = d.belum_absen;
      $('#st-pulang').textContent = d.sudah_pulang;
      $('#not-yet-count').textContent = `${d.not_yet.length} Orang`;

      $('#not-yet-body').innerHTML = d.not_yet.map((m) => `
        <tr class="hover:bg-slate-50/80 transition">
          <td class="py-2.5 px-3.5 font-mono text-xs text-slate-600">${esc(m.identity_number)}</td>
          <td class="py-2.5 px-3.5 font-medium text-slate-900"><div class="flex items-center gap-2">${avatar(m.full_name)}<span>${esc(m.full_name)}</span></div></td>
          <td class="py-2.5 px-3.5 text-slate-600">${esc(m.class_name || '-')}</td>
        </tr>`).join('') || '<tr><td colspan="3" class="py-8 text-center text-slate-400">Semua anggota sudah absen hari ini 🎉</td></tr>';

      $('#recent-taps-list').innerHTML = d.recent_taps.map((t) => {
        const b = TAP[t.result] || ['Ditolak', 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20'];
        const labelName = t.members?.full_name || t.card_uid;
        return `<li class="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            ${avatar(labelName)}
            <div class="truncate">
              <div class="font-semibold text-slate-900 truncate">${esc(labelName)}</div>
              <div class="text-[11px] text-slate-400 truncate">${esc(t.message || '-')}</div>
            </div>
          </div>
          <div class="text-right shrink-0">
            ${badge(b[0], b[1])}
            <div class="text-[11px] font-mono text-slate-400 mt-1">${fTime(t.created_at)}</div>
          </div>
        </li>`;
      }).join('') || '<li class="py-8 text-center text-slate-400">Belum ada aktivitas tap</li>';
    } catch (e) { if (token && !e.staleRoute) toast(e.message, true); }
  };

  await load();
  timer = setInterval(() => { if (pageVersion === routeVersion) load(); }, 3000);
}

/* ---------- Anggota ---------- */
async function pageMembers() {
  $('#view').innerHTML = card(`
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
      <div>
        <h2 class="text-lg font-bold text-slate-900">Data Anggota</h2>
        <p class="text-xs text-slate-500">Kelola profil anggota dan status keaktifan absensi</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <input id="q" placeholder="Cari nama / identitas..." class="border border-slate-300 rounded-xl px-3.5 py-2 text-xs sm:text-sm w-full sm:w-60 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500">
        <button id="add" class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition cursor-pointer whitespace-nowrap">+ Tambah Anggota</button>
      </div>
    </div>
    <div class="overflow-x-auto rounded-xl border border-slate-200/80">
      <table class="w-full text-xs sm:text-sm">
        ${th('No. Identitas', 'Nama Anggota', 'Kelas / Divisi', 'Kartu Aktif', 'Status', 'Aksi')}
        <tbody id="tb" class="divide-y divide-slate-100"></tbody>
      </table>
    </div>`);

  let rows = [];
  const draw = () => {
    const q = $('#q').value.toLowerCase();
    $('#tb').innerHTML = rows.filter((m) => (m.full_name + m.identity_number).toLowerCase().includes(q)).map((m) => {
      const c = m.rfid_cards.find((x) => x.is_active);
      return `<tr class="hover:bg-slate-50/80 transition">
        <td class="py-2.5 px-3.5 font-mono text-xs text-slate-600">${esc(m.identity_number)}</td>
        <td class="py-2.5 px-3.5 font-medium text-slate-900"><div class="flex items-center gap-2">${avatar(m.full_name)}<span>${esc(m.full_name)}</span></div></td>
        <td class="py-2.5 px-3.5 text-slate-600">${esc(m.class_name || '-')}</td>
        <td class="py-2.5 px-3.5 font-mono text-xs">${c ? `<span class="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">${esc(c.card_uid)}</span>` : '<span class="text-slate-400">Belum ada</span>'}</td>
        <td class="py-2.5 px-3.5">${activeBadge(m.is_active)}</td>
        <td class="py-2.5 px-3.5 text-right whitespace-nowrap space-x-1">
          <button class="${btn}" data-e="${m.id}">Edit</button>
          <button class="${btn}" data-t="${m.id}">${m.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button>
        </td>
      </tr>`;
    }).join('') || '<tr><td colspan="6" class="py-8 text-center text-slate-400">Belum ada data anggota</td></tr>';
  };

  const load = async () => { rows = await api('/members'); draw(); };
  const form = (m = {}) => field('identity_number', 'No. Identitas / NIM', m.identity_number, true) + field('full_name', 'Nama Lengkap', m.full_name, true) +
    field('class_name', 'Kelas / Divisi', m.class_name) + field('email', 'Email', m.email, false, 'email') + field('phone', 'No. Telepon', m.phone);
  $('#q').oninput = draw;
  $('#add').onclick = () => modal('Tambah Anggota Baru', form(), async (b) => { await api('/members', { method: 'POST', body: b }); toast('Anggota ditambahkan'); load(); });
  $('#tb').onclick = async (e) => {
    const id = e.target.dataset.e || e.target.dataset.t; if (!id) return;
    const m = rows.find((x) => x.id === id);
    if (e.target.dataset.e) return modal('Edit Data Anggota', form(m), async (b) => { await api('/members/' + id, { method: 'PUT', body: b }); toast('Data diperbarui'); load(); });
    if (!confirm(m.is_active ? `Nonaktifkan ${m.full_name}? Riwayat absensi tetap tersimpan.` : `Aktifkan ${m.full_name}?`)) return;
    try { await api(`/members/${id}/status`, { method: 'PATCH', body: { is_active: !m.is_active } }); load(); } catch (er) { toast(er.message, true); }
  };
  load();
}

/* ---------- Kartu RFID ---------- */
async function pageCards() {
  $('#view').innerHTML = card(`
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
      <div>
        <h2 class="text-lg font-bold text-slate-900">Manajemen Kartu RFID</h2>
        <p class="text-xs text-slate-500">Hubungkan UID kartu fisik dengan data anggota terdaftar</p>
      </div>
      <button id="add" class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition cursor-pointer self-start sm:self-auto">+ Daftarkan Kartu</button>
    </div>
    <div class="overflow-x-auto rounded-xl border border-slate-200/80">
      <table class="w-full text-xs sm:text-sm">
        ${th('UID Kartu', 'Pemilik Kartu', 'Status', 'Didaftarkan', 'Aksi')}
        <tbody id="tb" class="divide-y divide-slate-100"></tbody>
      </table>
    </div>`);

  let cards = [], members = [];
  const draw = () => $('#tb').innerHTML = cards.map((c) => `
    <tr class="hover:bg-slate-50/80 transition">
      <td class="py-2.5 px-3.5 font-mono text-xs font-semibold text-indigo-700">${esc(c.card_uid)}</td>
      <td class="py-2.5 px-3.5">
        <div class="font-medium text-slate-900">${esc(c.members?.full_name)}</div>
        <div class="text-[11px] text-slate-400 font-mono">${esc(c.members?.identity_number)}</div>
      </td>
      <td class="py-2.5 px-3.5">${activeBadge(c.is_active)}</td>
      <td class="py-2.5 px-3.5 text-slate-600">${fDate(c.created_at)}</td>
      <td class="py-2.5 px-3.5 text-right whitespace-nowrap space-x-1">
        <button class="${btn}" data-e="${c.id}">Edit</button>
        <button class="${btn}" data-t="${c.id}">${c.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button>
      </td>
    </tr>`).join('')
    || '<tr><td colspan="5" class="py-8 text-center text-slate-400">Belum ada kartu RFID terdaftar</td></tr>';

  const load = async () => { [cards, members] = await Promise.all([api('/cards'), api('/members?status=active')]); draw(); };
  const form = (c = {}) => {
    const withCard = new Set(cards.filter((x) => x.is_active && x.id !== c.id).map((x) => x.member_id));
    const opts = members.filter((m) => !withCard.has(m.id) || m.id === c.member_id)
      .map((m) => `<option value="${m.id}" ${m.id === c.member_id ? 'selected' : ''}>${esc(m.full_name)} (${esc(m.identity_number)})</option>`).join('');
    return `<label class="block text-xs font-semibold text-slate-600">Anggota <span class="text-rose-500">*</span>
        <select name="member_id" required class="mt-1 w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-normal text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500">
          <option value="">Pilih anggota…</option>${opts}
        </select>
      </label>
      ${field('card_uid', 'UID Kartu', c.card_uid, true)}
      <button type="button" id="scan" class="w-full py-2 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold border border-indigo-200/70 transition cursor-pointer">
        Ambil UID Otomatis dari Tap Terakhir
      </button>`;
  };
  const wire = () => $('#scan').onclick = async () => {
    try {
      const s = await api('/cards/last-scan');
      if (!s) return toast('Belum ada tap kartu baru dalam 2 menit terakhir', true);
      document.querySelector('[name=card_uid]').value = s.card_uid;
      toast('UID berhasil diambil: ' + s.card_uid);
    } catch (e) { if (!e.staleRoute) toast(e.message, true); }
  };
  $('#add').onclick = () => { modal('Daftarkan Kartu RFID', form(), async (b) => { await api('/cards', { method: 'POST', body: b }); toast('Kartu terdaftar'); load(); }); wire(); };
  $('#tb').onclick = async (e) => {
    const id = e.target.dataset.e || e.target.dataset.t; if (!id) return;
    const c = cards.find((x) => x.id === id);
    if (e.target.dataset.e) { modal('Edit Kartu RFID', form(c), async (b) => { await api('/cards/' + id, { method: 'PUT', body: b }); toast('Kartu diperbarui'); load(); }); return wire(); }
    if (!confirm(c.is_active ? 'Nonaktifkan kartu ini?' : 'Aktifkan kartu ini?')) return;
    try { await api(`/cards/${id}/status`, { method: 'PATCH', body: { is_active: !c.is_active } }); load(); } catch (er) { toast(er.message, true); }
  };
  load();
}

/* ---------- Riwayat ---------- */
async function pageHistory() {
  $('#view').innerHTML = card(`
    <div class="no-print flex flex-wrap gap-2.5 items-end mb-4">
      <div class="mr-auto">
        <h2 class="text-lg font-bold text-slate-900">Riwayat Absensi</h2>
        <p class="text-xs text-slate-500">Filter berdasarkan rentang tanggal, cari anggota, atau cetak laporan</p>
      </div>
      <label class="text-[11px] font-semibold text-slate-500">Dari
        <input id="from" type="date" value="${today()}" class="mt-0.5 block border border-slate-300 rounded-xl px-3 py-1.5 text-xs sm:text-sm text-slate-800">
      </label>
      <label class="text-[11px] font-semibold text-slate-500">Sampai
        <input id="to" type="date" value="${today()}" class="mt-0.5 block border border-slate-300 rounded-xl px-3 py-1.5 text-xs sm:text-sm text-slate-800">
      </label>
      <input id="q" placeholder="Cari nama / identitas..." class="border border-slate-300 rounded-xl px-3.5 py-1.5 text-xs sm:text-sm">
      <button id="go" class="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition cursor-pointer">Tampilkan</button>
      <button id="csv" class="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition cursor-pointer">Export CSV</button>
      <button id="pdf" class="px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold transition cursor-pointer">Cetak / PDF</button>
    </div>
    <div class="print-only mb-4 border-b pb-2">
      <h2 class="text-lg font-bold">Laporan Riwayat Absensi RFID</h2>
      <div id="period" class="text-sm text-slate-600"></div>
    </div>
    <div class="overflow-x-auto rounded-xl border border-slate-200/80">
      <table class="w-full text-xs sm:text-sm">
        ${th('Tanggal', 'No. Identitas', 'Nama Anggota', 'Jam Masuk', 'Jam Pulang')}
        <tbody id="tb" class="divide-y divide-slate-100"></tbody>
      </table>
    </div>`);

  let rows = [];
  const getFiltered = () => {
    const q = $('#q').value.toLowerCase();
    return rows.filter((r) => ((r.members?.full_name || '') + (r.members?.identity_number || '')).toLowerCase().includes(q));
  };
  const draw = () => {
    const list = getFiltered();
    $('#tb').innerHTML = list.map((r) => `
      <tr class="hover:bg-slate-50/80 transition">
        <td class="py-2.5 px-3.5 text-slate-600">${fDate(r.attendance_date)}</td>
        <td class="py-2.5 px-3.5 font-mono text-xs text-slate-600">${esc(r.members?.identity_number)}</td>
        <td class="py-2.5 px-3.5 font-medium text-slate-900">${esc(r.members?.full_name)}</td>
        <td class="py-2.5 px-3.5 font-mono text-xs text-emerald-700 font-semibold">${fTime(r.check_in_at)}</td>
        <td class="py-2.5 px-3.5 font-mono text-xs">${r.check_out_at ? `<span class="text-sky-700 font-semibold">${fTime(r.check_out_at)}</span>` : badge('Belum pulang', 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20')}</td>
      </tr>`).join('')
      || '<tr><td colspan="5" class="py-8 text-center text-slate-400">Tidak ada data riwayat pada periode ini</td></tr>';
  };
  const load = async () => {
    try {
      const f = $('#from').value, t = $('#to').value || f;
      if (f > t) return toast('Tanggal awal tidak boleh melebihi tanggal akhir', true);
      const d = await api(`/attendance?from=${f}&to=${t}`); rows = d.rows;
      $('#period').textContent = `Periode: ${fDate(d.from)} – ${fDate(d.to)}`; draw();
    } catch (e) { if (!e.staleRoute) toast(e.message, true); }
  };
  $('#go').onclick = load;
  $('#q').oninput = draw;
  $('#pdf').onclick = () => window.print();
  $('#csv').onclick = () => {
    const list = getFiltered();
    if (!list.length) return toast('Tidak ada data untuk diexport', true);
    const lines = [['Tanggal', 'No. Identitas', 'Nama', 'Masuk', 'Pulang'], ...list.map((r) => [
      r.attendance_date, r.members?.identity_number || '', r.members?.full_name || '',
      fTime(r.check_in_at), r.check_out_at ? fTime(r.check_out_at) : 'Belum pulang',
    ])];
    const csv = lines.map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = `riwayat-absensi-${$('#from').value}-sd-${$('#to').value}.csv`;
    a.click();
  };
  load();
}

/* ---------- Router & auth ---------- */
const pages = { dashboard: pageDashboard, members: pageMembers, cards: pageCards, history: pageHistory };
function route() {
  routeVersion++;
  clearInterval(timer);
  const p = pages[location.hash.slice(1)] ? location.hash.slice(1) : 'dashboard';
  document.querySelectorAll('#nav a').forEach((a) => {
    a.className = 'px-3.5 py-1.5 rounded-xl whitespace-nowrap transition ' +
      (a.dataset.p === p ? 'bg-indigo-600 text-white font-semibold shadow-xs' : 'text-slate-600 hover:bg-slate-100 hover:text-indigo-600 font-medium');
  });
  closeModal(); pages[p]();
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


// Reset absensi hari ini (admin only; API dilindungi requireAdmin).
const resetTodayButton = $('#reset-today');
if (resetTodayButton) {
  resetTodayButton.addEventListener('click', async () => {
    const confirmed = confirm(
      'Reset absensi hari ini? Semua catatan masuk/pulang hari ini akan dihapus. ' +
      'Data anggota, kartu RFID, dan log tap tetap tersimpan. Tindakan ini tidak dapat dibatalkan.'
    );
    if (!confirmed) return;

    resetTodayButton.disabled = true;
    const originalText = resetTodayButton.textContent;
    resetTodayButton.textContent = 'Memproses...';
    try {
      const result = await api('/attendance/today', { method: 'DELETE' });
      toast(result.message || 'Absensi hari ini berhasil direset');
      route(); // Muat ulang halaman agar statistik dan daftar langsung diperbarui.
    } catch (error) {
      if (!error.staleRoute) toast(error.message || 'Gagal mereset absensi', true);
    } finally {
      resetTodayButton.disabled = false;
      resetTodayButton.textContent = originalText;
    }
  });
}

token ? showApp() : logout();

