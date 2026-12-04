const router = require('express').Router();
const { supabase, jakartaDate } = require('../lib/db');
const { wrap, dbError } = require('../lib/http');

router.get('/', wrap(async (req, res) => {
  const today = jakartaDate();
  const [m, a, t] = await Promise.all([
    supabase.from('members').select('id, identity_number, full_name, class_name').eq('is_active', true).order('full_name'),
    supabase.from('attendance').select('member_id, check_in_at, check_out_at').eq('attendance_date', today),
    supabase.from('tap_logs').select('id, card_uid, result, message, created_at, members(full_name)').order('created_at', { ascending: false }).limit(8),
  ]);
  const err = m.error || a.error || t.error;
  if (err) return dbError(res, err);

  const att = new Map(a.data.map((r) => [r.member_id, r]));
  const members = m.data.map((x) => {
    const r = att.get(x.id);
    return { ...x, status: !r ? 'belum' : r.check_out_at ? 'pulang' : 'masuk', check_in_at: r?.check_in_at || null, check_out_at: r?.check_out_at || null };
  });
  res.json({
    date: today,
    total: members.length,
    sudah_absen: members.filter((x) => x.status !== 'belum').length,
    belum_absen: members.filter((x) => x.status === 'belum').length,
    sudah_pulang: members.filter((x) => x.status === 'pulang').length,
    not_yet: members.filter((x) => x.status === 'belum'),
    recent_taps: t.data,
  });
}));
module.exports = router;
