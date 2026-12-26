// ============================================================================
// Teras Redaksi — Halaman Profil Publik Penulis (writer.html?uid=... | ?name=...)
// Menampilkan profil publik penulis (TANPA email/WA privat) & seluruh artikel terbit
// ============================================================================
import { collection, query, where, limit, getDocs } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { db, isFirebaseConfigured, handleFirestoreError, OperationType } from './firebase-config.js';
import { MOCK_ARTICLES } from './mock-data.js';
import {
  initTheme,
  loadPortalConfig,
  renderPublicChrome,
  getPublicAuthorProfile,
  buildArticleCardHtml,
  renderAvatarInto,
  hydrateCardAuthorAvatars,
  escapeHtml,
  getInitials,
  isSafeUrl,
  toMillis,
} from './ui.js';

async function fetchPublishedArticles() {
  const combined = [];
  if (isFirebaseConfigured) {
    try {
      const q = query(
        collection(db, 'articles'),
        where('status', '==', 'published'),
        limit(120)
      );
      const snap = await getDocs(q);
      snap.docs.forEach((d) => combined.push({ id: d.id, ...d.data() }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'articles (writer profile)');
    }
  }

  // Sertakan artikel fallback contoh hanya jika Firestore kosong
  if (combined.length === 0) {
    MOCK_ARTICLES.forEach((m) => combined.push(m));
  }
  return combined;
}

function renderAvatarHtml(photoUrl, name) {
  if (photoUrl && isSafeUrl(photoUrl)) {
    return `<img src="${escapeHtml(photoUrl)}" alt="${escapeHtml(name)}" referrerpolicy="no-referrer" onerror="this.remove();" />`;
  }
  return escapeHtml(getInitials(name));
}

async function init() {
  initTheme();
  const config = await loadPortalConfig();
  const params = new URLSearchParams(window.location.search);
  const uid = (params.get('uid') || '').trim();
  const nameParam = (params.get('name') || '').trim();

  renderPublicChrome({ activeNav: '', config });

  const root = document.getElementById('writer-page-root');
  if (!root) return;

  if (!uid && !nameParam) {
    document.title = `Penulis Tidak Ditemukan — ${config.siteName}`;
    root.innerHTML = `
      <div class="container" style="padding-block:56px;">
        <div class="state-box" style="max-width:600px;margin:0 auto;">
          <h3>Profil penulis tidak ditemukan</h3>
          <p>Pilih nama penulis pada salah satu artikel untuk melihat profil dan daftar tulisannya.</p>
          <a href="./index.html" class="btn btn-primary">Kembali ke Beranda</a>
        </div>
      </div>
    `;
    return;
  }

  const [publicProfile, allPublished] = await Promise.all([
    uid ? getPublicAuthorProfile(uid) : Promise.resolve(null),
    fetchPublishedArticles(),
  ]);

  let writerArticles = [];
  if (uid) {
    writerArticles = allPublished.filter((a) => a.authorUid === uid);
  }
  if (writerArticles.length === 0 && nameParam) {
    const targetLower = nameParam.toLowerCase();
    writerArticles = allPublished.filter(
      (a) => String(a.authorName || '').trim().toLowerCase() === targetLower
    );
  } else if (writerArticles.length === 0 && publicProfile?.fullName) {
    const targetLower = String(publicProfile.fullName).trim().toLowerCase();
    writerArticles = allPublished.filter(
      (a) => String(a.authorName || '').trim().toLowerCase() === targetLower
    );
  }

  const sampleArt = writerArticles[0] || null;
  const fullName = publicProfile?.fullName || sampleArt?.authorName || nameParam || 'Kontributor';
  const affiliation = publicProfile?.affiliation || sampleArt?.authorAffiliation || '';
  const bio =
    publicProfile?.bio ||
    sampleArt?.authorBio ||
    'Kontributor aktif yang menerbitkan karya di Teras Redaksi.';
  const photoUrl = publicProfile?.photoUrl || '';

  if (!publicProfile && writerArticles.length === 0) {
    document.title = `Penulis Tidak Ditemukan — ${config.siteName}`;
    root.innerHTML = `
      <div class="container" style="padding-block:56px;">
        <div class="state-box" style="max-width:600px;margin:0 auto;">
          <h3>Penulis belum memiliki publikasi</h3>
          <p>Profil <strong>${escapeHtml(fullName)}</strong> belum memiliki artikel yang diterbitkan.</p>
          <a href="./index.html" class="btn btn-primary">Kembali ke Beranda</a>
        </div>
      </div>
    `;
    return;
  }

  document.title = `${fullName} — Profil Penulis | ${config.siteName}`;

  const rubrics = [...new Set(writerArticles.map((a) => a.category).filter(Boolean))];
  let sortMode = 'newest';

  function getSortedArticles() {
    const copy = [...writerArticles];
    if (sortMode === 'popular') {
      copy.sort((a, b) => (b.views || 0) - (a.views || 0) || (b.trendingScore || 0) - (a.trendingScore || 0));
    } else {
      copy.sort(
        (a, b) =>
          toMillis(b.publishedAt || b.createdAt) - toMillis(a.publishedAt || a.createdAt)
      );
    }
    return copy;
  }

  root.innerHTML = `
    <section class="writer-hero">
      <div class="container">
        <nav class="breadcrumb" aria-label="Breadcrumb">
          <a href="./index.html">Beranda</a>
          <span aria-hidden="true">/</span>
          <span>Penulis</span>
        </nav>
        <div class="writer-profile-card">
          <div class="writer-avatar-lg" id="writer-main-avatar">${escapeHtml(getInitials(fullName))}</div>
          <div class="writer-info">
            <h1 class="writer-name">${escapeHtml(fullName)}</h1>
            ${affiliation ? `<p class="writer-affil">${escapeHtml(affiliation)}</p>` : ''}
            <p class="writer-bio">${escapeHtml(bio)}</p>
            <div class="writer-stats-row">
              <span><strong>${writerArticles.length}</strong> Artikel Terbit</span>
              ${rubrics.length ? `<span>· <strong>${rubrics.length}</strong> Rubrik</span>` : ''}
            </div>
            ${
              rubrics.length
                ? `<div class="writer-rubric-chips">
                    ${rubrics
                      .slice(0, 6)
                      .map(
                        (cat) =>
                          `<a class="cat-chip" href="./category.html?cat=${encodeURIComponent(cat)}">${escapeHtml(cat)}</a>`
                      )
                      .join('')}
                  </div>`
                : ''
            }
          </div>
        </div>
      </div>
    </section>

    <section class="section-block">
      <div class="container">
        <div class="feed-meta-row">
          <h2 class="feed-title">Tulisan oleh ${escapeHtml(fullName)}</h2>
          <div class="sort-tabs" role="tablist" aria-label="Urutkan tulisan penulis">
            <button type="button" class="sort-tab active" data-wsort="newest">Terbaru</button>
            <button type="button" class="sort-tab" data-wsort="popular">Populer</button>
          </div>
        </div>
        <div id="writer-articles-grid"></div>
      </div>
    </section>
  `;

  renderAvatarInto(document.getElementById('writer-main-avatar'), photoUrl, fullName);
  const gridEl = document.getElementById('writer-articles-grid');

  function renderGrid() {
    const items = getSortedArticles();
    if (items.length === 0) {
      gridEl.innerHTML = `
        <div class="state-box">
          <h3>Belum ada artikel terbit</h3>
          <p>Naskah karya ${escapeHtml(fullName)} belum tersedia di ruang publik.</p>
        </div>
      `;
      return;
    }
    gridEl.innerHTML = `<div class="grid-mid">${items.map((a) => buildArticleCardHtml(a, 'mid')).join('')}</div>`;
    hydrateCardAuthorAvatars(gridEl);
  }

  root.querySelectorAll('[data-wsort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sortMode = btn.dataset.wsort;
      root.querySelectorAll('[data-wsort]').forEach((b) => b.classList.toggle('active', b === btn));
      renderGrid();
    });
  });

  renderGrid();
}

init();
