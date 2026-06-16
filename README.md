# Adversarial Search Simulator — Tic-Tac-Toe AI

**Kecerdasan Buatan | S1 Teknik Informatika**  
Muhamad Rafli Ardiansyah · NIM 301240028

---

## Deskripsi

Aplikasi web interaktif yang mensimulasikan permainan **Tic-Tac-Toe 3×3** antara Human dan AI. AI ditenagai oleh algoritma **Minimax** dan optimasi **Alpha-Beta Pruning**, diimplementasikan dari nol menggunakan pendekatan **Bitboard Representation** yang unik — papan 3×3 direpresentasikan sebagai dua integer 9-bit, bukan matriks 2D konvensional.

## Fitur

| Fitur | Status |
|---|---|
| Mode Human vs AI (Minimax optimal) | ✅ |
| Toggle: Minimax Murni vs Minimax + Alpha-Beta | ✅ |
| Counter evaluasi node (Minimax vs Alpha-Beta) | ✅ |
| Pengaturan kedalaman pencarian (Depth Slider 1–9) | ✅ |
| Visualisasi Game Tree (3 level) | ✅ |
| Persentase penghematan node Alpha-Beta | ✅ |
| Indikator giliran & status permainan | ✅ |
| Skor sesi (Human / AI / Seri) | ✅ |
| Tampilan responsif (Desktop & Mobile) | ✅ |

## Pendekatan Teknis Unik: Bitboard

Papan 3×3 **tidak** disimpan sebagai matriks 2D. Sebaliknya:

```
Posisi bit pada papan:
  0 | 1 | 2       Bit:  0b_bit8_bit7_bit6 | bit5_bit4_bit3 | bit2_bit1_bit0
  3 | 4 | 5  →
  6 | 7 | 8

Contoh: AI menempati pojok kiri atas (pos 0) dan tengah (pos 4) dan kanan bawah (pos 8):
  ai_bits = 0b100010001 = 273
```

Pengecekan kemenangan menggunakan operasi **bitwise AND**:
```python
WIN_MASKS = (7, 56, 448, 73, 146, 292, 273, 84)  # 8 garis kemenangan
for mask in WIN_MASKS:
    if (player_bits & mask) == mask:  # Menang!
```

## Struktur Proyek

```
adversarial-search-301240028/
├── api/
│   └── index.py          # Flask backend: Bitboard, Minimax, Alpha-Beta
├── static/
│   ├── css/style.css     # Desain responsif (Putih/Biru/#dc3545)
│   └── js/app.js         # Logika UI, Fetch API, render Game Tree
├── templates/
│   └── index.html        # Antarmuka utama
├── requirements.txt
├── vercel.json
└── README.md
```

## Stack Teknologi

- **Backend**: Python + Flask (serverless via Vercel)
- **Frontend**: Vanilla JavaScript (ES6+), HTML5, CSS3
- **Hosting**: Vercel + custom domain `.my.id`
- **Algoritma**: Minimax + Alpha-Beta Pruning (implementasi mandiri, tanpa library)

## Cara Menjalankan Lokal

```bash
# 1. Clone repository
git clone https://github.com/[username]/adversarial-search-301240028.git
cd adversarial-search-301240028

# 2. Install dependensi
pip install -r requirements.txt

# 3. Jalankan Flask
python api/index.py

# 4. Buka browser
# http://localhost:5000
```


## Demo

🔗 **Live Demo**: [namaanda.my.id](https://namaanda.my.id)  
📦 **GitHub**: https://github.com/FlintRaiden/Adversarial-Search-Simulatortic-tac-toe-3x3.git

## Referensi

- Russell, S., & Norvig, P. (2020). *Artificial Intelligence: A Modern Approach* (4th ed.). Pearson.
- Campbell, M., et al. (2002). Deep Blue. *Artificial Intelligence, 134*(1-2), 57-83.
