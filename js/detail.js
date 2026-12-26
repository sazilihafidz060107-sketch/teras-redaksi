// ============================================================================
// Teras Redaksi — Halaman Baca Artikel (article.html?id=...)
// Render Markdown aman (marked.js + DOMPurify), viewer lampiran PDF / Word,
// badge kategori klikable, estimasi waktu baca, biografi penulis, 3 terkait.
// ============================================================================
import {
  doc,
  getDoc,
  collection,
  query,
  where,
  limit,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  increment,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import {
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { auth, db, isFirebaseConfigured, handleFirestoreError, OperationType } from './firebase-config.js';
import { MOCK_ARTICLES } from './mock-data.js';
import {
  initTheme,
  loadPortalConfig,
  renderPublicChrome,
  buildArticleCardHtml,
  renderSafeMarkdown,
  sanitizeRichDocumentHtml,
  estimateReadingTime,
  formatDateID,
  formatViewCount,
  toMillis,
  escapeHtml,
  normalizeExternalUrl,
  getInitials,
  showToast,
  getShortDocType,
  formatFileSize,
  dataUrlToBlobUrl,
  getPublicAuthorProfile,
  getWriterProfileUrl,
  renderAvatarInto,
  hydrateCardAuthorAvatars,
  ensureAuthorProfile,
  checkIsAdminUser,
} from './ui.js';

async function fetchArticleById(id) {
  if (!id) return null;
  if (id.startsWith('mock-') || !isFirebaseConfigured) {
    return MOCK_ARTICLES.find((a) => a.id === id) || null;
  }
  try {
    const snap = await getDoc(doc(db, 'articles', id));
    if (snap.exists() && snap.data().status === 'published') {
      return { id: snap.id, ...snap.data() };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `articles/${id}`);
  }
  return MOCK_ARTICLES.find((a) => a.id === id) || null;
}

async function fetchAttachment(articleId) {
  if (!isFirebaseConfigured || !articleId || String(articleId).startsWith('mock-')) return null;
  try {
    const snap = await getDoc(doc(db, 'article_attachments', articleId));
    if (snap.exists()) return snap.data();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `article_attachments/${articleId}`);
  }
  return null;
}

async function fetchRelatedArticles(current) {
  const results = [];
  if (isFirebaseConfigured && !String(current.id).startsWith('mock-')) {
    try {
      const q = query(
        collection(db, 'articles'),
        where('status', '==', 'published'),
        limit(12)
      );
      const snap = await getDocs(q);
      snap.docs.forEach((d) => {
        if (d.id !== current.id) results.push({ id: d.id, ...d.data() });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'articles');
    }
  }

  if (results.length < 3) {
    MOCK_ARTICLES.forEach((m) => {
      if (m.id !== current.id && !results.some((r) => r.id === m.id)) {
        results.push(m);
      }
    });
  }

  results.sort((a, b) => {
    const sameA = a.category === current.category ? 1 : 0;
    const sameB = b.category === current.category ? 1 : 0;
    return sameB - sameA;
  });

  return results.slice(0, 3);
}

function buildAttachmentCardHtml(article) {
  const extUrl = normalizeExternalUrl(article.attachmentUrl);
  if (!article.hasAttachment && !extUrl) return '';

  const typeLabel = article.hasAttachment
    ? getShortDocType(article.attachmentType, article.attachmentName)
    : 'LINK';
  const fileName = article.hasAttachment
    ? article.attachmentName || `Naskah-${article.trackingCode || article.id}`
    : 'Tautan Dokumen Lengkap';
  const metaText = article.hasAttachment
    ? `${typeLabel} · ${formatFileSize(article.attachmentSize)}`
    : 'Dokumen eksternal terlampir';
  const isPdf = typeLabel === 'PDF';

  return `
    <section class="attachment-card" id="article-attachment-card" aria-label="Lampiran Dokumen">
      <div class="attachment-card-head">
        <div class="attachment-info">
          <div class="attachment-type-tag">${escapeHtml(typeLabel)}</div>
          <div>
            <p class="attachment-name">${escapeHtml(fileName)}</p>
            <p class="attachment-meta">${escapeHtml(metaText)}</p>
          </div>
        </div>
        <div class="attachment-actions">
          ${article.hasAttachment && isPdf ? `<button type="button" class="btn btn-outline btn-sm" id="toggle-pdf-preview-btn">Pratinjau PDF</button>` : ''}
          ${article.hasAttachment ? `<button type="button" class="btn btn-primary btn-sm" id="download-attachment-btn">Unduh ${escapeHtml(typeLabel)}</button>` : ''}
          ${extUrl ? `<a class="btn btn-outline btn-sm" href="${escapeHtml(extUrl)}" target="_blank" rel="noopener noreferrer">Buka Tautan Dokumen</a>` : ''}
        </div>
      </div>
      <div id="pdf-preview-slot" class="hidden"></div>
    </section>
  `;
}

function openDeleteCommentModal(onConfirm) {
  const existing = document.getElementById('delete-comment-modal');
  if (existing) existing.remove();

  const backdrop = document.createElement('div');
  backdrop.id = 'delete-comment-modal';
  backdrop.className = 'modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'delete-comment-modal-title');
  backdrop.innerHTML = `
    <div class="modal-panel" style="max-width:440px;">
      <div class="modal-header">
        <h2 class="modal-title" id="delete-comment-modal-title">Hapus Komentar</h2>
        <button type="button" class="modal-close" id="close-del-comment-modal" aria-label="Tutup">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:var(--text-body);">
        Yakin ingin menghapus komentar ini secara permanen?
      </p>
      <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">
        <button type="button" class="btn btn-outline btn-sm" id="cancel-del-comment-btn">Batal</button>
        <button type="button" class="btn btn-danger btn-sm" id="confirm-del-comment-btn">Hapus Komentar</button>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const close = () => backdrop.remove();
  backdrop.querySelector('#close-del-comment-modal').addEventListener('click', close);
  backdrop.querySelector('#cancel-del-comment-btn').addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  backdrop.querySelector('#confirm-del-comment-btn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Menghapus…';
    try {
      await onConfirm();
      close();
    } catch {
      btn.disabled = false;
      btn.textContent = 'Hapus Komentar';
    }
  });
}

function initCommentsSection(article) {
  const section = document.getElementById('article-comments-section');
  const countEl = document.getElementById('comments-count');
  const composerEl = document.getElementById('comment-composer');
  const listEl = document.getElementById('comment-list');
  if (!section || !countEl || !composerEl || !listEl) return;

  let currentUser = null;
  let currentProfile = null;
  let isAdmin = false;
  let comments = [];
  let editingId = null;

  function updateCountLabel() {
    countEl.textContent = comments.length > 0 ? `${comments.length} komentar` : 'Belum ada komentar';
  }

  function getDisplayAuthorName(user, profile) {
    const candidate = String(
      profile?.fullName || user?.displayName || (user?.email ? user.email.split('@')[0] : '')
    ).trim();
    const safe = candidate.slice(0, 120);
    return safe.length >= 2 ? safe : 'Pembaca';
  }

  function renderComposer() {
    if (!isFirebaseConfigured) {
      composerEl.innerHTML = `
        <div class="comment-auth-prompt">
          <p>Fitur komentar sedang tidak tersedia karena layanan database belum terhubung.</p>
        </div>
      `;
      return;
    }

    if (!currentUser) {
      composerEl.innerHTML = `
        <div class="comment-auth-prompt">
          <p>Masuk untuk ikut berkomentar menggunakan akun Teras Redaksi Anda.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <a class="btn btn-primary btn-sm" href="./author.html">Masuk / Daftar Akun</a>
            <button type="button" class="btn btn-outline btn-sm" id="comment-google-login-btn">Masuk dengan Google</button>
          </div>
        </div>
      `;
      const gBtn = document.getElementById('comment-google-login-btn');
      if (gBtn) {
        gBtn.addEventListener('click', async () => {
          gBtn.disabled = true;
          gBtn.textContent = 'Menghubungkan…';
          try {
            const cred = await signInWithPopup(auth, new GoogleAuthProvider());
            if (cred.user) {
              await ensureAuthorProfile(cred.user);
              showToast('Berhasil masuk. Silakan tulis komentar Anda.');
            }
          } catch (err) {
            if (err?.code !== 'auth/popup-closed-by-user' && err?.code !== 'auth/cancelled-popup-request') {
              showToast('Gagal masuk dengan Google. Coba lagi atau gunakan halaman Masuk.');
            }
            gBtn.disabled = false;
            gBtn.textContent = 'Masuk dengan Google';
          }
        });
      }
      return;
    }

    const displayName = getDisplayAuthorName(currentUser, currentProfile);
    const displayPhoto = currentProfile?.photoUrl || currentUser.photoURL || '';
    const profileHref = `./writer.html?uid=${encodeURIComponent(currentUser.uid)}`;

    composerEl.innerHTML = `
      <div class="comment-user-strip">
        <a href="${profileHref}" aria-label="Profil ${escapeHtml(displayName)}" style="flex-shrink:0;border-radius:50%;">
          <div class="comment-avatar" id="composer-user-avatar" aria-hidden="true">${escapeHtml(getInitials(displayName))}</div>
        </a>
        <div>
          Berkomentar sebagai <strong><a class="card-author-link" href="${profileHref}">${escapeHtml(displayName)}</a></strong>
        </div>
      </div>
      <form id="comment-form">
        <div class="field" style="margin-bottom:10px;">
          <label for="comment-input" class="sr-only">Tulis komentar Anda</label>
          <textarea
            id="comment-input"
            class="textarea"
            rows="3"
            maxlength="1500"
            placeholder="Bagikan tanggapan, pertanyaan, atau apresiasi Anda terhadap tulisan ini…"
            required
          ></textarea>
        </div>
        <div id="comment-form-error" class="form-error hidden" role="alert"></div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <span class="field-hint" style="margin:0;"><span id="comment-char-count">0</span>/1500 karakter</span>
          <button type="submit" class="btn btn-primary btn-sm" id="comment-submit-btn">Kirim Komentar</button>
        </div>
      </form>
    `;

    renderAvatarInto(document.getElementById('composer-user-avatar'), displayPhoto, displayName);

    const inputEl = document.getElementById('comment-input');
    const charEl = document.getElementById('comment-char-count');
    const errEl = document.getElementById('comment-form-error');
    const formEl = document.getElementById('comment-form');
    const submitBtn = document.getElementById('comment-submit-btn');

    if (inputEl && charEl) {
      inputEl.addEventListener('input', () => {
        charEl.textContent = String(inputEl.value.length);
      });
    }

    if (formEl && inputEl && submitBtn) {
      formEl.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (errEl) {
          errEl.textContent = '';
          errEl.classList.add('hidden');
        }
        const text = inputEl.value.trim();
        if (!text) {
          if (errEl) {
            errEl.textContent = 'Isi komentar tidak boleh kosong.';
            errEl.classList.remove('hidden');
          }
          return;
        }
        if (text.length > 1500) {
          if (errEl) {
            errEl.textContent = 'Komentar maksimal 1500 karakter.';
            errEl.classList.remove('hidden');
          }
          return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Mengirim…';
        try {
          const authorName = getDisplayAuthorName(currentUser, currentProfile);
          await addDoc(collection(db, 'article_comments'), {
            articleId: article.id,
            authorUid: currentUser.uid,
            authorName,
            content: text,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          inputEl.value = '';
          if (charEl) charEl.textContent = '0';
          showToast('Komentar berhasil dikirim.');
          await loadComments();
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'article_comments');
          if (errEl) {
            errEl.textContent = 'Gagal mengirim komentar. Pastikan Anda tetap masuk dan coba lagi.';
            errEl.classList.remove('hidden');
          }
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Kirim Komentar';
        }
      });
    }
  }

  async function renderComments() {
    updateCountLabel();

    if (comments.length === 0) {
      listEl.innerHTML = `<div class="comment-empty">Jadilah pembaca pertama yang meninggalkan komentar pada artikel ini.</div>`;
      return;
    }

    listEl.innerHTML = comments
      .map((c) => {
        const safeName = escapeHtml(c.authorName || 'Pembaca');
        const profileHref = `./writer.html?uid=${encodeURIComponent(c.authorUid || '')}`;
        const dateText = formatDateID(c.createdAt);
        const isEdited = toMillis(c.updatedAt) > toMillis(c.createdAt) + 2000;
        const canEdit = Boolean(currentUser && currentUser.uid === c.authorUid);
        const canDelete = Boolean(currentUser && (currentUser.uid === c.authorUid || isAdmin));
        const isEditing = editingId === c.id;

        const bodyHtml = isEditing
          ? `
            <div class="comment-edit-box" style="margin-top:6px;">
              <textarea class="textarea" rows="3" maxlength="1500" id="edit-comment-input-${escapeHtml(c.id)}">${escapeHtml(c.content || '')}</textarea>
              <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-primary btn-sm" data-save-edit="${escapeHtml(c.id)}">Simpan</button>
                <button type="button" class="btn btn-outline btn-sm" data-cancel-edit="${escapeHtml(c.id)}">Batal</button>
              </div>
            </div>
          `
          : `<p class="comment-text">${escapeHtml(c.content || '')}</p>`;

        const actionsHtml =
          !isEditing && (canEdit || canDelete)
            ? `
              <div class="comment-actions">
                ${canEdit ? `<button type="button" class="comment-action-btn" data-edit-comment="${escapeHtml(c.id)}">Edit</button>` : ''}
                ${canDelete ? `<button type="button" class="comment-action-btn is-danger" data-delete-comment="${escapeHtml(c.id)}">Hapus</button>` : ''}
              </div>
            `
            : '';

        return `
          <article class="comment-card" data-comment-id="${escapeHtml(c.id)}">
            <a href="${profileHref}" aria-label="Lihat profil ${safeName}" style="flex-shrink:0;border-radius:50%;">
              <div class="comment-avatar" data-comment-avatar-uid="${escapeHtml(c.authorUid || '')}" data-comment-avatar-name="${safeName}" aria-hidden="true">${escapeHtml(getInitials(c.authorName))}</div>
            </a>
            <div class="comment-body">
              <div class="comment-meta">
                <a class="comment-author" href="${profileHref}">${safeName}</a>
                <span class="comment-date">${escapeHtml(dateText)}${isEdited ? ' · diedit' : ''}</span>
              </div>
              ${bodyHtml}
              ${actionsHtml}
            </div>
          </article>
        `;
      })
      .join('');

    // Wire action buttons
    listEl.querySelectorAll('[data-edit-comment]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editingId = btn.dataset.editComment;
        renderComments();
        const textarea = document.getElementById(`edit-comment-input-${editingId}`);
        if (textarea) textarea.focus();
      });
    });

    listEl.querySelectorAll('[data-cancel-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editingId = null;
        renderComments();
      });
    });

    listEl.querySelectorAll('[data-save-edit]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cid = btn.dataset.saveEdit;
        const textarea = document.getElementById(`edit-comment-input-${cid}`);
        const newContent = String(textarea?.value || '').trim();
        if (!newContent) {
          showToast('Komentar tidak boleh kosong.');
          return;
        }
        if (newContent.length > 1500) {
          showToast('Komentar maksimal 1500 karakter.');
          return;
        }
        btn.disabled = true;
        btn.textContent = 'Menyimpan…';
        try {
          await updateDoc(doc(db, 'article_comments', cid), {
            content: newContent,
            updatedAt: serverTimestamp(),
          });
          editingId = null;
          showToast('Komentar diperbarui.');
          await loadComments();
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `article_comments/${cid}`);
          showToast('Gagal memperbarui komentar.');
          btn.disabled = false;
          btn.textContent = 'Simpan';
        }
      });
    });

    listEl.querySelectorAll('[data-delete-comment]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.deleteComment;
        openDeleteCommentModal(async () => {
          try {
            await deleteDoc(doc(db, 'article_comments', cid));
            showToast('Komentar dihapus.');
            await loadComments();
          } catch (err) {
            handleFirestoreError(err, OperationType.DELETE, `article_comments/${cid}`);
            showToast('Gagal menghapus komentar.');
            throw err;
          }
        });
      });
    });

    // Hydrate commenter profile photos & latest display names from public_authors
    const uniqueUids = [...new Set(comments.map((c) => c.authorUid).filter(Boolean))];
    await Promise.all(
      uniqueUids.map(async (uid) => {
        const prof = await getPublicAuthorProfile(uid);
        if (!prof) return;
        const display = prof.fullName || 'Pembaca';
        listEl.querySelectorAll(`[data-comment-avatar-uid="${CSS.escape(uid)}"]`).forEach((el) => {
          renderAvatarInto(el, prof.photoUrl || '', display);
        });
        if (prof.fullName) {
          listEl.querySelectorAll(`.comment-card`).forEach((card) => {
            const avatarSlot = card.querySelector(`[data-comment-avatar-uid="${CSS.escape(uid)}"]`);
            if (avatarSlot) {
              const nameEl = card.querySelector('.comment-author');
              if (nameEl) nameEl.textContent = prof.fullName;
            }
          });
        }
      })
    );
  }

  async function loadComments() {
    if (!isFirebaseConfigured) {
      comments = [];
      renderComments();
      return;
    }
    try {
      const q = query(
        collection(db, 'article_comments'),
        where('articleId', '==', article.id)
      );
      const snap = await getDocs(q);
      comments = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      renderComments();
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'article_comments');
      listEl.innerHTML = `<div class="comment-empty">Tidak dapat memuat komentar saat ini.</div>`;
    }
  }

  renderComposer();
  loadComments();

  if (isFirebaseConfigured) {
    onAuthStateChanged(auth, async (user) => {
      currentUser = user || null;
      currentProfile = null;
      isAdmin = false;
      if (currentUser) {
        try {
          const [prof, adminFlag] = await Promise.all([
            ensureAuthorProfile(currentUser),
            checkIsAdminUser(currentUser),
          ]);
          currentProfile = prof;
          isAdmin = adminFlag;
        } catch {
          // Gunakan metadata Auth jika profil gagal diambil sementara
        }
      }
      renderComposer();
      renderComments();
    });
  }
}

async function init() {
  initTheme();
  const config = await loadPortalConfig();
  const params = new URLSearchParams(window.location.search);
  const articleId = (params.get('id') || '').trim();

  renderPublicChrome({ activeNav: '', config });

  const container = document.getElementById('article-detail-root');
  if (!container) return;

  const article = await fetchArticleById(articleId);

  if (!article) {
    document.title = `Artikel Tidak Ditemukan — ${config.siteName}`;
    container.innerHTML = `
      <div class="state-box" style="max-width:640px;margin:40px auto;">
        <h3>Artikel tidak ditemukan</h3>
        <p>Naskah mungkin belum diterbitkan, sedang dalam tahap revisi, atau tautannya telah berubah.</p>
        <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">
          <a href="./index.html" class="btn btn-primary">Kembali ke Beranda</a>
          <a href="./status.html" class="btn btn-outline">Cek Status Naskah</a>
        </div>
      </div>
    `;
    return;
  }

  document.title = `${article.title} — ${config.siteName}`;

  const coverUrl = normalizeExternalUrl(article.coverUrl);
  const titleSafe = escapeHtml(article.title);
  const catSafe = escapeHtml(article.category || 'Lainnya');
  const authorSafe = escapeHtml(article.authorName || 'Kontributor');
  const dateSafe = escapeHtml(formatDateID(article.publishedAt || article.createdAt));
  const readTime = escapeHtml(estimateReadingTime(article.content || article.excerpt || ''));
  const shareUrl = window.location.href;
  const waShareHref = `https://wa.me/?text=${encodeURIComponent(`${article.title}\n${shareUrl}`)}`;

  const coverHtml = coverUrl
    ? `<figure class="article-cover">
         <img src="${escapeHtml(coverUrl)}" alt="${titleSafe}" referrerpolicy="no-referrer" onerror="this.parentElement.style.display='none';" />
       </figure>`
    : '';

  const writerUrl = getWriterProfileUrl(article);
  const publicAuthor = article.authorUid ? await getPublicAuthorProfile(article.authorUid) : null;
  const displayName = publicAuthor?.fullName || article.authorName || 'Kontributor';
  const displayNameSafe = escapeHtml(displayName);
  const displayPhoto = publicAuthor?.photoUrl || '';
  const displayAffil = escapeHtml(publicAuthor?.affiliation || article.authorAffiliation || '');
  const displayBio = escapeHtml(
    publicAuthor?.bio || article.authorBio || 'Kontributor di ruang terbit Teras Redaksi.'
  );

  const related = await fetchRelatedArticles(article);

  container.innerHTML = `
    <article class="article-container">
      <nav class="breadcrumb" aria-label="Breadcrumb">
        <a href="./index.html">Beranda</a>
        <span aria-hidden="true">/</span>
        <a href="./category.html?cat=${encodeURIComponent(article.category || 'Lainnya')}">${catSafe}</a>
      </nav>
      <header class="article-header">
        <a class="article-category-link" href="./category.html?cat=${encodeURIComponent(article.category || 'Lainnya')}">${catSafe}</a>
        <h1 class="article-title">${titleSafe}</h1>
        <div class="article-meta-bar">
          <div>
            <strong><a class="card-author-link" href="${writerUrl}">${displayNameSafe}</a></strong>
            ${displayAffil ? `<span class="meta-sep" aria-hidden="true">·</span><span>${displayAffil}</span>` : ''}
            <span class="meta-sep" aria-hidden="true">·</span>
            <span>${dateSafe}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span>${readTime}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span class="article-views-meta tabular-nums" title="Jumlah pengunjung artikel">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" style="vertical-align:-2px;margin-right:3px;"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
              <span id="article-view-count">${escapeHtml(formatViewCount(article.views))}</span> pengunjung
            </span>
          </div>
          <div class="share-actions">
            <a class="btn btn-outline btn-sm" href="${waShareHref}" target="_blank" rel="noopener noreferrer">
              Bagikan WhatsApp
            </a>
            <button type="button" class="btn btn-outline btn-sm" id="copy-article-link">
              Salin Tautan
            </button>
          </div>
        </div>
      </header>
      ${coverHtml}
      <div class="prose" id="article-prose-content"></div>
      ${buildAttachmentCardHtml(article)}
      <section class="author-bio-box" aria-label="Profil Penulis">
        <a class="author-bio-avatar-link" href="${writerUrl}" aria-label="Lihat profil ${displayNameSafe}">
          <div class="author-avatar" id="article-author-bio-avatar" aria-hidden="true">${escapeHtml(getInitials(displayName))}</div>
        </a>
        <div>
          <div class="author-bio-label">Tentang Penulis</div>
          <h2 class="author-bio-name"><a class="card-author-link" href="${writerUrl}">${displayNameSafe}</a></h2>
          ${displayAffil ? `<p class="author-bio-affil">${displayAffil}</p>` : ''}
          <p class="author-bio-text">${displayBio}</p>
          <a class="author-bio-more" href="${writerUrl}">Lihat semua tulisan ${displayNameSafe} →</a>
        </div>
      </section>
      <section class="comments-section" id="article-comments-section" aria-label="Komentar Pembaca">
        <div class="comments-head">
          <h2 class="comments-title">Komentar Pembaca</h2>
          <span class="comments-count" id="comments-count">Memuat…</span>
        </div>
        <div class="comment-composer" id="comment-composer"></div>
        <div class="comment-list" id="comment-list">
          <div class="comment-empty">Memuat komentar…</div>
        </div>
      </section>
    </article>
    <section class="related-section" aria-label="Artikel Terkait">
      <div class="feed-meta-row">
        <h2 class="feed-title">Artikel Terkait</h2>
        <a href="./index.html" style="font-size:13px;font-weight:600;color:var(--gold-deep);">Lihat semua →</a>
      </div>
      <div class="related-grid">
        ${related.map((item) => buildArticleCardHtml(item, 'mid')).join('')}
      </div>
    </section>
  `;

  // Render foto profil penulis dengan fallback inisial aman
  renderAvatarInto(document.getElementById('article-author-bio-avatar'), displayPhoto, displayName);

  // Hidrasi foto profil mini pada kartu artikel terkait
  hydrateCardAuthorAvatars(container);

  const proseEl = document.getElementById('article-prose-content');
  if (proseEl) {
    if (article.content && String(article.content).trim()) {
      proseEl.innerHTML = renderSafeMarkdown(article.content);
    } else if (article.hasAttachment || article.attachmentUrl) {
      proseEl.innerHTML = '';
      proseEl.classList.add('hidden');
    } else {
      proseEl.innerHTML = '<p style="color:var(--text-muted);">Isi naskah belum tersedia.</p>';
    }
  }

  const copyBtn = document.getElementById('copy-article-link');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Tautan artikel berhasil disalin.');
      } catch {
        showToast('Gagal menyalin tautan.');
      }
    });
  }

  // Lampiran PDF / Word handler: otomatis tampilkan isi dokumen di halaman baca!
  if (article.hasAttachment) {
    let cachedAtt = null;
    let cachedBlobUrl = null;
    let cachedFileName = article.attachmentName || 'naskah';

    async function loadAttachmentData() {
      if (cachedAtt) return cachedAtt;
      const att = await fetchAttachment(article.id);
      if (!att || !att.dataUrl) return null;
      cachedAtt = att;
      cachedFileName = att.fileName || cachedFileName;
      cachedBlobUrl = dataUrlToBlobUrl(att.dataUrl, att.mimeType);
      return att;
    }

    const dlBtn = document.getElementById('download-attachment-btn');
    if (dlBtn) {
      dlBtn.addEventListener('click', async () => {
        dlBtn.disabled = true;
        await loadAttachmentData();
        dlBtn.disabled = false;
        if (!cachedBlobUrl) {
          showToast('Lampiran dokumen tidak ditemukan.');
          return;
        }
        const a = document.createElement('a');
        a.href = cachedBlobUrl;
        a.download = cachedFileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
      });
    }

    const prevBtn = document.getElementById('toggle-pdf-preview-btn');
    const prevSlot = document.getElementById('pdf-preview-slot');
    const docType = getShortDocType(article.attachmentType, article.attachmentName);

    async function renderInlineDocument() {
      if (!prevSlot) return;
      prevSlot.classList.remove('hidden');
      prevSlot.innerHTML = `<p style="margin-top:16px;font-size:13.5px;color:var(--text-muted);">Memuat isi dokumen ${escapeHtml(docType)}…</p>`;

      const att = await loadAttachmentData();
      if (!att || !cachedBlobUrl) {
        prevSlot.innerHTML = `<p style="margin-top:16px;font-size:13.5px;color:var(--status-rejected-text);">Isi dokumen tidak dapat dimuat saat ini.</p>`;
        return;
      }

      if (docType === 'PDF') {
        prevSlot.innerHTML = `
          <iframe class="pdf-preview-frame" style="height:680px;" title="Isi dokumen PDF" src="${cachedBlobUrl}"></iframe>
          <div style="margin-top:10px;text-align:right;">
            <a class="btn btn-outline btn-sm" href="${cachedBlobUrl}" target="_blank" rel="noopener noreferrer">Buka PDF di Tab Baru</a>
          </div>
        `;
        if (prevBtn) prevBtn.textContent = 'Sembunyikan PDF';
        return;
      }

      if (docType === 'DOCX' && window.mammoth && typeof window.mammoth.convertToHtml === 'function') {
        try {
          const b64 = String(att.dataUrl).split(',')[1] || '';
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const opts = { arrayBuffer: bytes.buffer };
          if (window.mammoth.images && typeof window.mammoth.images.imgElement === 'function') {
            opts.convertImage = window.mammoth.images.imgElement(async (image) => {
              try {
                const imgB64 = await image.read('base64');
                const mime = image.contentType || 'image/png';
                if (!/^image\/(jpeg|jpg|png|webp|gif)$/i.test(mime)) return { src: '' };
                return { src: `data:${mime};base64,${imgB64}`, alt: image.altText || 'Gambar dokumen' };
              } catch {
                return { src: '' };
              }
            });
          }
          const result = await window.mammoth.convertToHtml(opts);
          const cleanHtml = sanitizeRichDocumentHtml(result.value || '');
          if (cleanHtml.trim()) {
            prevSlot.innerHTML = `<div class="prose" style="margin-top:20px;padding:24px;background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-sm);max-width:none;">${cleanHtml}</div>`;
            return;
          }
        } catch (err) {
          console.error('DOCX render error:', err);
        }
      }

      prevSlot.innerHTML = `<p style="margin-top:16px;font-size:13.5px;color:var(--text-muted);">Pratinjau otomatis tidak tersedia untuk format ${escapeHtml(docType)}. Silakan klik tombol <strong>Unduh ${escapeHtml(docType)}</strong> untuk membaca naskah lengkap.</p>`;
    }

    // Tampilkan otomatis langsung saat membuka halaman artikel!
    renderInlineDocument();

    if (prevBtn && prevSlot) {
      prevBtn.addEventListener('click', () => {
        const isHidden = prevSlot.classList.contains('hidden');
        prevSlot.classList.toggle('hidden', !isHidden);
        prevBtn.textContent = isHidden ? 'Sembunyikan PDF' : 'Pratinjau PDF';
      });
    }
  }

  // Inisialisasi kolom komentar pembaca (menggunakan login yang sama)
  initCommentsSection(article);

  // Catat kunjungan artikel (1x per sesi browser agar akurat)
  recordArticleView(article);
}

async function recordArticleView(article) {
  if (!article?.id || !isFirebaseConfigured || String(article.id).startsWith('mock-')) return;
  if (article.status && article.status !== 'published') return;

  const storageKey = 'tr_viewed_articles';
  let viewed = [];
  try {
    const raw = sessionStorage.getItem(storageKey);
    viewed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(viewed)) viewed = [];
  } catch {
    viewed = [];
  }

  if (viewed.includes(article.id)) return;

  try {
    await updateDoc(doc(db, 'articles', article.id), {
      views: increment(1),
    });
    viewed.push(article.id);
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(viewed.slice(-200)));
    } catch {
      // Abaikan jika penyimpanan sesi penuh
    }
    const countEl = document.getElementById('article-view-count');
    if (countEl) {
      const nextViews = Math.max(0, Math.floor(Number(article.views) || 0)) + 1;
      countEl.textContent = formatViewCount(nextViews);
    }
  } catch {
    // Jangan ganggu pengalaman membaca jika pencatatan kunjungan gagal sementara
  }
}

init();
