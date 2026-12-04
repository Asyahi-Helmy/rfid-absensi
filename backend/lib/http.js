const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function dbError(res, error) {
  const msg = `${error.message || ''} ${error.details || ''}`;
  if (error.code === '23505') {
    if (msg.includes('identity_number')) return res.status(409).json({ message: 'Nomor identitas sudah dipakai anggota lain' });
    if (msg.includes('one_active_card_per_member')) return res.status(409).json({ message: 'Anggota ini sudah memiliki kartu RFID aktif' });
    if (msg.includes('card_uid')) return res.status(409).json({ message: 'UID kartu sudah terdaftar' });
    return res.status(409).json({ message: 'Data duplikat' });
  }
  if (error.code === '23503') return res.status(400).json({ message: 'Data terkait tidak ditemukan' });
    console.error(error);
  return res.status(500).json({ message: 'Kesalahan database: ' + (error.message || error.code) });
}

const normUid = (v) => String(v || '').replace(/[\s:-]/g, '').toUpperCase();
const validUid = (v) => /^[0-9A-F]{4,32}$/.test(v);
const clean = (v, max) => (v == null || String(v).trim() === '' ? null : String(v).trim().slice(0, max));

module.exports = { wrap, dbError, normUid, validUid, clean };
