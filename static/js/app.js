/**
 * =============================================================================
 * ADVERSARIAL SEARCH SIMULATOR — Frontend Logic
 * Nama   : Muhamad Rafli Ardiansyah | NIM: 301240028
 * Topik  : Minimax + Alpha-Beta Pruning (Tic-Tac-Toe 3x3)
 * =============================================================================
 *
 * ARSITEKTUR FRONTEND:
 * --------------------
 * Frontend menggunakan Vanilla JavaScript tanpa framework eksternal.
 * State permainan disimpan menggunakan pendekatan BITBOARD yang sama dengan
 * backend Python — dua integer yang merepresentasikan posisi AI dan Human.
 *
 * Alur kerja per giliran:
 *   1. Human klik sel → update humanBits → render papan
 *   2. Cek apakah Human menang (di frontend dengan logika bitwise JS)
 *   3. Kirim state ke backend via Fetch API POST /get_move
 *   4. Backend membalas: posisi AI, skor, node_count, game_tree
 *   5. Update aiBits → render papan → render game tree
 */

'use strict';

/* =============================================================================
   KONSTANTA BITBOARD (Identik dengan backend Python)
   ============================================================================= */

/**
 * WIN_MASKS: 8 bitmask kemenangan dalam bentuk array integer JavaScript.
 * Digunakan untuk pengecekan kemenangan di sisi frontend.
 *
 * Posisi bit pada papan 3x3:
 *   0 | 1 | 2
 *   3 | 4 | 5
 *   6 | 7 | 8
 */
const WIN_MASKS = [
  0b000000111,   // Baris 0: posisi 0,1,2
  0b000111000,   // Baris 1: posisi 3,4,5
  0b111000000,   // Baris 2: posisi 6,7,8
  0b001001001,   // Kolom 0: posisi 0,3,6
  0b010010010,   // Kolom 1: posisi 1,4,7
  0b100100100,   // Kolom 2: posisi 2,5,8
  0b100010001,   // Diagonal utama: posisi 0,4,8
  0b001010100,   // Diagonal anti:  posisi 2,4,6
];

const FULL_BOARD = 0b111111111; // Semua 9 bit bernilai 1 (papan penuh)

/* =============================================================================
   STATE PERMAINAN (Variabel Global)
   ============================================================================= */

let aiBits    = 0;       // Bitboard AI (O) — integer 9-bit
let humanBits = 0;       // Bitboard Human (X) — integer 9-bit
let giliranHuman = true; // true = giliran Human, false = giliran AI
let permiananSelesai = false;

let modeAlgoritma = 'minimax';  // 'minimax' atau 'alphabeta'
let kedalamanMaks  = 9;          // Nilai dari depth slider

// Riwayat node count untuk perbandingan Minimax vs Alpha-Beta
let riwayatNodeMinimax = null;
let riwayatNodeAB      = null;

// Skor sesi (tidak reset saat main lagi)
let skorHuman = 0;
let skorAI    = 0;
let skorSeri  = 0;

/* =============================================================================
   FUNGSI UTILITAS BITBOARD (Frontend)
   ============================================================================= */

/**
 * Mengecek apakah suatu bitboard merepresentasikan kondisi menang.
 * Menggunakan operasi bitwise AND — identik dengan backend.
 *
 * @param {number} bits - Bitboard pemain (integer)
 * @returns {boolean} true jika menang
 */
function cekMenangBitwise(bits) {
  for (const mask of WIN_MASKS) {
    // Jika AND antara bitboard pemain dan mask menghasilkan mask → menang
    if ((bits & mask) === mask) return true;
  }
  return false;
}

/**
 * Mengambil mask kemenangan yang cocok (untuk menyorot sel pemenang).
 *
 * @param {number} bits - Bitboard pemenang
 * @returns {number|null} Bitmask garis kemenangan, atau null jika belum menang
 */
function ambilMaskMenang(bits) {
  for (const mask of WIN_MASKS) {
    if ((bits & mask) === mask) return mask;
  }
  return null;
}

/**
 * Mengecek apakah papan penuh (kondisi seri).
 * @returns {boolean}
 */
function papanPenuh() {
  return (aiBits | humanBits) === FULL_BOARD;
}

/* =============================================================================
   RENDER PAPAN
   ============================================================================= */

/**
 * Menginisialisasi 9 sel papan permainan dan menambahkan event listener klik.
 * Dipanggil sekali saat halaman pertama dimuat.
 */
