# DESIGN: NetTopo

Panduan tampilan dan interaksi, mengikuti PRD versi 1.1.

## 1. Prinsip

1. **Kanvas adalah pusatnya.** Panel dibuat tenang dan tipis.
2. **Warna punya arti.** Warna mencolok terutama dipakai untuk membedakan kabel.
3. **Langsung dipakai.** Tidak ada tutorial wajib atau pop-up pembuka.
4. **Yang terlihat adalah yang diekspor.** Grid dan penanda seleksi tidak ikut.

## 2. Warna

| Token | Hex | Dipakai untuk |
|---|---|---|
| `--bg` | `#EEF1F4` | Latar halaman dan panel |
| `--surface` | `#FFFFFF` | Kanvas, kartu, toolbar |
| `--ink` | `#17232F` | Teks dan ikon |
| `--muted` | `#5B6B7A` | Teks sekunder |
| `--line` | `#D3DAE1` | Garis pemisah dan grid |
| `--primary` | `#0B6E6E` | Tombol utama, seleksi, fokus |
| `--danger` | `#B3261E` | Hapus dan pesan error |

Versi 1 hanya memakai mode terang.

### Gaya Kabel

Setiap jenis dibedakan oleh warna **dan** pola garis, supaya tetap terbaca saat dicetak hitam putih.

| Kabel | Warna | Pola | Tebal |
|---|---|---|---|
| UTP Straight | `#1D63D8` | Solid | 2px |
| UTP Crossover | `#D9660B` | Putus-putus | 2px |
| Fiber Optic | `#C49A00` | Solid | 3px |
| Wireless | `#7A4FBF` | Titik-titik | 2px |

## 3. Tipografi

| Peran | Font | Ukuran / tebal |
|---|---|---|
| Judul halaman awal | IBM Plex Sans | 28px / 600 |
| Teks antarmuka | IBM Plex Sans | 14px / 400 |
| Nama perangkat | IBM Plex Sans | 13px / 600 |
| IP dan port | IBM Plex Mono | 12px / 400 |

Font mono dipakai agar angka IP dan port sejajar dan mudah dibaca. Font disertakan di aplikasi agar hasil ekspor konsisten.

## 4. Ukuran

- Kelipatan jarak: 4, 8, 12, 16, 24, 32px.
- Sudut: tombol dan input 6px, kartu 10px, perangkat tanpa kotak.
- Grid kanvas: 16px.
- Ikon perangkat: 48px. Ikon toolbar: 20px.

## 5. Halaman Awal

```
+------------------------------------------------------------+
| NetTopo                                      [ Buka File ] |
+------------------------------------------------------------+
|  Mulai topologi baru                                       |
|                                                            |
|  +----------+  +----------+  +----------+  +----------+    |
|  |    +     |  |   Star   |  |   Bus    |  |   Ring   |    |
|  +----------+  +----------+  +----------+  +----------+    |
|   Blank Canvas   Star          Bus           Ring          |
|                                                            |
|  +----------+  +----------+  +----------+                  |
|  |   Mesh   |  |   Tree   |  |  Kantor  |                  |
|  +----------+  +----------+  +----------+                  |
+------------------------------------------------------------+
```

- Konten rata kiri, lebar maksimum 960px.
- Pratinjau template adalah gambar topologi aslinya.
- Kartu Blank Canvas bergaris putus-putus dengan tanda tambah.
- Tombol **Lanjutkan proyek terakhir** muncul di atas daftar jika ada autosave.

## 6. Halaman Editor

```
+-------------------------------------------------------------+
| NetTopo | Nama proyek | Undo Redo | Buka  Simpan  [Ekspor]  |
+-----------+------------------------------------+------------+
| Perangkat |                                    | Properti   |
| [R] [SW]  |               KANVAS               | Nama       |
| [AP] [FW] |                                    | IP address |
| Kabel     |                                    | Catatan    |
| Area/Teks |                         [- 100% +] |            |
+-----------+------------------------------------+------------+
```

| Bagian | Lebar / tinggi |
|---|---|
| Toolbar atas | 52px |
| Panel kiri | 220px |
| Panel kanan | 260px, tampil hanya saat ada objek terpilih |

Di layar lebih sempit dari 1024px, panel bisa disembunyikan.

## 7. Komponen dan Interaksi

| Komponen | Perilaku |
|---|---|
| Item perangkat | Ikon dan nama; diseret ke kanvas, menempel ke grid saat dilepas |
| Perangkat di kanvas | Ikon, nama di bawahnya, lalu IP |
| Titik koneksi | Muncul saat kursor di atas perangkat; ditarik untuk membuat kabel |
| Kabel baru | Memakai jenis yang aktif di panel kiri |
| Label port | Di dekat ujung kabel, berlatar putih |
| Seleksi | Garis tepi 2px warna `--primary` |
| Area | Latar transparan, garis putus-putus, judul di kiri atas |
| Dialog ekspor | Pilih JPG atau PDF, orientasi, dan lihat pratinjau |

Ikon perangkat bergaya garis yang seragam (tebal 1,75px). Gambarnya harus bisa dikenali tanpa membaca nama.

## 8. Teks dan Pesan

| Situasi | Teks |
|---|---|
| Kanvas kosong | Seret perangkat dari panel kiri ke sini. |
| Proyek diunduh | Proyek disimpan. |
| File tidak valid | File tidak bisa dibuka. Pilih file .nettopo yang diunduh dari NetTopo. |
| Mengganti proyek | Proyek ini belum disimpan. Ganti dengan yang baru? |
| Ekspor berhasil | Diagram diekspor. |

## 9. Aksesibilitas

- Kontras teks minimal 4,5:1.
- Semua tombol bisa dijangkau lewat keyboard, dengan garis fokus yang terlihat.
- Tombol ikon memiliki tooltip dan label.
