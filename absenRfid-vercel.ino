#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <SPI.h>
#include <MFRC522.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

// =====================================================
// 1. KONFIGURASI WIFI DAN SERVER
// Isi SSID, password Wi-Fi, dan DEVICE_API_KEY milikmu.
// DEVICE_API_KEY harus sama dengan env di Vercel.
// =====================================================
const char* WIFI_SSID  = "DESKTOP-S9GRR3L 4249";
const char* WIFI_PASS  = "12345678";
const char* API_URL    = "https://rfid-absensi-phi.vercel.app/api/device/tap"; // SUDAH DIPERBAIKI
const char* DEVICE_KEY = "msclRL3kS6tgfCHwfWtDwt/pplMYz1UUzaQreZxb7Vny07sU43Sg9Ml596UqQ2Wr"; // Samakan persis dengan DEVICE_API_KEY di file .env

// =====================================================
// 2. KONFIGURASI OLED
// =====================================================
#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET -1
#define OLED_ADDRESS 0x3C

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);

// =====================================================
// 3. KONFIGURASI RFID RC522 DAN LED
// =====================================================
#define SS_PIN 5
#define RST_PIN 27
#define LED_PIN 2

MFRC522 rfid(SS_PIN, RST_PIN);

String lastUid = "";
unsigned long lastTap = 0;

// =====================================================
// FUNGSI TAMPILAN OLED
// =====================================================
void showMessage(String line1, String line2) {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);
  display.setCursor(0, 15);
  display.println(line1);
  display.setTextSize(2);
  display.setCursor(0, 32);
  display.println(line2);
  display.display();
}

void showStandby() {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);
  display.setCursor(15, 15);
  display.println("SISTEM ABSENSI");
  display.setTextSize(2);
  display.setCursor(10, 35);
  display.println("Tempel Kartu");
  display.display();
}

void blinkError() {
  for (int i = 0; i < 3; i++) {
    digitalWrite(LED_PIN, HIGH);
    delay(150);
    digitalWrite(LED_PIN, LOW);
    delay(150);
  }
}

// =====================================================
// MEMBACA UID TANPA SPASI, CONTOH: B919299E
// =====================================================
String readUID() {
  String uid = "";
  for (byte i = 0; i < rfid.uid.size; i++) {
    if (rfid.uid.uidByte[i] < 0x10) uid += "0";
    uid += String(rfid.uid.uidByte[i], HEX);
  }
  uid.toUpperCase();
  return uid;
}

// =====================================================
// KIRIM UID KE BACKEND VERCEL MELALUI HTTPS
// =====================================================
void kirimTap(String uid) {
  if (WiFi.status() != WL_CONNECTED) {
    showMessage("Wi-Fi Putus", "Coba Lagi");
    Serial.println("Wi-Fi tidak terhubung; tap tidak dikirim.");
    return;
  }

  showMessage("Mengirim Data...", uid);

  WiFiClientSecure client;
  // HANYA UNTUK PENGUJIAN AWAL.
  // Untuk produksi, gunakan validasi sertifikat root CA.
  client.setInsecure();

  HTTPClient http;
  http.setTimeout(15000);

  if (!http.begin(client, API_URL)) {
    Serial.println("Gagal memulai koneksi HTTPS.");
    showMessage("Koneksi Gagal", "URL Error");
    return;
  }

  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-device-key", DEVICE_KEY);

  String payload = "{\"uid\":\"" + uid + "\",\"device_id\":\"esp32-01\"}";

  int code = http.POST(payload);
  String response = http.getString();

  Serial.println("------------------------------");
  Serial.println("UID      : " + uid);
  Serial.println("HTTP     : " + String(code));
  Serial.println("Response : " + response);
  Serial.println("------------------------------");

  http.end();

  if (code == 200) {
    showMessage("ABSEN BERHASIL", uid);
    digitalWrite(LED_PIN, HIGH);
    delay(800);
    digitalWrite(LED_PIN, LOW);
  } else if (code == 401) {
    showMessage("DEVICE DITOLAK", "Key Salah");
    blinkError();
  } else if (code == 403) {
    showMessage("KARTU DITOLAK", "Tdk Terdaftar");
    blinkError();
  } else if (code == 409) {
    showMessage("SUDAH ABSEN", "Cek Riwayat");
  } else if (code == 429) {
    showMessage("TUNGGU DULU", "Cooldown");
  } else if (code < 0) {
    showMessage("KONEKSI GAGAL", "Cek Internet");
    Serial.println("HTTPClient error: " + http.errorToString(code));
    blinkError();
  } else {
    showMessage("GAGAL " + String(code), "Cek Server");
    blinkError();
  }
}

// =====================================================
// SETUP
// =====================================================
void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, LOW);

  // OLED: SDA 21, SCL 22
  Wire.begin(21, 22);
  if (!display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDRESS)) {
    Serial.println("OLED gagal ditemukan!");
    while (true) delay(100);
  }

  // RC522: SCK 18, MISO 19, MOSI 23, SS 5
  SPI.begin(18, 19, 23, SS_PIN);
  rfid.PCD_Init();

  showMessage("Menyambung...", "Wi-Fi");
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  Serial.print("Menyambung Wi-Fi");
  unsigned long wifiStart = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - wifiStart < 30000) {
    delay(500);
    Serial.print(".");
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println();
    Serial.println("Wi-Fi tersambung. IP: " + WiFi.localIP().toString());
    showStandby();
  } else {
    Serial.println();
    Serial.println("Gagal tersambung Wi-Fi. Akan mencoba ulang di loop.");
    showMessage("Wi-Fi Gagal", "Reconnect...");
  }
}

// =====================================================
// LOOP
// =====================================================
void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    static unsigned long lastReconnectAttempt = 0;
    if (millis() - lastReconnectAttempt >= 10000) {
      lastReconnectAttempt = millis();
      Serial.println("Mencoba menghubungkan ulang Wi-Fi...");
      WiFi.reconnect();
      showMessage("Wi-Fi Putus", "Reconnect...");
    }
    delay(100);
    return;
  }

  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) {
    return;
  }

  String scannedUID = readUID();
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();

  // Cegah UID yang sama terkirim berulang dalam 3 detik.
  if (scannedUID == lastUid && (millis() - lastTap) < 3000) {
    delay(100);
    return;
  }

  lastUid = scannedUID;
  lastTap = millis();

  Serial.println("UID TERDETEKSI: " + scannedUID);
  kirimTap(scannedUID);

  delay(1500);
  showStandby();
}