function inisialisasiPapan() {
  const papan = document.getElementById('board');
  papan.innerHTML = '';

  for (let i = 0; i < 9; i++) {
    const sel = document.createElement('div');
    sel.className = 'cell';
    sel.dataset.index = i;

    // Event listener: klik sel → proses giliran Human
    sel.addEventListener('click', () => klikSel(i));

    papan.appendChild(sel);
  }
}

/**
 * Memperbarui tampilan visual papan berdasarkan state aiBits dan humanBits.
 * Setiap sel diperiksa via operasi bit shift:
 *   - Bit ke-i pada aiBits bernilai 1 → sel milik AI (O)
 *   - Bit ke-i pada humanBits bernilai 1 → sel milik Human (X)
 *   - Keduanya 0 → sel kosong
 *
 * @param {number|null} maskMenang - Bitmask garis kemenangan (untuk highlight)
 */
function renderPapan(maskMenang = null) {
  const sels = document.querySelectorAll('.cell');

  sels.forEach((sel, i) => {
    // Hapus semua kelas lama sebelum menetapkan kelas baru
    sel.className = 'cell';
    sel.textContent = '';

    if ((aiBits >> i) & 1) {
      // Bit ke-i pada aiBits = 1 → posisi ini milik AI
      sel.classList.add('ai', 'occupied');
      sel.textContent = 'O';

      // Highlight sel jika termasuk dalam garis kemenangan
      if (maskMenang && ((maskMenang >> i) & 1)) {
        sel.classList.add('menang');
      }

    } else if ((humanBits >> i) & 1) {
      // Bit ke-i pada humanBits = 1 → posisi ini milik Human
      sel.classList.add('human', 'occupied');
      sel.textContent = 'X';

      if (maskMenang && ((maskMenang >> i) & 1)) {
        sel.classList.add('menang');
      }

    } else if (permiananSelesai) {
      // Permainan selesai tapi sel ini kosong → nonaktifkan
      sel.classList.add('disabled');
    }
  });
}

/* =============================================================================
   LOGIKA GILIRAN HUMAN
   ============================================================================= */

/**
 * Menangani klik pada sel papan oleh Human.
 * Urutan operasi:
 *   1. Validasi: abaikan jika permainan selesai, bukan giliran human, atau sel terisi
 *   2. Set bit ke-i pada humanBits
 *   3. Render papan & cek kondisi terminal
 *   4. Jika permainan lanjut → panggil giliranAI()
 *
 * @param {number} indeks - Indeks sel (0–8)
 */
function klikSel(indeks) {
  // ── Validasi: abaikan klik jika tidak valid ──
  if (permiananSelesai)  return;
  if (!giliranHuman)     return;

  // Cek apakah sel sudah terisi menggunakan operasi OR dan bit shift
  const terisi = aiBits | humanBits;
  if ((terisi >> indeks) & 1) return;  // Bit ke-indeks sudah 1 → sel terisi

  // ── Set bit ke-indeks pada humanBits ──
  // Operator OR (|) dengan (1 << indeks): aktifkan bit ke-indeks
  humanBits = humanBits | (1 << indeks);

  renderPapan();

  // ── Cek apakah Human menang setelah langkah ini ──
  if (cekMenangBitwise(humanBits)) {
    const mask = ambilMaskMenang(humanBits);
    renderPapan(mask);
    akhiriPermainan('human_menang');
    return;
  }

  // ── Cek seri ──
  if (papanPenuh()) {
    akhiriPermainan('seri');
    return;
  }

  // ── Lanjut ke giliran AI ──
  giliranHuman = false;
  updateStatusBox('thinking');
  nonaktifkanPapan();

  // Tunda 150ms agar animasi klik Human sempat terrender sebelum AI berpikir
  setTimeout(() => giliranAI(), 150);
}

/**
 * Menonaktifkan semua sel papan agar Human tidak bisa klik saat AI berpikir.
 */
function nonaktifkanPapan() {
  document.querySelectorAll('.cell:not(.occupied)').forEach(sel => {
    sel.classList.add('disabled');
  });
}

/**
 * Mengaktifkan kembali sel kosong setelah AI selesai berpikir.
 */
function aktifkanPapan() {
  document.querySelectorAll('.cell').forEach(sel => {
    sel.classList.remove('disabled');
  });
}

/* =============================================================================
   LOGIKA GILIRAN AI (KOMUNIKASI DENGAN BACKEND)
   ============================================================================= */

/**
 * Mengirim state papan ke backend Flask via Fetch API (POST /get_move),
 * kemudian memproses respons: update papan AI, node counter, dan game tree.
 */
