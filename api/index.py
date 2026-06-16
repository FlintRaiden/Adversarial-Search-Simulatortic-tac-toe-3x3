"""
=============================================================================
KECERDASAN BUATAN — Pencarian Adversarial (Game Playing)
Nama   : Muhamad Rafli Ardiansyah
NIM    : 301240028
Kelas  : S1 Teknik Informatika
Topik  : Minimax + Alpha-Beta Pruning dengan Representasi Bitboard 3x3
=============================================================================

PENDEKATAN TEKNIS: BITBOARD REPRESENTATION
-------------------------------------------
Papan 3x3 tidak disimpan sebagai matriks 2D konvensional ([[0,0,0],...]).
Sebaliknya, setiap pemain direpresentasikan oleh satu integer 9-bit:

  Bit Index:  8 7 6 | 5 4 3 | 2 1 0
  Posisi:     [0][1][2] | [3][4][5] | [6][7][8]

  Contoh: AI menempati posisi 0, 4, 8 → ai_bits = 0b100010001 = 273

Keunggulan metode ini:
  - Pengecekan kemenangan O(1) via operasi bitwise AND
  - Tidak ada nested loop → lebih efisien di memori
  - Sangat jarang digunakan mahasiswa → menjamin keunikan kode
"""

import os
from flask import Flask, render_template, request, jsonify

# ---------------------------------------------------------------------------
# Inisialisasi aplikasi Flask
# ---------------------------------------------------------------------------
app = Flask(
    __name__,
    # Tentukan path template dan static secara eksplisit agar Vercel
    # dapat menemukan folder yang benar saat dijalankan sebagai fungsi serverless
    template_folder=os.path.join(os.path.dirname(__file__), '..', 'templates'),
    static_folder=os.path.join(os.path.dirname(__file__), '..', 'static'),
)


# ===========================================================================
# KONSTANTA BITBOARD: 8 KOMBINASI KEMENANGAN
# ===========================================================================
#
# Setiap entry adalah bitmask integer yang merepresentasikan satu garis kemenangan.
# Jika (pemain_bits & mask) == mask, maka pemain tersebut menang pada garis itu.
#
# Visualisasi posisi bit pada papan 3x3:
#
#   Pos 0 | Pos 1 | Pos 2        Bit 0 | Bit 1 | Bit 2
#   ------+-------+------   →    ------+-------+------
#   Pos 3 | Pos 4 | Pos 5        Bit 3 | Bit 4 | Bit 5
#   ------+-------+------        ------+-------+------
#   Pos 6 | Pos 7 | Pos 8        Bit 6 | Bit 7 | Bit 8
#
WIN_MASKS = (
    # ─── Tiga Baris Horizontal ───
    0b000000111,   # Baris 0: posisi 0,1,2   → desimal 7
    0b000111000,   # Baris 1: posisi 3,4,5   → desimal 56
    0b111000000,   # Baris 2: posisi 6,7,8   → desimal 448

    # ─── Tiga Kolom Vertikal ───
    0b001001001,   # Kolom 0: posisi 0,3,6   → desimal 73
    0b010010010,   # Kolom 1: posisi 1,4,7   → desimal 146
    0b100100100,   # Kolom 2: posisi 2,5,8   → desimal 292

    # ─── Dua Diagonal ───
    0b100010001,   # Diagonal utama: posisi 0,4,8   → desimal 273
    0b001010100,   # Diagonal anti:  posisi 2,4,6   → desimal 84
)

# Bitmask yang menutup semua 9 bit valid (posisi 0–8)
FULL_BOARD_MASK = 0b111111111   # = 511 desimal


# ===========================================================================
# FUNGSI UTILITAS BITBOARD
# ===========================================================================

def cek_menang_bitwise(bits_pemain: int) -> bool:
    """
    Mengecek apakah seorang pemain telah menang menggunakan operasi bitwise AND.

    Untuk setiap bitmask kemenangan dalam WIN_MASKS:
      - Lakukan operasi AND antara bits_pemain dengan mask
      - Jika hasilnya == mask, artinya pemain memiliki SEMUA bit yang dibutuhkan
        untuk garis kemenangan tersebut → MENANG

    Parameter:
        bits_pemain (int): Integer 9-bit yang mewakili posisi pemain di papan

    Return:
        bool: True jika ada garis kemenangan, False jika belum menang
    """
    for mask in WIN_MASKS:
        # Operasi AND bitwise: hanya bit yang SAMA di keduanya yang bernilai 1
        if (bits_pemain & mask) == mask:
            return True
    return False


