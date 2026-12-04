const fs = require('fs');
const path = require('path');
const express = require('express');
const { requireAdmin } = require('./middleware/auth');

// Mode lokal: muat .env bila ada (Node >= 20.12)
const envFile = path.join(__dirname, '../.env');
if (fs.existsSync(envFile) && process.loadEnvFile) process.loadEnvFile(envFile);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '10kb' }));

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/device', require('./routes/device'));                       // autentikasi: x-device-key
app.use('/api/dashboard', requireAdmin, require('./routes/dashboard'));   // autentikasi: JWT admin
app.use('/api/members', requireAdmin, require('./routes/members'));
app.use('/api/cards', requireAdmin, require('./routes/cards'));
app.use('/api/attendance', requireAdmin, require('./routes/attendance'));

app.use('/api', (req, res) => res.status(404).json({ message: 'Endpoint tidak ditemukan' }));
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ message: 'Kesalahan server' }); });

if (require.main === module) {
  app.use(express.static(path.join(__dirname, '../frontend')));
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Server jalan di http://localhost:${port}`));
}
module.exports = app;