async function giliranAI() {
  const waktuMulai = performance.now(); // Catat waktu sebelum request

  try {
    // ── Kirim request ke endpoint Flask ──
    const response = await fetch('/get_move', {
      method : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body   : JSON.stringify({
        ai_bits        : aiBits,
        human_bits     : humanBits,
        max_depth      : kedalamanMaks,
        use_alpha_beta : (modeAlgoritma === 'alphabeta'),  // true/false
      }),
    });

    if (!response.ok) {
      throw new Error(`Server error: ${response.status}`);
    }

    const data = await response.json();

    // ── Catat waktu komputasi AI ──
    const waktuSelesai = performance.now();
    const durasiMs = (waktuSelesai - waktuMulai).toFixed(1);

    // ── Terapkan langkah AI ke bitboard ──
    const posisiAI = data.posisi;
    if (posisiAI >= 0) {
      // Set bit ke-posisiAI pada aiBits
      aiBits = aiBits | (1 << posisiAI);
    }

    // ── Update counter node berdasarkan mode aktif ──
    updateCounterNode(data.node_count, durasiMs, data.skor);

    // ── Render game tree dari data respons ──
    renderGameTree(data.game_tree);

    // ── Cek kondisi terminal setelah langkah AI ──
    if (data.menang || cekMenangBitwise(aiBits)) {
      const mask = ambilMaskMenang(aiBits);
      renderPapan(mask);
      akhiriPermainan('ai_menang');
      return;
    }

    if (papanPenuh()) {
      renderPapan();
      akhiriPermainan('seri');
      return;
    }

    // ── Lanjut ke giliran Human ──
    renderPapan();
    giliranHuman = true;
    aktifkanPapan();
    updateStatusBox('human');

  } catch (err) {
    console.error('Error saat menghubungi server:', err);
    updateStatusBox('error');
    aktifkanPapan();
    giliranHuman = true;
  }
}

/* =============================================================================
   UPDATE UI: COUNTER NODE
   ============================================================================= */

/**
 * Memperbarui tampilan counter node evaluasi.
 * Jika kedua mode sudah pernah berjalan, hitung persentase penghematan Alpha-Beta.
 *
 * @param {number} jumlahNode - Node count dari respons backend
 * @param {string} durasiMs   - Durasi komputasi dalam milidetik
 * @param {number} skor       - Nilai evaluasi langkah terpilih
 */
function updateCounterNode(jumlahNode, durasiMs, skor) {
  if (modeAlgoritma === 'minimax') {
    // Mode Minimax Murni: tampilkan di kartu kuning, catat untuk perbandingan
    document.getElementById('counter-minimax').textContent = jumlahNode.toLocaleString('id-ID');
    riwayatNodeMinimax = jumlahNode;
  } else {
    // Mode Alpha-Beta: tampilkan di kartu biru
    document.getElementById('counter-ab').textContent = jumlahNode.toLocaleString('id-ID');
    riwayatNodeAB = jumlahNode;
  }

  // Tampilkan persentase penghematan jika kedua nilai tersedia
  if (riwayatNodeMinimax !== null && riwayatNodeAB !== null) {
    const penghematan = ((riwayatNodeMinimax - riwayatNodeAB) / riwayatNodeMinimax * 100);
    const pct = Math.max(0, penghematan).toFixed(1);

    const efBox = document.getElementById('efisiensi-box');
    efBox.classList.remove('hidden');
    document.getElementById('efisiensi-pct').textContent = `${pct}%`;
  }

  document.getElementById('waktu-ai').textContent     = `${durasiMs} ms`;
  document.getElementById('skor-langkah').textContent = skor !== undefined ? skor : '—';
}

/* =============================================================================
   UPDATE UI: STATUS BOX
   ============================================================================= */

/**
 * Memperbarui kotak status giliran/permainan.
 * @param {string} state - 'human' | 'thinking' | 'ai_menang' | 'human_menang' | 'seri' | 'error'
 */
function updateStatusBox(state) {
  const box = document.getElementById('status-box');

  // Hapus semua kelas status lama
  box.className = 'status-box';

  const pesan = {
    human       : 'Giliran Anda (X) — Klik kotak untuk bermain',
    thinking    : '⏳ AI sedang berpikir...',
    ai_menang   : '🤖 AI (O) Menang! AI terlalu pintar 😅',
    human_menang: '🎉 Selamat! Anda (X) Menang!',
    seri        : '🤝 Seri! Tidak ada pemenang.',
    error       : '⚠️ Terjadi error, silakan coba lagi.',
  };

  const kelas = {
    human       : 'status-human',
    thinking    : 'status-thinking',
    ai_menang   : 'status-ai',
    human_menang: 'status-win',
    seri        : 'status-draw',
    error       : 'status-draw',
  };

  box.classList.add(kelas[state] || 'status-human');
  box.textContent = pesan[state] || '';
}

