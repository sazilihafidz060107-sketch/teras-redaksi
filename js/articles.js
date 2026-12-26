// ============================================================================
// Teras Redaksi — Beranda Publik (index.html)
// Fetch artikel status "published" dari Firestore (fallback mock-data.js),
// filter kategori, pencarian judul/penulis, urutan Hot/Trending/New, Load More.
// ============================================================================
import { collection, query, where, limit, getDocs } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { db, isFirebaseConfigured, handleFirestoreError, OperationType } from './firebase-config.js';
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

const INITIAL_BATCH = 9; // 2 featured + 3 mid + 4 lower
const LOAD_MORE_STEP = 4;

const state = {
  config: null,
  allArticles: [],
  usingFallback: false,
  sort: 'hot',
  category: 'ALL',
  search: '',
  visibleCount: INITIAL_BATCH,
};

async function fetchPublishedArticles() {
  if (!isFirebaseConfigured) {
    state.usingFallback = true;
    return [...MOCK_ARTICLES];
  }
  try {
    const q = query(
      collection(db, 'articles'),
      where('status', '==', 'published'),
      limit(60)
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      state.usingFallback = true;
      return [...MOCK_ARTICLES];
    }
    state.usingFallback = false;
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'articles');
    state.usingFallback = true;
    return [...MOCK_ARTICLES];
  }
}

function getFilteredSortedArticles() {
  const q = state.search.toLowerCase();
  const filtered = state.allArticles.filter((a) => {
    const matchCat = state.category === 'ALL' || a.category === state.category;
    if (!matchCat) return false;
    if (!q) return true;
    const title = String(a.title || '').toLowerCase();
    const author = String(a.authorName || '').toLowerCase();
    const cat = String(a.category || '').toLowerCase();
    return title.includes(q) || author.includes(q) || cat.includes(q);
  });

  return filtered.sort((a, b) => {
    if (state.sort === 'hot') {
      return (Number(b.views) || 0) - (Number(a.views) || 0) || toMillis(b.publishedAt || b.createdAt) - toMillis(a.publishedAt || a.createdAt);
    }
    if (state.sort === 'trending') {
      const scoreA = (Number(a.trendingScore) || 0) * 10 + (Number(a.views) || 0) * 0.05;
      const scoreB = (Number(b.trendingScore) || 0) * 10 + (Number(b.views) || 0) * 0.05;
      return scoreB - scoreA || toMillis(b.publishedAt || b.createdAt) - toMillis(a.publishedAt || a.createdAt);
    }
    return toMillis(b.publishedAt || b.createdAt) - toMillis(a.publishedAt || a.createdAt);
  });
}

function renderFilterBar() {
  const chipsEl = document.getElementById('category-chips');
  const selectEl = document.getElementById('category-dropdown');
  const cats = state.config?.categories || [];

  if (chipsEl) {
    const allChip = `<button type="button" class="cat-chip ${state.category === 'ALL' ? 'active' : ''}" data-cat="ALL">Semua</button>`;
    const catChips = cats
      .map(
        (c) =>
          `<button type="button" class="cat-chip ${state.category === c ? 'active' : ''}" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`
      )
      .join('');
    chipsEl.innerHTML = allChip + catChips;

    chipsEl.querySelectorAll('.cat-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.category = btn.dataset.cat;
        state.visibleCount = INITIAL_BATCH;
        updateFilterActiveStates();
        renderFeed();
      });
    });
  }

  if (selectEl) {
    const opts = [`<option value="ALL">Seluruh Kategori (${cats.length})</option>`].concat(
      cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
    );
    selectEl.innerHTML = opts.join('');
    selectEl.value = state.category;
    selectEl.addEventListener('change', () => {
      const val = selectEl.value;
      if (val && val !== 'ALL') {
        state.category = val;
      } else {
        state.category = 'ALL';
      }
      state.visibleCount = INITIAL_BATCH;
      updateFilterActiveStates();
      renderFeed();
    });
  }

  document.querySelectorAll('.sort-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.sort = tab.dataset.sort;
      state.visibleCount = INITIAL_BATCH;
      document.querySelectorAll('.sort-tab').forEach((t) => {
        const active = t.dataset.sort === state.sort;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', String(active));
      });
      renderFeed();
    });
  });
}

function updateFilterActiveStates() {
  document.querySelectorAll('.cat-chip').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cat === state.category);
  });
  const selectEl = document.getElementById('category-dropdown');
  if (selectEl) selectEl.value = state.category;
}

