const router = require('express').Router();
const { supabase } = require('../lib/db');
const { wrap, normUid } = require('../lib/http');
const { requireDevice } = require('../middleware/auth');

const STATUS = { CHECK_IN: 200, CHECK_OUT: 200, INVALID_UID: 400, UNREGISTERED: 403, CARD_INACTIVE: 403, MEMBER_INACTIVE: 403, COOLDOWN: 429, ALREADY_COMPLETE: 409 };

// POST /api/device/tap  | header: x-device-key | body: { "uid": "A1B2C3D4", "device_id": "esp32-01" }
router.post('/tap', requireDevice, wrap(async (req, res) => {
  const uid = normUid(req.body && req.body.uid);
  const deviceId = String((req.body && req.body.device_id) || req.get('x-device-id') || 'esp32').slice(0, 50);
  const { data, error } = await supabase.rpc('process_tap', {
    p_uid: uid, p_device_id: deviceId, p_cooldown_seconds: parseInt(process.env.COOLDOWN_SECONDS || '30', 10),
  });
  if (error) { console.error(error); return res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'Kesalahan server' }); }
  res.status(STATUS[data.code] || 400).json(data);
}));
module.exports = router;
