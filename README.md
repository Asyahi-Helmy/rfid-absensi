# Sistem Absensi RFID (ESP32 + RC522)
## Dibuat untuk memenuhi tugas matakuliah Internet of Things

Sistem absensi berbasis kartu RFID dengan dashboard admin untuk memantau kehadiran, mengelola anggota dan kartu, serta melihat atau mengekspor riwayat absensi. Dashboard menggunakan tampilan responsif dan menyegarkan data otomatis setiap 3 detik.

## Fitur
- **Dashboard:** ringkasan anggota aktif, status absensi masuk/pulang, daftar anggota yang belum absen, dan aktivitas tap terakhir.
- **Anggota:** tambah, edit, cari, dan aktifkan/nonaktifkan data anggota.
- **Kartu RFID:** daftarkan dan kelola kartu; UID dapat diambil dari tap terbaru ESP32.
- **Riwayat:** filter tanggal dan pencarian anggota, ekspor CSV, serta cetak atau simpan sebagai PDF.
- **Zona waktu WIB:** tanggal absensi ditentukan menggunakan `Asia/Jakarta`.

Dashboard memuat Tailwind CSS dan font dari CDN, sehingga browser memerlukan koneksi internet untuk memuat aset tersebut.

```
rfid-absensi/
├── api/index.js          # entry serverless Vercel (memanggil backend/app.js)
├── backend/              # Node.js + Express
│   ├── app.js
│   ├── lib/              # koneksi Supabase, helper
│   ├── middleware/auth.js# JWT admin + device key ESP32
│   └── routes/           # auth, device, dashboard, members, cards, attendance
├── database/schema.sql   # tabel, relasi, constraint, fungsi process_tap, RLS
├── frontend/             # dashboard responsif: HTML + JavaScript + Tailwind CSS (CDN)
├── vercel.json
└── .env.example
```

## 1. Database (Supabase)
1. Buat project di supabase.com.
2. Buka **SQL Editor**, tempel seluruh isi `database/schema.sql`, klik **Run**.
3. Ambil `Project URL` dan `service_role key` di **Project Settings > API**.
   (service_role key hanya untuk backend, jangan ditaruh di frontend/GitHub.)

## 2. Jalankan lokal
```bash
npm install
cp .env.example .env     # isi nilainya
npm run dev              # http://localhost:3000 (butuh Node.js 18+)
```
Login memakai `ADMIN_USERNAME` / `ADMIN_PASSWORD` dari `.env`.

## 3. Deploy ke Vercel
1. Push ke GitHub, lalu **Import** di vercel.com (tanpa framework, biarkan default).
2. Isi Environment Variables sama seperti `.env.example`.
3. Deploy. Frontend dilayani dari `frontend/`, API dari `/api/*`.

## 4. Kontrak API untuk ESP32
`POST https://DOMAIN-ANDA.vercel.app/api/device/tap`

Header: `Content-Type: application/json`, `x-device-key: <DEVICE_API_KEY>`
Body: `{"uid":"A1B2C3D4","device_id":"esp32-01"}`  (UID heksadesimal, huruf besar/kecil bebas, spasi/":" diabaikan)

| HTTP | code | Arti |
|------|------|------|
| 200 | CHECK_IN / CHECK_OUT | Absen masuk / pulang berhasil |
| 403 | UNREGISTERED / CARD_INACTIVE / MEMBER_INACTIVE | Ditolak |
| 409 | ALREADY_COMPLETE | Masuk & pulang hari ini sudah tercatat |
| 429 | COOLDOWN | Tap terlalu cepat |
| 401 | UNAUTHORIZED | Device key salah |

Respons selalu JSON: `{"success":true,"code":"CHECK_IN","message":"...","name":"...","time":"..."}`.
Gunakan `success` dan `message` untuk LED/buzzer/LCD. Gunakan HTTPS (`WiFiClientSecure`) di ESP32.

Contoh uji tanpa ESP32:
```bash
curl -X POST http://localhost:3000/api/device/tap \
  -H "Content-Type: application/json" -H "x-device-key: KEY_ANDA" \
  -d '{"uid":"A1B2C3D4"}'
```

## Cara kerja & aturan
- **Alur:** tap 1 = masuk, tap 2 = pulang, tap berikutnya ditolak (tidak ada catatan baru).
- **WIB:** `attendance_date` dihitung di database dengan `Asia/Jakarta`; tampilan memakai zona WIB.
- **Cooldown:** `COOLDOWN_SECONDS` (default 30 dtk) dicek di fungsi `process_tap` di database (berlaku walau ESP32 mengirim ganda). Tambahkan juga jeda di sisi ESP32 (mis. `delay(1500)` + `PICC_HaltA()`).
- **Satu kartu aktif per anggota:** partial unique index `one_active_card_per_member`. UID kartu unik di seluruh tabel.
- **Nonaktifkan, bukan hapus:** anggota/kartu hanya dinonaktifkan; FK `ON DELETE RESTRICT` menjaga riwayat.
- **Dashboard** memperbarui diri tiap 3 detik (polling), karena Vercel serverless tidak mendukung WebSocket.
- **Ekspor laporan:** di Riwayat, gunakan *Export CSV* untuk mengunduh hasil filter atau *Cetak / PDF* lalu pilih "Save as PDF" pada dialog cetak.
- **Alur daftar kartu baru:** tap kartu di ESP32 (akan ditolak "tidak terdaftar"), lalu di menu Kartu RFID > Daftarkan kartu > *Ambil UID dari tap terakhir*.
