// ============================================================================
// Teras Redaksi — Ruang & Dasbor Penulis (author.html)
// Login / Daftar Akun, Manajemen Profil, Kelola "Tulisan Saya", Keamanan Akun
// ============================================================================
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  updateProfile,
  sendPasswordResetEmail,
  sendEmailVerification,
  signOut,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  collection,
  query,
  where,
  getDocs,
  doc,
  updateDoc,
  writeBatch,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { auth, db, isFirebaseConfigured, handleFirestoreError, OperationType } from './firebase-config.js';
import {
  initTheme,
  loadPortalConfig,
  renderPublicChrome,
  ensureAuthorProfile,
  syncPublicAuthorProfile,
  escapeHtml,
  formatDateID,
  getStatusLabel,
  getInitials,
  isSafeUrl,
  showToast,
  compressCoverImageToDataUrl,
  MAX_COVER_DATAURL_LEN,
  getShortDocType,
} from './ui.js';

const googleProvider = new GoogleAuthProvider();
const state = {
  user: null,
  profile: null,
  articles: [],
  filterStatus: 'ALL',
  search: '',
  pendingPhotoUrl: '',
};

function mapAuthError(err) {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email atau kata sandi tidak sesuai.';
    case 'auth/email-already-in-use':
      return 'Email tersebut sudah terdaftar. Silakan masuk menggunakan tab Masuk.';
    case 'auth/weak-password':
      return 'Kata sandi minimal 6 karakter.';
    case 'auth/invalid-email':
      return 'Format email tidak valid.';
    case 'auth/operation-not-allowed':
      return 'Metode Email/Password belum diaktifkan di Firebase Console. Anda dapat masuk dengan Google atau mengaktifkan Email/Password di panel Autentikasi Firebase.';
    case 'auth/popup-closed-by-user':
      return 'Login Google dibatalkan.';
    default:
      return 'Terjadi kendala saat autentikasi. Silakan coba kembali.';
  }
}

function setAuthAlert(errMsg = '', okMsg = '') {
  const errEl = document.getElementById('author-auth-error');
  const okEl = document.getElementById('author-auth-success');
  if (errEl) {
    errEl.textContent = errMsg;
    errEl.classList.toggle('hidden', !errMsg);
  }
  if (okEl) {
    okEl.textContent = okMsg;
    okEl.classList.toggle('hidden', !okMsg);
  }
}

function renderAvatarEl(el, photoUrl, name) {
  if (!el) return;
  if (photoUrl && isSafeUrl(photoUrl)) {
    const img = document.createElement('img');
    img.src = photoUrl;
    img.alt = name || 'Foto Profil';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => {
      el.textContent = getInitials(name);
    };
    el.innerHTML = '';
    el.appendChild(img);
  } else {
    el.textContent = getInitials(name);
  }
}

async function loadAuthorArticles() {
  if (!isFirebaseConfigured || !state.user?.uid) return;
  const tbody = document.getElementById('author-articles-tbody');
  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:28px;color:var(--text-muted);">Memuat daftar tulisan Anda…</td></tr>`;
  }
  try {
    const q = query(collection(db, 'articles'), where('authorUid', '==', state.user.uid));
    const snap = await getDocs(q);
    state.articles = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    state.articles.sort((a, b) => {
      const ta = a.updatedAt?.toMillis?.() || a.createdAt?.toMillis?.() || 0;
      const tb = b.updatedAt?.toMillis?.() || b.createdAt?.toMillis?.() || 0;
      return tb - ta;
    });
    renderArticlesTab();
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'articles (author)');
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:28px;color:var(--status-rejected-text);">Gagal memuat tulisan Anda. Pastikan aturan keamanan Firestore sudah diperbarui.</td></tr>`;
    }
  }
}