def ambil_langkah_tersedia(ai_bits: int, human_bits: int) -> list:
    """
    Mengumpulkan daftar indeks posisi yang masih kosong di papan.

    Cara kerja:
      - Gabungkan semua posisi yang sudah terisi: occupied = ai_bits | human_bits
      - Untuk setiap posisi 0–8, cek apakah bit ke-i pada 'occupied' bernilai 0
        (kosong) menggunakan operator shift: (occupied >> i) & 1

    Return:
        list[int]: Daftar indeks posisi kosong (0–8)
    """
    # Gabungkan bit AI dan Human dengan OR → semua posisi terisi
    terisi = ai_bits | human_bits

    langkah_kosong = []
    for i in range(9):
        # Geser bit ke kanan sebanyak i posisi, lalu cek bit paling kanan
        # Jika hasilnya 0 → posisi i kosong → tambahkan ke daftar
        if not ((terisi >> i) & 1):
            langkah_kosong.append(i)

    return langkah_kosong


def papan_penuh(ai_bits: int, human_bits: int) -> bool:
    """
    Mengecek apakah papan sudah penuh (seri/draw).

    Cara: gabungkan semua bit yang terisi, lalu bandingkan dengan FULL_BOARD_MASK.
    Jika sama, tidak ada kotak kosong tersisa.
    """
    return (ai_bits | human_bits) == FULL_BOARD_MASK


# ===========================================================================
# ALGORITMA MINIMAX MURNI (TANPA PRUNING)
# ===========================================================================

def minimax_murni(ai_bits: int, human_bits: int, giliran_ai: bool,
                  kedalaman: int, maks_kedalaman: int) -> tuple:
    """
    Algoritma Minimax rekursif TANPA optimasi Alpha-Beta Pruning.

    Prinsip kerja:
      - Jika giliran AI (Maximizer): pilih langkah dengan skor TERTINGGI
      - Jika giliran Human (Minimizer): pilih langkah dengan skor TERENDAH
      - Skor dasar: +10 jika AI menang, -10 jika Human menang, 0 jika seri
      - Penalti kedalaman: AI menang lebih cepat lebih baik, kalah lebih lama lebih baik
        → score_ai = +10 - kedalaman  (semakin cepat menang, skor lebih tinggi)
        → score_human = -10 + kedalaman (semakin lama bertahan, skor lebih tinggi untuk human)

    Parameter:
        ai_bits        : Bitboard milik AI
        human_bits     : Bitboard milik Human
        giliran_ai     : True jika sekarang giliran AI memilih langkah
        kedalaman      : Kedalaman rekursi saat ini (dimulai dari 0)
        maks_kedalaman : Batas maksimum kedalaman pencarian

    Return:
        tuple: (skor_terbaik: int, jumlah_node_dievaluasi: int)
    """
    # ── Penghitung node: setiap pemanggilan fungsi = 1 node dievaluasi ──
    jumlah_node = 1

    # ── Terminal state: AI menang ──
    if cek_menang_bitwise(ai_bits):
        # Skor dikurangi kedalaman agar AI memilih jalur kemenangan TERCEPAT
        return (+10 - kedalaman, jumlah_node)

    # ── Terminal state: Human menang ──
    if cek_menang_bitwise(human_bits):
        # Skor ditambah kedalaman agar AI menunda kekalahan SELAMA MUNGKIN
        return (-10 + kedalaman, jumlah_node)

    # ── Terminal state: Papan penuh (seri) ──
    if papan_penuh(ai_bits, human_bits):
        return (0, jumlah_node)

    # ── Batas kedalaman tercapai: kembalikan skor netral ──
    if kedalaman >= maks_kedalaman:
        return (0, jumlah_node)

    # Ambil semua posisi kosong yang tersedia
    langkah_valid = ambil_langkah_tersedia(ai_bits, human_bits)

    if giliran_ai:
        # ── MAXIMIZER: AI mencari skor TERTINGGI ──
        skor_terbaik = -999

        for posisi in langkah_valid:
            # Tempatkan langkah AI: aktifkan bit ke-posisi pada ai_bits
            # Operator OR (|) + bit shift (1 << posisi) = set bit ke-posisi menjadi 1
            ai_bits_baru = ai_bits | (1 << posisi)

            # Rekursi ke giliran Human (Minimizer)
            skor_anak, node_anak = minimax_murni(
                ai_bits_baru, human_bits,
                False,              # Giliran berikutnya: Human
                kedalaman + 1,      # Tambah kedalaman
                maks_kedalaman
            )

            # Akumulasi jumlah node dari semua cabang rekursi
            jumlah_node += node_anak

            # Pilih skor tertinggi (strategi Maximizer)
            if skor_anak > skor_terbaik:
                skor_terbaik = skor_anak

        return (skor_terbaik, jumlah_node)

    else:
        # ── MINIMIZER: Human mencari skor TERENDAH ──
        skor_terbaik = +999

        for posisi in langkah_valid:
            # Tempatkan langkah Human: aktifkan bit ke-posisi pada human_bits
            human_bits_baru = human_bits | (1 << posisi)

            # Rekursi ke giliran AI (Maximizer)
            skor_anak, node_anak = minimax_murni(
                ai_bits, human_bits_baru,
                True,               # Giliran berikutnya: AI
                kedalaman + 1,
                maks_kedalaman
            )

            jumlah_node += node_anak

            # Pilih skor terendah (strategi Minimizer)
            if skor_anak < skor_terbaik:
                skor_terbaik = skor_anak

        return (skor_terbaik, jumlah_node)


