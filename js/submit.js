// ============================================================================
// Teras Redaksi — Halaman Tulis & Kirim Naskah (submit.html)
// 1) Wajib login akun penulis (terhubung ke users/{uid})
// 2) Upload PDF / Word (.pdf, .docx) OTOMATIS mengisi tab "Tulis" Markdown
// 3) Mendukung mode edit / revisi (?edit=<articleId>) milik penulis sendiri
// 4) Upload foto sampul terkompresi (JPG / PNG / WebP) atau URL
// ============================================================================
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  updateProfile,
  signOut,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  doc,
  getDoc,
  collection,
  writeBatch,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { auth, db, isFirebaseConfigured, handleFirestoreError, OperationType } from './firebase-config.js';
import {
  initTheme,
  loadPortalConfig,
  renderPublicChrome,
  ensureAuthorProfile,
  renderSafeMarkdown,
  buildExcerpt,
  isSafeUrl,
  formatWhatsAppNumber,
  getInitials,
  showToast,
  MAX_DOC_BYTES,
  resolveAllowedDocMime,
  getShortDocType,
  formatFileSize,
  readFileAsDataUrl,
  extractDocumentRich,
  prepareRichHtmlForFirestore,
  sanitizeRichDocumentHtml,
  isRichHtmlContent,
  stripHtmlToPlainText,
  htmlToMarkdown,
  suggestTitleFromDocument,
  compressCoverImageToDataUrl,
  MAX_COVER_DATAURL_LEN,
  escapeHtml,
} from './ui.js';

const googleProvider = new GoogleAuthProvider();

let currentUser = null;
let currentProfile = null;
let editingArticle = null; // existing article data when ?edit=<id>
let editingAttCreatedAt = null;
let editingContactCreatedAt = null;

let coverMode = 'upload'; // 'upload' | 'url'
let editorMode = 'write'; // 'write' | 'visual'
let hasRichDocument = false;
let selectedCoverDataUrl = '';
let selectedAttachment = null; // { fileName, mimeType, sizeBytes, dataUrl }

function mapAuthError(err) {
  const code = err?.code || '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Email atau kata sandi tidak sesuai.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'Email sudah terdaftar. Silakan gunakan tab Masuk.';
  }
  if (code === 'auth/weak-password') return 'Kata sandi minimal 6 karakter.';
  if (code === 'auth/operation-not-allowed') {
    return 'Metode Email/Password belum diaktifkan di Firebase Console. Silakan masuk dengan Akun Google atau aktifkan Email/Password di panel Autentikasi Firebase.';
  }
  if (code === 'auth/popup-closed-by-user') return 'Login Google dibatalkan.';
  return 'Gagal masuk. Silakan coba kembali.';
}

function generateTrackingCode() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randBytes = new Uint8Array(4);
  if (window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(randBytes);
  } else {
    for (let i = 0; i < 4; i++) randBytes[i] = Math.floor(Math.random() * 256);
  }
  let suffix = '';
  for (let i = 0; i < 4; i++) suffix += chars[randBytes[i] % chars.length];
  return `TR-${yyyy}${mm}${dd}-${suffix}`;
}

