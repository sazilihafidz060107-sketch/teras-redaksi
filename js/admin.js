// ============================================================================
// Teras Redaksi — Panel Redaksi Tersembunyi (admin.html)
// Mendukung unduh lampiran PDF/Word dari tabel moderasi & modal edit
// ============================================================================
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  query,
  limit,
  writeBatch,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { auth, db, isFirebaseConfigured, handleFirestoreError, OperationType } from './firebase-config.js';
import { DEFAULT_PORTAL_CONFIG } from './categories.js';
import { MOCK_ARTICLES } from './mock-data.js';
import {
  initTheme,
  escapeHtml,
  formatDateID,
  getStatusLabel,
  formatWhatsAppNumber,
  isSafeUrl,
  showToast,
  getShortDocType,
  formatFileSize,
  dataUrlToBlobUrl,
  normalizeExternalUrl,
  compressCoverImageToDataUrl,
  MAX_COVER_DATAURL_LEN,
  checkIsAdminUser,
} from './ui.js';

const adminState = {
  user: null,
  articles: [],
  contactsMap: new Map(),
  config: { ...DEFAULT_PORTAL_CONFIG, categories: [...DEFAULT_PORTAL_CONFIG.categories] },
  filterStatus: 'ALL',
  filterCategory: 'ALL',
  search: '',
  editingArticleId: null,
};

const googleProvider = new GoogleAuthProvider();

function setLoginError(msg) {
  const el = document.getElementById('admin-login-error');
  if (!el) return;
  if (!msg) {
    el.classList.add('hidden');
    el.textContent = '';
    return;
  }
  el.textContent = msg;
  el.classList.remove('hidden');
}

function showAdminChrome(user) {
  const loginView = document.getElementById('admin-login-view');
  const dashView = document.getElementById('admin-dashboard-view');
  const emailEl = document.getElementById('admin-user-email');

  if (user) {
    loginView.classList.add('hidden');
    dashView.classList.remove('hidden');
    if (emailEl) emailEl.textContent = user.email || 'Redaksi';
  } else {
    dashView.classList.add('hidden');
    loginView.classList.remove('hidden');
    if (emailEl) emailEl.textContent = '';
    adminState.articles = [];
    adminState.contactsMap.clear();
  }
}

async function downloadAttachment(articleId, fallbackName = 'lampiran') {
  try {
    const snap = await getDoc(doc(db, 'article_attachments', articleId));
    if (!snap.exists() || !snap.data()?.dataUrl) {
      showToast('Lampiran tidak ditemukan.');
      return;
    }
    const att = snap.data();
    const blobUrl = dataUrlToBlobUrl(att.dataUrl, att.mimeType);
    if (!blobUrl) {
      showToast('Format lampiran tidak valid.');
      return;
    }
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = att.fileName || fallbackName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `article_attachments/${articleId}`);
    showToast('Gagal mengunduh lampiran.');
  }
}

async function loadAdminData() {
  if (!isFirebaseConfigured || !adminState.user) return;
  try {
    const cfgSnap = await getDoc(doc(db, 'settings', 'config'));
    if (cfgSnap.exists()) {
      const data = cfgSnap.data();
      const rawCats = Array.isArray(data.categories) ? data.categories.filter(Boolean) : [];
      const hasLegacyCats = rawCats.some((c) => /^Teks\s+/i.test(String(c).trim()));
      adminState.config = {
        siteName: data.siteName || DEFAULT_PORTAL_CONFIG.siteName,
        tagline: data.tagline || DEFAULT_PORTAL_CONFIG.tagline,
        editorWhatsApp: formatWhatsAppNumber(data.editorWhatsApp || DEFAULT_PORTAL_CONFIG.editorWhatsApp),
        categories:
          rawCats.length > 0 && !hasLegacyCats
            ? [...rawCats]
            : [...DEFAULT_PORTAL_CONFIG.categories],
      };
    } else {
      adminState.config = { ...DEFAULT_PORTAL_CONFIG, categories: [...DEFAULT_PORTAL_CONFIG.categories] };
    }

    const artSnap = await getDocs(query(collection(db, 'articles'), limit(150)));
    adminState.articles = artSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    adminState.articles.sort((a, b) => {
      const ta = a.updatedAt?.toMillis?.() || a.createdAt?.toMillis?.() || 0;
      const tb = b.updatedAt?.toMillis?.() || b.createdAt?.toMillis?.() || 0;
      return tb - ta;
    });

    adminState.contactsMap.clear();
    try {
      const contactSnap = await getDocs(query(collection(db, 'article_contacts'), limit(150)));
      contactSnap.docs.forEach((d) => {
        adminState.contactsMap.set(d.id, d.data()?.authorContact || '');
      });
    } catch (cErr) {
      handleFirestoreError(cErr, OperationType.LIST, 'article_contacts');
    }

    renderModerationTab();
    renderCategoriesTab();
    renderSettingsTab();
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'articles / settings/config');
    showToast('Gagal memuat data redaksi. Periksa aturan keamanan Firestore.');
  }
}

