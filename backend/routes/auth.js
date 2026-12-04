const router = require('express').Router();
const jwt = require('jsonwebtoken');
const { safeEqual, requireAdmin } = require('../middleware/auth');

// Pembatasan sederhana percobaan login (per instance)
const fails = new Map();
router.post('/login', (req, res) => {
  const ip = req.ip;
  const f = fails.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - f.t > 15 * 60e3) { f.n = 0; f.t = Date.now(); }
  if (f.n >= 8) return res.status(429).json({ message: 'Terlalu banyak percobaan, coba lagi nanti' });

  const { username, password } = req.body || {};
  const userOk = username && safeEqual(username, process.env.ADMIN_USERNAME || '\0none');
  const passOk = password && safeEqual(password, process.env.ADMIN_PASSWORD || '\0none');
  if (!(userOk && passOk)) { f.n++; fails.set(ip, f); return res.status(401).json({ message: 'Username atau password salah' }); }
  fails.delete(ip);
  const token = jwt.sign({ sub: username, role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '12h' });
  res.json({ token });
});
router.get('/me', requireAdmin, (req, res) => res.json({ username: req.admin.sub }));
module.exports = router;
