# PetiKemas

Jalankan aplikasi dan AI, bayar pakai rupiah.

PetiKemas adalah versi mini dari Sumopod. Pengguna mendaftar, top up saldo lewat QRIS, lalu memakai saldo itu untuk menjalankan aplikasi di container atau memanggil model AI dari program mereka.

![Halaman depan](docs/halaman-depan.png)

## Fitur

- **Akun:** daftar dengan kode 6 angka yang dikirim ke email, lalu masuk dan keluar dengan session di Redis.
- **Top up:** pembayaran QRIS lewat Sumopod Managed Payment (sandbox), dikonfirmasi oleh webhook. Halaman menampilkan status dan sisa waktu pembayaran secara langsung.
- **Aplikasi:** deploy Uptime Kuma atau n8n sebagai container Docker untuk 30 hari. Kalau gagal menyala, saldo kembali otomatis.
- **AI:** API key dan endpoint `/v1/chat/completions` dengan format OpenAI, dibayar per token.
- **Riwayat:** setiap perubahan saldo tercatat, dan setiap pembayaran bisa dilihat statusnya.

| Aplikasi | Saldo | AI |
| --- | --- | --- |
| ![Aplikasi](docs/aplikasi.png) | ![Saldo](docs/saldo.png) | ![AI](docs/ai.png) |

## Teknologi

| Bagian | Dipakai |
| --- | --- |
| Backend | Go (`net/http`), pgx, go-redis |
| Data | PostgreSQL 17, Redis 7 |
| Container | Docker |
| Frontend | React, TypeScript, Vite |
| Layanan luar | Sumopod Managed Payment, Groq |

## Cara kerja saldo

Saldo tidak disimpan sebagai satu angka. Setiap uang masuk dan keluar menjadi satu baris di tabel `ledger_entries`, dan saldo adalah jumlah semua baris milik pengguna. Baris lama tidak pernah diubah, jadi riwayatnya selalu bisa ditelusuri.

| Kejadian | Yang dilakukan |
| --- | --- |
| Webhook yang sama datang dua kali | Status top up dan `UNIQUE (topup_id)` memastikan saldo hanya bertambah sekali |
| Webhook palsu | Ditolak karena signature HMAC-SHA256 tidak cocok atau waktunya lewat dari 5 menit |
| Dua deploy bersamaan dengan saldo untuk satu | Baris pengguna dikunci dengan `FOR UPDATE`, jadi hanya satu yang berhasil |
| Container gagal menyala | Container dihapus dan saldo dikembalikan sebagai baris baru |
| Server mati di tengah deploy atau permintaan AI | Saat menyala lagi, server mengembalikan saldo untuk proses yang terputus |
| Biaya AI belum diketahui sebelum dijawab | Biaya maksimum ditahan dulu, lalu sisanya dikembalikan setelah jumlah token diketahui |

API key hanya ditampilkan sekali. Yang disimpan di database adalah hash SHA-256 dan empat huruf terakhirnya. Password disimpan dengan bcrypt.

## Cara kerja pendaftaran

Akun baru dibuat setelah kode dari email dimasukkan dengan benar. Sebelum itu, data pendaftaran hanya ada di Redis selama 10 menit.

- Satu kode hanya bisa dicoba 5 kali.
- Kode baru bisa diminta setelah 1 menit, paling banyak 5 kali per jam untuk satu email.
- Setelah 5 kali login gagal, email itu harus menunggu sampai 15 menit.

## Keamanan

- **Container:** dibatasi memori, CPU, dan jumlah prosesnya, tidak bisa menambah hak akses, dan tidak bisa saling terhubung di jaringan Docker.
- **Batas per pengguna:** 5 aplikasi aktif, 10 permintaan AI per menit, serta masing-masing 20 deploy, top up, dan API key baru per jam.
- **Request:** ukurannya paling besar 1 MB, dan koneksi yang lambat diputus.
- **Session:** cookie `HttpOnly` dan `SameSite=Lax`, ditambah `Secure` kalau `APP_URL` memakai `https`.
- **Akses data:** setiap query aplikasi, pembayaran, dan API key dibatasi ke pemiliknya.

## Menjalankan di laptop

