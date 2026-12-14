# Sistem Absensi RFID

Aplikasi pencatatan kehadiran menggunakan ESP32 dan kartu RFID, dengan dashboard admin berbasis web, API Node.js/Express, serta Supabase sebagai database. Antarmuka menggunakan Bahasa Indonesia dan pencatatan tanggal mengikuti zona waktu WIB.

## Fitur

- Dashboard jumlah anggota aktif, status absensi hari ini, daftar anggota yang belum absen, dan tap terakhir; diperbarui setiap 3 detik.
- Pengelolaan profil anggota: tambah, edit, cari, aktifkan, dan nonaktifkan.
- Pengelolaan kartu RFID: daftarkan, edit, aktifkan, dan nonaktifkan. UID dari kartu tidak dikenal dapat diambil otomatis dari tap terbaru.
- Riwayat absensi dengan filter rentang tanggal dan pencarian anggota, ekspor CSV, serta cetak atau simpan sebagai PDF.
- Tap pertama mencatat masuk dan tap kedua mencatat pulang. Log tap disimpan sebagai jejak audit.
- Tombol **Reset Hari Ini** menghapus catatan absensi hari ini saja; data anggota, kartu, dan log tap tetap tersimpan.

## Struktur proyek

```text
rfid-absensi/
├── api/index.js                 # Entry point serverless Vercel
├── backend/
│   ├── app.js                   # Aplikasi Express dan server lokal
│   ├── lib/                     # Koneksi database dan helper
│   ├── middleware/auth.js       # Autentikasi admin dan perangkat
│   └── routes/                  # Endpoint auth, device, dashboard, anggota, kartu, absensi
├── database/schema.sql          # Tabel, constraint, fungsi proses tap, dan RLS
├── frontend/
│   ├── index.html               # Antarmuka aplikasi
│   └── js/app.js                # Dashboard dan interaksi aplikasi
├── absenRfid-vercel.ino         # Firmware ESP32, RC522, dan OLED
├── .env.example                 # Contoh variabel lingkungan backend
├── package.json
└── vercel.json
```

## Persiapan database Supabase