function renderArticlesTab() {
  const counts = { total: state.articles.length, pending: 0, revision: 0, published: 0, rejected: 0 };
  state.articles.forEach((a) => {
    const s = a.status || 'pending';
    if (counts[s] !== undefined) counts[s]++;
  });

  document.getElementById('akpi-total').textContent = String(counts.total);
  document.getElementById('akpi-pending').textContent = String(counts.pending);
  document.getElementById('akpi-revision').textContent = String(counts.revision);
  document.getElementById('akpi-published').textContent = String(counts.published);
  document.getElementById('akpi-rejected').textContent = String(counts.rejected);

  const q = state.search.toLowerCase();
  const filtered = state.articles.filter((a) => {
    if (state.filterStatus !== 'ALL' && (a.status || 'pending') !== state.filterStatus) return false;
    if (!q) return true;
    return (
      String(a.title || '').toLowerCase().includes(q) ||
      String(a.trackingCode || '').toLowerCase().includes(q) ||
      String(a.category || '').toLowerCase().includes(q)
    );
  });

  const tbody = document.getElementById('author-articles-tbody');
  if (!tbody) return;

  if (state.articles.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align:center;padding:38px 20px;">
          <p style="margin:0 0 12px;color:var(--text-muted);">Anda belum memiliki naskah. Mulai tulis artikel pertama Anda atau impor langsung dari PDF / Word.</p>
          <a href="./submit.html" class="btn btn-primary btn-sm">+ Tulis Naskah Pertama</a>
        </td>
      </tr>
    `;
    return;
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:28px;color:var(--text-muted);">Tidak ada tulisan yang cocok dengan filter ini.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((a) => {
      const s = a.status || 'pending';
      const docTag = a.hasAttachment
        ? `<span class="card-doc-badge" style="margin-left:6px;vertical-align:middle;">${escapeHtml(getShortDocType(a.attachmentType, a.attachmentName))}</span>`
        : '';
      const noteHtml =
        a.editorNote && (s === 'revision' || s === 'rejected')
          ? `<div class="author-art-note"><strong>Catatan Redaksi:</strong> ${escapeHtml(a.editorNote)}</div>`
          : '';
      const canEdit = s === 'pending' || s === 'revision';
      const canDelete = s !== 'published';
      const viewsCount = Math.max(0, Math.floor(Number(a.views) || 0));

      return `
        <tr>
          <td>
            <div class="author-art-title">${escapeHtml(a.title || 'Tanpa Judul')}${docTag}</div>
            <div class="author-art-sub">${escapeHtml(a.trackingCode || a.id)}</div>
            ${noteHtml}
          </td>
          <td>${escapeHtml(a.category || 'Lainnya')}</td>
          <td><span class="status-badge status-${escapeHtml(s)}">${escapeHtml(getStatusLabel(s))}</span></td>
          <td class="tabular-nums">${escapeHtml(new Intl.NumberFormat('id-ID').format(viewsCount))}</td>
          <td class="tabular-nums">${escapeHtml(formatDateID(a.updatedAt || a.createdAt))}</td>
          <td>
            <div class="author-row-actions">
              ${s === 'published' ? `<a class="btn btn-primary btn-sm" href="./article.html?id=${encodeURIComponent(a.id)}">Baca</a>` : ''}
              ${canEdit ? `<a class="btn btn-outline btn-sm" href="./submit.html?edit=${encodeURIComponent(a.id)}">${s === 'revision' ? 'Perbaiki' : 'Edit'}</a>` : ''}
              ${a.trackingCode ? `<a class="btn btn-outline btn-sm" href="./status.html?code=${encodeURIComponent(a.trackingCode)}">Status</a>` : ''}
              ${canDelete ? `<button type="button" class="btn btn-danger btn-sm" data-del-article="${escapeHtml(a.id)}">Hapus</button>` : ''}
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('[data-del-article]').forEach((btn) => {
    btn.addEventListener('click', () => confirmDeleteAuthorArticle(btn.dataset.delArticle));
  });
}

function confirmDeleteAuthorArticle(articleId) {
  const article = state.articles.find((a) => a.id === articleId);
  if (!article) return;

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-panel" style="max-width:440px;">
      <div class="modal-header"><h2 class="modal-title">Hapus Tulisan?</h2></div>
      <p style="font-size:14px;color:var(--text-body);margin:0 0 20px;">
        Tulisan <strong>${escapeHtml(article.title)}</strong> akan dihapus permanen dari akun Anda beserta lampiran terkait.
      </p>
      <div style="display:flex;justify-content:flex-end;gap:10px;">
        <button type="button" class="btn btn-outline" id="cancel-author-del">Batal</button>
        <button type="button" class="btn btn-danger" id="ok-author-del">Hapus Permanen</button>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

  backdrop.querySelector('#cancel-author-del').addEventListener('click', () => backdrop.remove());
  backdrop.querySelector('#ok-author-del').addEventListener('click', async () => {
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'articles', articleId));
      batch.delete(doc(db, 'article_contacts', articleId));
      if (article.hasAttachment) batch.delete(doc(db, 'article_attachments', articleId));
      if (article.trackingCode) batch.delete(doc(db, 'submission_status', article.trackingCode));
      await batch.commit();
      backdrop.remove();
      showToast('Tulisan berhasil dihapus.');
      await loadAuthorArticles();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `articles/${articleId}`);
      showToast('Gagal menghapus tulisan.');
    }
  });
}

