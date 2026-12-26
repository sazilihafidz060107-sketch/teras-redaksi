// ============================================================================
// Teras Redaksi — Daftar Kategori Default & Deskripsi Rubrik
// Disinkronkan dengan dokumen Firestore `settings/config`
// ============================================================================

export const DEFAULT_CATEGORIES = [
  'Kota & Nasional',
  'Ekonomi & Bisnis',
  'Teknologi & Sains',
  'Kesehatan',
  'Budaya & Gaya Hidup',
  'Opini',
];

export const CATEGORY_DESCRIPTIONS = {
  'Kota & Nasional': 'Peristiwa daerah (Tangerang/Banten), kebijakan publik, infrastruktur, hukum, dan kriminal.',
  'Ekonomi & Bisnis': 'Pasar, UMKM, keuangan pribadi, karier, otomotif, dan properti.',
  'Teknologi & Sains': 'AI, gawai, digital, riset, serta perkembangan media dan kreator.',
  'Kesehatan': 'Gizi, kesehatan mental, kebugaran, dan layanan medis.',
  'Budaya & Gaya Hidup': 'Seni, film, musik, kuliner, wisata, pendidikan, dan komunitas.',
  'Opini': 'Kolom esai, ulasan, refleksi, dan cek fakta.',
};

export const PRIMARY_NAV_RUBRICS = [
  { label: 'Kota & Nasional', category: 'Kota & Nasional' },
  { label: 'Ekonomi & Bisnis', category: 'Ekonomi & Bisnis' },
  { label: 'Teknologi & Sains', category: 'Teknologi & Sains' },
  { label: 'Kesehatan', category: 'Kesehatan' },
  { label: 'Budaya & Gaya Hidup', category: 'Budaya & Gaya Hidup' },
  { label: 'Opini', category: 'Opini' },
];

export const DEFAULT_PORTAL_CONFIG = {
  siteName: 'Teras Redaksi',
  tagline: 'Berita kota, ekonomi, teknologi, kesehatan, budaya, dan opini',
  editorWhatsApp: '6281234567890',
  categories: [...DEFAULT_CATEGORIES],
};

export function getCategoryDescription(categoryName) {
  return (
    CATEGORY_DESCRIPTIONS[categoryName] ||
    `Kumpulan naskah terkurasi dalam rubrik ${categoryName} di Teras Redaksi.`
  );
}