/* =============================================================================
   AKHIRI PERMAINAN
   ============================================================================= */

/**
 * Menangani kondisi akhir permainan: update skor sesi, tampilkan overlay.
 * @param {string} hasil - 'human_menang' | 'ai_menang' | 'seri'
 */
function akhiriPermainan(hasil) {
  permiananSelesai = true;
  nonaktifkanPapan();
  updateStatusBox(hasil);

  // Update skor sesi
  if (hasil === 'human_menang') {
    skorHuman++;
    document.getElementById('skor-human').textContent = skorHuman;
  } else if (hasil === 'ai_menang') {
    skorAI++;
    document.getElementById('skor-ai').textContent = skorAI;
  } else {
    skorSeri++;
    document.getElementById('skor-seri').textContent = skorSeri;
  }

  // Tampilkan overlay akhir permainan
  const overlay = document.getElementById('game-over-overlay');
  const icon    = document.getElementById('game-over-icon');
  const msg     = document.getElementById('game-over-msg');

  const konten = {
    human_menang: { icon: '🎉', msg: 'Anda Menang!' },
    ai_menang   : { icon: '🤖', msg: 'AI Menang!'   },
    seri        : { icon: '🤝', msg: 'Seri!'         },
  };

  icon.textContent = konten[hasil]?.icon ?? '🏁';
  msg.textContent  = konten[hasil]?.msg  ?? 'Selesai';

  overlay.classList.remove('hidden');
}

/* =============================================================================
   RESET PERMAINAN
   ============================================================================= */

/**
 * Mereset state permainan ke kondisi awal.
 * Skor sesi TIDAK direset (hanya state papan yang direset).
 */
function resetPermainan() {
  aiBits           = 0;
  humanBits        = 0;
  giliranHuman     = true;
  permiananSelesai = false;

  renderPapan();
  document.getElementById('game-over-overlay').classList.add('hidden');
  updateStatusBox('human');

  // Kosongkan visualisasi game tree
  document.getElementById('tree-container').innerHTML =
    '<div class="tree-empty">Pohon keputusan akan muncul setelah AI membuat langkah pertamanya.</div>';

  // Reset counter AI (jika mode berubah, riwayat lama sudah tidak relevan)
  // Tidak reset riwayatNodeMinimax/AB agar perbandingan antar ronde tetap terlihat
}

/* =============================================================================
   KONTROL UI: TOGGLE ALGORITMA & DEPTH
   ============================================================================= */

/**
 * Mengubah mode algoritma yang digunakan AI.
 * @param {string} mode - 'minimax' atau 'alphabeta'
 */
function setAlgoritma(mode) {
  modeAlgoritma = mode;

  // Update tampilan tombol toggle (aktif/nonaktif)
  document.getElementById('btn-minimax').classList.toggle('active', mode === 'minimax');
  document.getElementById('btn-alphabeta').classList.toggle('active', mode === 'alphabeta');

  // Update deskripsi dan badge mode aktif
  const desc = {
    minimax  : 'Semua node dievaluasi tanpa pemangkasan.',
    alphabeta: 'Node tidak relevan dipangkas → lebih efisien.',
  };
  document.getElementById('algo-desc').textContent = desc[mode];

  const modeLabel = document.getElementById('mode-aktif');
  if (mode === 'alphabeta') {
    modeLabel.textContent = 'Alpha-Beta';
    modeLabel.className   = 'metric-inline-val badge badge-blue';
  } else {
    modeLabel.textContent = 'Minimax Murni';
    modeLabel.className   = 'metric-inline-val badge badge-outline';
  }
}

/**
 * Memperbarui nilai kedalaman pencarian saat slider digeser.
 * @param {string|number} nilai - Nilai baru dari slider (1–9)
 */
function updateDepth(nilai) {
  kedalamanMaks = parseInt(nilai, 10);
  document.getElementById('depth-display').textContent = kedalamanMaks;
}

/* =============================================================================
   VISUALISASI GAME TREE
   ============================================================================= */

/**
 * Merender struktur pohon keputusan yang diterima dari backend ke dalam HTML.
 * Tree dirender secara rekursif dengan indentasi berbasis teks.
 *
 * @param {Object} dataTree - Objek pohon dari backend (hasil bangun_game_tree)
 */