function showError(msg) {
  const box = document.getElementById('submit-error-box');
  if (!box) return;
  box.textContent = msg;
  box.classList.remove('hidden');
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function clearError() {
  const box = document.getElementById('submit-error-box');
  if (!box) return;
  box.textContent = '';
  box.classList.add('hidden');
}

function showImportStatus(text, isError = false, actionsHtml = '', stats = null) {
  const bar = document.getElementById('import-status-bar');
  const txt = document.getElementById('import-status-text');
  const statsRow = document.getElementById('import-stats-row');
  const acts = document.getElementById('import-status-actions');
  if (!bar || !txt || !acts) return;
  bar.classList.remove('hidden');
  bar.classList.toggle('is-error', isError);
  txt.textContent = text;
  if (statsRow) {
    const items = [];
    if (stats?.words) items.push(`${stats.words.toLocaleString('id-ID')} kata`);
    if (stats?.images) items.push(`${stats.images} gambar/visual`);
    if (stats?.tables) items.push(`${stats.tables} tabel`);
    if (stats?.columns) items.push(`${stats.columns} hal. berkolom`);
    if (stats?.pages) items.push(`${stats.pages} halaman`);
    if (items.length > 0) {
      statsRow.innerHTML = items.map((s) => `<span class="import-stat-item">${escapeHtml(s)}</span>`).join('<span aria-hidden="true">·</span>');
      statsRow.classList.remove('hidden');
    } else {
      statsRow.innerHTML = '';
      statsRow.classList.add('hidden');
    }
  }
  acts.innerHTML = actionsHtml;
}

function hideImportStatus() {
  const bar = document.getElementById('import-status-bar');
  if (bar) bar.classList.add('hidden');
}

function renderSelectedFileChip() {
  const chip = document.getElementById('selected-file-chip');
  const nameEl = document.getElementById('selected-file-name');
  const infoEl = document.getElementById('selected-file-info');
  if (!chip) return;
  if (!selectedAttachment) {
    chip.classList.add('hidden');
    return;
  }
  nameEl.textContent = selectedAttachment.fileName;
  infoEl.textContent = `${getShortDocType(selectedAttachment.mimeType, selectedAttachment.fileName)} · ${formatFileSize(selectedAttachment.sizeBytes)}`;
  chip.classList.remove('hidden');
}

function renderSessionBar(user, profile) {
  const name = profile?.fullName || user.displayName || user.email || 'Penulis';
  const email = user.email || '';
  const photo = profile?.photoUrl || '';

  const nameEl = document.getElementById('session-name');
  const emailEl = document.getElementById('session-email');
  const avatarEl = document.getElementById('session-avatar');

  if (nameEl) nameEl.textContent = name;
  if (emailEl) emailEl.textContent = email;
  if (avatarEl) {
    if (photo && isSafeUrl(photo)) {
      const img = document.createElement('img');
      img.src = photo;
      img.alt = name;
      img.referrerPolicy = 'no-referrer';
      img.onerror = () => {
        avatarEl.textContent = getInitials(name);
      };
      avatarEl.innerHTML = '';
      avatarEl.appendChild(img);
    } else {
      avatarEl.textContent = getInitials(name);
    }
  }
}

async function init() {
  initTheme();
  const config = await loadPortalConfig();
  const params = new URLSearchParams(window.location.search);
  const editId = (params.get('edit') || '').trim();

  document.title = `${editId ? 'Edit Naskah' : 'Kirim Naskah'} — ${config.siteName}`;
  renderPublicChrome({ activeNav: 'submit', config });

  const authGate = document.getElementById('submit-auth-gate');
  const formCard = document.getElementById('submit-form-card');
  const confirmScreen = document.getElementById('submit-confirmation');
  const form = document.getElementById('submit-form');

  const titleInput = document.getElementById('field-title');
  const catSelect = document.getElementById('field-category');
  const customCatWrap = document.getElementById('custom-category-wrap');
  const customCatInput = document.getElementById('field-custom-category');
  const mdTextarea = document.getElementById('field-content');
  const richWrap = document.getElementById('rich-editor-wrap');
  const richSurface = document.getElementById('rich-editor-surface');
  const mdPreview = document.getElementById('md-preview-box');
  const tabWrite = document.getElementById('md-tab-write');
  const tabVisual = document.getElementById('md-tab-visual');
  const tabPreview = document.getElementById('md-tab-preview');
  const coverInput = document.getElementById('field-cover');
  const coverPreview = document.getElementById('cover-preview-box');
  const submitBtn = document.getElementById('submit-btn');

  const fileInput = document.getElementById('field-doc-file');
  const dropzone = document.getElementById('doc-dropzone');
  const removeFileBtn = document.getElementById('remove-file-btn');
  const keepAttCheck = document.getElementById('keep-attachment-check');

  // --- Auth Gate Logic ---
  const gateErr = document.getElementById('gate-error-box');
  const setGateErr = (msg) => {
    gateErr.textContent = msg;
    gateErr.classList.toggle('hidden', !msg);
  };
  const switchGateTab = (mode) => {
    setGateErr('');
    const isReg = mode === 'register';
    document.getElementById('gate-tab-login').classList.toggle('active', !isReg);
    document.getElementById('gate-tab-register').classList.toggle('active', isReg);
    document.getElementById('gate-login-form').classList.toggle('hidden', isReg);
    document.getElementById('gate-register-form').classList.toggle('hidden', !isReg);
  };

  document.getElementById('gate-tab-login').addEventListener('click', () => switchGateTab('login'));
  document.getElementById('gate-tab-register').addEventListener('click', () => switchGateTab('register'));

  document.getElementById('gate-login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    setGateErr('');
    const email = document.getElementById('gate-login-email').value.trim();
    const pass = document.getElementById('gate-login-password').value;
    const btn = document.getElementById('gate-login-btn');
    btn.disabled = true;
    try {
      await signInWithEmailAndPassword(auth, email, pass);
    } catch (err) {
      setGateErr(mapAuthError(err));
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('gate-register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    setGateErr('');
    const name = document.getElementById('gate-reg-name').value.trim();
    const email = document.getElementById('gate-reg-email').value.trim();
    const pass = document.getElementById('gate-reg-password').value;
    if (name.length < 2) return setGateErr('Nama lengkap / pena minimal 2 karakter.');
    if (pass.length < 6) return setGateErr('Kata sandi minimal 6 karakter.');
    const btn = document.getElementById('gate-register-btn');
    btn.disabled = true;
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      await updateProfile(cred.user, { displayName: name });
      await ensureAuthorProfile(cred.user, { fullName: name });
      showToast('Akun penulis berhasil dibuat!');
    } catch (err) {
      setGateErr(mapAuthError(err));
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('gate-google-btn').addEventListener('click', async () => {
    setGateErr('');
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureAuthorProfile(cred.user);
    } catch (err) {
      setGateErr(mapAuthError(err));
    }
  });

  document.getElementById('session-logout-btn').addEventListener('click', async () => {
    await signOut(auth);
    showToast('Anda telah keluar dari akun.');
  });

  // --- Populate Category Dropdown ---
  if (catSelect) {
    catSelect.innerHTML = config.categories
      .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
      .join('');
    catSelect.addEventListener('change', () => {
      const isOther = catSelect.value === 'Lainnya';
      customCatWrap.classList.toggle('hidden', !isOther);
      customCatInput.required = isOther;
    });
  }

  // --- Write / Visual / Preview Tabs ---
  const setActiveTab = (tab) => {
    const isWrite = tab === 'write';
    const isVisual = tab === 'visual';
    const isPreview = tab === 'preview';

    tabWrite?.classList.toggle('active', isWrite);
    tabWrite?.setAttribute('aria-selected', String(isWrite));
    tabVisual?.classList.toggle('active', isVisual);
    tabVisual?.setAttribute('aria-selected', String(isVisual));
    tabPreview?.classList.toggle('active', isPreview);
    tabPreview?.setAttribute('aria-selected', String(isPreview));

    mdTextarea?.classList.toggle('hidden', !isWrite);
    richWrap?.classList.toggle('hidden', !isVisual);
    mdPreview?.classList.toggle('hidden', !isPreview);

    if (isWrite) editorMode = 'write';
    if (isVisual) editorMode = 'visual';
  };

  const getCurrentEditorContentForPreview = () => {
    if (editorMode === 'visual' && richSurface && richSurface.innerHTML.trim()) {
      return sanitizeRichDocumentHtml(richSurface.innerHTML);
    }
    return renderSafeMarkdown(mdTextarea.value.trim());
  };

  const showWriteTab = () => {
    if (editorMode === 'visual' && richSurface && richSurface.innerHTML.trim() && !mdTextarea.value.trim()) {
      mdTextarea.value = htmlToMarkdown(richSurface.innerHTML);
    }
    setActiveTab('write');
  };

  const showVisualTab = () => {
    if (editorMode === 'write' && richSurface) {
      const mdVal = mdTextarea.value.trim();
      if (mdVal && (!hasRichDocument || !richSurface.innerHTML.trim())) {
        richSurface.innerHTML = renderSafeMarkdown(mdVal);
      }
    }
    setActiveTab('visual');
  };

  if (tabWrite && tabVisual && tabPreview && mdTextarea && richSurface && mdPreview) {
    tabWrite.addEventListener('click', showWriteTab);
    tabVisual.addEventListener('click', showVisualTab);
    tabPreview.addEventListener('click', () => {
      setActiveTab('preview');
      const rendered = getCurrentEditorContentForPreview();
      mdPreview.innerHTML = rendered
        ? rendered
        : '<p style="color:var(--text-muted);">Belum ada isi naskah untuk dipratinjau.</p>';
    });

    // Track edits inside rich canvas
    richSurface.addEventListener('input', () => {
      hasRichDocument = Boolean(richSurface.innerHTML.trim());
    });

    // If user directly edits plain Markdown in the Write tab, prioritize their latest Markdown text on submit
    mdTextarea.addEventListener('input', () => {
      if (editorMode === 'write') {
        hasRichDocument = false;
      }
    });

    // Formatting toolbar inside Visual tab
    richWrap?.querySelectorAll('[data-rich-cmd]').forEach((btn) => {
      btn.addEventListener('click', () => {
        richSurface.focus();
        document.execCommand(btn.dataset.richCmd, false, null);
        hasRichDocument = true;
      });
    });
    richWrap?.querySelectorAll('[data-rich-block]').forEach((btn) => {
      btn.addEventListener('click', () => {
        richSurface.focus();
        document.execCommand('formatBlock', false, btn.dataset.richBlock);
        hasRichDocument = true;
      });
    });
    document.getElementById('rich-insert-table-btn')?.addEventListener('click', () => {
      richSurface.focus();
      const tblHtml = `<div class="doc-table-wrap"><table><thead><tr><th>Kolom 1</th><th>Kolom 2</th></tr></thead><tbody><tr><td>Isi 1</td><td>Isi 2</td></tr></tbody></table></div><p><br></p>`;
      document.execCommand('insertHTML', false, tblHtml);
      hasRichDocument = true;
    });
  }

  // --- PDF / Word Auto-Fill directly into Visual & Write Tabs ---
  async function handlePickedDocument(file) {
    clearError();
    if (!file) return;

    const mime = resolveAllowedDocMime(file);
    if (!mime) {
      showImportStatus('Format file tidak didukung. Gunakan file PDF (.pdf) atau Word (.docx / .doc).', true);
      return;
    }

    const docType = getShortDocType(mime, file.name);
    showImportStatus(`Membaca teks, format, tabel, kolom & gambar dari "${file.name}" (${docType})…`);

    // 1. Siapkan lampiran asli bila <= 700 KB
    selectedAttachment = null;
    if (file.size <= MAX_DOC_BYTES) {
      try {
        const rawDataUrl = await readFileAsDataUrl(file);
        const commaIdx = rawDataUrl.indexOf(',');
        const b64Part = commaIdx !== -1 ? rawDataUrl.slice(commaIdx + 1) : '';
        const normalizedDataUrl = `data:${mime};base64,${b64Part}`;
        if (normalizedDataUrl.length <= 960000) {
          selectedAttachment = {
            fileName: file.name.slice(0, 150),
            mimeType: mime,
            sizeBytes: file.size,
            dataUrl: normalizedDataUrl,
          };
          if (keepAttCheck) keepAttCheck.checked = true;
        }
      } catch {
        // Tetap lanjutkan ekstraksi walau lampiran gagal disiapkan
      }
    }
    renderSelectedFileChip();

    // 2. Ekstrak rich HTML (gambar, tabel, kolom, format) + Markdown
    try {
      const { richHtml, markdown, stats } = await extractDocumentRich(file);
      const plainCheck = stripHtmlToPlainText(richHtml);
      const hasAnyContent = Boolean(plainCheck || stats.images > 0 || stats.tables > 0);
      if (!hasAnyContent) {
        showImportStatus(
          `File "${file.name}" tidak memiliki konten yang dapat dibaca. Anda tetap dapat melampirkan file ini atau mengetik isi artikel secara manual.`,
          true
        );
        return;
      }

      const trimmedMd = String(markdown || '').slice(0, 60000);
      const hasRichElements = stats.images > 0 || stats.tables > 0 || stats.columns > 0 || /<(u|sup|sub|mark|s|del|figure|table|img)\b/i.test(richHtml);
      const sizeNote =
        file.size > MAX_DOC_BYTES
          ? ' · File asli > 700 KB tidak ikut dilampirkan; pratinjau format & gambar sudah dimuat di editor Visual.'
          : '';

      const applyRich = (mode) => {
        if (mode === 'append' && (mdTextarea.value.trim() || richSurface?.innerHTML.trim())) {
          if (richSurface) {
            const existing = richSurface.innerHTML.trim() || renderSafeMarkdown(mdTextarea.value.trim());
            richSurface.innerHTML = sanitizeRichDocumentHtml(`${existing}<hr />${richHtml}`);
          }
          if (trimmedMd) {
            mdTextarea.value = `${mdTextarea.value.trim()}\n\n${trimmedMd}`.slice(0, 60000);
          }
        } else {
          if (richSurface) richSurface.innerHTML = sanitizeRichDocumentHtml(richHtml);
          mdTextarea.value = trimmedMd;
        }

        hasRichDocument = Boolean(richSurface?.innerHTML.trim());
        if (!titleInput.value.trim()) {
          const suggested = suggestTitleFromDocument(richHtml || trimmedMd, file.name);
          if (suggested) titleInput.value = suggested;
        }

        // Otomatis buka tab Visual agar gambar, tabel, kolom & format langsung terlihat!
        if (hasRichElements) {
          setActiveTab('visual');
        } else {
          setActiveTab('write');
        }

        showImportStatus(
          `Format dan isi dari "${file.name}" berhasil dibaca${hasRichElements ? ' dan dibuka di tab Visual' : ' ke tab Tulis'}${sizeNote}.`,
          false,
          '',
          stats
        );
        showToast(hasRichElements ? 'Isi, format & gambar berhasil dimuat ke tab Visual!' : 'Isi dokumen berhasil dimasukkan!');
      };

      const alreadyHasText = Boolean(mdTextarea.value.trim() || stripHtmlToPlainText(richSurface?.innerHTML || ''));
      if (!alreadyHasText) {
        applyRich('replace');
      } else {
        showImportStatus(
          `Isi "${file.name}" siap dimasukkan. Editor sudah berisi naskah—pilih tindakan:`,
          false,
          `
            <button type="button" class="btn btn-primary btn-sm" id="imp-replace-btn">Ganti Isi</button>
            <button type="button" class="btn btn-outline btn-sm" id="imp-append-btn">Tambahkan</button>
            <button type="button" class="btn btn-outline btn-sm" id="imp-cancel-btn">Batal</button>
          `,
          stats
        );
        document.getElementById('imp-replace-btn')?.addEventListener('click', () => applyRich('replace'));
        document.getElementById('imp-append-btn')?.addEventListener('click', () => applyRich('append'));
        document.getElementById('imp-cancel-btn')?.addEventListener('click', hideImportStatus);
      }
    } catch (err) {
      showImportStatus(
        err instanceof Error ? err.message : 'Gagal membaca isi dan format file.',
        true
      );
    }
  }

  if (fileInput) {
    fileInput.addEventListener('change', () => {
      const f = fileInput.files && fileInput.files[0];
      if (f) handlePickedDocument(f);
      fileInput.value = '';
    });
  }

  if (dropzone) {
    ['dragenter', 'dragover'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.add('dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
      });
    });
    dropzone.addEventListener('drop', (e) => {
      const f = e.dataTransfer?.files?.[0];
      if (f) handlePickedDocument(f);
    });
  }

  if (removeFileBtn) {
    removeFileBtn.addEventListener('click', () => {
      selectedAttachment = null;
      renderSelectedFileChip();
      hideImportStatus();
    });
  }

  // --- Cover Upload / URL ---
  const coverModeUploadBtn = document.getElementById('cover-mode-upload-btn');
  const coverModeUrlBtn = document.getElementById('cover-mode-url-btn');
  const coverPanelUpload = document.getElementById('cover-panel-upload');
  const coverPanelUrl = document.getElementById('cover-panel-url');
  const coverFileInput = document.getElementById('field-cover-file');
  const coverDropzone = document.getElementById('cover-dropzone');
  const coverChip = document.getElementById('selected-cover-chip');
  const coverChipName = document.getElementById('selected-cover-name');
  const coverChipInfo = document.getElementById('selected-cover-info');
  const removeCoverBtn = document.getElementById('remove-cover-btn');

  function renderCoverPreview(src) {
    if (!coverPreview) return;
    if (!src) {
      coverPreview.innerHTML = '<span>Pratinjau foto sampul akan muncul di sini</span>';
      return;
    }
    if (!isSafeUrl(src)) {
      coverPreview.innerHTML = '<span style="color:var(--status-rejected-text);">Gunakan URL http:// atau https:// yang valid.</span>';
      return;
    }
    const img = document.createElement('img');
    img.src = src;
    img.alt = 'Pratinjau foto sampul';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => {
      coverPreview.innerHTML = '<span>Gambar tidak dapat dimuat.</span>';
    };
    coverPreview.innerHTML = '';
    coverPreview.appendChild(img);
  }

  function setCoverMode(next) {
    coverMode = next;
    const isUpload = next === 'upload';
    coverModeUploadBtn.classList.toggle('active', isUpload);
    coverModeUrlBtn.classList.toggle('active', !isUpload);
    coverPanelUpload.classList.toggle('hidden', !isUpload);
    coverPanelUrl.classList.toggle('hidden', isUpload);
    renderCoverPreview(isUpload ? selectedCoverDataUrl : coverInput.value.trim());
  }

  async function handlePickedCover(file) {
    clearError();
    if (!file) return;
    try {
      const result = await compressCoverImageToDataUrl(file);
      selectedCoverDataUrl = result.dataUrl;
      coverChipName.textContent = file.name.slice(0, 120);
      coverChipInfo.textContent = `${result.formatLabel} · ${result.width}×${result.height} · ${formatFileSize(result.approxBytes)}`;
      coverChip.classList.remove('hidden');
      renderCoverPreview(selectedCoverDataUrl);
      showToast('Foto sampul siap digunakan.');
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Gagal memproses foto sampul.');
    }
  }

  coverModeUploadBtn.addEventListener('click', () => setCoverMode('upload'));
  coverModeUrlBtn.addEventListener('click', () => setCoverMode('url'));
  coverFileInput.addEventListener('change', () => {
    const f = coverFileInput.files?.[0];
    if (f) handlePickedCover(f);
  });
  ['dragenter', 'dragover'].forEach((evt) => {
    coverDropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      coverDropzone.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach((evt) => {
    coverDropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      coverDropzone.classList.remove('dragover');
    });
  });
  coverDropzone.addEventListener('drop', (e) => {
    const f = e.dataTransfer?.files?.[0];
    if (f) handlePickedCover(f);
  });
  removeCoverBtn.addEventListener('click', () => {
    selectedCoverDataUrl = '';
    coverFileInput.value = '';
    coverChip.classList.add('hidden');
    renderCoverPreview('');
  });
  coverInput.addEventListener('input', () => {
    if (coverMode === 'url') renderCoverPreview(coverInput.value.trim());
  });

  // --- Prefill Profile or Existing Article for ?edit=<id> ---
  async function hydrateFormForUser(user, profile) {
    renderSessionBar(user, profile);

    if (!editId) {
      document.getElementById('field-author-name').value = profile?.fullName || user.displayName || '';
      document.getElementById('field-affiliation').value = profile?.affiliation || '';
      document.getElementById('field-bio').value = profile?.bio || '';
      document.getElementById('field-contact').value = profile?.phone || user.email || '';
      return;
    }

    try {
      const snap = await getDoc(doc(db, 'articles', editId));
      if (!snap.exists()) {
        showError('Naskah yang hendak diedit tidak ditemukan.');
        return;
      }
      const art = { id: snap.id, ...snap.data() };
      if (art.authorUid !== user.uid) {
        showError('Anda tidak memiliki izin untuk mengedit naskah milik penulis lain.');
        form.classList.add('hidden');
        return;
      }
      if (art.status !== 'pending' && art.status !== 'revision') {
        showError('Naskah yang sudah terbit atau ditolak tidak dapat diubah langsung oleh penulis.');
        form.classList.add('hidden');
        return;
      }

      editingArticle = art;
      document.getElementById('submit-breadcrumb-label').textContent = 'Edit Naskah';
      document.getElementById('submit-page-title').textContent = art.status === 'revision' ? 'Perbaiki Naskah Revisi' : 'Edit Naskah';
      document.getElementById('submit-btn').textContent = art.status === 'revision' ? 'Kirim Ulang Hasil Revisi' : 'Simpan Perubahan Naskah';

      if (art.status === 'revision' && art.editorNote) {
        document.getElementById('revision-note-text').textContent = art.editorNote;
        document.getElementById('revision-note-banner').classList.remove('hidden');
      }

      titleInput.value = art.title || '';
      if (config.categories.includes(art.category)) {
        catSelect.value = art.category;
      } else if (config.categories.includes('Lainnya')) {
        catSelect.value = 'Lainnya';
        customCatWrap.classList.remove('hidden');
        customCatInput.value = art.category || '';
      } else if (config.categories.length > 0) {
        catSelect.value = config.categories[0];
      }
      const rawContent = art.content || '';
      if (isRichHtmlContent(rawContent) && richSurface) {
        richSurface.innerHTML = sanitizeRichDocumentHtml(rawContent);
        mdTextarea.value = htmlToMarkdown(rawContent);
        hasRichDocument = true;
        setActiveTab('visual');
      } else {
        mdTextarea.value = rawContent;
        if (richSurface) richSurface.innerHTML = '';
        hasRichDocument = false;
        setActiveTab('write');
      }
      document.getElementById('field-doc-url').value = art.attachmentUrl || '';

      if (art.coverUrl) {
        if (String(art.coverUrl).startsWith('data:image/')) {
          selectedCoverDataUrl = art.coverUrl;
          setCoverMode('upload');
          coverChipName.textContent = 'Foto sampul tersimpan';
          coverChipInfo.textContent = 'Gunakan tombol Hapus atau unggah ulang untuk mengganti';
          coverChip.classList.remove('hidden');
        } else {
          coverInput.value = art.coverUrl;
          setCoverMode('url');
        }
      }

      document.getElementById('field-author-name').value = art.authorName || profile?.fullName || '';
      document.getElementById('field-affiliation').value = art.authorAffiliation || profile?.affiliation || '';
      document.getElementById('field-bio').value = art.authorBio || profile?.bio || '';

      try {
        const cSnap = await getDoc(doc(db, 'article_contacts', editId));
        if (cSnap.exists()) {
          document.getElementById('field-contact').value = cSnap.data()?.authorContact || '';
          editingContactCreatedAt = cSnap.data()?.createdAt || null;
        }
      } catch {
        document.getElementById('field-contact').value = profile?.phone || user.email || '';
      }

      if (art.hasAttachment) {
        try {
          const aSnap = await getDoc(doc(db, 'article_attachments', editId));
          if (aSnap.exists()) {
            const ad = aSnap.data();
            editingAttCreatedAt = ad.createdAt || null;
            selectedAttachment = {
              fileName: ad.fileName || art.attachmentName || 'lampiran',
              mimeType: ad.mimeType || art.attachmentType,
              sizeBytes: ad.sizeBytes || art.attachmentSize || 0,
              dataUrl: ad.dataUrl || '',
            };
            renderSelectedFileChip();
          }
        } catch {
          // Biarkan kosong jika lampiran gagal dibaca
        }
      }

      document.getElementById('field-terms').checked = true;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `articles/${editId}`);
      showError('Gagal memuat data naskah yang akan diedit.');
    }
  }

  // --- Submit Handler (Create New OR Update Revision/Pending) ---
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearError();

    if (!currentUser) {
      return showError('Silakan masuk ke akun penulis terlebih dahulu.');
    }

    const title = titleInput.value.trim();
    const selectedCategory = catSelect.value;
    const customCategory = customCatInput.value.trim();
    const category = selectedCategory === 'Lainnya' ? (customCategory || 'Lainnya') : selectedCategory;
    let finalContent = mdTextarea.value.trim();
    if ((editorMode === 'visual' || hasRichDocument) && richSurface && richSurface.innerHTML.trim()) {
      const prepared = prepareRichHtmlForFirestore(richSurface.innerHTML, 58000);
      finalContent = prepared.content;
      if (prepared.strippedImages) {
        showToast('Sebagian gambar besar disimpan lewat lampiran dokumen agar tidak melebihi batas ukuran.');
      }
    }
    const attachmentUrl = document.getElementById('field-doc-url').value.trim();
    const keepAttachment = Boolean(selectedAttachment && keepAttCheck && keepAttCheck.checked);
    const activeAttachment = keepAttachment ? selectedAttachment : null;
    const coverUrl = coverMode === 'upload' ? selectedCoverDataUrl : coverInput.value.trim();
    const authorName = document.getElementById('field-author-name').value.trim();
    const authorAffiliation = document.getElementById('field-affiliation').value.trim();
    const authorBio = document.getElementById('field-bio').value.trim();
    const authorContact = document.getElementById('field-contact').value.trim();
    const agreed = document.getElementById('field-terms').checked;

    if (title.length < 5 || title.length > 200) {
      return showError('Judul naskah harus terdiri dari 5 hingga 200 karakter.');
    }
    if (selectedCategory === 'Lainnya' && customCategory.length < 3) {
      return showError('Mohon tuliskan nama kategori kustom Anda.');
    }
    if (attachmentUrl && !isSafeUrl(attachmentUrl)) {
      return showError('Tautan dokumen eksternal harus diawali http:// atau https://.');
    }
    if (finalContent.length < 20 && !activeAttachment && !attachmentUrl) {
      return showError('Isi naskah minimal 20 karakter, atau impor / lampirkan file PDF / Word.');
    }
    if (finalContent.length > 60000) {
      return showError('Isi naskah melebihi batas maksimal 60.000 karakter.');
    }
    if (coverUrl && !isSafeUrl(coverUrl)) {
      return showError('Foto sampul tidak valid. Unggah JPG/PNG/WebP atau masukkan URL http/https.');
    }
    if (coverUrl && coverUrl.length > MAX_COVER_DATAURL_LEN) {
      return showError('Ukuran foto sampul terlalu besar.');
    }
    if (authorName.length < 2 || authorName.length > 120) {
      return showError('Nama penulis wajib diisi (2–120 karakter).');
    }
    if (authorAffiliation.length < 2 || authorAffiliation.length > 150) {
      return showError('Instansi / Program Studi wajib diisi.');
    }
    if (authorBio.length < 10 || authorBio.length > 500) {
      return showError('Biografi singkat penulis minimal 10 karakter.');
    }
    if (authorContact.length < 5 || authorContact.length > 120) {
      return showError('Kontak WA atau Email wajib diisi.');
    }
    if (!agreed) {
      return showError('Anda wajib menyetujui pernyataan keaslian dan hak cipta.');
    }
    if (!isFirebaseConfigured) {
      return showError('Konfigurasi Firebase belum aktif.');
    }

    submitBtn.disabled = true;
    const origText = submitBtn.textContent;
    submitBtn.textContent = editingArticle ? 'Menyimpan perubahan…' : 'Mengirim naskah…';

    try {
      const isEdit = Boolean(editingArticle);
      const trackingCode = isEdit ? editingArticle.trackingCode : generateTrackingCode();
      const articleRef = isEdit ? doc(db, 'articles', editingArticle.id) : doc(collection(db, 'articles'));
      const contactRef = doc(db, 'article_contacts', articleRef.id);
      const attachmentRef = doc(db, 'article_attachments', articleRef.id);
      const statusRef = doc(db, 'submission_status', trackingCode);

      const fallbackExcerpt = activeAttachment
        ? `Naskah lengkap dalam format ${getShortDocType(activeAttachment.mimeType, activeAttachment.fileName)}: ${activeAttachment.fileName}`
        : 'Naskah lengkap tersedia pada lampiran dokumen.';
      const excerpt = finalContent ? buildExcerpt({ content: finalContent }, 170) : fallbackExcerpt;

      const batch = writeBatch(db);

      if (isEdit) {
        batch.update(articleRef, {
          title: title.slice(0, 200),
          category: category.slice(0, 80),
          excerpt: excerpt.slice(0, 260),
          content: finalContent.slice(0, 60000),
          coverUrl: coverUrl.slice(0, MAX_COVER_DATAURL_LEN),
          authorName: authorName.slice(0, 120),
          authorAffiliation: authorAffiliation.slice(0, 150),
          authorBio: authorBio.slice(0, 500),
          hasAttachment: Boolean(activeAttachment),
          attachmentName: activeAttachment ? activeAttachment.fileName : '',
          attachmentType: activeAttachment ? activeAttachment.mimeType : '',
          attachmentSize: activeAttachment ? activeAttachment.sizeBytes : 0,
          attachmentUrl: attachmentUrl.slice(0, 500),
          status: 'pending',
          updatedAt: serverTimestamp(),
        });

        batch.set(contactRef, {
          articleId: articleRef.id,
          authorUid: currentUser.uid,
          trackingCode,
          authorName: authorName.slice(0, 120),
          authorContact: authorContact.slice(0, 120),
          createdAt: editingContactCreatedAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (activeAttachment && activeAttachment.dataUrl) {
          batch.set(attachmentRef, {
            articleId: articleRef.id,
            uploaderUid: currentUser.uid,
            trackingCode,
            fileName: activeAttachment.fileName,
            mimeType: activeAttachment.mimeType,
            sizeBytes: activeAttachment.sizeBytes,
            dataUrl: activeAttachment.dataUrl,
            createdAt: editingAttCreatedAt || serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (!activeAttachment && editingArticle.hasAttachment) {
          batch.delete(attachmentRef);
        }

        batch.update(statusRef, {
          title: title.slice(0, 200),
          category: category.slice(0, 80),
          authorName: authorName.slice(0, 120),
          status: 'pending',
          hasAttachment: Boolean(activeAttachment) || Boolean(attachmentUrl),
          attachmentName: activeAttachment ? activeAttachment.fileName : (attachmentUrl ? 'Tautan Dokumen' : ''),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(articleRef, {
          trackingCode,
          authorUid: currentUser.uid,
          title: title.slice(0, 200),
          category: category.slice(0, 80),
          excerpt: excerpt.slice(0, 260),
          content: finalContent.slice(0, 60000),
          coverUrl: coverUrl.slice(0, MAX_COVER_DATAURL_LEN),
          authorName: authorName.slice(0, 120),
          authorAffiliation: authorAffiliation.slice(0, 150),
          authorBio: authorBio.slice(0, 500),
          status: 'pending',
          editorNote: '',
          views: 0,
          trendingScore: 0,
          hasAttachment: Boolean(activeAttachment),
          attachmentName: activeAttachment ? activeAttachment.fileName : '',
          attachmentType: activeAttachment ? activeAttachment.mimeType : '',
          attachmentSize: activeAttachment ? activeAttachment.sizeBytes : 0,
          attachmentUrl: attachmentUrl.slice(0, 500),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        batch.set(contactRef, {
          articleId: articleRef.id,
          authorUid: currentUser.uid,
          trackingCode,
          authorName: authorName.slice(0, 120),
          authorContact: authorContact.slice(0, 120),
          createdAt: serverTimestamp(),
        });

        if (activeAttachment && activeAttachment.dataUrl) {
          batch.set(attachmentRef, {
            articleId: articleRef.id,
            uploaderUid: currentUser.uid,
            trackingCode,
            fileName: activeAttachment.fileName,
            mimeType: activeAttachment.mimeType,
            sizeBytes: activeAttachment.sizeBytes,
            dataUrl: activeAttachment.dataUrl,
            createdAt: serverTimestamp(),
          });
        }

        batch.set(statusRef, {
          trackingCode,
          articleId: articleRef.id,
          authorUid: currentUser.uid,
          title: title.slice(0, 200),
          category: category.slice(0, 80),
          authorName: authorName.slice(0, 120),
          status: 'pending',
          editorNote: '',
          hasAttachment: Boolean(activeAttachment) || Boolean(attachmentUrl),
          attachmentName: activeAttachment ? activeAttachment.fileName : (attachmentUrl ? 'Tautan Dokumen' : ''),
          submittedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();

      const waDigits = formatWhatsAppNumber(config.editorWhatsApp);
      const waMessage = `Halo Redaksi ${config.siteName}, saya telah ${isEdit ? 'memperbarui/mengirim ulang' : 'mengirim'} naskah.\n\nKode Tracking: ${trackingCode}\nJudul: ${title}\nRubrik: ${category}\nPenulis: ${authorName}\n\nMohon konfirmasi. Terima kasih.`;
      const waHref = `https://wa.me/${waDigits}?text=${encodeURIComponent(waMessage)}`;

      formCard.classList.add('hidden');
      confirmScreen.classList.remove('hidden');
      document.getElementById('confirm-title').textContent = isEdit ? 'Perubahan Berhasil Disimpan' : 'Naskah Berhasil Diterima';
      document.getElementById('confirm-tracking-code').textContent = trackingCode;
      document.getElementById('confirm-wa-btn').href = waHref;

      document.getElementById('confirm-copy-btn').addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(trackingCode);
          showToast(`Kode ${trackingCode} berhasil disalin.`);
        } catch {
          showToast('Gagal menyalin kode.');
        }
      });

      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'articles / article_attachments / submission_status');
      showError('Gagal menyimpan naskah. Pastikan Anda masih masuk dan koneksi aktif, lalu coba lagi.');
      submitBtn.disabled = false;
      submitBtn.textContent = origText;
    }
  });

  // --- Auth State Gate ---
  onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    if (!user) {
      formCard.classList.add('hidden');
      confirmScreen.classList.add('hidden');
      authGate.classList.remove('hidden');
      return;
    }

    authGate.classList.add('hidden');
    formCard.classList.remove('hidden');

    try {
      currentProfile = await ensureAuthorProfile(user);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      currentProfile = { fullName: user.displayName || user.email || 'Penulis' };
    }

    await hydrateFormForUser(user, currentProfile);
  });
}

init();
