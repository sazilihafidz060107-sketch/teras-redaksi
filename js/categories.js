// ============================================================================
// Teras Redaksi — Daftar 27 Kategori Default & Deskripsi Rubrik
// Disinkronkan dengan dokumen Firestore `settings/config`
// ============================================================================

export const DEFAULT_CATEGORIES = [
  'Teks Artikel Populer',
  'Teks Cerita Inspiratif',
  'Teks Anekdot',
  'Teks Cerita Pendek',
  'Teks Eksemplum',
  'Teks Legenda',
  'Teks Cerita Fantasi',
  'Teks Eksposisi',
  'Teks Diskusi',
  'Teks Persuasi',
  'Teks Editorial',
  'Teks Deskripsi',
  'Teks Laporan Hasil Observasi',
  'Teks Eksplanasi',
  'Teks Laporan Wawancara',
  'Teks Berita',
  'Teks Fitur',
  'Teks Biografi',
  'Teks Drama',
  'Teks Puisi',
  'Teks Gurindam',
  'Teks Syair',
  'Teks Pantun',
  'Teks PBIPA',
  'Teks Karya Ilmiah',
  'Teks Esai',
  'Lainnya',
];

export const CATEGORY_DESCRIPTIONS = {
  'Teks Artikel Populer': 'Tulisan informatif dan komunikatif seputar isu aktual, budaya, teknologi, dan fenomena sosial untuk pembaca umum.',
  'Teks Cerita Inspiratif': 'Kisah nyata maupun fiksi reflektif yang menyalakan empati, keteguhan, dan nilai kemanusiaan.',
  'Teks Anekdot': 'Cerita singkat jenaka yang menyelipkan kritik sosial tajam namun elegan.',
  'Teks Cerita Pendek': 'Prosa fiksi ringkas dengan konflik padat, tokoh kuat, dan kesan mendalam.',
  'Teks Eksemplum': 'Kisah bermuatan pelajaran moral yang lahir dari pengalaman dan pilihan tokohnya.',
  'Teks Legenda': 'Penuturan ulang cerita rakyat dan asal-usul tempat dengan sentuhan sastra kontemporer.',
  'Teks Cerita Fantasi': 'Dunia imajinatif, mitologi baru, dan petualangan melampaui batas realitas.',
  'Teks Eksposisi': 'Paparan argumentatif berbasis fakta dan data untuk memperluas sudut pandang pembaca.',
  'Teks Diskusi': 'Ulasan berimbang yang menimbang sisi pro dan kontra suatu persoalan publik.',
  'Teks Persuasi': 'Naskah ajakan yang logis, etis, dan menggugah tindakan nyata.',
  'Teks Editorial': 'Sikap tajam, jernih, dan terukur atas perkembangan penting terkini.',
  'Teks Deskripsi': 'Lukisan kata yang menghidupkan ruang, suasana, benda, dan peristiwa secara indrawi.',
  'Teks Laporan Hasil Observasi': 'Catatan pengamatan lapangan yang sistematis, objektif, dan terverifikasi.',
  'Teks Eksplanasi': 'Uraian runtut mengenai proses terjadinya fenomena alam, sosial, maupun budaya.',
  'Teks Laporan Wawancara': 'Rangkuman percakapan mendalam bersama narasumber pilihan dengan konteks yang utuh.',
  'Teks Berita': 'Informasi faktual, aktual, ringkas, dan berimbang sesuai kaidah jurnalistik.',
  'Teks Fitur': 'Tulisan human interest yang memadukan kedalaman reportase dengan gaya penceritaan sastra.',
  'Teks Biografi': 'Potret perjalanan hidup, gagasan, dan warisan tokoh-tokoh berpengaruh.',
  'Teks Drama': 'Naskah dialog dan adegan yang siap dipentaskan maupun diapresiasi sebagai bacaan.',
  'Teks Puisi': 'Sajak liris, naratif, dan kontemplatif yang menimbang irama serta diksi.',
  'Teks Gurindam': 'Puisi lama dua larik bersajak yang memadatkan nasihat dan kebijaksanaan.',
  'Teks Syair': 'Rangkaian bait empat larik yang mengisahkan nilai, sejarah, atau perenungan.',
  'Teks Pantun': 'Puisi tradisional berirama a-b-a-b dengan sampiran dan isi yang segar.',
  'Teks PBIPA': 'Materi bacaan dan kajian Pengajaran Bahasa Indonesia bagi Penutur Asing.',
  'Teks Karya Ilmiah': 'Ringkasan riset, tinjauan pustaka, dan makalah akademik berkaidah ilmiah.',
  'Teks Esai': 'Renungan kritis-personal yang memadukan ketajaman nalar dengan gaya bahasa khas penulis.',
  'Lainnya': 'Naskah lintas rubrik atau kategori khusus yang diajukan oleh kontributor.',
};

export const PRIMARY_NAV_RUBRICS = [
  { label: 'Populer', category: 'Teks Artikel Populer' },
  { label: 'Sastra', category: 'Teks Cerita Pendek' },
  { label: 'Editorial', category: 'Teks Editorial' },
  { label: 'Esai', category: 'Teks Esai' },
];

export const DEFAULT_PORTAL_CONFIG = {
  siteName: 'Teras Redaksi',
  tagline: 'Ruang terbit naskah populer, sastra, opini, dan kajian',
  editorWhatsApp: '6281234567890',
  categories: [...DEFAULT_CATEGORIES],
};

export function getCategoryDescription(categoryName) {
  return (
    CATEGORY_DESCRIPTIONS[categoryName] ||
    `Kumpulan naskah terkurasi dalam rubrik ${categoryName} di Teras Redaksi.`
  );
}