function renderGameTree(dataTree) {
  const container = document.getElementById('tree-container');

  if (!dataTree || Object.keys(dataTree).length === 0) {
    container.innerHTML = '<div class="tree-empty">Data pohon tidak tersedia.</div>';
    return;
  }

  // Bangun HTML secara rekursif dimulai dari root
  const htmlPohon = renderNodePohon(dataTree, 0);
  container.innerHTML = htmlPohon;
}

/**
 * Fungsi rekursif untuk merender satu node pohon beserta semua anak-anaknya.
 *
 * @param {Object} node      - Data node saat ini
 * @param {number} level     - Level kedalaman (0 = root)
 * @returns {string}         - HTML string untuk node ini dan semua turunannya
 */
function renderNodePohon(node, level) {
  if (!node) return '';

  // Jika node ini adalah penanda "dipangkas untuk UI" (bukan pruning Alpha-Beta)
  if (node.dipangkas === true && node.sisa !== undefined) {
    const indent = '  '.repeat(level);
    return `<div class="tree-node">
      <div class="tree-pruned">${indent}└─ ... +${node.sisa} langkah lain tidak ditampilkan</div>
    </div>`;
  }

  // ── Tentukan tipe node (MAX/MIN/Leaf) ──
  const apakahMax = node.giliran && node.giliran.includes('AI');
  const apakahLeaf = !node.anak || node.anak.length === 0;

  let tipeKelas = apakahLeaf ? 'tree-node-leaf' : (apakahMax ? 'tree-node-max' : 'tree-node-min');

  // ── Buat indentasi berbasis level ──
  const indent = level === 0
    ? ''
    : '  '.repeat(level - 1) + (level > 0 ? '└─ ' : '');

  // ── Render papan mini (9 sel kecil) ──
  let papanMiniHtml = '';
  if (node.papan && node.papan.length === 9) {
    papanMiniHtml = '<span class="tree-papan-mini">';
    node.papan.forEach(isi => {
      const cls = isi === 'X' ? 'x' : (isi === 'O' ? 'o' : '');
      papanMiniHtml += `<span class="tree-sel ${cls}">${isi || '·'}</span>`;
    });
    papanMiniHtml += '</span>';
  }

  // ── Label langkah yang menghasilkan node ini ──
  const labelLangkah = (node.langkah !== undefined)
    ? ` [pos:${node.langkah}]`
    : '';

  // ── Skor node (null jika node non-terminal belum dievaluasi) ──
  const skorTampil = node.skor !== null && node.skor !== undefined
    ? `<span class="tree-node-skor"> → ${node.skor > 0 ? '+' : ''}${node.skor}</span>`
    : '';

  // ── Tipe label ──
  const tipeTeks = apakahLeaf
    ? 'LEAF'
    : (apakahMax ? 'MAX' : 'MIN');

  // ── Gabungkan semua bagian menjadi satu baris HTML ──
  let html = `
<div class="tree-node ${tipeKelas}">
  <div class="tree-node-line">
    <span class="tree-connector">${escapeHtml(indent)}</span>
    <span class="tree-node-type">${tipeTeks}</span>
    ${papanMiniHtml}
    <span class="tree-node-label">${escapeHtml(labelLangkah)}</span>
    ${skorTampil}
  </div>`;

  // ── Rekursi: render semua node anak ──
  if (node.anak && node.anak.length > 0) {
    node.anak.forEach(anak => {
      html += renderNodePohon(anak, level + 1);
    });
  }

  html += '</div>';
  return html;
}

/**
 * Fungsi utilitas untuk mencegah XSS: encode karakter HTML khusus.
 * @param {string} teks
 * @returns {string}
 */
function escapeHtml(teks) {
  return String(teks)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* =============================================================================
   INISIALISASI SAAT HALAMAN DIMUAT
   ============================================================================= */

/**
 * Inisialisasi seluruh aplikasi:
 *   1. Render papan kosong
 *   2. Atur mode algoritma default
 *   3. Atur depth default
 */
document.addEventListener('DOMContentLoaded', () => {
  inisialisasiPapan();
  setAlgoritma('minimax');  // Mode default: Minimax Murni
  updateDepth(9);            // Kedalaman default: 9 (optimal untuk Tic-Tac-Toe 3x3)
  updateStatusBox('human'); // Status awal: giliran Human

  console.log(
    '%cAdversarial Search Simulator — NIM 301240028',
    'color: #0056b3; font-weight: bold; font-size: 13px;'
  );
  console.log(
    '%cBitboard Minimax + Alpha-Beta Pruning | Kecerdasan Buatan',
    'color: #64748b; font-size: 11px;'
  );
});
