# PRD: NetTopo, Aplikasi Web Pembuat Topologi Jaringan

Versi 1.1 (draf), 25 Desember 2026. NetTopo adalah nama sementara.

## 1. Ringkasan

Aplikasi web sederhana untuk menggambar topologi jaringan dengan drag and drop. Tanpa login dan tanpa backend. Hasilnya bisa diekspor ke JPG atau PDF, dan proyek bisa disimpan sebagai file untuk diedit lagi.

**Masalah:** alat seperti app.diagrams.net terlalu umum untuk kebutuhan jaringan.

**Pengguna:** siswa/mahasiswa jaringan, guru, teknisi, dan admin jaringan.

**Prinsip:** sederhana. Fitur di luar dokumen ini tidak dikerjakan di versi 1.

## 2. Halaman Awal

Saat website dibuka, pengguna memilih cara memulai:

```
+-----------------------------------------------------------+
|  NetTopo                                  [ Buka File ]   |
|                                                           |
|  Mulai topologi baru                                      |
|  [ + Blank Canvas ]  [ Star ]  [ Bus ]  [ Ring ]          |
|  [ Mesh ]            [ Tree ]  [ Kantor Kecil ]           |
+-----------------------------------------------------------+
```

- **Blank Canvas:** membuka kanvas kosong.
- **Template:** setiap kartu menampilkan gambar pratinjau dan nama. Klik untuk membuka contoh yang sudah berisi perangkat, kabel, dan label, lalu bebas diedit.
- **Buka File:** melanjutkan proyek `.nettopo` yang sudah diunduh.
- Jika ada pekerjaan yang tersimpan otomatis, tampilkan tombol **Lanjutkan proyek terakhir**. Memilih Blank Canvas atau template akan meminta konfirmasi sebelum menggantinya.

| Template | Isi contoh |
|---|---|
| Star | 1 switch, 4 PC |
| Bus | Kabel backbone, 4 PC |
| Ring | 4 switch melingkar |
| Mesh | 4 router saling terhubung |
| Tree | 1 switch utama, 2 switch cabang, 4 PC |
| Kantor Kecil | Internet, router, switch, access point, printer, PC, laptop |

## 3. Fitur

### Editor
- Drag and drop perangkat dari panel kiri ke kanvas.
- Pindah, salin, tempel, hapus, undo, redo.
- Zoom, geser kanvas, dan snap to grid.

### Perangkat
- Internet/Cloud, Modem, Router, Switch, Hub, Access Point, Firewall, Server, PC, Laptop, Smartphone, Printer, CCTV.
- Data opsional: nama, IP address, catatan.

### Kabel
- Jenis: UTP Straight, UTP Crossover, Fiber Optic, Wireless. Masing-masing punya warna atau gaya garis sendiri.
- Kabel tetap tersambung saat perangkat dipindah.
- Label port di kedua ujung dan label tengah.

### Label dan Layout
- Teks bebas.
- Kotak area berjudul (contoh: LAN, Ruang Server).

### Ekspor
- JPG.
- PDF ukuran A4, potret atau lanskap, diagram disesuaikan agar muat satu halaman.

### File Proyek
- Unduh proyek sebagai `.nettopo` (format JSON).
- Buka kembali untuk diedit. File yang tidak valid ditolak dengan pesan yang jelas.
- Autosave di browser sebagai cadangan.

## 4. Tidak Termasuk di Versi 1

Login, cloud, kolaborasi, simulasi jaringan, auto layout, multi halaman, ikon unggahan sendiri, dan ekspor format lain.

## 5. Teknis

| Kebutuhan | Pilihan |
|---|---|
| Framework | React + TypeScript + Vite |
| Diagram | React Flow |
| Ekspor | html-to-image (JPG), jsPDF (PDF berisi gambar resolusi tinggi) |
| Autosave | localStorage |
| Hosting | Statis (Vercel atau Netlify) |

Template disimpan sebagai file JSON dengan format yang sama seperti file proyek, sehingga tidak perlu kode khusus.

## 6. Kriteria Selesai

- [ ] Halaman awal menampilkan Blank Canvas, enam template, dan Buka File.
- [ ] Setiap template bisa dibuka dan diedit.
- [ ] Simpan lalu buka kembali menghasilkan diagram yang sama.
- [ ] JPG dan PDF tidak memotong objek atau label.
- [ ] Berjalan di Chrome, Edge, dan Firefox versi terbaru.

## 7. Tahapan

1. Editor: perangkat, kabel, label, area.
2. Simpan/buka file, autosave, ekspor.
3. Halaman awal, template, dan pengujian.