1. Buat project di [Supabase](https://supabase.com/).
2. Buka **SQL Editor**, jalankan seluruh isi `database/schema.sql`.
3. Ambil **Project URL** dan **service_role key** dari **Project Settings > API**. `service_role key` hanya digunakan backend; jangan masukkan ke frontend atau firmware.

Skema membuat tabel `members`, `rfid_cards`, `attendance`, dan `tap_logs`, serta fungsi database `process_tap` untuk memvalidasi dan mencatat tap secara atomik.

## Menjalankan secara lokal

Gunakan Node.js **20.12 atau lebih baru** agar aplikasi dapat memuat file `.env` secara otomatis.

```bash
npm install
cp .env.example .env
# Isi nilai variabel di .env sebelum menjalankan aplikasi.
npm run dev
```

Buka <http://localhost:3000>, lalu login menggunakan `ADMIN_USERNAME` dan `ADMIN_PASSWORD` dari `.env`. Endpoint pemeriksaan server tersedia di `GET /api/health`.

| Variabel | Kegunaan |
|---|---|
| `SUPABASE_URL` | URL project Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Kunci database untuk backend saja |
| `ADMIN_USERNAME` | Username administrator |
| `ADMIN_PASSWORD` | Password administrator |
| `JWT_SECRET` | Secret untuk token sesi admin |
| `DEVICE_API_KEY` | Kunci autentikasi perangkat ESP32 |
| `COOLDOWN_SECONDS` | Jeda minimum setelah tap berhasil; default `30` detik |

Gunakan password dan secret yang kuat. Jangan commit `.env`, membagikan secret, atau menaruh service role key di browser/perangkat.

## Firmware ESP32 dan koneksi internet

Firmware berada di `absenRfid-vercel.ino`. Perangkat yang digunakan adalah ESP32, pembaca RFID RC522, dan OLED SSD1306 I2C 128×64. Library Arduino yang diperlukan: **MFRC522**, **Adafruit GFX Library**, dan **Adafruit SSD1306**.

Sebelum firmware diunggah, sesuaikan bagian konfigurasi Wi-Fi dan server di dalam file `.ino`:

1. Isi `WIFI_SSID` dan `WIFI_PASS` dengan nama serta password jaringan Wi-Fi yang digunakan. Jaringan tersebut harus memiliki **akses internet**, karena ESP32 mengirim data ke API yang di-deploy secara online.
2. Ubah `API_URL` menjadi alamat endpoint deployment Anda, dengan format `https://<domain-deployment>/api/device/tap`.
3. Isi `DEVICE_KEY` dengan nilai yang sama persis seperti `DEVICE_API_KEY` pada environment backend/Vercel.
4. Unggah firmware dan pastikan ESP32 tersambung ke Wi-Fi sebelum mencoba tap kartu. Untuk backend lokal, ESP32 dan server harus dapat saling dijangkau di jaringan; `localhost` pada URL ESP32 akan menunjuk ke ESP32 itu sendiri, bukan komputer server.

Pemetaan pin sesuai firmware:

| Perangkat | Pin ESP32 |
|---|---|
| RC522 SCK / MISO / MOSI | GPIO 18 / 19 / 23 |
| RC522 SS (SDA) / RST | GPIO 5 / 27 |
| OLED SDA / SCL | GPIO 21 / 22 |
| LED | GPIO 2 |

Firmware saat ini menyimpan kredensial Wi-Fi dan device key di dalam source code. **Rotasi kredensial yang sudah tersimpan di repo sebelum digunakan**, lalu jangan commit nilai rahasia baru. Firmware memakai HTTPS; konfigurasi `setInsecure()` yang ada di dalamnya hanya sesuai untuk pengujian awal. Untuk penggunaan produksi, gunakan validasi sertifikat TLS.

## Deploy ke Vercel

1. Import repository di Vercel dan gunakan pengaturan proyek tanpa framework khusus.
2. Atur environment variable dari tabel di atas pada pengaturan proyek Vercel. Jangan menaruh nilai rahasia di frontend atau variabel publik.
3. Deploy. `vercel.json` mengatur `frontend/` sebagai direktori keluaran dan meneruskan `/api/*` ke Express serverless function.
4. Isi `API_URL` di firmware dengan URL deployment, misalnya `https://nama-proyek.vercel.app/api/device/tap`.

## API perangkat RFID

`POST /api/device/tap` memerlukan header `x-device-key` yang nilainya sama dengan `DEVICE_API_KEY`.

```http
Content-Type: application/json
x-device-key: <DEVICE_API_KEY>
```

```json
{
  "uid": "A1B2C3D4",
  "device_id": "esp32-01"
}
```

UID harus berupa 4–32 karakter heksadesimal. Backend menormalisasi UID menjadi huruf besar dan mengabaikan spasi, titik dua, atau tanda hubung.

| HTTP | `code` | Arti |
|---|---|---|
| 200 | `CHECK_IN` / `CHECK_OUT` | Absensi masuk atau pulang berhasil |
| 400 | `INVALID_UID` | Format UID tidak valid |
| 401 | `UNAUTHORIZED` | Device key tidak valid |
| 403 | `UNREGISTERED` / `CARD_INACTIVE` / `MEMBER_INACTIVE` | Kartu tidak terdaftar/nonaktif atau anggota nonaktif |
| 409 | `ALREADY_COMPLETE` | Absensi masuk dan pulang hari ini sudah lengkap |
| 429 | `COOLDOWN` | Tap terlalu cepat |
| 500 | `SERVER_ERROR` | Terjadi kesalahan pada server/database |

Respons berupa JSON. Untuk tap berhasil, respons mencakup `success`, `code`, `message`, `name`, dan `time`; respons penolakan memakai `success: false` dan `code` yang sesuai. Gunakan HTTPS pada perangkat.

Contoh pengujian dengan server lokal:

```bash
curl -X POST http://localhost:3000/api/device/tap \
  -H "Content-Type: application/json" \
  -H "x-device-key: KEY_ANDA" \
  -d '{"uid":"A1B2C3D4","device_id":"esp32-01"}'
```

## Endpoint aplikasi admin

Semua endpoint berikut, kecuali `POST /api/auth/login`, memerlukan token admin.

| Endpoint | Kegunaan |
|---|---|
| `POST /api/auth/login` | Login admin dan mendapatkan token |
| `GET /api/auth/me` | Memeriksa sesi admin |
| `GET /api/dashboard` | Statistik absensi hari ini dan tap terbaru |
| `/api/members` | Melihat, menambah, mengedit, dan mengubah status anggota |
| `/api/cards` | Melihat, mendaftarkan, mengedit, dan mengubah status kartu |
| `GET /api/cards/last-scan` | Mengambil UID kartu tidak dikenal dari tap dalam 2 menit terakhir |
| `GET /api/attendance?from=YYYY-MM-DD&to=YYYY-MM-DD` | Melihat riwayat berdasarkan rentang tanggal |
| `DELETE /api/attendance/today` | Menghapus catatan absensi hari ini (WIB) |

## Aturan pencatatan

- Hari absensi dihitung berdasarkan `Asia/Jakarta`. Tap pertama mencatat masuk, tap kedua mencatat pulang, dan tap selanjutnya ditolak.
- Cooldown diperiksa di database (default 30 detik) dan berlaku untuk tap berhasil pada kartu yang sama. Firmware juga memiliki jeda untuk mengurangi pengiriman berulang.
- UID kartu harus unik. Satu anggota hanya dapat memiliki satu kartu aktif; nonaktifkan kartu lama sebelum mendaftarkan kartu aktif baru.
- Anggota dan kartu dinonaktifkan, bukan dihapus, agar relasi dan riwayat tetap terjaga. Reset absensi hanya menghapus baris `attendance` untuk hari WIB saat ini; `tap_logs` tetap tersimpan.
- Dashboard menggunakan polling setiap 3 detik, bukan WebSocket.