function renderProfileAndHeader() {
  const name = state.profile?.fullName || state.user?.displayName || state.user?.email || 'Penulis';
  const affil = state.profile?.affiliation || 'Kontributor Teras Redaksi';
  const photo = state.profile?.photoUrl || '';

  document.getElementById('dash-greeting').textContent = name;
  document.getElementById('dash-subtitle').textContent = `${affil} · ${state.user?.email || ''}`;
  const pubLink = document.getElementById('dash-public-profile-link');
  if (pubLink && state.user?.uid) {
    pubLink.href = `./writer.html?uid=${encodeURIComponent(state.user.uid)}`;
  }
  renderAvatarEl(document.getElementById('dash-avatar'), photo, name);

  document.getElementById('prof-fullname').value = state.profile?.fullName || '';
  document.getElementById('prof-affiliation').value = state.profile?.affiliation || '';
  document.getElementById('prof-bio').value = state.profile?.bio || '';
  document.getElementById('prof-phone').value = state.profile?.phone || '';
  state.pendingPhotoUrl = photo;
  renderAvatarEl(document.getElementById('profile-avatar-preview'), photo, name);

  // Account & Security info
  document.getElementById('acct-email').textContent = state.user?.email || '-';
  document.getElementById('acct-verified').textContent = state.user?.emailVerified ? 'Terverifikasi' : 'Belum diverifikasi';
  const providers = (state.user?.providerData || []).map((p) =>
    p.providerId === 'google.com' ? 'Google' : p.providerId === 'password' ? 'Email & Kata Sandi' : p.providerId
  );
  document.getElementById('acct-provider').textContent = providers.join(', ') || '-';
  document.getElementById('acct-uid').textContent = state.user?.uid || '-';

  const verifyBtn = document.getElementById('acct-verify-btn');
  if (verifyBtn) {
    verifyBtn.classList.toggle('hidden', Boolean(state.user?.emailVerified));
  }
}

function switchAuthTab(mode) {
  setAuthAlert('', '');
  const isReg = mode === 'register';
  document.getElementById('auth-tab-login').classList.toggle('active', !isReg);
  document.getElementById('auth-tab-login').setAttribute('aria-selected', String(!isReg));
  document.getElementById('auth-tab-register').classList.toggle('active', isReg);
  document.getElementById('auth-tab-register').setAttribute('aria-selected', String(isReg));
  document.getElementById('author-login-form').classList.toggle('hidden', isReg);
  document.getElementById('author-register-form').classList.toggle('hidden', !isReg);
}