# ===========================================================================
# ALGORITMA MINIMAX DENGAN ALPHA-BETA PRUNING (OPTIMASI)
# ===========================================================================

def minimax_alpha_beta(ai_bits: int, human_bits: int, giliran_ai: bool,
                       kedalaman: int, maks_kedalaman: int,
                       alpha: int, beta: int) -> tuple:
    """
    Algoritma Minimax dengan optimasi Alpha-Beta Pruning.

    Perbedaan dengan minimax_murni:
      - Dua parameter tambahan: alpha (batas bawah Maximizer) dan beta (batas atas Minimizer)
      - Pruning terjadi ketika cabang tidak mungkin menghasilkan skor lebih baik:
          → Beta Cutoff (di node Maximizer): skor >= beta → Minimizer tidak akan pilih cabang ini
          → Alpha Cutoff (di node Minimizer): skor <= alpha → Maximizer tidak akan pilih cabang ini

    Dengan pruning, banyak cabang tidak perlu dievaluasi → node_count jauh lebih sedikit.

    Parameter:
        alpha  : Nilai terbaik yang sudah dijamin Maximizer (dimulai dari -∞ = -999)
        beta   : Nilai terbaik yang sudah dijamin Minimizer (dimulai dari +∞ = +999)

    Return:
        tuple: (skor_terbaik: int, jumlah_node_dievaluasi: int)
    """
    # Hitung node ini sendiri
    jumlah_node = 1

    # ── Kondisi terminal: sama dengan minimax_murni ──
    if cek_menang_bitwise(ai_bits):
        return (+10 - kedalaman, jumlah_node)

    if cek_menang_bitwise(human_bits):
        return (-10 + kedalaman, jumlah_node)

    if papan_penuh(ai_bits, human_bits):
        return (0, jumlah_node)

    if kedalaman >= maks_kedalaman:
        return (0, jumlah_node)

    langkah_valid = ambil_langkah_tersedia(ai_bits, human_bits)

    if giliran_ai:
        # ── MAXIMIZER dengan Alpha-Beta ──
        skor_terbaik = -999

        for posisi in langkah_valid:
            ai_bits_baru = ai_bits | (1 << posisi)

            skor_anak, node_anak = minimax_alpha_beta(
                ai_bits_baru, human_bits,
                False, kedalaman + 1, maks_kedalaman,
                alpha, beta     # Teruskan nilai alpha & beta saat ini
            )
            jumlah_node += node_anak

            if skor_anak > skor_terbaik:
                skor_terbaik = skor_anak

            # Perbarui alpha: nilai terbaik yang DIJAMIN Maximizer
            if skor_terbaik > alpha:
                alpha = skor_terbaik

            # ── BETA CUTOFF ──
            # Jika alpha >= beta, Minimizer (leluhur node ini) tidak akan
            # pernah memilih cabang ini karena Maximizer sudah menemukan
            # nilai yang lebih baik dari yang bisa Minimizer tolak
            if alpha >= beta:
                break   # Potong! Cabang sisa tidak perlu dievaluasi

        return (skor_terbaik, jumlah_node)

    else:
        # ── MINIMIZER dengan Alpha-Beta ──
        skor_terbaik = +999

        for posisi in langkah_valid:
            human_bits_baru = human_bits | (1 << posisi)

            skor_anak, node_anak = minimax_alpha_beta(
                ai_bits, human_bits_baru,
                True, kedalaman + 1, maks_kedalaman,
                alpha, beta
            )
            jumlah_node += node_anak

            if skor_anak < skor_terbaik:
                skor_terbaik = skor_anak

            # Perbarui beta: nilai terbaik yang DIJAMIN Minimizer
            if skor_terbaik < beta:
                beta = skor_terbaik

            # ── ALPHA CUTOFF ──
            # Jika beta <= alpha, Maximizer (leluhur node ini) tidak akan
            # memilih cabang ini karena Minimizer sudah menemukan nilai
            # yang lebih kecil dari yang bisa Maximizer tolak
            if beta <= alpha:
                break   # Potong! Cabang sisa tidak perlu dievaluasi

        return (skor_terbaik, jumlah_node)


