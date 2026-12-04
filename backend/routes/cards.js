const router = require('express').Router();
const { supabase } = require('../lib/db');
const { wrap, dbError, normUid, validUid } = require('../lib/http');

router.get('/', wrap(async (req, res) => {
  const { data, error } = await supabase.from('rfid_cards')
    .select('*, members(full_name, identity_number, is_active)').order('created_at', { ascending: false });
  if (error) return dbError(res, error);
  res.json(data);
}));

// UID kartu tak dikenal yang baru saja di-tap (2 menit terakhir) -> memudahkan pendaftaran
router.get('/last-scan', wrap(async (req, res) => {
  const since = new Date(Date.now() - 120e3).toISOString();
  const { data, error } = await supabase.from('tap_logs').select('card_uid, created_at')
    .eq('result', 'rejected_unregistered').gte('created_at', since).order('created_at', { ascending: false }).limit(1);
  if (error) return dbError(res, error);
  res.json(data[0] || null);
}));

function parse(b = {}) {
  const card_uid = normUid(b.card_uid);
  if (!b.member_id) return { error: 'Anggota wajib dipilih' };
  if (!validUid(card_uid)) return { error: 'UID tidak valid (heksadesimal 4-32 karakter, contoh A1B2C3D4)' };
  return { c: { member_id: b.member_id, card_uid } };
}

router.post('/', wrap(async (req, res) => {
  const { c, error: msg } = parse(req.body);
  if (msg) return res.status(400).json({ message: msg });
  const { data, error } = await supabase.from('rfid_cards').insert(c).select().single();
  if (error) return dbError(res, error);
  res.status(201).json(data);
}));

router.put('/:id', wrap(async (req, res) => {
  const { c, error: msg } = parse(req.body);
  if (msg) return res.status(400).json({ message: msg });
  const { data, error } = await supabase.from('rfid_cards').update(c).eq('id', req.params.id).select().single();
  if (error) return dbError(res, error);
  res.json(data);
}));

router.patch('/:id/status', wrap(async (req, res) => {
  if (typeof req.body.is_active !== 'boolean') return res.status(400).json({ message: 'is_active harus boolean' });
  const { data, error } = await supabase.from('rfid_cards').update({ is_active: req.body.is_active }).eq('id', req.params.id).select().single();
  if (error) return dbError(res, error);
  res.json(data);
}));
module.exports = router;
