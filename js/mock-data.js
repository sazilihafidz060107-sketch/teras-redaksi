// ============================================================================
// Teras Redaksi — Data Fallback Artikel (9 Naskah Kurasi Editorial)
// Digunakan otomatis apabila koleksi Firestore belum memiliki artikel terbit
// atau ketika portal dibuka tanpa koneksi ke Firebase.
// ============================================================================

function makeEditorialSvgCover(kicker, headline, paletteFrom, paletteTo, accent) {
  const esc = (s) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${paletteFrom}"/>
        <stop offset="100%" stop-color="${paletteTo}"/>
      </linearGradient>
    </defs>
    <rect width="800" height="500" fill="url(#bg)"/>
    <g opacity="0.14" stroke="${accent}" stroke-width="1.2" fill="none">
      <line x1="60" y1="60" x2="740" y2="60"/>
      <line x1="60" y1="440" x2="740" y2="440"/>
      <circle cx="670" cy="175" r="110"/>
      <circle cx="670" cy="175" r="65"/>
      <path d="M520 440 L670 175 L740 440"/>
    </g>
    <text x="64" y="138" font-family="Georgia, serif" font-size="20" fill="${accent}" letter-spacing="2">${esc(kicker)}</text>
    <text x="64" y="218" font-family="Georgia, serif" font-size="40" font-weight="700" fill="#F8FAFC">${esc(headline[0] || '')}</text>
    <text x="64" y="272" font-family="Georgia, serif" font-size="40" font-weight="700" fill="#F8FAFC">${esc(headline[1] || '')}</text>
    <line x1="64" y1="312" x2="164" y2="312" stroke="${accent}" stroke-width="3"/>
    <text x="64" y="356" font-family="sans-serif" font-size="16" fill="rgba(241,245,249,0.72)">Arsip Pilihan · Teras Redaksi</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const MOCK_ARTICLES = [
  {
    id: 'mock-01',
    trackingCode: 'TR-20261114-A101',
    title: 'Membaca Ulang Ritme Literasi Digital di Ruang Publik Generasi Muda',
    category: 'Teks Artikel Populer',
    coverUrl: './src/assets/images/cover_literasi_digital_1798252729388.jpg',
    excerpt: 'Di tengah derasnya potongan informasi tiga puluh detik, minat pada tulisan panjang justru menemukan ruang tumbuhnya di komunitas baca independen.',
    content: `Arus informasi hari ini mengalir jauh lebih cepat dibandingkan kemampuan pembaca untuk mencernanya secara tenang. Namun, di balik kekhawatiran tentang turunnya daya tahan membaca, muncul sebuah gejala yang menarik: **lingkaran diskusi tulisan panjang kembali ramai** di berbagai kota.

## Mengapa Bacaan Panjang Tetap Dicari?

Pembaca muda tidak sepenuhnya menolak teks yang panjang. Mereka menolak tulisan yang bertele-tele, miskin konteks, dan tidak jujur pada data. Ketika sebuah artikel mampu menjelaskan persoalan kompleks dengan bahasa yang jernih, pembaca justru bertahan hingga paragraf terakhir.

Beberapa faktor yang menopang kebangkitan minat tersebut antara lain:

- **Struktur visual yang ramah mata** dengan subjudul informatif dan jeda paragraf yang lapang.
- **Keterhubungan langsung dengan pengalaman sehari-hari**, sehingga gagasan abstrak terasa membumi.
- **Ruang dialog pascabaca**, baik di perpustakaan komunitas maupun forum daring terkurasi.

> "Literasi digital bukan soal seberapa cepat kita menggulir layar, melainkan seberapa tenang kita menimbang kebenaran di balik sebuah kalimat."

## Merawat Ekosistem Penulis Muda

Portal bacaan seperti *Teras Redaksi* berperan menjembatani gagasan segar dari ruang kelas, kafe, dan komunitas lokal menuju pembaca yang lebih luas. Suntingan yang teliti dan etika pengutipan yang rapi menjadi pondasi agar karya populer tetap berbobot ilmiah sekaligus nikmat dibaca.`,
    authorName: 'Nadia Pramudita',
    authorAffiliation: 'Pendidikan Bahasa & Sastra Indonesia',
    authorBio: 'Penulis esai populer dan pengelola klub baca sore yang menaruh perhatian pada literasi digital dan budaya cetak independen.',
    status: 'published',
    views: 1840,
    trendingScore: 98,
    publishedAt: '2026-12-20T09:30:00Z',
    createdAt: '2026-12-18T14:00:00Z',
    editorNote: 'Naskah kuat, alur tajam dan relevan. Disetujui untuk sorotan utama.',
  },
  {
    id: 'mock-02',
    trackingCode: 'TR-20261115-B204',
    title: 'Secangkir Kopi Hitam dan Kursi Sudut di Jalan Diponegoro',
    category: 'Teks Cerita Pendek',
    coverUrl: './src/assets/images/cover_sastra_kopi_1798252730503.jpg',
    excerpt: 'Setiap Jumat sore sebelum hujan turun, seorang lelaki tua selalu meninggalkan buku catatan bersampul kain di meja dekat jendela utara.',
    content: `Pukul empat lewat seperempat, lonceng kuningan di atas pintu kedai berbunyi dua kali. Aroma kayu basah menyelinap masuk bersama langkah Pak Darmo, membawa payung lipat yang warnanya sudah memudar.

Ia selalu memilih meja nomor empat—tepat di sudut jendela yang menghadap ke pohon tanjung. Tidak ada yang pernah menyalipnya duduk di sana. Bahkan para mahasiswa yang datang sejak siang pun diam-diam membiarkan kursi kayu itu tetap kosong.

## Halaman yang Tidak Pernah Selesai

"Hitam, tanpa gula, seperti biasa?" tanya Rani sambil meletakkan gelas keramik hangat.

Pak Darmo tersenyum tipis, membuka buku catatan bersampul kain biru dongeng. Di dalamnya tersimpan potongan kalimat, daftar nama tempat yang pernah ia kunjungi sebagai juru gambar jembatan, serta satu sketsa pensil yang terus ia perbaiki sejak tiga tahun lalu.

> "Ada kenangan yang lebih aman tinggal di kertas daripada di ingatan manusia," ujarnya pelan.

Ketika hujan akhirnya jatuh lebat sore itu, Rani memperhatikan betapa tenangnya kedai mereka. Di luar, kota bergegas pulang; di dalam, sepasang cangkir kopi dan lembaran kertas tua mengajari siapa saja cara berdamai dengan waktu.`,
    authorName: 'Raka Mahendra',
    authorAffiliation: 'Komunitas Sastra Kota',
    authorBio: 'Cerpenis lepas yang senang menangkap peristiwa sunyi di kedai kopi, stasiun kecil, dan sudut perpustakaan kota.',
    status: 'published',
    views: 1520,
    trendingScore: 93,
    publishedAt: '2026-12-19T16:15:00Z',
    createdAt: '2026-12-17T10:20:00Z',
    editorNote: 'Diksi hangat dan ritme adegan tertata rapi.',
  },
  {
    id: 'mock-03',
    trackingCode: 'TR-20261116-C309',
    title: 'Perpustakaan Publik sebagai Ruang Ketiga yang Layak Diperjuangkan',
    category: 'Teks Editorial',
    coverUrl: './src/assets/images/cover_arsitektur_publik_1798252729385.jpg',
    excerpt: 'Kota yang sehat tidak hanya dibangun dengan jalan tol dan pusat belanja, tetapi juga ruang sunyi tempat warga bertemu pengetahuan tanpa syarat biaya.',
    content: `Di banyak kota besar, warga semakin sulit menemukan ruang berkumpul yang bebas dari kewajiban bertransaksi. Kedai kopi menawarkan kenyamanan tetapi berbayar; taman kota sering kali minim fasilitas berteduh. Di celah itulah perpustakaan publik seharusnya tampil sebagai **ruang ketiga** yang setara.

## Melampaui Rak Buku

Perpustakaan modern tidak lagi sekadar gudang arsip yang kaku. Ia dapat dirancang sebagai pusat kolaborasi warga: menyediakan meja baca ergonomis, ruang diskusi kedap suara, akses jurnal digital, hingga kelas keterampilan menulis akhir pekan.

1. Perpanjang jam layanan hingga malam hari bagi pekerja dan pelajar.
2. Permudah pengadaan buku lokal dan karya sastra daerah.
3. Libatkan komunitas literasi dalam merancang program bulanan.

Investasi pada ruang baca adalah investasi jangka panjang bagi kualitas nalar kolektif sebuah bangsa.`,
    authorName: 'Redaksi Teras',
    authorAffiliation: 'Dewan Redaksi Teras Redaksi',
    authorBio: 'Kolom sikap resmi redaksi yang menyoroti kebijakan publik, kebudayaan literasi, dan ekosistem pendidikan.',
    status: 'published',
    views: 1290,
    trendingScore: 88,
    publishedAt: '2026-12-18T08:00:00Z',
    createdAt: '2026-12-16T09:00:00Z',
    editorNote: 'Disetujui untuk kolom Editorial mingguan.',
  },
  {
    id: 'mock-04',
    trackingCode: 'TR-20261117-D412',
    title: 'Catatan Lapangan: Geliat Lapak Buku Bekas di Tengah Pasar Lama',
    category: 'Teks Laporan Hasil Observasi',
    coverUrl: './src/assets/images/cover_pasar_budaya_1798252730131.jpg',
    excerpt: 'Hasil pengamatan selama dua pekan terhadap pola kunjungan pembeli, ragam koleksi lawas, dan strategi bertahan para penjual buku bekas.',
    content: `Observasi ini dilaksanakan pada tanggal 1 hingga 14 Desember 2026 di deretan lapak buku bekas sisi timur Pasar Lama. Sebanyak dua belas lapak aktif diamati dengan fokus pada jenis koleksi, profil pengunjung, serta perubahan pola transaksi.

## Temuan Umum Pengamatan

Mayoritas koleksi yang dipajang terdiri atas buku sastra klasik terjemahan, majalah kebudayaan terbitan 1980–2000-an, serta diktat pelajaran lawas. Penataan dilakukan secara tematik dalam tumpukan setinggi 30 hingga 60 sentimeter dengan penanda harga sederhana.

- **Waktu kunjungan paling padat**: Sabtu dan Minggu pukul 09.30–13.00 WIB.
- **Segmen pengunjung utama**: mahasiswa humaniora, kolektor majalah lama, dan pembaca umum berusia 20–45 tahun.
- **Adaptasi digital**: delapan dari dua belas penjual telah memanfaatkan katalog daring untuk melayani pembeli luar kota.

## Kesimpulan

Keberadaan lapak buku bekas tidak semata aktivitas niaga, melainkan simpul pelestarian memori cetak yang masih diminati generasi baru.`,
    authorName: 'Bagas Kurniawan',
    authorAffiliation: 'Prodi Ilmu Perpustakaan',
    authorBio: 'Peneliti muda yang mendokumentasikan sejarah penerbitan independen dan jaringan toko buku lawas di Nusantara.',
    status: 'published',
    views: 980,
    trendingScore: 79,
    publishedAt: '2026-12-17T11:45:00Z',
    createdAt: '2026-12-15T15:30:00Z',
    editorNote: 'Laporan sistematis dan objektif.',
  },
  {
    id: 'mock-05',
    trackingCode: 'TR-20261118-E518',
    title: 'Pada Garis Cakrawala yang Menolak Pulang',
    category: 'Teks Puisi',
    coverUrl: './src/assets/images/cover_senja_pantai_1798252731487.jpg',
    excerpt: 'Tiga bait tenang tentang laut sore, suara yang disimpan ombak, dan langkah kecil manusia yang belajar melepas.',
    content: `Di ujung dermaga yang mulai redup,
garam menempel di lipatan lengan baju.
Langit melipat warna emasnya pelan-pelan,
seperti surat lama yang akhirnya berani dibuka.

---

Kita pernah menamai setiap gelombang
dengan harapan yang terlalu cepat berlayar.
Kini biarlah arus menjaga sisanya
tanpa harus kita kejar hingga ke tengah.

---

Sebab senja tidak pernah benar-benar hilang,
ia hanya berpindah ke sisi bumi yang lain—
menunggu kita cukup tenang
untuk kembali memandang cahaya.`,
    authorName: 'Siti Rahmadhani',
    authorAffiliation: 'Lingkar Penyair Pesisir',
    authorBio: 'Penyair dan pengajar sastra yang gemar mengeksplorasi citraan alam pesisir dan keheningan.',
    status: 'published',
    views: 1125,
    trendingScore: 84,
    publishedAt: '2026-12-16T18:00:00Z',
    createdAt: '2026-12-14T20:10:00Z',
    editorNote: 'Irama lembut dan metafora bersih.',
  },
  {
    id: 'mock-06',
    trackingCode: 'TR-20261119-F621',
    title: 'Efektivitas Umpan Balik Teman Sebaya pada Penulisan Akademik Mahasiswa',
    category: 'Teks Karya Ilmiah',
    coverUrl: './src/assets/images/cover_riset_kampus_1798252731029.jpg',
    excerpt: 'Tinjauan kualitatif mengenai peran rubrik penilaian sederhana dalam meningkatkan ketepatan koherensi paragraf dan sitasi.',
    content: `Kemampuan menulis akademik merupakan kompetensi dasar yang menentukan mutu publikasi perguruan tinggi. Kajian ini memetakan dampak penerapan *peer review* terstruktur terhadap kualitas draf artikel pada kelas penulisan ilmiah.

## Metode Singkat

Pengumpulan data dilakukan melalui analisis draf awal dan draf revisi dari 36 mahasiswa peserta mata kuliah Penulisan Ilmiah, disertai wawancara singkat setelah sesi diskusi kelompok.

## Hasil dan Pembahasan

Sebagian besar peserta mencatat peningkatan paling nyata pada tiga aspek:

1. **Kejelasan tesis utama** pada paragraf pembuka.
2. **Keterkaitan antarargumen** berkat pemakaian konjungsi antarkalimat yang presisi.
3. **Konsistensi sitasi** setelah menggunakan lembar periksa silang bersama rekan sejawat.

Pendampingan sejawat yang berpanduan rubrik terbukti membantu penulis mengenali celah logika sebelum naskah diajukan ke redaksi jurnal.`,
    authorName: 'Dr. Hendra Wijaya',
    authorAffiliation: 'Fakultas Keguruan dan Ilmu Pendidikan',
    authorBio: 'Dosen penulisan akademik dan pengulas jurnal pendidikan bahasa tingkat nasional.',
    status: 'published',
    views: 870,
    trendingScore: 76,
    publishedAt: '2026-12-15T10:00:00Z',
    createdAt: '2026-12-13T08:40:00Z',
    editorNote: 'Ringkasan ilmiah jelas dan mudah dicerna.',
  },
  {
    id: 'mock-07',
    trackingCode: 'TR-20261120-G733',
    title: 'Bahasa Ibu di Persimpangan Era Terjemahan Instan',
    category: 'Teks Esai',
    coverUrl: makeEditorialSvgCover('TEKS ESAI', ['Bahasa Ibu di', 'Era Terjemahan'], '#0B2545', '#15365E', '#C89B3C'),
    excerpt: 'Mesin penerjemah dapat mengalihkan makna harfiah dalam sekejap, tetapi rasa bahasa tetap lahir dari ingatan kolektif penuturnya.',
    content: `Penerjemahan otomatis kini mampu menyulap paragraf panjang dari satu bahasa ke bahasa lain dalam hitungan detik. Kepraktisan ini tentu patut disyukuri dalam komunikasi lintas negara. Namun, ada lapisan halus yang tidak selalu tertangkap oleh algoritma: **rasa bahasa**.

## Yang Tidak Tertera di Kamus

Setiap ungkapan lokal menyimpan riwayat sosial. Kata *sungkan*, *ngayomi*, atau *pulang kampung* tidak hanya merujuk pada tindakan fisik, melainkan jaringan emosi dan relasi kekerabatan.

Ketika kita menulis dalam bahasa ibu, kita tidak sekadar memindahkan informasi; kita sedang merawat cara masyarakat kita memaknai dunia.`,
    authorName: 'Dina Larasati',
    authorAffiliation: 'Kajian Linguistik Terapan',
    authorBio: 'Esais dan penerjemah buku humaniora yang tertarik pada ekologi bahasa daerah dan bahasa Indonesia.',
    status: 'published',
    views: 740,
    trendingScore: 71,
    publishedAt: '2026-12-14T13:20:00Z',
    createdAt: '2026-12-12T17:15:00Z',
    editorNote: 'Reflektif dan jernih.',
  },
  {
    id: 'mock-08',
    trackingCode: 'TR-20261121-H845',
    title: 'Bagaimana Hujan Sore Membentuk Siklus Panas Perkotaan',
    category: 'Teks Eksplanasi',
    coverUrl: makeEditorialSvgCover('EKSPLANASI', ['Siklus Hujan &', 'Panas Perkotaan'], '#102A43', '#1E3A5F', '#D8AE52'),
    excerpt: 'Penjelasan runtut mengenai fenomena pulau panas perkotaan, penguapan cepat di permukaan aspal, dan terbentuknya hujan lokal singkat.',
    content: `Penduduk wilayah perkotaan kerap mengalami hujan lebat berdurasi singkat pada sore hari meski pagi sebelumnya tampak cerah. Fenomena ini berkaitan erat dengan efek **pulau panas perkotaan** (*urban heat island*).

## Rangkaian Proses Terjadinya

1. **Penyerapan bahang**: permukaan beton, aspal, dan atap seng menyerap radiasi matahari sejak pagi hingga siang.
2. **Konveksi lokal**: udara panas yang terperangkap terangkat cepat ke lapisan atmosfer yang lebih tinggi dan dingin.
3. **Kondensasi cepat**: uap air mengembun menjadi awan konvektif tebal dalam waktu singkat.
4. **Hujan intensif**: turunnya hujan lokal dengan curah tinggi namun hanya menjangkau radius terbatas.

Memperbanyak tajuk pohon peneduh dan permukaan serap air merupakan langkah penting untuk menstabilkan iklim mikro kota.`,
    authorName: 'Farhan Al-Hakim',
    authorAffiliation: 'Geografi & Lingkungan',
    authorBio: 'Penulis sains populer yang fokus menjelaskan fenomena iklim perkotaan untuk khalayak muda.',
    status: 'published',
    views: 685,
    trendingScore: 68,
    publishedAt: '2026-12-13T15:00:00Z',
    createdAt: '2026-12-11T12:00:00Z',
    editorNote: 'Urutan sebab-akibat akurat.',
  },
  {
    id: 'mock-09',
    trackingCode: 'TR-20261122-I957',
    title: 'Strategi Praktis Memperkenalkan Pantun pada Kelas PBIPA Pemula',
    category: 'Teks PBIPA',
    coverUrl: makeEditorialSvgCover('TEKS PBIPA', ['Mengajar Pantun', 'Kelas Pemula'], '#071930', '#163B66', '#C89B3C'),
    excerpt: 'Pendekatan bermain rima dan asosiasi visual untuk membantu penutur asing menikmati kekayaan struktur bahasa Indonesia.',
    content: `Banyak pengajar Bahasa Indonesia bagi Penutur Asing (PBIPA) ragu memperkenalkan karya sastra lama pada tingkat pemula. Padahal, **pantun** memiliki struktur bunyi yang sangat ramah untuk melatih pelafalan dan kosakata sehari-hari.

## Langkah Pengajaran

- Mulailah dari pola bunyi akhir *a-b-a-b* menggunakan kata yang akrab seperti *makan*, *pasar*, *senang*, dan *teman*.
- Minta pembelajar menebak pasangan sampiran dan isi melalui kartu gambar.
- Akhiri sesi dengan menulis satu bait pantun perkenalan diri.

Dengan suasana yang menyenangkan, pelajar asing tidak hanya menghafal tata bahasa, tetapi juga merasakan kehangatan tradisi lisan Nusantara.`,
    authorName: 'Lestari Handayani',
    authorAffiliation: 'Pengajar PBIPA Mandiri',
    authorBio: 'Instruktur Bahasa Indonesia bagi penutur asing yang mengembangkan media ajar berbasis sastra lisan.',
    status: 'published',
    views: 615,
    trendingScore: 64,
    publishedAt: '2026-12-12T09:10:00Z',
    createdAt: '2026-12-10T11:30:00Z',
    editorNote: 'Aplikatif untuk pengajar bahasa.',
  },
];
