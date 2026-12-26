// ============================================================================
// Teras Redaksi — Cek Status Naskah (status.html)
// Lacak status publik berdasarkan kode TR-YYYYMMDD-XXXX
// ============================================================================
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { db, isFirebaseConfigured, handleFirestoreError, OperationType } from './firebase-config.js';
import {
  initTheme,
  loadPortalConfig,
  renderPublicChrome,
  escapeHtml,
  formatDateID,
  getStatusLabel,
} from './ui.js';

const TRACKING_REGEX = /^TR-\d{8}-[A-Z0-9]{4}$/;

async function lookupStatus(rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();
  const resultEl = document.getElementById('status-result');
  if (!resultEl) return;

  if (!code) {
    resultEl.innerHTML = '';
    return;
  }

  if (!TRACKING_REGEX.test(code)) {
    resultEl.innerHTML = `
      <div class="state-box">
        <h3>Format kode belum sesuai</h3>
        <p>Masukkan kode tracking dengan format <code>TR-YYYYMMDD-XXXX</code> (contoh: <code>TR-20261225-A9K2</code>).</p>
      </div>
    `;
    return;
  }

  if (!isFirebaseConfigured) {
    resultEl.innerHTML = `
      <div class="state-box">
        <h3>Database belum terhubung</h3>
        <p>Hubungkan konfigurasi Firebase terlebih dahulu untuk memeriksa status naskah secara langsung.</p>
      </div>
    `;
    return;
  }

  resultEl.innerHTML = `<div class="state-box"><p>Memeriksa status untuk kode <strong>${escapeHtml(code)}</strong>…</p></div>`;

  try {
    const snap = await getDoc(doc(db, 'submission_status', code));
    if (!snap.exists()) {
      resultEl.innerHTML = `
        <div class="state-box">
          <h3>Kode tidak ditemukan</h3>
          <p>Kami tidak menemukan naskah dengan kode <strong>${escapeHtml(code)}</strong>. Periksa kembali penulisan kode yang Anda terima saat mengirim naskah.</p>
        </div>
      `;
      return;
    }

    const d = snap.data();
    const status = d.status || 'pending';
    const statusClass = ['pending', 'revision', 'published', 'rejected'].includes(status) ? status : 'pending';
    const statusLabel = getStatusLabel(statusClass);
    const noteText = d.editorNote && String(d.editorNote).trim()
      ? d.editorNote
      : statusClass === 'pending'
        ? 'Naskah Anda telah masuk ke antrean redaksi dan sedang menunggu peninjauan editor.'
        : statusClass === 'published'
          ? 'Selamat! Naskah Anda telah terbit di portal Teras Redaksi.'
          : 'Belum ada catatan tambahan dari editor.';

    const readBtn =
      statusClass === 'published' && d.articleId
        ? `<a href="./article.html?id=${encodeURIComponent(d.articleId)}" class="btn btn-primary">Baca Artikel Terbit</a>`
        : '';

    const resubmitBtn =
      statusClass === 'revision'
        ? `<a href="./submit.html" class="btn btn-outline">Kirim Naskah Revisi</a>`
        : '';

    resultEl.innerHTML = `
      <section class="status-result-card" aria-live="polite">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;">
          <div>
            <div style="font-family:var(--font-mono);font-size:12.5px;color:var(--text-muted);margin-bottom:6px;">${escapeHtml(d.trackingCode || code)}</div>
            <h2 style="margin:0;font-family:var(--font-display);font-size:1.5rem;color:var(--text-primary);text-wrap:balance;">${escapeHtml(d.title || 'Tanpa Judul')}</h2>
          </div>
          <span class="status-badge status-${statusClass}">${escapeHtml(statusLabel)}</span>
        </div>
        <dl class="status-meta-grid">
          <div class="status-meta-item">
            <dt>Penulis</dt>
            <dd>${escapeHtml(d.authorName || 'Kontributor')}</dd>
          </div>
          <div class="status-meta-item">
            <dt>Kategori Rubrik</dt>
            <dd>${escapeHtml(d.category || 'Lainnya')}</dd>
          </div>
          <div class="status-meta-item">
            <dt>Tanggal Pengiriman</dt>
            <dd>${escapeHtml(formatDateID(d.submittedAt))}</dd>
          </div>
          <div class="status-meta-item">
            <dt>Pembaruan Terakhir</dt>
            <dd>${escapeHtml(formatDateID(d.updatedAt || d.submittedAt))}</dd>
          </div>
          ${d.hasAttachment && d.attachmentName ? `<div class="status-meta-item" style="grid-column:1 / -1;"><dt>Lampiran Dokumen</dt><dd>${escapeHtml(d.attachmentName)}</dd></div>` : ''}
        </dl>
        <div class="editor-note-box">
          <h3>Catatan Redaksi</h3>
          <p>${escapeHtml(noteText)}</p>
        </div>
        <div style="display:flex;gap:12px;flex-wrap:wrap;">
          ${readBtn}
          ${resubmitBtn}
          <a href="./index.html" class="btn btn-outline">Kembali ke Beranda</a>
        </div>
      </section>
    `;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `submission_status/${code}`);
    resultEl.innerHTML = `
      <div class="state-box">
        <h3>Terjadi kendala saat memuat status</h3>
        <p>Silakan coba beberapa saat lagi atau pastikan koneksi internet Anda stabil.</p>
      </div>
    `;
  }
}

async function init() {
  initTheme();
  const config = await loadPortalConfig();
  document.title = `Cek Status Naskah — ${config.siteName}`;
  renderPublicChrome({ activeNav: 'status', config });

  const form = document.getElementById('status-form');
  const input = document.getElementById('status-code-input');

  const params = new URLSearchParams(window.location.search);
  const presetCode = (params.get('code') || '').trim().toUpperCase();
  if (presetCode && input) {
    input.value = presetCode;
    lookupStatus(presetCode);
  }

  if (form && input) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = input.value.trim().toUpperCase();
      const nextUrl = val ? `./status.html?code=${encodeURIComponent(val)}` : './status.html';
      window.history.replaceState({}, '', nextUrl);
      lookupStatus(val);
    });
  }
}

init();
