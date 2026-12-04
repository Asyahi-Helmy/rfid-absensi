const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const hash = (v) => crypto.createHash('sha256').update(String(v)).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(hash(a), hash(b));

function requireAdmin(req, res, next) {
  const token = (req.get('authorization') || '').replace(/^Bearer /, '');
  try {
    req.admin = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ message: 'Sesi berakhir, silakan login kembali' });
  }
}

function requireDevice(req, res, next) {
  const key = req.get('x-device-key');
  if (!process.env.DEVICE_API_KEY || !key || !safeEqual(key, process.env.DEVICE_API_KEY))
    return res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Device key tidak valid' });
  next();
}

module.exports = { requireAdmin, requireDevice, safeEqual };
