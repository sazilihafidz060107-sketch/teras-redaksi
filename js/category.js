// ============================================================================
// Teras Redaksi — Arsip Per Kategori (category.html?cat=...)
// Menampilkan deskripsi rubrik, jumlah artikel terbit, dropdown pindah kategori
// ============================================================================
import { collection, query, where, limit, getDocs } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { db, isFirebaseConfigured, handleFirestoreError, OperationType } from './firebase-config.js';
import { getCategoryDescription } from './categories.js';
import { MOCK_ARTICLES } from './mock-data.js';
import {
  initTheme,
  loadPortalConfig,
  renderPublicChrome,
  buildArticleCardHtml,
  hydrateCardAuthorAvatars,
  escapeHtml,
  toMillis,
} from './ui.js';

async function loadCategoryArticles(categoryName) {
  if (!isFirebaseConfigured) {
    return MOCK_ARTICLES.filter((a) => a.category === categoryName);
  }
  try {
    const q = query(
      collection(db, 'articles'),
      where('status', '==', 'published'),
      where('category', '==', categoryName),
      limit(60)
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      return MOCK_ARTICLES.filter((a) => a.category === categoryName);
    }
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'articles');
    return MOCK_ARTICLES.filter((a) => a.category === categoryName);
  }
}

async function init() {
  initTheme();
  const config = await loadPortalConfig();
  const params = new URLSearchParams(window.location.search);
  const requestedCat = (params.get('cat') || 'Teks Artikel Populer').trim();
  const currentCat = requestedCat || 'Teks Artikel Populer';

  document.title = `${currentCat} — ${config.siteName}`;
  renderPublicChrome({ activeNav: currentCat, config });

  const titleEl = document.getElementById('category-title');
  const descEl = document.getElementById('category-description');
  const countEl = document.getElementById('category-count');
  const crumbEl = document.getElementById('category-crumb');
  const switchEl = document.getElementById('category-switcher');
  const gridEl = document.getElementById('category-grid');

  if (titleEl) titleEl.textContent = currentCat;
  if (crumbEl) crumbEl.textContent = currentCat;
  if (descEl) descEl.textContent = getCategoryDescription(currentCat);

  if (switchEl) {
    const allCats = config.categories.includes(currentCat)
      ? config.categories
      : [...config.categories, currentCat];
    switchEl.innerHTML = allCats
      .map(
        (c) =>
          `<option value="${escapeHtml(c)}" ${c === currentCat ? 'selected' : ''}>${escapeHtml(c)}</option>`
      )
      .join('');
    switchEl.addEventListener('change', () => {
      window.location.href = `./category.html?cat=${encodeURIComponent(switchEl.value)}`;
    });
  }

  const articles = await loadCategoryArticles(currentCat);
  articles.sort((a, b) => toMillis(b.publishedAt || b.createdAt) - toMillis(a.publishedAt || a.createdAt));

  if (countEl) countEl.textContent = `${articles.length} artikel terbit`;

  if (!gridEl) return;

  if (articles.length === 0) {
    gridEl.innerHTML = `
      <div class="state-box">
        <h3>Belum ada naskah terbit di rubrik ini</h3>
        <p>Jadilah kontributor pertama yang mengirim tulisan pada kategori ${escapeHtml(currentCat)}.</p>
        <a href="./submit.html" class="btn btn-primary">Kirim Naskah Sekarang</a>
      </div>
    `;
    return;
  }

  gridEl.innerHTML = `<div class="grid-mid" style="border-top:0;padding-top:0;margin-bottom:0;">${articles
    .map((a) => buildArticleCardHtml(a, 'mid'))
    .join('')}</div>`;
  hydrateCardAuthorAvatars(gridEl);
}

init();
