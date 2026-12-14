const router = require('express').Router();
const { supabase, jakartaDate } = require('../lib/db');
const { wrap, dbError } = require('../lib/http');

const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');

// GET /api/attendance?from=YYYY-MM-DD&to=YYYY-MM-DD
router.get('/', wrap(async (req, res) => {
  const from = isDate(req.query.from) ? req.query.from : jakartaDate();
  const to = isDate(req.query.to) ? req.query.to : from;
  const { data, error } = await supabase.from('attendance')
    .select('id, attendance_date, check_in_at, check_out_at, members(full_name, identity_number, class_name)')
    .gte('attendance_date', from).lte('attendance_date', to)
    .order('attendance_date', { ascending: false }).order('check_in_at', { ascending: false }).limit(2000);
  if (error) return dbError(res, error);
  res.json({ from, to, rows: data });
}));


// DELETE /api/attendance/today
// Reset hanya catatan absensi hari ini (WIB); tap_logs tetap dipertahankan sebagai audit trail.
router.delete('/today', wrap(async (req, res) => {
  const date = jakartaDate();
  const { data, error } = await supabase.from('attendance')
    .delete()
    .eq('attendance_date', date)
    .select('id');
  if (error) return dbError(res, error);
  res.json({
    success: true,
    date,
    deleted: data.length,
    message: data.length
      ? `${data.length} catatan absensi hari ini berhasil direset`
      : 'Tidak ada catatan absensi hari ini untuk direset',
  });
}));

module.exports = router;