async function init() {
  initTheme();
  const config = await loadPortalConfig();
  document.title = `Akun Penulis — ${config.siteName}`;
  renderPublicChrome({ activeNav: 'author', config });

  const params = new URLSearchParams(window.location.search);
  if (params.get('tab') === 'register') switchAuthTab('register');

  // Switch Login / Register
  document.getElementById('auth-tab-login').addEventListener('click', () => switchAuthTab('login'));
  document.getElementById('auth-tab-register').addEventListener('click', () => switchAuthTab('register'));

  // Login Form
  document.getElementById('author-login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    setAuthAlert('', '');
    const email = document.getElementById('author-login-email').value.trim();
    const password = document.getElementById('author-login-password').value;
    const btn = document.getElementById('author-login-btn');
    btn.disabled = true;
    btn.textContent = 'Memeriksa…';
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      setAuthAlert(mapAuthError(err));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Masuk ke Dasbor Penulis';
    }
  });

  // Register Form
  document.getElementById('author-register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    setAuthAlert('', '');
    const fullName = document.getElementById('reg-fullname').value.trim();
    const affiliation = document.getElementById('reg-affiliation').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const password = document.getElementById('reg-password').value;
    const confirm = document.getElementById('reg-password-confirm').value;

    if (fullName.length < 2) return setAuthAlert('Nama lengkap / nama pena minimal 2 karakter.');
    if (password.length < 6) return setAuthAlert('Kata sandi minimal 6 karakter.');
    if (password !== confirm) return setAuthAlert('Konfirmasi kata sandi tidak cocok.');

    const btn = document.getElementById('author-register-btn');
    btn.disabled = true;
    btn.textContent = 'Membuat akun…';
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName: fullName });
      await ensureAuthorProfile(cred.user, { fullName, affiliation });
      showToast('Akun penulis berhasil dibuat!');
    } catch (err) {
      setAuthAlert(mapAuthError(err));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Daftar Akun Penulis';
    }
  });

  // Google Sign-In
  document.getElementById('author-google-btn').addEventListener('click', async () => {
    setAuthAlert('', '');
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureAuthorProfile(cred.user);
    } catch (err) {
      setAuthAlert(mapAuthError(err));
    }
  });

  // Forgot Password
  document.getElementById('author-forgot-btn').addEventListener('click', async () => {
    const email = document.getElementById('author-login-email').value.trim();
    if (!email) {
      return setAuthAlert('Masukkan alamat email Anda terlebih dahulu pada kolom Email.');
    }
    try {
      await sendPasswordResetEmail(auth, email);
      setAuthAlert('', `Tautan atur ulang kata sandi telah dikirim ke ${email}.`);
    } catch (err) {
      setAuthAlert(mapAuthError(err));
    }
  });

  // Logout Buttons
  const doLogout = async () => {
    await signOut(auth);
    showToast('Anda telah keluar dari akun penulis.');
  };
  document.getElementById('author-logout-btn').addEventListener('click', doLogout);
  document.getElementById('acct-logout-btn').addEventListener('click', doLogout);

  // Dashboard Tabs
  document.querySelectorAll('[data-author-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.authorTab;
      document.querySelectorAll('[data-author-tab]').forEach((t) => t.classList.toggle('active', t === tab));
      document.querySelectorAll('[data-author-panel]').forEach((p) => {
        p.classList.toggle('hidden', p.dataset.authorPanel !== target);
      });
    });
  });

  // Article Search & Status Filter
  document.getElementById('author-search-input').addEventListener('input', (e) => {
    state.search = e.target.value.trim();
    renderArticlesTab();
  });
  document.getElementById('author-status-filter').addEventListener('change', (e) => {
    state.filterStatus = e.target.value;
    renderArticlesTab();
  });

  // Profile Avatar Upload
  document.getElementById('profile-photo-file').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const res = await compressCoverImageToDataUrl(f);
      state.pendingPhotoUrl = res.dataUrl;
      renderAvatarEl(
        document.getElementById('profile-avatar-preview'),
        state.pendingPhotoUrl,
        document.getElementById('prof-fullname').value.trim() || 'Penulis'
      );
      showToast('Foto profil siap disimpan.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memproses foto profil.');
    }
  });
  document.getElementById('profile-photo-clear').addEventListener('click', () => {
    state.pendingPhotoUrl = '';
    document.getElementById('profile-photo-file').value = '';
    renderAvatarEl(
      document.getElementById('profile-avatar-preview'),
      '',
      document.getElementById('prof-fullname').value.trim() || 'Penulis'
    );
  });

  // Save Profile Form
  document.getElementById('author-profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.user) return;
    const msgEl = document.getElementById('profile-save-msg');
    const errEl = document.getElementById('profile-error-msg');
    msgEl.classList.add('hidden');
    errEl.classList.add('hidden');

    const fullName = document.getElementById('prof-fullname').value.trim();
    const affiliation = document.getElementById('prof-affiliation').value.trim();
    const bio = document.getElementById('prof-bio').value.trim();
    const phone = document.getElementById('prof-phone').value.trim();
    const photoUrl = state.pendingPhotoUrl || '';

    if (fullName.length < 2) {
      errEl.textContent = 'Nama lengkap / pena minimal 2 karakter.';
      errEl.classList.remove('hidden');
      return;
    }
    if (photoUrl && photoUrl.length > MAX_COVER_DATAURL_LEN) {
      errEl.textContent = 'Ukuran foto profil terlalu besar.';
      errEl.classList.remove('hidden');
      return;
    }

    const btn = document.getElementById('save-profile-btn');
    btn.disabled = true;
    btn.textContent = 'Menyimpan…';
    try {
      await updateDoc(doc(db, 'users', state.user.uid), {
        fullName: fullName.slice(0, 120),
        affiliation: affiliation.slice(0, 150),
        bio: bio.slice(0, 500),
        phone: phone.slice(0, 120),
        photoUrl: photoUrl.slice(0, MAX_COVER_DATAURL_LEN),
        email: String(state.user.email || '').slice(0, 160),
        updatedAt: serverTimestamp(),
      });
      await syncPublicAuthorProfile(state.user.uid, {
        fullName,
        affiliation,
        bio,
        photoUrl,
      });
      await updateProfile(state.user, { displayName: fullName.slice(0, 120) });
      state.profile = { ...state.profile, fullName, affiliation, bio, phone, photoUrl };
      renderProfileAndHeader();
      msgEl.textContent = 'Profil penulis berhasil disimpan.';
      msgEl.classList.remove('hidden');
      showToast('Profil penulis diperbarui.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${state.user.uid}`);
      errEl.textContent = 'Gagal menyimpan profil. Coba beberapa saat lagi.';
      errEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Simpan Profil';
    }
  });

  // Account Actions
  document.getElementById('acct-verify-btn').addEventListener('click', async () => {
    const okEl = document.getElementById('account-msg');
    const errEl = document.getElementById('account-err');
    okEl.classList.add('hidden');
    errEl.classList.add('hidden');
    try {
      await sendEmailVerification(state.user);
      okEl.textContent = 'Email verifikasi telah dikirim. Periksa kotak masuk atau folder spam Anda.';
      okEl.classList.remove('hidden');
    } catch (err) {
      errEl.textContent = mapAuthError(err);
      errEl.classList.remove('hidden');
    }
  });

  document.getElementById('acct-reset-btn').addEventListener('click', async () => {
    const okEl = document.getElementById('account-msg');
    const errEl = document.getElementById('account-err');
    okEl.classList.add('hidden');
    errEl.classList.add('hidden');
    if (!state.user?.email) return;
    try {
      await sendPasswordResetEmail(auth, state.user.email);
      okEl.textContent = `Tautan ganti kata sandi telah dikirim ke ${state.user.email}.`;
      okEl.classList.remove('hidden');
    } catch (err) {
      errEl.textContent = mapAuthError(err);
      errEl.classList.remove('hidden');
    }
  });

  // Observe Auth State
  onAuthStateChanged(auth, async (user) => {
    state.user = user;
    const authView = document.getElementById('author-auth-view');
    const dashView = document.getElementById('author-dashboard-view');

    if (!user) {
      dashView.classList.add('hidden');
      authView.classList.remove('hidden');
      state.profile = null;
      state.articles = [];
      return;
    }

    authView.classList.add('hidden');
    dashView.classList.remove('hidden');

    try {
      state.profile = await ensureAuthorProfile(user);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      state.profile = { fullName: user.displayName || user.email || 'Penulis' };
    }

    renderProfileAndHeader();
    if (params.get('tab') === 'profile') {
      document.querySelector('[data-author-tab="profile"]')?.click();
    } else if (params.get('tab') === 'account') {
      document.querySelector('[data-author-tab="account"]')?.click();
    }
    await loadAuthorArticles();
  });
}

init();
