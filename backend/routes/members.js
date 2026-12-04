const router = require('express').Router();
const { supabase } = require('../lib/db');
const { wrap, dbError, clean } = require('../lib/http');

function parse(b = {}) {
  const m = { identity_number: clean(b.identity_number, 30), full_name: clean(b.full_name, 100),
    class_name: clean(b.class_name, 50), email: clean(b.email, 100), phone: clean(b.phone, 20) };
  if (!m.identity_number) return { error: 'Nomor identitas wajib diisi' };
  if (!m.full_name) return { error: 'Nama wajib diisi' };
  if (m.email && !/^\S+@\S+\.\S+$/.test(m.email)) return { error: 'Format email tidak valid' };
  if (m.phone && !/^[0-9+\-\s]{6,20}$/.test(m.phone)) return { error: 'Format nomor telepon tidak valid' };
  return { m };
}

router.get('/', wrap(async (req, res) => {
  let q = supabase.from('members').select('*, rfid_cards(id, card_uid, is_active)').order('full_name');
  if (req.query.status === 'active') q = q.eq('is_active', true);
  if (req.query.status === 'inactive') q = q.eq('is_active', false);
  const { data, error } = await q;
  if (error) return dbError(res, error);
  res.json(data);
}));

router.post('/', wrap(async (req, res) => {
  const { m, error: msg } = parse(req.body);
  if (msg) return res.status(400).json({ message: msg });
  const { data, error } = await supabase.from('members').insert(m).select().single();
  if (error) return dbError(res, error);
  res.status(201).json(data);
}));

router.put('/:id', wrap(async (req, res) => {
  const { m, error: msg } = parse(req.body);
  if (msg) return res.status(400).json({ message: msg });
  const { data, error } = await supabase.from('members').update(m).eq('id', req.params.id).select().single();
  if (error) return dbError(res, error);
  res.json(data);
}));

// Nonaktifkan / aktifkan (tidak ada hard delete agar riwayat tetap aman)
router.patch('/:id/status', wrap(async (req, res) => {
  if (typeof req.body.is_active !== 'boolean') return res.status(400).json({ message: 'is_active harus boolean' });
  const { data, error } = await supabase.from('members').update({ is_active: req.body.is_active }).eq('id', req.params.id).select().single();
  if (error) return dbError(res, error);
  res.json(data);
}));
module.exports = router;