function renderModerationTab() {
  const counts = { total: adminState.articles.length, pending: 0, revision: 0, published: 0, rejected: 0 };
  adminState.articles.forEach((a) => {
    const s = a.status || 'pending';
    if (counts[s] !== undefined) counts[s]++;
  });

  document.getElementById('kpi-total').textContent = String(counts.total);
  document.getElementById('kpi-pending').textContent = String(counts.pending);
  document.getElementById('kpi-revision').textContent = String(counts.revision);
  document.getElementById('kpi-published').textContent = String(counts.published);
  document.getElementById('kpi-rejected').textContent = String(counts.rejected);

  const catFilter = document.getElementById('mod-filter-category');
  if (catFilter) {
    const prev = adminState.filterCategory;
    catFilter.innerHTML =
      `<option value="ALL">Semua Kategori</option>` +
      adminState.config.categories
        .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
        .join('');
    catFilter.value = adminState.config.categories.includes(prev) ? prev : 'ALL';
  }

  const seedBtn = document.getElementById('seed-sample-btn');
  if (seedBtn) seedBtn.classList.toggle('hidden', adminState.articles.length > 0);

  const q = adminState.search.toLowerCase();
  const filtered = adminState.articles.filter((a) => {
    if (adminState.filterStatus !== 'ALL' && (a.status || 'pending') !== adminState.filterStatus) return false;
    if (adminState.filterCategory !== 'ALL' && a.category !== adminState.filterCategory) return false;
    if (!q) return true;
    return (
      String(a.title || '').toLowerCase().includes(q) ||
      String(a.authorName || '').toLowerCase().includes(q) ||
      String(a.trackingCode || '').toLowerCase().includes(q)
    );
  });

  const tbody = document.getElementById('moderation-tbody');
  if (!tbody) return;

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:32px;color:var(--text-muted);">Belum ada naskah sesuai filter ini.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((a) => {
      const s = a.status || 'pending';
      const contact = adminState.contactsMap.get(a.id) || '';
      const extUrl = normalizeExternalUrl(a.attachmentUrl);
      const docTag = a.hasAttachment
        ? `<span class="card-doc-badge" style="margin-left:6px;vertical-align:middle;">${escapeHtml(getShortDocType(a.attachmentType, a.attachmentName))}</span>`
        : extUrl
          ? `<span class="card-doc-badge" style="margin-left:6px;vertical-align:middle;">LINK</span>`
          : '';
      return `
        <tr>
          <td>
            <div class="table-title">${escapeHtml(a.title || 'Tanpa Judul')}${docTag}</div>
            <div class="table-sub">${escapeHtml(a.trackingCode || a.id)}</div>
          </td>
          <td>${escapeHtml(a.category || 'Lainnya')}</td>
          <td>
            <div>${escapeHtml(a.authorName || 'Kontributor')}</div>
            ${contact ? `<div class="table-sub">${escapeHtml(contact)}</div>` : ''}
          </td>
          <td><span class="status-badge status-${escapeHtml(s)}">${escapeHtml(getStatusLabel(s))}</span></td>
          <td class="tabular-nums">${escapeHtml(formatDateID(a.createdAt || a.publishedAt))}</td>
          <td>
            <div class="table-actions">
              ${a.hasAttachment ? `<button type="button" class="btn btn-outline btn-sm" data-action="download" data-id="${escapeHtml(a.id)}">Unduh</button>` : ''}
              ${!a.hasAttachment && extUrl ? `<a class="btn btn-outline btn-sm" href="${escapeHtml(extUrl)}" target="_blank" rel="noopener noreferrer">Tautan</a>` : ''}
              <button type="button" class="btn btn-outline btn-sm" data-action="edit" data-id="${escapeHtml(a.id)}">Edit</button>
              ${s !== 'published' ? `<button type="button" class="btn btn-primary btn-sm" data-action="publish" data-id="${escapeHtml(a.id)}">Terbitkan</button>` : ''}
              ${s !== 'revision' ? `<button type="button" class="btn btn-outline btn-sm" data-action="revision" data-id="${escapeHtml(a.id)}">Revisi</button>` : ''}
              ${s !== 'rejected' ? `<button type="button" class="btn btn-outline btn-sm" data-action="reject" data-id="${escapeHtml(a.id)}">Tolak</button>` : ''}
              <button type="button" class="btn btn-danger btn-sm" data-action="delete" data-id="${escapeHtml(a.id)}">Hapus</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const { action, id } = btn.dataset;
      const art = adminState.articles.find((x) => x.id === id);
      if (action === 'download') downloadAttachment(id, art?.attachmentName || 'lampiran');
      else if (action === 'edit') openEditModal(id);
      else if (action === 'publish') quickStatusChange(id, 'published');
      else if (action === 'revision') quickStatusChange(id, 'revision');
      else if (action === 'reject') quickStatusChange(id, 'rejected');
      else if (action === 'delete') deleteArticle(id);
    });
  });
}

async function quickStatusChange(articleId, newStatus) {
  const article = adminState.articles.find((a) => a.id === articleId);
  if (!article) return;
  try {
    const batch = writeBatch(db);
    const artPayload = { status: newStatus, updatedAt: serverTimestamp() };
    if (newStatus === 'published' && !article.publishedAt) {
      artPayload.publishedAt = serverTimestamp();
    }
    batch.update(doc(db, 'articles', articleId), artPayload);
    if (article.trackingCode) {
      const statusPayload = {
        trackingCode: article.trackingCode,
        articleId,
        title: article.title || '',
        category: article.category || 'Lainnya',
        authorName: article.authorName || 'Kontributor',
        status: newStatus,
        editorNote: article.editorNote || '',
        submittedAt: article.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (article.authorUid) statusPayload.authorUid = article.authorUid;
      batch.set(doc(db, 'submission_status', article.trackingCode), statusPayload, { merge: true });
    }
    await batch.commit();
    showToast(`Status diubah menjadi "${getStatusLabel(newStatus)}".`);
    await loadAdminData();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `articles/${articleId}`);
    showToast('Gagal memperbarui status naskah.');
  }
}

async function deleteArticle(articleId) {
  const article = adminState.articles.find((a) => a.id === articleId);
  if (!article) return;

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-panel" style="max-width:440px;">
      <div class="modal-header">
        <h2 class="modal-title">Hapus Naskah?</h2>
      </div>
      <p style="font-size:14px;color:var(--text-body);margin:0 0 20px;">
        Naskah <strong>${escapeHtml(article.title)}</strong> beserta lampiran dan status pelacakannya akan dihapus permanen.
      </p>
      <div style="display:flex;justify-content:flex-end;gap:10px;">
        <button type="button" class="btn btn-outline" id="cancel-del-btn">Batal</button>
        <button type="button" class="btn btn-danger" id="confirm-del-btn">Hapus Permanen</button>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

  backdrop.querySelector('#cancel-del-btn').addEventListener('click', () => backdrop.remove());
  backdrop.querySelector('#confirm-del-btn').addEventListener('click', async () => {
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'articles', articleId));
      batch.delete(doc(db, 'article_contacts', articleId));
      if (article.hasAttachment) {
        batch.delete(doc(db, 'article_attachments', articleId));
      }
      if (article.trackingCode) {
        batch.delete(doc(db, 'submission_status', article.trackingCode));
      }
      await batch.commit();
      backdrop.remove();
      showToast('Naskah berhasil dihapus.');
      await loadAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `articles/${articleId}`);
      showToast('Gagal menghapus naskah.');
    }
  });
}

function openEditModal(articleId) {
  const article = adminState.articles.find((a) => a.id === articleId);
  if (!article) return;
  adminState.editingArticleId = articleId;

  const modal = document.getElementById('edit-article-modal');
  const catSel = document.getElementById('edit-category');
  const cats = adminState.config.categories.includes(article.category)
    ? adminState.config.categories
    : [...adminState.config.categories, article.category || 'Lainnya'];

  catSel.innerHTML = cats
    .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
    .join('');

  document.getElementById('edit-title').value = article.title || '';
  catSel.value = article.category || 'Lainnya';
  document.getElementById('edit-status').value = article.status || 'pending';
  document.getElementById('edit-cover').value = article.coverUrl || '';
  renderEditCoverPreview(article.coverUrl || '');
  document.getElementById('edit-content').value = article.content || '';
  document.getElementById('edit-note').value = article.editorNote || '';
  document.getElementById('edit-tracking-label').textContent = article.trackingCode || article.id;
  const contact = adminState.contactsMap.get(article.id) || 'Tidak tersedia';
  document.getElementById('edit-contact-label').textContent = `${article.authorName || '-'} · ${contact}`;

  // Tampilkan informasi lampiran di dalam modal jika ada
  let attSlot = document.getElementById('edit-attachment-slot');
  if (!attSlot) {
    attSlot = document.createElement('div');
    attSlot.id = 'edit-attachment-slot';
    document.getElementById('edit-article-form').prepend(attSlot);
  }
  const extUrl = normalizeExternalUrl(article.attachmentUrl);
  if (article.hasAttachment || extUrl) {
    const label = article.hasAttachment
      ? `${article.attachmentName || 'Lampiran'} (${formatFileSize(article.attachmentSize)})`
      : 'Tautan dokumen eksternal';
    attSlot.innerHTML = `
      <div class="admin-note" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px;">
        <span><strong>Lampiran:</strong> ${escapeHtml(label)}</span>
        <div style="display:flex;gap:8px;">
          ${article.hasAttachment ? `<button type="button" class="btn btn-primary btn-sm" id="modal-dl-att-btn">Unduh File</button>` : ''}
          ${extUrl ? `<a class="btn btn-outline btn-sm" href="${escapeHtml(extUrl)}" target="_blank" rel="noopener noreferrer">Buka Tautan</a>` : ''}
        </div>
      </div>
    `;
    const dlBtn = attSlot.querySelector('#modal-dl-att-btn');
    if (dlBtn) {
      dlBtn.addEventListener('click', () => downloadAttachment(article.id, article.attachmentName || 'lampiran'));
    }
  } else {
    attSlot.innerHTML = '';
  }

  modal.classList.remove('hidden');
}

function renderEditCoverPreview(src) {
  const box = document.getElementById('edit-cover-preview');
  if (!box) return;
  if (!src) {
    box.innerHTML = '<span>Belum ada foto sampul</span>';
    return;
  }
  if (!isSafeUrl(src)) {
    box.innerHTML = '<span style="color:var(--status-rejected-text);">URL atau format gambar tidak valid</span>';
    return;
  }
  const img = document.createElement('img');
  img.src = src;
  img.alt = 'Pratinjau foto sampul';
  img.referrerPolicy = 'no-referrer';
  img.onerror = () => {
    box.innerHTML = '<span>Gambar tidak dapat dimuat</span>';
  };
  box.innerHTML = '';
  box.appendChild(img);
}

function closeEditModal() {
  adminState.editingArticleId = null;
  document.getElementById('edit-article-modal').classList.add('hidden');
}

async function saveEditModal(e) {
  e.preventDefault();
  const id = adminState.editingArticleId;
  const article = adminState.articles.find((a) => a.id === id);
  if (!id || !article) return;

  const title = document.getElementById('edit-title').value.trim();
  const category = document.getElementById('edit-category').value;
  const status = document.getElementById('edit-status').value;
  const coverUrl = document.getElementById('edit-cover').value.trim();
  const content = document.getElementById('edit-content').value.trim();
  const editorNote = document.getElementById('edit-note').value.trim();

  if (title.length < 3) return showToast('Judul terlalu pendek.');
  if (coverUrl && !isSafeUrl(coverUrl)) return showToast('Foto sampul tidak valid. Gunakan URL http/https atau unggah JPG/PNG/WebP.');
  if (coverUrl && coverUrl.length > MAX_COVER_DATAURL_LEN) return showToast('Ukuran foto sampul melebihi batas maksimal.');

  try {
    const batch = writeBatch(db);
    const updatePayload = {
      title: title.slice(0, 200),
      category: category.slice(0, 80),
      status,
      coverUrl: coverUrl.slice(0, MAX_COVER_DATAURL_LEN),
      content: content.slice(0, 60000),
      editorNote: editorNote.slice(0, 2000),
      updatedAt: serverTimestamp(),
    };
    if (status === 'published' && !article.publishedAt) {
      updatePayload.publishedAt = serverTimestamp();
    }
    batch.update(doc(db, 'articles', id), updatePayload);
    if (article.trackingCode) {
      const statusPayload = {
        trackingCode: article.trackingCode,
        articleId: id,
        title: title.slice(0, 200),
        category: category.slice(0, 80),
        authorName: article.authorName || 'Kontributor',
        status,
        editorNote: editorNote.slice(0, 2000),
        submittedAt: article.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (article.authorUid) statusPayload.authorUid = article.authorUid;
      batch.set(doc(db, 'submission_status', article.trackingCode), statusPayload, { merge: true });
    }
    await batch.commit();
    closeEditModal();
    showToast('Perubahan naskah disimpan & disinkronkan.');
    await loadAdminData();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `articles/${id}`);
    showToast('Gagal menyimpan perubahan.');
  }
}

async function seedSampleArticles() {
  if (!adminState.user || adminState.articles.length > 0) return;
  try {
    const batch = writeBatch(db);
    for (const item of MOCK_ARTICLES) {
      const ref = doc(db, 'articles', item.id);
      batch.set(ref, {
        trackingCode: item.trackingCode,
        title: item.title,
        category: item.category,
        excerpt: item.excerpt,
        content: item.content,
        coverUrl: item.coverUrl,
        authorName: item.authorName,
        authorAffiliation: item.authorAffiliation,
        authorBio: item.authorBio,
        status: 'published',
        editorNote: item.editorNote || '',
        views: item.views || 0,
        trendingScore: item.trendingScore || 0,
        hasAttachment: false,
        attachmentName: '',
        attachmentType: '',
        attachmentSize: 0,
        attachmentUrl: '',
        publishedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'submission_status', item.trackingCode), {
        trackingCode: item.trackingCode,
        articleId: item.id,
        title: item.title,
        category: item.category,
        authorName: item.authorName,
        status: 'published',
        editorNote: item.editorNote || '',
        submittedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    showToast('9 artikel contoh berhasil dimuat ke Firestore.');
    await loadAdminData();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'articles (seed)');
    showToast('Gagal memuat artikel contoh.');
  }
}

async function persistConfig(nextConfig) {
  await setDoc(doc(db, 'settings', 'config'), {
    siteName: String(nextConfig.siteName || DEFAULT_PORTAL_CONFIG.siteName).slice(0, 80),
    tagline: String(nextConfig.tagline || DEFAULT_PORTAL_CONFIG.tagline).slice(0, 200),
    editorWhatsApp: formatWhatsAppNumber(nextConfig.editorWhatsApp).slice(0, 20),
    categories: nextConfig.categories.slice(0, 80),
    updatedAt: serverTimestamp(),
  });
  adminState.config = { ...nextConfig, categories: [...nextConfig.categories] };
}

function renderCategoriesTab() {
  const listEl = document.getElementById('category-manager-list');
  const countEl = document.getElementById('category-total-label');
  if (!listEl) return;

  const cats = adminState.config.categories;
  if (countEl) countEl.textContent = `${cats.length} kategori aktif`;

  listEl.innerHTML = cats
    .map(
      (cat, idx) => `
      <div class="cat-manager-item">
        <span class="cat-manager-name" title="${escapeHtml(cat)}">${escapeHtml(cat)}</span>
        <div class="cat-manager-actions">
          <button type="button" class="btn btn-outline btn-sm" data-cat-edit="${idx}">Ubah</button>
          <button type="button" class="btn btn-danger btn-sm" data-cat-del="${idx}">Hapus</button>
        </div>
      </div>
    `
    )
    .join('');

  listEl.querySelectorAll('[data-cat-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openCategoryRenameModal(Number(btn.dataset.catEdit)));
  });

  listEl.querySelectorAll('[data-cat-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.catDel);
      if (adminState.config.categories.length <= 1) return showToast('Minimal satu kategori harus tersedia.');
      const nextCats = adminState.config.categories.filter((_, i) => i !== idx);
      try {
        await persistConfig({ ...adminState.config, categories: nextCats });
        showToast('Kategori berhasil dihapus.');
        renderCategoriesTab();
        renderModerationTab();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/config');
        showToast('Gagal menghapus kategori.');
      }
    });
  });
}

function openCategoryRenameModal(idx) {
  const current = adminState.config.categories[idx];
  if (!current) return;

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-panel" style="max-width:440px;">
      <div class="modal-header"><h2 class="modal-title">Ubah Nama Kategori</h2></div>
      <form id="rename-cat-form">
        <div class="field">
          <label for="rename-cat-input">Nama kategori</label>
          <input id="rename-cat-input" class="input" type="text" required maxlength="80" value="${escapeHtml(current)}" />
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" class="btn btn-outline" id="cancel-rename-cat">Batal</button>
          <button type="submit" class="btn btn-primary">Simpan</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(backdrop);

  backdrop.querySelector('#cancel-rename-cat').addEventListener('click', () => backdrop.remove());
  backdrop.querySelector('#rename-cat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = backdrop.querySelector('#rename-cat-input').value.trim();
    if (!val) return;
    const nextCats = [...adminState.config.categories];
    nextCats[idx] = val;
    try {
      await persistConfig({ ...adminState.config, categories: nextCats });
      backdrop.remove();
      showToast('Nama kategori diperbarui.');
      renderCategoriesTab();
      renderModerationTab();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/config');
      showToast('Gagal mengubah kategori.');
    }
  });
}

function renderSettingsTab() {
  document.getElementById('cfg-site-name').value = adminState.config.siteName || '';
  document.getElementById('cfg-tagline').value = adminState.config.tagline || '';
  document.getElementById('cfg-whatsapp').value = adminState.config.editorWhatsApp || '';
}

function init() {
  initTheme();

  const loginForm = document.getElementById('admin-login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      setLoginError('');
      const email = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-password').value;
      const btn = document.getElementById('login-submit-btn');
      btn.disabled = true;
      btn.textContent = 'Memeriksa…';
      try {
        await signInWithEmailAndPassword(auth, email, password);
      } catch (err) {
        console.error(err);
        setLoginError('Email atau kata sandi tidak sesuai, atau metode Email/Password belum diaktifkan di Firebase Console.');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Masuk Panel Redaksi';
      }
    });
  }

  const googleBtn = document.getElementById('admin-google-btn');
  if (googleBtn) {
    googleBtn.addEventListener('click', async () => {
      setLoginError('');
      try {
        await signInWithPopup(auth, googleProvider);
      } catch (err) {
        console.error(err);
        setLoginError('Login Google dibatalkan atau gagal.');
      }
    });
  }

  document.getElementById('admin-logout-btn').addEventListener('click', async () => {
    await signOut(auth);
    showToast('Anda telah keluar dari panel redaksi.');
  });

  document.querySelectorAll('.admin-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      document.querySelectorAll('.admin-tab').forEach((t) => t.classList.toggle('active', t === tab));
      document.querySelectorAll('[data-tab-panel]').forEach((p) => {
        p.classList.toggle('hidden', p.dataset.tabPanel !== target);
      });
    });
  });

  document.getElementById('mod-search').addEventListener('input', (e) => {
    adminState.search = e.target.value.trim();
    renderModerationTab();
  });
  document.getElementById('mod-filter-status').addEventListener('change', (e) => {
    adminState.filterStatus = e.target.value;
    renderModerationTab();
  });
  document.getElementById('mod-filter-category').addEventListener('change', (e) => {
    adminState.filterCategory = e.target.value;
    renderModerationTab();
  });
  document.getElementById('seed-sample-btn').addEventListener('click', seedSampleArticles);

  document.getElementById('close-edit-modal').addEventListener('click', closeEditModal);
  document.getElementById('cancel-edit-btn').addEventListener('click', closeEditModal);
  document.getElementById('edit-article-form').addEventListener('submit', saveEditModal);

  document.getElementById('edit-cover').addEventListener('input', (e) => {
    renderEditCoverPreview(e.target.value.trim());
  });
  document.getElementById('edit-cover-clear').addEventListener('click', () => {
    document.getElementById('edit-cover').value = '';
    document.getElementById('edit-cover-file').value = '';
    renderEditCoverPreview('');
  });
  document.getElementById('edit-cover-file').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    try {
      const res = await compressCoverImageToDataUrl(f);
      document.getElementById('edit-cover').value = res.dataUrl;
      renderEditCoverPreview(res.dataUrl);
      showToast(`Foto sampul dioptimalkan (${res.formatLabel} · ${formatFileSize(res.approxBytes)}).`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memproses foto sampul.');
    }
  });

  document.getElementById('add-category-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('new-category-input');
    const name = input.value.trim();
    if (!name) return;
    if (adminState.config.categories.includes(name)) return showToast('Kategori tersebut sudah ada.');
    try {
      await persistConfig({ ...adminState.config, categories: [...adminState.config.categories, name] });
      input.value = '';
      showToast(`Kategori "${name}" ditambahkan.`);
      renderCategoriesTab();
      renderModerationTab();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/config');
      showToast('Gagal menambahkan kategori.');
    }
  });

  const resetCatsBtn = document.getElementById('reset-categories-btn');
  if (resetCatsBtn) {
    resetCatsBtn.addEventListener('click', async () => {
      try {
        await persistConfig({ ...adminState.config, categories: [...DEFAULT_PORTAL_CONFIG.categories] });
        showToast('Daftar kategori disinkronkan ke 6 rubrik utama.');
        renderCategoriesTab();
        renderModerationTab();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/config');
        showToast('Gagal memperbarui daftar kategori.');
      }
    });
  }

  document.getElementById('portal-settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const siteName = document.getElementById('cfg-site-name').value.trim();
    const tagline = document.getElementById('cfg-tagline').value.trim();
    const editorWhatsApp = formatWhatsAppNumber(document.getElementById('cfg-whatsapp').value.trim());
    if (!siteName) return showToast('Nama portal wajib diisi.');
    if (!/^62\d{8,15}$/.test(editorWhatsApp)) return showToast('Nomor WhatsApp redaksi harus berformat 628xxxxxxxxxx.');
    try {
      await persistConfig({ ...adminState.config, siteName, tagline, editorWhatsApp });
      showToast('Pengaturan portal berhasil disimpan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/config');
      showToast('Gagal menyimpan pengaturan.');
    }
  });

  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      adminState.user = null;
      showAdminChrome(null);
      return;
    }
    const allowed = await checkIsAdminUser(user);
    if (!allowed) {
      adminState.user = null;
      showAdminChrome(null);
      setLoginError(
        `Akun (${user.email || 'ini'}) tidak terdaftar sebagai pengelola redaksi. Jika Anda penulis, silakan gunakan halaman Akun Penulis.`
      );
      await signOut(auth);
      return;
    }
    adminState.user = user;
    setLoginError('');
    showAdminChrome(user);
    await loadAdminData();
  });
}

init();