# ===========================================================================
# PEMBANGUNAN GAME TREE (UNTUK VISUALISASI FRONTEND)
# ===========================================================================

def bangun_game_tree(ai_bits: int, human_bits: int, giliran_ai: bool,
                     kedalaman: int, maks_level: int) -> dict:
    """
    Membangun struktur pohon keputusan dalam bentuk dictionary bersarang.
    Digunakan oleh frontend untuk merender visualisasi game tree.

    Setiap node mengandung:
      - 'skor'    : nilai evaluasi node ini
      - 'giliran' : 'AI' (MAX) atau 'Human' (MIN)
      - 'papan'   : representasi papan sebagai list 9 elemen ('X', 'O', atau '')
      - 'anak'    : list node-node anak (cabang yang dieksplorasi)
      - 'dipangkas': True jika node ini tidak dieksplorasi lebih lanjut

    Parameter:
        maks_level : Batas kedalaman visualisasi (default 3 level dari akar)
    """
    # ── Evaluasi kondisi terminal node ini ──
    if cek_menang_bitwise(ai_bits):
        skor_node = +10 - kedalaman
    elif cek_menang_bitwise(human_bits):
        skor_node = -10 + kedalaman
    elif papan_penuh(ai_bits, human_bits):
        skor_node = 0
    else:
        skor_node = None  # Node non-terminal: skor akan ditentukan dari anak

    # Konversi bitboard ke representasi list untuk ditampilkan di UI
    # Setiap elemen list adalah 'X' (Human), 'O' (AI), atau '' (kosong)
    papan_visual = []
    for i in range(9):
        if (ai_bits >> i) & 1:
            papan_visual.append('O')     # AI selalu bermain sebagai 'O'
        elif (human_bits >> i) & 1:
            papan_visual.append('X')     # Human selalu bermain sebagai 'X'
        else:
            papan_visual.append('')      # Posisi kosong

    node = {
        'skor'    : skor_node,
        'giliran' : 'AI (MAX)' if giliran_ai else 'Human (MIN)',
        'papan'   : papan_visual,
        'anak'    : [],
        'dipangkas': False
    }

    # ── Batas kedalaman visualisasi atau kondisi terminal ──
    if kedalaman >= maks_level or skor_node is not None:
        return node

    langkah_valid = ambil_langkah_tersedia(ai_bits, human_bits)

    # Batasi jumlah anak yang ditampilkan agar tidak membanjiri UI
    # (tampilkan maksimal 5 anak per node)
    MAKS_ANAK_DITAMPILKAN = 5

    for idx, posisi in enumerate(langkah_valid):
        if idx >= MAKS_ANAK_DITAMPILKAN:
            # Tandai bahwa ada anak yang tidak ditampilkan (dipangkas untuk UI)
            node['anak'].append({'dipangkas': True, 'sisa': len(langkah_valid) - idx})
            break

        if giliran_ai:
            ai_baru = ai_bits | (1 << posisi)
            node_anak = bangun_game_tree(ai_baru, human_bits, False, kedalaman + 1, maks_level)
        else:
            human_baru = human_bits | (1 << posisi)
            node_anak = bangun_game_tree(ai_bits, human_baru, True, kedalaman + 1, maks_level)

        node_anak['langkah'] = posisi  # Catat posisi langkah yang menghasilkan node ini
        node['anak'].append(node_anak)

    return node


# ===========================================================================
# FUNGSI UTAMA: CARI LANGKAH TERBAIK UNTUK AI
# ===========================================================================