Yang dibutuhkan: Go 1.27, Node.js 22, Docker, API key dan webhook secret dari Sumopod Managed Payment (sandbox), serta API key dari Groq.

**1. Database**

```sh
docker compose up -d
for f in backend/migrations/*.sql; do
  docker compose exec -T postgres psql -U petikemas -d petikemas -v ON_ERROR_STOP=1 < "$f"
done
```

Migrasi cukup dijalankan sekali. Kalau database belum siap, tunggu beberapa detik lalu ulangi.

Unduh juga image aplikasinya, supaya deploy pertama tidak melewati batas waktu 2 menit:

```sh
docker pull louislam/uptime-kuma:1
docker pull n8nio/n8n:3.7.8
```

**2. Backend**

```sh
cd backend
cp .env.example .env
```

Isi `SUMOPOD_API_KEY`, `SUMOPOD_WEBHOOK_SECRET`, dan `GROQ_API_KEY` di `.env`, lalu:

```sh
set -a; source .env; set +a
go run .
```

Backend berjalan di `http://127.0.0.1:8080`.

`SMTP_USER` dan `SMTP_PASSWORD` boleh dikosongkan. Kalau kosong, kode pendaftaran ditampilkan di terminal backend. Untuk mengirim email sungguhan, isi dengan alamat Gmail dan [app password](https://support.google.com/accounts/answer/185833)-nya.

**3. Frontend**, di terminal lain:

```sh
cd frontend
npm install
npm run dev
```

Buka `http://localhost:5173`.

**4. Webhook.** Sumopod perlu alamat publik untuk mengabarkan pembayaran. Dengan backend menyala, jalankan:

```sh
bash tunnel.sh
```

Simpan alamat yang muncul sebagai webhook URL di dashboard Sumopod. Alamat ini berganti setiap kali tunnel dibuka.

Pembayaran dibuka di tab baru, dan tab PetiKemas berubah sendiri setelah webhook masuk. Kalau `APP_URL` memakai `https`, Sumopod juga mendapat alamat untuk mengarahkan pengguna kembali.

## Memanggil AI

Buat API key di halaman AI, lalu:

```sh
curl http://127.0.0.1:8080/v1/chat/completions \
  -H "Authorization: Bearer ptk_KEY_KAMU" \
  -d '{"model":"openai/gpt-oss-20b",
       "messages":[{"role":"user","content":"Halo"}]}'
```

Endpoint ini menerima `model` dan `messages`. Streaming belum didukung, dan jawaban dibatasi 1.024 token.

## Endpoint

| Endpoint | Akses | Kegunaan |
| --- | --- | --- |
| `POST /register`, `POST /register/verify` | Publik | Meminta kode dan menyelesaikan pendaftaran |
| `POST /login`, `POST /logout` | Publik | Masuk dan keluar |
| `GET /catalog` | Publik | Daftar aplikasi, model, dan harga |
| `GET /me`, `GET /balance`, `GET /ledger` | Session | Data pengguna, saldo, riwayat |
| `GET /topups`, `POST /topups`, `GET /topups/{id}` | Session | Log pembayaran, membuat, dan mengecek top up |
| `GET /deployments`, `POST /deployments`, `DELETE /deployments/{id}` | Session | Aplikasi |
| `GET /api-keys`, `POST /api-keys`, `DELETE /api-keys/{id}` | Session | API key |
| `POST /v1/chat/completions` | API key | Memanggil model AI |
| `POST /webhooks/sumopod` | Signature | Kabar pembayaran dari Sumopod |

## Tes

```sh
cd backend
set -a; source .env; set +a
go test ./...
```

Tes ini mencakup perhitungan biaya AI, dua deploy bersamaan dengan saldo untuk satu, dan menjalankan container sungguhan. Database dan Docker harus menyala.

## Batasan

- Aplikasi yang di-deploy hanya bisa dibuka dari komputer yang menjalankan backend.
- Setelah 30 hari aplikasi dihapus. Belum ada perpanjangan.
- Data aplikasi ikut hilang saat aplikasi dihapus.
- Belum ada fitur lupa password.
- Belum ada batas permintaan per alamat IP untuk pendaftaran.
- Pembayaran memakai sandbox, jadi tidak ada uang sungguhan.