function renderFeed() {
  const container = document.getElementById('articles-feed');
  const titleEl = document.getElementById('feed-heading');
  const countEl = document.getElementById('feed-count');
  const loadMoreBtn = document.getElementById('load-more-btn');
  const noticeEl = document.getElementById('fallback-notice');

  if (!container) return;

  if (noticeEl) {
    if (state.usingFallback) {
      noticeEl.classList.remove('hidden');
      noticeEl.innerHTML = `
        <span><strong>Menampilkan edisi contoh.</strong> Kirim naskah pertama Anda untuk langsung mengisi ruang terbit Firestore.</span>
        <a href="./submit.html">Kirim Naskah</a>
      `;
    } else {
      noticeEl.classList.add('hidden');
    }
  }

  const list = getFilteredSortedArticles();
  const visible = list.slice(0, state.visibleCount);

  if (titleEl) {
    if (state.search) {
      titleEl.textContent = `Hasil pencarian: "${state.search}"`;
    } else if (state.category !== 'ALL') {
      titleEl.innerHTML = `${escapeHtml(state.category)} <a href="./category.html?cat=${encodeURIComponent(state.category)}" style="font-family:var(--font-body);font-size:13px;font-weight:600;color:var(--gold-hover);margin-left:8px;text-decoration:underline;">Buka arsip rubrik →</a>`;
    } else {
      const sortLabel = state.sort === 'hot' ? 'Sorotan Populer' : state.sort === 'trending' ? 'Sedang Ramai' : 'Terbitan Terbaru';
      titleEl.textContent = sortLabel;
    }
  }

  if (countEl) {
    countEl.textContent = `${list.length} artikel`;
  }

  if (visible.length === 0) {
    container.innerHTML = `
      <div class="state-box">
        <h3>Belum ada artikel yang cocok</h3>
        <p>Coba ubah kata kunci pencarian atau pilih rubrik kategori lain untuk melihat terbitan tersedia.</p>
        <button type="button" class="btn btn-outline" id="reset-filter-btn">Tampilkan Semua</button>
      </div>
    `;
    const resetBtn = document.getElementById('reset-filter-btn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        state.category = 'ALL';
        state.search = '';
        state.visibleCount = INITIAL_BATCH;
        const searchInput = document.getElementById('global-search-input');
        if (searchInput) searchInput.value = '';
        updateFilterActiveStates();
        renderFeed();
      });
    }
    if (loadMoreBtn) loadMoreBtn.parentElement.classList.add('hidden');
    return;
  }

  const isDefaultMagazineLayout = state.category === 'ALL' && !state.search;

  if (isDefaultMagazineLayout) {
    const featured = visible.slice(0, 2);
    const mid = visible.slice(2, 5);
    const lower = visible.slice(5);

    let html = '';
    if (featured.length > 0) {
      html += `<div class="grid-featured">${featured.map((a) => buildArticleCardHtml(a, 'featured')).join('')}</div>`;
    }
    if (mid.length > 0) {
      html += `<div class="grid-mid">${mid.map((a) => buildArticleCardHtml(a, 'mid')).join('')}</div>`;
    }
    if (lower.length > 0) {
      html += `<div class="grid-lower">${lower.map((a) => buildArticleCardHtml(a, 'compact')).join('')}</div>`;
    }
    container.innerHTML = html;
  } else {
    container.innerHTML = `<div class="grid-lower standalone">${visible.map((a) => buildArticleCardHtml(a, 'mid')).join('')}</div>`;
  }

  if (loadMoreBtn) {
    const hasMore = list.length > state.visibleCount;
    loadMoreBtn.parentElement.classList.toggle('hidden', !hasMore);
  }

  hydrateCardAuthorAvatars(container);
}

async function init() {
  initTheme();
  const params = new URLSearchParams(window.location.search);
  state.search = (params.get('q') || '').trim();
  const initialCat = params.get('cat');

  state.config = await loadPortalConfig();
  if (initialCat && state.config.categories.includes(initialCat)) {
    state.category = initialCat;
  }

  document.title = `${state.config.siteName} — ${state.config.tagline}`;

  renderPublicChrome({
    activeNav: 'home',
    config: state.config,
    searchValue: state.search,
    onSearch: (q) => {
      state.search = q;
      state.visibleCount = INITIAL_BATCH;
      renderFeed();
    },
  });

  renderFilterBar();

  state.allArticles = await fetchPublishedArticles();
  renderFeed();

  const loadMoreBtn = document.getElementById('load-more-btn');
  if (loadMoreBtn) {
    loadMoreBtn.addEventListener('click', () => {
      state.visibleCount += LOAD_MORE_STEP;
      renderFeed();
    });
  }
}

init();