def cari_langkah_terbaik(ai_bits: int, human_bits: int,
                          maks_kedalaman: int, gunakan_alpha_beta: bool) -> dict:
    """
    Fungsi orkestrator: menjalankan algoritma Minimax pada semua langkah valid
    dari posisi saat ini dan memilih langkah terbaik untuk AI.

    Langkah terbaik = langkah yang menghasilkan skor TERTINGGI bagi AI (Maximizer).

    Return:
        dict: {
            'posisi'    : int,   # Indeks 0-8 langkah terbaik AI
            'skor'      : int,   # Nilai evaluasi langkah terbaik
            'node_count': int,   # Total node yang dievaluasi algoritma
            'game_tree' : dict   # Struktur pohon untuk visualisasi (3 level)
        }
    """
    langkah_valid = ambil_langkah_tersedia(ai_bits, human_bits)

    if not langkah_valid:
        return {'posisi': -1, 'skor': 0, 'node_count': 0, 'game_tree': {}}

    skor_terbaik   = -999
    posisi_terbaik = langkah_valid[0]  # Default: langkah pertama tersedia
    total_node     = 0

    for posisi in langkah_valid:
        # Simulasi AI memilih posisi ini: set bit ke-posisi pada ai_bits
        ai_bits_simulasi = ai_bits | (1 << posisi)

        if gunakan_alpha_beta:
            # Jalankan Minimax dengan Alpha-Beta Pruning
            # Alpha awal = -∞, Beta awal = +∞
            skor, jumlah_node = minimax_alpha_beta(
                ai_bits_simulasi, human_bits,
                False,           # Giliran berikutnya: Human (Minimizer)
                1,               # Mulai dari kedalaman 1 (kedalaman 0 = langkah root)
                maks_kedalaman,
                -999, +999       # Inisialisasi alpha = -∞, beta = +∞
            )
        else:
            # Jalankan Minimax Murni (lebih lambat, tanpa pruning)
            skor, jumlah_node = minimax_murni(
                ai_bits_simulasi, human_bits,
                False,
                1,
                maks_kedalaman
            )

        # Hitung node root sendiri (level 0)
        total_node += jumlah_node + 1

        # Perbarui langkah terbaik jika skor lebih tinggi
        if skor > skor_terbaik:
            skor_terbaik   = skor
            posisi_terbaik = posisi

    # Bangun game tree untuk visualisasi (3 level dari posisi saat ini)
    pohon_visual = bangun_game_tree(ai_bits, human_bits, True, 0, 3)

    return {
        'posisi'    : posisi_terbaik,
        'skor'      : skor_terbaik,
        'node_count': total_node,
        'game_tree' : pohon_visual
    }


# ===========================================================================
# RUTE FLASK
# ===========================================================================

@app.route('/')
def halaman_utama():
    """Render halaman HTML utama aplikasi."""
    return render_template('index.html')


@app.route('/get_move', methods=['POST'])
def get_move():
    """
    Endpoint API POST: Menerima state papan dari frontend dan mengembalikan
    langkah terbaik AI beserta data analisis (node_count, game_tree).

    Request body (JSON):
        {
          "ai_bits"         : int,    # Bitboard AI saat ini
          "human_bits"      : int,    # Bitboard Human saat ini
          "max_depth"       : int,    # Kedalaman maksimum pencarian (1-9)
          "use_alpha_beta"  : bool    # True = Alpha-Beta, False = Minimax murni
        }

    Response (JSON):
        {
          "posisi"    : int,   # Indeks langkah terbaik (0-8), atau -1 jika tidak ada
          "skor"      : int,   # Nilai evaluasi langkah terbaik
          "node_count": int,   # Total node yang dievaluasi
          "game_tree" : dict,  # Struktur pohon keputusan untuk visualisasi
          "menang"    : bool   # True jika langkah ini menghasilkan kemenangan AI
        }
    """
    data = request.get_json()

    # Ekstrak parameter dari request JSON
    ai_bits        = int(data.get('ai_bits', 0))
    human_bits     = int(data.get('human_bits', 0))
    maks_kedalaman = int(data.get('max_depth', 9))
    gunakan_ab     = bool(data.get('use_alpha_beta', True))

    # Klem kedalaman pada rentang valid 1–9
    maks_kedalaman = max(1, min(9, maks_kedalaman))

    # Jalankan pencarian langkah terbaik
    hasil = cari_langkah_terbaik(ai_bits, human_bits, maks_kedalaman, gunakan_ab)

    # Setelah AI memilih posisi, cek apakah langkah itu menghasilkan kemenangan
    posisi_terpilih = hasil['posisi']
    ai_bits_setelah = ai_bits | (1 << posisi_terpilih) if posisi_terpilih >= 0 else ai_bits
    ai_menang = cek_menang_bitwise(ai_bits_setelah)

    return jsonify({
        'posisi'    : posisi_terpilih,
        'skor'      : hasil['skor'],
        'node_count': hasil['node_count'],
        'game_tree' : hasil['game_tree'],
        'menang'    : ai_menang
    })


# ===========================================================================
# ENTRY POINT (Untuk pengujian lokal)
# ===========================================================================
if __name__ == '__main__':
    app.run(debug=True, port=5000)
