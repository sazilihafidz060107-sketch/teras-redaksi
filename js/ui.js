// ============================================================================
// Teras Redaksi — Shared UI, Theme, Portal Config, Logo & Attachment Helpers
// ============================================================================
import { doc, getDoc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { auth, db, isFirebaseConfigured, handleFirestoreError, OperationType } from './firebase-config.js';
import { DEFAULT_PORTAL_CONFIG, PRIMARY_NAV_RUBRICS } from './categories.js';

const THEME_KEY = 'teras_redaksi_theme';
export const LOGO_URL = './assets/aistudio/Gemini_Generated_Image_635cfe8bbb0680c7_1a9a9945.jpeg';
export const BOOTSTRAP_ADMIN_EMAIL = 'hafidzsajili464@gmail.com';

/* ----------------------------------------------------------------------------
   PDF & Word Document Attachment & Auto-Extract Helpers
---------------------------------------------------------------------------- */
export const MAX_DOC_BYTES = 700 * 1024; // 700 KB (aman di bawah batas 1 MB dokumen Firestore setelah Base64)
export const MAX_EXTRACT_BYTES = 10 * 1024 * 1024; // 10 MB untuk ekstraksi teks otomatis di browser
export const ALLOWED_DOC_MIMES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
export const ALLOWED_DOC_EXTENSIONS = ['.pdf', '.doc', '.docx'];

export function getShortDocType(mimeType, fileName = '') {
  const lower = String(fileName).toLowerCase();
  if (mimeType === 'application/pdf' || lower.endsWith('.pdf')) return 'PDF';
  if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || lower.endsWith('.docx')) {
    return 'DOCX';
  }
  if (mimeType === 'application/msword' || lower.endsWith('.doc')) return 'DOC';
  return 'FILE';
}

export function resolveAllowedDocMime(file) {
  if (!file) return null;
  if (ALLOWED_DOC_MIMES.includes(file.type)) return file.type;
  const lower = String(file.name || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.doc')) return 'application/msword';
  return null;
}

export function formatFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file dokumen.'));
    reader.readAsDataURL(file);
  });
}

export function dataUrlToBlobUrl(dataUrl, fallbackMime = 'application/octet-stream') {
  const str = String(dataUrl || '');
  const commaIdx = str.indexOf(',');
  if (!str.startsWith('data:') || commaIdx === -1) return null;
  const header = str.slice(5, commaIdx);
  const b64 = str.slice(commaIdx + 1);
  const mime = header.split(';')[0] || fallbackMime;
  if (!ALLOWED_DOC_MIMES.includes(mime)) return null;

  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mime });
  return URL.createObjectURL(blob);
}

/* ----------------------------------------------------------------------------
   Auto-Extract PDF & DOCX to Clean Markdown (Runs 100% Client-Side)
---------------------------------------------------------------------------- */
function nodeListToMd(nodes) {
  return Array.from(nodes).map(domNodeToMd).join('');
}

function domNodeToMd(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.nodeValue || '';
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const tag = node.tagName.toLowerCase();
  const inner = () => nodeListToMd(node.childNodes);

  switch (tag) {
    case 'br':
      return '\n';
    case 'hr':
      return '\n\n---\n\n';
    case 'strong':
    case 'b': {
      const t = inner().trim();
      return t ? `**${t}**` : '';
    }
    case 'em':
    case 'i': {
      const t = inner().trim();
      return t ? `*${t}*` : '';
    }
    case 'a': {
      const href = node.getAttribute('href') || '';
      const t = inner().trim() || href;
      return isSafeUrl(href) && /^https?:\/\//i.test(href) ? `[${t}](${href})` : t;
    }
    case 'h1': {
      const t = inner().trim();
      return t ? `\n\n# ${t}\n\n` : '';
    }
    case 'h2': {
      const t = inner().trim();
      return t ? `\n\n## ${t}\n\n` : '';
    }
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const t = inner().trim();
      return t ? `\n\n### ${t}\n\n` : '';
    }
    case 'blockquote': {
      const t = inner().trim();
      if (!t) return '';
      return `\n\n${t.split('\n').map((l) => `> ${l.trim()}`).join('\n')}\n\n`;
    }
    case 'ul': {
      const items = Array.from(node.children)
        .filter((el) => el.tagName.toLowerCase() === 'li')
        .map((li) => `- ${domNodeToMd(li).replace(/\s+/g, ' ').trim()}`);
      return items.length ? `\n\n${items.join('\n')}\n\n` : '';
    }
    case 'ol': {
      const items = Array.from(node.children)
        .filter((el) => el.tagName.toLowerCase() === 'li')
        .map((li, idx) => `${idx + 1}. ${domNodeToMd(li).replace(/\s+/g, ' ').trim()}`);
      return items.length ? `\n\n${items.join('\n')}\n\n` : '';
    }
    case 'li':
      return inner();
    case 'p': {
      const t = inner().replace(/[ \t]+/g, ' ').trim();
      return t ? `\n\n${t}\n\n` : '';
    }
    case 'table': {
      const rows = Array.from(node.querySelectorAll('tr')).map((tr) =>
        Array.from(tr.children).map((cell) => domNodeToMd(cell).replace(/\s+/g, ' ').trim())
      );
      if (!rows.length) return '';
      const head = rows[0];
      const sep = head.map(() => '---');
      const lines = [
        `| ${head.join(' | ')} |`,
        `| ${sep.join(' | ')} |`,
        ...rows.slice(1).map((r) => `| ${r.join(' | ')} |`),
      ];
      return `\n\n${lines.join('\n')}\n\n`;
    }
    case 'div':
    case 'section':
    case 'article': {
      const t = inner();
      return t.trim() ? `\n\n${t.trim()}\n\n` : '';
    }
    case 'figure': {
      const cap = node.querySelector('figcaption');
      const capText = cap ? cap.textContent.trim() : '';
      return capText ? `\n\n*[Gambar: ${capText}]*\n\n` : '';
    }
    case 'img': {
      const alt = (node.getAttribute('alt') || '').trim();
      return alt ? `\n\n*[Gambar: ${alt}]*\n\n` : '';
    }
    case 's':
    case 'del': {
      const t = inner().trim();
      return t ? `~~${t}~~` : '';
    }
    case 'u': {
      const t = inner().trim();
      return t ? `<u>${t}</u>` : '';
    }
    default:
      return inner();
  }
}

const SAFE_DOC_CLASSES = new Set([
  'doc-columns',
  'doc-col',
  'doc-table-wrap',
  'doc-figure',
  'doc-img',
  'pdf-page-snapshot',
  'pdf-page-label',
  'doc-image-note',
]);

export function isSafeRichImageUrl(url) {
  if (!url) return false;
  const trimmed = String(url).trim();
  if (
    trimmed.startsWith('./') ||
    trimmed.startsWith('/') ||
    /^data:image\/(jpeg|jpg|png|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)
  ) {
    return true;
  }
  try {
    const parsed = new URL(trimmed, window.location.origin);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isRichHtmlContent(raw) {
  const s = String(raw || '').trim();
  if (!s) return false;
  return /<(table|thead|tbody|tr|td|th|figure|img|div\s+class="doc-|h[1-6]|p|ul|ol|blockquote|u|sup|sub|mark)\b/i.test(s);
}

export function sanitizeRichDocumentHtml(rawHtml) {
  const purifier = window.DOMPurify;
  const source = String(rawHtml || '');
  if (!source.trim()) return '';

  const cleaned =
    purifier && typeof purifier.sanitize === 'function'
      ? purifier.sanitize(source, {
          ALLOWED_TAGS: [
            'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr',
            'strong', 'em', 'b', 'i', 'u', 's', 'del', 'mark', 'sup', 'sub',
            'blockquote', 'ul', 'ol', 'li', 'a', 'img', 'figure', 'figcaption',
            'code', 'pre', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
            'colgroup', 'col', 'div', 'span',
          ],
          ALLOWED_ATTR: ['href', 'src', 'alt', 'title', 'target', 'rel', 'colspan', 'rowspan', 'class'],
          ALLOW_DATA_ATTR: false,
          FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'svg', 'math'],
        })
      : `<p>${escapeHtml(source).replace(/\n/g, '<br>')}</p>`;

  const docParser = new DOMParser().parseFromString(cleaned, 'text/html');

  // Filter class names strictly
  docParser.body.querySelectorAll('[class]').forEach((el) => {
    const allowed = Array.from(el.classList).filter((cls) => SAFE_DOC_CLASSES.has(cls));
    if (allowed.length) {
      el.className = allowed.join(' ');
    } else {
      el.removeAttribute('class');
    }
  });

  // Validate images
  docParser.body.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src') || '';
    if (!isSafeRichImageUrl(src)) {
      img.remove();
      return;
    }
    img.setAttribute('loading', 'lazy');
    img.setAttribute('referrerpolicy', 'no-referrer');
    if (!img.classList.contains('doc-img')) img.classList.add('doc-img');
  });

  // Validate links
  docParser.body.querySelectorAll('a').forEach((a) => {
    const href = (a.getAttribute('href') || '').trim();
    const isSafeHref =
      href.startsWith('#') ||
      href.startsWith('./') ||
      href.startsWith('/') ||
      /^mailto:[^\s]+$/i.test(href) ||
      /^https?:\/\//i.test(href);
    if (!isSafeHref) {
      a.removeAttribute('href');
      return;
    }
    if (/^https?:\/\//i.test(href)) {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    }
  });

  // Wrap bare tables in responsive horizontal scroll container
  docParser.body.querySelectorAll('table').forEach((table) => {
    if (!table.parentElement?.classList?.contains('doc-table-wrap')) {
      const wrap = docParser.createElement('div');
      wrap.className = 'doc-table-wrap';
      table.parentNode.insertBefore(wrap, table);
      wrap.appendChild(table);
    }
  });

  // Validate colspan / rowspan integers
  docParser.body.querySelectorAll('td, th').forEach((cell) => {
    ['colspan', 'rowspan'].forEach((attr) => {
      if (!cell.hasAttribute(attr)) return;
      const n = parseInt(cell.getAttribute(attr), 10);
      if (!Number.isFinite(n) || n < 1 || n > 20) {
        cell.removeAttribute(attr);
      } else {
        cell.setAttribute(attr, String(n));
      }
    });
  });

  return docParser.body.innerHTML.trim();
}

export function stripHtmlToPlainText(raw) {
  const s = String(raw || '');
  if (!s) return '';
  if (/<[a-z][\s\S]*>/i.test(s)) {
    const docParser = new DOMParser().parseFromString(s, 'text/html');
    docParser.body.querySelectorAll('script, style').forEach((el) => el.remove());
    return String(docParser.body.textContent || '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function compressEmbeddedImageDataUrl(dataUrl, maxWidth = 720, maxLen = 42000) {
  return new Promise((resolve) => {
    const str = String(dataUrl || '');
    if (!str.startsWith('data:image/')) {
      resolve('');
      return;
    }
    const img = new Image();
    img.onerror = () => resolve(str.length <= maxLen ? str : '');
    img.onload = () => {
      try {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(str.length <= maxLen ? str : '');
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        let out = canvas.toDataURL('image/webp', 0.72);
        if (!out.startsWith('data:image/')) out = canvas.toDataURL('image/jpeg', 0.72);

        const tries = [0.58, 0.45, 0.34];
        for (const q of tries) {
          if (out.length <= maxLen) break;
          out = canvas.toDataURL('image/jpeg', q);
        }
        if (out.length > maxLen) {
          const smallW = 480;
          const s = img.width > smallW ? smallW / img.width : 1;
          canvas.width = Math.max(1, Math.round(img.width * s));
          canvas.height = Math.max(1, Math.round(img.height * s));
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          out = canvas.toDataURL('image/jpeg', 0.52);
        }
        resolve(out);
      } catch {
        resolve(str.length <= maxLen ? str : '');
      }
    };
    img.src = str;
  });
}

export function prepareRichHtmlForFirestore(richHtml, maxLen = 58000) {
  const clean = sanitizeRichDocumentHtml(richHtml);
  if (clean.length <= maxLen) {
    return { content: clean, strippedImages: false, truncated: false };
  }

  // Jika melebihi batas 60 KB karena gambar base64 besar, pertahankan SELURUH format, tabel & kolom!
  const docParser = new DOMParser().parseFromString(clean, 'text/html');
  let strippedImages = false;
  docParser.body.querySelectorAll('figure.pdf-page-snapshot, img').forEach((node) => {
    const isPdfPage = node.matches && node.matches('figure.pdf-page-snapshot');
    const src = isPdfPage ? node.querySelector('img')?.getAttribute('src') || '' : node.getAttribute('src') || '';
    if (src.startsWith('data:image/')) {
      strippedImages = true;
      if (isPdfPage) {
        const label = node.querySelector('.pdf-page-label')?.textContent?.trim() || 'Halaman PDF';
        const note = docParser.createElement('p');
        note.className = 'doc-image-note';
        note.textContent = `[Visual ${label} dengan gambar/grafik tersimpan pada lampiran dokumen di bawah]`;
        node.replaceWith(note);
      } else {
        const alt = (node.getAttribute('alt') || '').trim();
        const note = docParser.createElement('p');
        note.className = 'doc-image-note';
        note.textContent = alt
          ? `[Gambar "${alt}" tersimpan pada lampiran dokumen di bawah]`
          : '[Gambar asli tersimpan pada lampiran dokumen di bawah]';
        node.replaceWith(note);
      }
    }
  });

  const withoutHeavyImgs = docParser.body.innerHTML.trim();
  if (withoutHeavyImgs.length <= maxLen) {
    return { content: withoutHeavyImgs, strippedImages, truncated: false };
  }
  return {
    content: withoutHeavyImgs.slice(0, maxLen),
    strippedImages,
    truncated: true,
  };
}

export function htmlToMarkdown(rawHtml) {
  const cleanHtml = sanitizeRichDocumentHtml(rawHtml);
  if (!cleanHtml.trim()) return '';
  const docParser = new DOMParser().parseFromString(cleanHtml, 'text/html');
  return nodeListToMd(docParser.body.childNodes)
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractDocxRich(file) {
  if (!window.mammoth || typeof window.mammoth.convertToHtml !== 'function') {
    throw new Error('Pustaka pembaca Word (.docx) belum siap. Muat ulang halaman dan coba lagi.');
  }
  const arrayBuffer = await file.arrayBuffer();

  let imageCount = 0;
  const convertOptions = { arrayBuffer };
  if (window.mammoth.images && typeof window.mammoth.images.imgElement === 'function') {
    convertOptions.convertImage = window.mammoth.images.imgElement(async (image) => {
      try {
        const b64 = await image.read('base64');
        const mime = image.contentType || 'image/png';
        const rawUrl = `data:${mime};base64,${b64}`;
        const compressed = await compressEmbeddedImageDataUrl(rawUrl, 720, 42000);
        if (compressed) {
          imageCount++;
          return {
            src: compressed,
            alt: image.altText || `Gambar ${imageCount}`,
          };
        }
      } catch {
        // Skip unreadable image silently
      }
      return { src: '' };
    });
  }

  const result = await window.mammoth.convertToHtml(convertOptions);
  const rawHtml = result.value || '';
  const richHtml = sanitizeRichDocumentHtml(rawHtml);

  const docParser = new DOMParser().parseFromString(richHtml, 'text/html');
  const tables = docParser.body.querySelectorAll('table').length;
  const images = docParser.body.querySelectorAll('img').length;
  const plainText = stripHtmlToPlainText(richHtml);
  const words = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;

  let markdown = htmlToMarkdown(richHtml);
  if (!markdown && !images && !tables) {
    const textRes = await window.mammoth.extractRawText({ arrayBuffer });
    markdown = String(textRes.value || '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  return {
    docType: 'DOCX',
    richHtml: richHtml || (markdown ? `<p>${escapeHtml(markdown).replace(/\n\n/g, '</p><p>')}</p>` : ''),
    markdown,
    stats: { words, images, tables, columns: 0, pages: 0 },
  };
}

export async function extractDocxToMarkdown(file) {
  const res = await extractDocxRich(file);
  return res.markdown;
}

/* --- PDF.js Rich Helpers: Multi-column, Table, Bold/Italic & Visual Pages --- */
function detectPdfFontStyle(item, styles) {
  const name = `${item.fontName || ''} ${styles?.[item.fontName]?.fontFamily || ''}`.toLowerCase();
  const bold = /bold|black|heavy|semibold|demi|medi/.test(name) && !/regular|light|thin/.test(name);
  const italic = /italic|oblique|\bsl\b/.test(name);
  return { bold, italic };
}

function formatPdfRunHtml(text, style) {
  let out = escapeHtml(text);
  if (style.bold) out = `<strong>${out}</strong>`;
  if (style.italic) out = `<em>${out}</em>`;
  return out;
}

function formatPdfRunMd(text, style) {
  let out = text;
  if (style.bold && style.italic) return `***${out.trim()}***`;
  if (style.bold) return `**${out.trim()}**`;
  if (style.italic) return `*${out.trim()}*`;
  return out;
}

function detectPdfColumnSplit(items, pageWidth) {
  if (!items || items.length < 14 || !pageWidth) return null;
  const center = pageWidth / 2;
  const minBand = pageWidth * 0.44;
  const maxBand = pageWidth * 0.56;

  const leftItems = [];
  const rightItems = [];
  let crossing = 0;

  for (const it of items) {
    const x1 = it.transform?.[4] ?? 0;
    const w = it.width || 0;
    const x2 = x1 + w;
    if (x2 < minBand) {
      leftItems.push(it);
    } else if (x1 > maxBand) {
      rightItems.push(it);
    } else if (x1 < maxBand && x2 > minBand) {
      crossing++;
    }
  }

  // Only classify as 2-column layout when both sides have substantial text and very few lines cross the gutter
  if (leftItems.length >= 6 && rightItems.length >= 6 && crossing <= Math.max(3, items.length * 0.08)) {
    return center;
  }
  return null;
}

function groupPdfItemsIntoLines(items, styles) {
  const lines = [];
  for (const item of items || []) {
    const str = String(item.str || '');
    if (!str.trim() && !item.hasEOL) continue;
    const y = Math.round(item.transform?.[5] ?? 0);
    const x = item.transform?.[4] ?? 0;
    const w = item.width || 0;
    const h = Math.abs(item.height || item.transform?.[3] || 11);
    const style = detectPdfFontStyle(item, styles);

    let line = lines.find((l) => Math.abs(l.y - y) <= 3.5);
    if (!line) {
      line = { y, maxH: h, parts: [] };
      lines.push(line);
    } else {
      line.maxH = Math.max(line.maxH, h);
    }
    line.parts.push({ x, x2: x + w, str, style });
  }

  lines.sort((a, b) => b.y - a.y);
  lines.forEach((l) => {
    l.parts.sort((a, b) => a.x - b.x);
    // Split into visual cell segments whenever there is a large horizontal gap
    const cells = [];
    for (const part of l.parts) {
      if (!part.str.trim()) continue;
      const prev = cells[cells.length - 1];
      const gap = prev ? part.x - prev.x2 : 0;
      if (prev && gap < Math.max(14, l.maxH * 1.4)) {
        prev.parts.push(part);
        prev.x2 = Math.max(prev.x2, part.x2);
      } else {
        cells.push({ x: part.x, x2: part.x2, parts: [part] });
      }
    }
    l.cells = cells;
    l.fullText = l.parts.map((p) => p.str).join(' ').replace(/\s+/g, ' ').trim();
  });

  return lines.filter((l) => l.fullText.length > 0);
}

function renderPdfLinesToBlocks(lines) {
  const fontHeights = lines.map((l) => l.maxH).filter((v) => v > 0);
  const medianH = fontHeights.length
    ? fontHeights.slice().sort((a, b) => a - b)[Math.floor(fontHeights.length / 2)]
    : 11;

  const htmlBlocks = [];
  const mdBlocks = [];
  let tableCount = 0;

  let i = 0;
  let paraHtml = [];
  let paraMd = [];
  let listHtml = [];
  let listMd = [];
  let listType = null;

  const flushPara = () => {
    if (paraHtml.length) {
      htmlBlocks.push(`<p>${paraHtml.join(' ')}</p>`);
      mdBlocks.push(paraMd.join(' ').replace(/\s+/g, ' ').trim());
      paraHtml = [];
      paraMd = [];
    }
  };
  const flushList = () => {
    if (listHtml.length && listType) {
      const tag = listType === 'ol' ? 'ol' : 'ul';
      htmlBlocks.push(`<${tag}>${listHtml.map((x) => `<li>${x}</li>`).join('')}</${tag}>`);
      mdBlocks.push(listMd.join('\n'));
      listHtml = [];
      listMd = [];
      listType = null;
    }
  };

  const renderParts = (parts) => {
    const html = parts.map((p) => formatPdfRunHtml(p.str, p.style)).join(' ').replace(/\s+/g, ' ').trim();
    const md = parts.map((p) => formatPdfRunMd(p.str, p.style)).join(' ').replace(/\s+/g, ' ').trim();
    return { html, md };
  };

  let prevY = null;
  while (i < lines.length) {
    // Detect table: >= 2 consecutive rows with >= 2 separated cells
    const line = lines[i];
    if (line.cells.length >= 2) {
      let j = i;
      while (j < lines.length && lines[j].cells.length >= 2) j++;
      if (j - i >= 2) {
        flushPara();
        flushList();
        const tableRows = lines.slice(i, j);
        const colCount = Math.max(...tableRows.map((r) => r.cells.length));
        const bodyRowsHtml = tableRows.map((row, rIdx) => {
          const tag = rIdx === 0 ? 'th' : 'td';
          const tds = [];
          for (let c = 0; c < colCount; c++) {
            const cell = row.cells[c];
            tds.push(`<${tag}>${cell ? renderParts(cell.parts).html : ''}</${tag}>`);
          }
          return `<tr>${tds.join('')}</tr>`;
        });
        const thead = bodyRowsHtml[0];
        const tbody = bodyRowsHtml.slice(1).join('');
        htmlBlocks.push(`<div class="doc-table-wrap"><table><thead>${thead}</thead><tbody>${tbody}</tbody></table></div>`);

        const mdRows = tableRows.map((row) => {
          const cells = [];
          for (let c = 0; c < colCount; c++) {
            const cell = row.cells[c];
            cells.push(cell ? renderParts(cell.parts).md.replace(/\|/g, '/') : '');
          }
          return `| ${cells.join(' | ')} |`;
        });
        const sep = `| ${Array(colCount).fill('---').join(' | ')} |`;
        mdBlocks.push([mdRows[0], sep, ...mdRows.slice(1)].join('\n'));
        tableCount++;
        prevY = tableRows[tableRows.length - 1].y;
        i = j;
        continue;
      }
    }

    const rendered = renderParts(line.parts);
    const isHeading = line.fullText.length <= 120 && line.maxH >= medianH * 1.24;
    const isBullet = /^[•\-*▪▸]\s+/.test(line.fullText);
    const isOrdered = /^\d+[.)]\s+/.test(line.fullText);
    const gap = prevY === null ? 0 : prevY - line.y;

    if (isHeading) {
      flushPara();
      flushList();
      const tag = line.maxH >= medianH * 1.55 ? 'h2' : 'h3';
      htmlBlocks.push(`<${tag}>${escapeHtml(line.fullText)}</${tag}>`);
      mdBlocks.push(`${tag === 'h2' ? '##' : '###'} ${line.fullText}`);
      prevY = line.y;
      i++;
      continue;
    }

    if (isBullet || isOrdered) {
      flushPara();
      const nextType = isOrdered ? 'ol' : 'ul';
      if (listType && listType !== nextType) flushList();
      listType = nextType;
      const cleanTxt = line.fullText.replace(/^([•\-*▪▸]|\d+[.)])\s+/, '');
      listHtml.push(escapeHtml(cleanTxt));
      listMd.push(isOrdered ? line.fullText : `- ${cleanTxt}`);
      prevY = line.y;
      i++;
      continue;
    }

    flushList();
    if (prevY !== null && gap > line.maxH * 1.55) {
      flushPara();
    }
    paraHtml.push(rendered.html);
    paraMd.push(rendered.md);
    prevY = line.y;
    i++;
  }
  flushPara();
  flushList();

  return {
    html: htmlBlocks.join('\n'),
    md: mdBlocks.join('\n\n'),
    tables: tableCount,
  };
}

async function detectPdfPageHasGraphics(page, pdfjs) {
  try {
    const ops = await page.getOperatorList();
    const fnArray = ops?.fnArray || [];
    const OPS = pdfjs.OPS || {};
    const imgOps = new Set(
      [
        OPS.paintImageXObject,
        OPS.paintInlineImageXObject,
        OPS.paintImageMaskXObject,
        OPS.paintImageXObjectRepeat,
        OPS.paintFormXObjectBegin,
      ].filter((v) => typeof v === 'number')
    );
    return fnArray.some((fn) => imgOps.has(fn));
  } catch {
    return false;
  }
}

async function renderPdfPageSnapshot(page, maxWidth = 760) {
  try {
    const baseVp = page.getViewport({ scale: 1 });
    const scale = Math.min(2, Math.max(0.8, maxWidth / (baseVp.width || 600)));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const raw = canvas.toDataURL('image/jpeg', 0.72);
    return await compressEmbeddedImageDataUrl(raw, maxWidth, 38000);
  } catch {
    return '';
  }
}

export async function extractPdfRich(file) {
  const pdfjs = window.pdfjsLib;
  if (!pdfjs || typeof pdfjs.getDocument !== 'function') {
    throw new Error('Pustaka pembaca PDF belum siap. Muat ulang halaman dan coba lagi.');
  }
  if (pdfjs.GlobalWorkerOptions && !pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }

  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;

  const pageHtmlBlocks = [];
  const pageMdBlocks = [];
  let totalImages = 0;
  let totalTables = 0;
  let totalColumns = 0;
  const maxSnapshotPages = 8;

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = content.items || [];
    const styles = content.styles || {};

    const hasGraphics = await detectPdfPageHasGraphics(page, pdfjs);
    const splitX = detectPdfColumnSplit(items, viewport.width);

    let pageHtml = '';
    let pageMd = '';

    if (splitX !== null) {
      totalColumns++;
      const leftRaw = items.filter((it) => (it.transform?.[4] ?? 0) + (it.width || 0) * 0.5 < splitX);
      const rightRaw = items.filter((it) => (it.transform?.[4] ?? 0) + (it.width || 0) * 0.5 >= splitX);
      const leftRes = renderPdfLinesToBlocks(groupPdfItemsIntoLines(leftRaw, styles));
      const rightRes = renderPdfLinesToBlocks(groupPdfItemsIntoLines(rightRaw, styles));
      totalTables += leftRes.tables + rightRes.tables;
      pageHtml = `<div class="doc-columns"><div class="doc-col">${leftRes.html}</div><div class="doc-col">${rightRes.html}</div></div>`;
      pageMd = [leftRes.md, rightRes.md].filter(Boolean).join('\n\n');
    } else {
      const res = renderPdfLinesToBlocks(groupPdfItemsIntoLines(items, styles));
      totalTables += res.tables;
      pageHtml = res.html;
      pageMd = res.md;
    }

    // Sertakan snapshot visual halaman bila terdapat gambar/grafik/diagram atau halaman hasil scan!
    const isScannedOrVisual = hasGraphics || items.filter((it) => String(it.str || '').trim()).length < 8;
    if (isScannedOrVisual && pageNum <= maxSnapshotPages) {
      const snapUrl = await renderPdfPageSnapshot(page, 760);
      if (snapUrl) {
        totalImages++;
        const fig = `<figure class="pdf-page-snapshot"><img class="doc-img" src="${snapUrl}" alt="Visual halaman ${pageNum}" /><figcaption class="pdf-page-label">Tampilan halaman ${pageNum} (beserta gambar, kolom &amp; tata letak asli)</figcaption></figure>`;
        pageHtml = pageHtml ? `${fig}\n${pageHtml}` : fig;
      }
    }

    if (pageHtml) pageHtmlBlocks.push(pageHtml);
    if (pageMd) pageMdBlocks.push(pageMd);
  }

  const richHtml = sanitizeRichDocumentHtml(pageHtmlBlocks.join('\n<hr />\n'));
  const markdown = pageMdBlocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  const plainText = stripHtmlToPlainText(richHtml);
  const words = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;

  return {
    docType: 'PDF',
    richHtml,
    markdown,
    stats: {
      words,
      images: totalImages,
      tables: totalTables,
      columns: totalColumns,
      pages: pdf.numPages,
    },
  };
}

export async function extractPdfToMarkdown(file) {
  const res = await extractPdfRich(file);
  return res.markdown;
}

export async function extractDocumentRich(file) {
  if (!file) throw new Error('Pilih file terlebih dahulu.');
  if (file.size > MAX_EXTRACT_BYTES) {
    throw new Error(`Ukuran file (${formatFileSize(file.size)}) melebihi batas pembacaan otomatis 10 MB.`);
  }
  const docType = getShortDocType(file.type, file.name);
  if (docType === 'PDF') {
    return await extractPdfRich(file);
  }
  if (docType === 'DOCX') {
    return await extractDocxRich(file);
  }
  throw new Error('Format .doc (Word lama) belum mendukung ekstraksi otomatis. Simpan ulang sebagai .docx atau .pdf, atau tetap lampirkan file ini.');
}

export async function extractDocumentToMarkdown(file) {
  const res = await extractDocumentRich(file);
  return { docType: res.docType, markdown: res.markdown };
}

export function suggestTitleFromDocument(text, fileName = '') {
  const plain = stripHtmlToPlainText(text);
  const headingMatch = String(text || '').match(/<h[1-3][^>]*>([\s\S]{4,160}?)<\/h[1-3]>|^#{1,3}\s+(.{4,140})$/im);
  const rawHeading = headingMatch ? stripHtmlToPlainText(headingMatch[1] || headingMatch[2] || '') : '';
  if (rawHeading.length >= 4 && rawHeading.length <= 140) {
    return rawHeading.replace(/[*_`]/g, '').trim().slice(0, 180);
  }
  const firstLine = plain
    .split(/[.!?\n]/)
    .map((l) => l.trim())
    .find((l) => l.length >= 6 && l.length <= 120);
  if (firstLine) return firstLine.slice(0, 180);

  return String(fileName || '')
    .replace(/\.(pdf|docx?|PDF|DOCX?)$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

/* ----------------------------------------------------------------------------
   Author Profile & Admin Verification Helpers
---------------------------------------------------------------------------- */
export async function getAuthorProfile(uid) {
  if (!isFirebaseConfigured || !uid) return null;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
    return null;
  }
}

const publicAuthorCache = new Map();

export async function getPublicAuthorProfile(uid) {
  if (!isFirebaseConfigured || !uid) return null;
  if (publicAuthorCache.has(uid)) return publicAuthorCache.get(uid);
  try {
    const snap = await getDoc(doc(db, 'public_authors', uid));
    const result = snap.exists() ? { id: snap.id, ...snap.data() } : null;
    publicAuthorCache.set(uid, result);
    return result;
  } catch {
    return null;
  }
}

export async function syncPublicAuthorProfile(uid, data) {
  if (!isFirebaseConfigured || !uid) return;
  const fullName = String(data.fullName || 'Penulis').trim().slice(0, 120);
  const payload = {
    uid,
    fullName: fullName.length >= 2 ? fullName : 'Penulis',
    affiliation: String(data.affiliation || '').trim().slice(0, 150),
    bio: String(data.bio || '').trim().slice(0, 500),
    photoUrl: String(data.photoUrl || '').trim().slice(0, MAX_COVER_DATAURL_LEN),
    updatedAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'public_authors', uid), payload);
  publicAuthorCache.set(uid, { id: uid, ...payload });
}

export function renderAvatarInto(el, photoUrl, name) {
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

export async function hydrateCardAuthorAvatars(rootEl) {
  if (!rootEl || !isFirebaseConfigured) return;
  const slots = Array.from(rootEl.querySelectorAll('[data-author-uid]'));
  const uids = [...new Set(slots.map((el) => el.dataset.authorUid).filter(Boolean))];
  if (uids.length === 0) return;

  await Promise.all(
    uids.map(async (uid) => {
      const prof = await getPublicAuthorProfile(uid);
      if (!prof?.photoUrl) return;
      slots
        .filter((el) => el.dataset.authorUid === uid)
        .forEach((el) => {
          renderAvatarInto(el, prof.photoUrl, prof.fullName || el.dataset.authorName || 'Penulis');
        });
    })
  );
}

export function getWriterProfileUrl(article) {
  if (article?.authorUid) {
    return `./writer.html?uid=${encodeURIComponent(article.authorUid)}`;
  }
  const name = String(article?.authorName || '').trim();
  if (name) {
    return `./writer.html?name=${encodeURIComponent(name)}`;
  }
  return './index.html';
}

export async function ensureAuthorProfile(user, extra = {}) {
  if (!isFirebaseConfigured || !user?.uid) return null;
  const ref = doc(db, 'users', user.uid);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    const data = { id: existing.id, ...existing.data() };
    // Pastikan profil publik & foto selalu tersinkron bagi pembaca lain
    try {
      const pubSnap = await getDoc(doc(db, 'public_authors', user.uid));
      const bestPhoto = data.photoUrl || user.photoURL || '';
      if (!pubSnap.exists() || (!pubSnap.data()?.photoUrl && bestPhoto)) {
        await syncPublicAuthorProfile(user.uid, { ...data, photoUrl: bestPhoto });
      }
    } catch {
      // Abaikan jika sinkronisasi awal tertunda
    }
    return data;
  }

  const fullName = String(
    extra.fullName || user.displayName || (user.email ? user.email.split('@')[0] : 'Penulis')
  ).trim().slice(0, 120);

  const profileData = {
    uid: user.uid,
    email: String(user.email || '').trim().slice(0, 160),
    fullName: fullName.length >= 2 ? fullName : 'Penulis',
    affiliation: String(extra.affiliation || '').trim().slice(0, 150),
    bio: String(extra.bio || '').trim().slice(0, 500),
    phone: String(extra.phone || '').trim().slice(0, 120),
    photoUrl: String(extra.photoUrl || user.photoURL || '').trim().slice(0, MAX_COVER_DATAURL_LEN),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(ref, profileData);
  try {
    await syncPublicAuthorProfile(user.uid, profileData);
  } catch {
    // Abaikan jika gagal sinkronisasi awal
  }
  const fresh = await getDoc(ref);
  return fresh.exists() ? { id: fresh.id, ...fresh.data() } : profileData;
}

export async function checkIsAdminUser(user) {
  if (!user) return false;
  if (user.emailVerified && String(user.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  if (!isFirebaseConfigured || !user.uid) return false;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

/* ----------------------------------------------------------------------------
   Cover Image Upload & Compression Helpers (JPG / PNG / WebP -> <= 240 KB)
---------------------------------------------------------------------------- */
export const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_COVER_RAW_BYTES = 8 * 1024 * 1024; // 8 MB sumber sebelum kompresi
export const MAX_COVER_DATAURL_LEN = 320000; // ~235 KB binary (aman di dokumen Firestore)

export function compressCoverImageToDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file || !ALLOWED_IMAGE_MIMES.includes(file.type)) {
      reject(new Error('Format foto harus JPG, PNG, atau WebP.'));
      return;
    }
    if (file.size > MAX_COVER_RAW_BYTES) {
      reject(new Error('Ukuran foto sumber maksimal 8 MB.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File gambar rusak atau tidak didukung.'));
      img.onload = () => {
        const maxWidth = 1200;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser tidak mendukung pemrosesan gambar.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const preferredMime = file.type === 'image/png' ? 'image/jpeg' : 'image/webp';
        let dataUrl = canvas.toDataURL(preferredMime, 0.8);
        if (!dataUrl.startsWith('data:image/')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        }

        const qualities = [0.7, 0.58, 0.46, 0.35];
        for (const q of qualities) {
          if (dataUrl.length <= MAX_COVER_DATAURL_LEN) break;
          dataUrl = canvas.toDataURL('image/jpeg', q);
        }

        // Fallback perkecil dimensi jika masih melewati batas
        if (dataUrl.length > MAX_COVER_DATAURL_LEN) {
          const smallW = 860;
          const s = img.width > smallW ? smallW / img.width : 1;
          canvas.width = Math.max(1, Math.round(img.width * s));
          canvas.height = Math.max(1, Math.round(img.height * s));
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        }

        if (dataUrl.length > MAX_COVER_DATAURL_LEN) {
          reject(new Error('Foto masih terlalu besar setelah dikompresi. Gunakan foto lain yang lebih ringan.'));
          return;
        }

        const approxBytes = Math.round((dataUrl.length * 3) / 4);
        resolve({
          dataUrl,
          width: canvas.width,
          height: canvas.height,
          approxBytes,
          formatLabel: dataUrl.startsWith('data:image/webp') ? 'WebP' : 'JPEG',
        });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/* ----------------------------------------------------------------------------
   Sanitization & Safe Formatting Helpers
---------------------------------------------------------------------------- */
export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isSafeUrl(url) {
  if (!url) return false;
  const trimmed = String(url).trim();
  if (
    trimmed.startsWith('./') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/svg+xml;') ||
    /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed)
  ) {
    return true;
  }
  try {
    const parsed = new URL(trimmed, window.location.origin);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeExternalUrl(url) {
  if (!url) return '';
  const trimmed = String(url).trim();
  if (!isSafeUrl(trimmed)) return '';
  return trimmed;
}

export function renderSafeMarkdown(contentText) {
  const raw = String(contentText || '');
  if (!raw.trim()) return '';

  // Jika isi sudah berupa HTML terformat kaya (gambar, tabel, kolom, dsb.), sanitasi langsung tanpa merusak struktur!
  if (isRichHtmlContent(raw)) {
    return sanitizeRichDocumentHtml(raw);
  }

  const markedLib = window.marked;
  let html = '';

  if (markedLib && typeof markedLib.parse === 'function') {
    html = markedLib.parse(raw, { breaks: true, gfm: true });
  } else {
    html = raw
      .split(/\n{2,}/)
      .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
      .join('');
  }

  return sanitizeRichDocumentHtml(html);
}

export function estimateReadingTime(text) {
  const plain = stripHtmlToPlainText(text);
  const words = plain
    .split(/\s+/)
    .filter(Boolean).length;
  const mins = Math.max(1, Math.ceil(words / 200));
  return `${mins} mnt`;
}

export function buildExcerpt(article, maxLen = 140) {
  if (article.excerpt && String(article.excerpt).trim()) {
    return stripHtmlToPlainText(article.excerpt);
  }
  const plain = stripHtmlToPlainText(article.content || '');
  if (plain.length <= maxLen) return plain;
  return `${plain.slice(0, maxLen).replace(/\s+\S*$/, '')}…`;
}

export function toMillis(val) {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const t = Date.parse(val);
    return Number.isNaN(t) ? 0 : t;
  }
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val.seconds === 'number') return val.seconds * 1000;
  return 0;
}

export function formatDateID(val) {
  const ms = toMillis(val);
  if (!ms) return 'Baru saja';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(ms));
}

export function getStatusLabel(status) {
  switch (status) {
    case 'published':
      return 'Terbit';
    case 'revision':
      return 'Perlu Revisi';
    case 'rejected':
      return 'Ditolak';
    default:
      return 'Menunggu Kurasi';
  }
}

export function getInitials(name) {
  const parts = String(name || 'TR')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'TR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatWhatsAppNumber(raw) {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  return digits || DEFAULT_PORTAL_CONFIG.editorWhatsApp;
}

/* ----------------------------------------------------------------------------
   Theme Lock (Light Mode Only)
---------------------------------------------------------------------------- */
export function initTheme() {
  applyTheme('light');
}

export function applyTheme() {
  document.documentElement.classList.remove('dark');
  document.documentElement.setAttribute('data-theme', 'light');
  try {
    localStorage.removeItem(THEME_KEY);
  } catch {
    // ignore storage errors
  }
}

export function toggleTheme() {
  applyTheme('light');
}

/* ----------------------------------------------------------------------------
   Toast Notification
---------------------------------------------------------------------------- */
let toastTimer = null;
export function showToast(message) {
  let el = document.getElementById('tr-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'tr-toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
  }, 2800);
}

/* ----------------------------------------------------------------------------
   Portal Config Loader (Firestore `settings/config` + Fallback Default)
---------------------------------------------------------------------------- */
let cachedConfig = null;
export async function loadPortalConfig() {
  if (cachedConfig) return cachedConfig;
  if (!isFirebaseConfigured) {
    cachedConfig = { ...DEFAULT_PORTAL_CONFIG, categories: [...DEFAULT_PORTAL_CONFIG.categories] };
    return cachedConfig;
  }
  try {
    const snap = await getDoc(doc(db, 'settings', 'config'));
    if (snap.exists()) {
      const data = snap.data();
      const rawCats = Array.isArray(data.categories) ? data.categories.filter(Boolean) : [];
      const hasLegacyCats = rawCats.some((c) => /^Teks\s+/i.test(String(c).trim()));
      cachedConfig = {
        siteName: data.siteName || DEFAULT_PORTAL_CONFIG.siteName,
        tagline: data.tagline || DEFAULT_PORTAL_CONFIG.tagline,
        editorWhatsApp: formatWhatsAppNumber(data.editorWhatsApp || DEFAULT_PORTAL_CONFIG.editorWhatsApp),
        categories:
          rawCats.length > 0 && !hasLegacyCats
            ? rawCats
            : [...DEFAULT_PORTAL_CONFIG.categories],
      };
      return cachedConfig;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'settings/config');
  }
  cachedConfig = { ...DEFAULT_PORTAL_CONFIG, categories: [...DEFAULT_PORTAL_CONFIG.categories] };
  return cachedConfig;
}

export function clearConfigCache() {
  cachedConfig = null;
}

/* ----------------------------------------------------------------------------
   Shared Header & Footer (Left Masthead Logo + Sticky Scrolling Category Nav)
---------------------------------------------------------------------------- */
let stickyNavCleanup = null;

export function renderPublicChrome({ activeNav = 'home', config = DEFAULT_PORTAL_CONFIG, searchValue = '', onSearch = null } = {}) {
  const headerSlot = document.getElementById('site-header');
  if (headerSlot) {
    if (typeof stickyNavCleanup === 'function') {
      stickyNavCleanup();
      stickyNavCleanup = null;
    }

    const rubricLinks = PRIMARY_NAV_RUBRICS.map((r) => {
      const active = activeNav === r.category ? 'active' : '';
      return `<a class="top-nav-link ${active}" href="./category.html?cat=${encodeURIComponent(r.category)}">${escapeHtml(r.label)}</a>`;
    }).join('');

    const drawerLinks = [
      { label: 'Home', href: './index.html', active: activeNav === 'home' },
      ...PRIMARY_NAV_RUBRICS.map((r) => ({
        label: r.label,
        href: `./category.html?cat=${encodeURIComponent(r.category)}`,
        active: activeNav === r.category,
      })),
    ]
      .map(
        (item, idx) =>
          `<a class="drawer-nav-link ${item.active ? 'active' : ''}" style="--stagger:${idx}" href="${item.href}">${escapeHtml(item.label)}</a>`
      )
      .join('');

    headerSlot.innerHTML = `
      <div class="top-utility-bar">
        <div class="container top-utility-inner">
          <div class="social-links" aria-label="Aksi cepat Teras Redaksi">
            <button type="button" class="social-circle tone-slate" data-share-site="copy" aria-label="Salin tautan portal" title="Salin tautan portal">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
            </button>
            <a class="social-circle tone-navy" href="./submit.html" aria-label="Kirim naskah baru" title="Kirim naskah baru">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </a>
            <a class="social-circle tone-gold" href="./status.html" aria-label="Cek status naskah" title="Cek status naskah">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
            </a>
          </div>
          <div class="masthead-search">
            <form class="search-form" id="global-search-form" role="search">
              <label for="global-search-input" class="sr-only">Cari judul atau penulis</label>
              <input id="global-search-input" class="search-input" type="search" placeholder="Cari judul atau penulis..." value="${escapeHtml(searchValue)}" autocomplete="off" />
              <button type="submit" class="search-btn" aria-label="Cari">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              </button>
            </form>
          </div>
          <div class="top-nav-actions">
            <a class="top-nav-author-btn ${activeNav === 'author' ? 'active' : ''}" id="nav-author-link" href="./author.html">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M20 21a8 8 0 0 0-16 0"/></svg>
              <span id="nav-author-label">Masuk / Akun</span>
            </a>
          </div>
        </div>
      </div>

      <header class="masthead">
        <div class="container masthead-left-row">
          <a href="./index.html" class="brand-logo-link brand-lockup" aria-label="${escapeHtml(config.siteName)} — Home">
            <img
              src="${LOGO_URL}"
              alt="Logo ${escapeHtml(config.siteName)}"
              class="brand-logo-img"
              onerror="this.style.display='none';"
            />
            <span class="brand-lockup-text"><strong>Teras</strong> <span>Redaksi</span></span>
          </a>
        </div>
      </header>

      <div class="sticky-nav-slot" id="sticky-nav-slot">
        <nav class="top-nav" id="sticky-category-nav" aria-label="Navigasi kategori">
          <div class="container top-nav-inner">
            <a href="./index.html" class="sticky-brand-link" aria-label="${escapeHtml(config.siteName)} — Home">
              <img
                src="${LOGO_URL}"
                alt="Logo ${escapeHtml(config.siteName)}"
                class="sticky-brand-img"
                onerror="this.style.display='none';"
              />
              <span class="sticky-brand-text"><strong>Teras</strong> <span>Redaksi</span></span>
            </a>
            <div class="top-nav-links">
              <a class="top-nav-link ${activeNav === 'home' ? 'active' : ''}" href="./index.html">Home</a>
              ${rubricLinks}
            </div>
            <div class="sticky-nav-right">
              <a href="./submit.html" class="sticky-action-btn" aria-label="Kirim naskah" title="Kirim naskah">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
              </a>
              <a href="./author.html" class="sticky-action-btn" aria-label="Akun penulis" title="Akun penulis">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M20 21a8 8 0 0 0-16 0"/></svg>
              </a>
            </div>
            <button
              type="button"
              id="nav-hamburger-btn"
              class="nav-hamburger-btn"
              aria-label="Buka menu kategori"
              aria-expanded="false"
              aria-controls="nav-mobile-drawer"
            >
              <span class="hamburger-box" aria-hidden="true">
                <span class="hamburger-line"></span>
                <span class="hamburger-line"></span>
                <span class="hamburger-line"></span>
              </span>
              <span class="hamburger-label">Menu</span>
            </button>
          </div>

          <div class="nav-mobile-drawer" id="nav-mobile-drawer" aria-hidden="true">
            <div class="nav-mobile-drawer-inner">
              <div class="container nav-drawer-content">
                <div class="nav-drawer-links">
                  ${drawerLinks}
                </div>
                <div class="nav-drawer-actions">
                  <a href="./submit.html" class="nav-drawer-action-btn">Kirim Naskah</a>
                  <a href="./status.html" class="nav-drawer-action-btn">Cek Status</a>
                  <a href="./author.html" class="nav-drawer-action-btn">Masuk / Akun</a>
                </div>
              </div>
            </div>
          </div>
        </nav>
      </div>
      <div class="nav-drawer-backdrop" id="nav-drawer-backdrop" aria-hidden="true"></div>
    `;

    applyTheme('light');

    const copyBtn = headerSlot.querySelector('[data-share-site="copy"]');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(window.location.origin + window.location.pathname.replace(/[^/]*$/, 'index.html'));
          showToast('Tautan portal berhasil disalin.');
        } catch {
          showToast('Tidak dapat menyalin tautan secara otomatis.');
        }
      });
    }

    const searchForm = document.getElementById('global-search-form');
    const searchInput = document.getElementById('global-search-input');
    if (searchForm && searchInput) {
      searchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = searchInput.value.trim();
        if (typeof onSearch === 'function') {
          onSearch(q);
        } else {
          window.location.href = q ? `./index.html?q=${encodeURIComponent(q)}` : './index.html';
        }
      });
      if (typeof onSearch === 'function') {
        searchInput.addEventListener('input', () => {
          onSearch(searchInput.value.trim());
        });
      }
    }

    // Sticky navigation pinning + smooth overflow-driven hamburger menu
    const navSlot = document.getElementById('sticky-nav-slot');
    const navEl = document.getElementById('sticky-category-nav');
    const navInner = navEl ? navEl.querySelector('.top-nav-inner') : null;
    const linksEl = navEl ? navEl.querySelector('.top-nav-links') : null;
    const hamburgerBtn = document.getElementById('nav-hamburger-btn');
    const drawerEl = document.getElementById('nav-mobile-drawer');
    const backdropEl = document.getElementById('nav-drawer-backdrop');

    if (navSlot && navEl && navInner && linksEl) {
      let isDrawerOpen = false;

      const getBarHeight = () => {
        return Math.max(navInner.offsetHeight + 2, 48);
      };

      const setDrawerOpen = (open) => {
        isDrawerOpen = Boolean(open);
        navEl.classList.toggle('is-drawer-open', isDrawerOpen);
        if (hamburgerBtn) {
          hamburgerBtn.classList.toggle('is-open', isDrawerOpen);
          hamburgerBtn.setAttribute('aria-expanded', isDrawerOpen ? 'true' : 'false');
          hamburgerBtn.setAttribute('aria-label', isDrawerOpen ? 'Tutup menu kategori' : 'Buka menu kategori');
        }
        if (drawerEl) {
          drawerEl.classList.toggle('is-open', isDrawerOpen);
          drawerEl.setAttribute('aria-hidden', isDrawerOpen ? 'false' : 'true');
        }
        if (backdropEl) {
          backdropEl.classList.toggle('is-open', isDrawerOpen);
          backdropEl.setAttribute('aria-hidden', isDrawerOpen ? 'false' : 'true');
        }
      };

      const checkOverflow = () => {
        const wasCollapsed = navEl.classList.contains('is-nav-collapsed');
        if (wasCollapsed) navEl.classList.remove('is-nav-collapsed');

        const overflows =
          linksEl.scrollWidth > linksEl.clientWidth + 2 ||
          navInner.scrollWidth > navInner.clientWidth + 2;

        if (overflows) {
          navEl.classList.add('is-nav-collapsed');
        } else {
          navEl.classList.remove('is-nav-collapsed');
          if (isDrawerOpen) setDrawerOpen(false);
        }
      };

      const updateStickyNav = () => {
        const slotRect = navSlot.getBoundingClientRect();
        const shouldStick = slotRect.top <= 0;
        let stateChanged = false;

        if (shouldStick) {
          if (!navEl.classList.contains('is-stuck')) {
            navSlot.style.minHeight = `${getBarHeight()}px`;
            navEl.classList.add('is-stuck');
            stateChanged = true;
          }
        } else {
          if (navEl.classList.contains('is-stuck')) {
            navEl.classList.remove('is-stuck');
            navSlot.style.minHeight = '';
            stateChanged = true;
          }
        }

        if (stateChanged) {
          checkOverflow();
          if (navEl.classList.contains('is-stuck')) {
            navSlot.style.minHeight = `${getBarHeight()}px`;
          }
        }
      };

      const onResize = () => {
        checkOverflow();
        if (navEl.classList.contains('is-stuck')) {
          navSlot.style.minHeight = `${getBarHeight()}px`;
        }
        updateStickyNav();
      };

      const onHamburgerClick = () => {
        setDrawerOpen(!isDrawerOpen);
      };

      const onBackdropClick = () => {
        if (isDrawerOpen) setDrawerOpen(false);
      };

      const onKeyDown = (e) => {
        if (e.key === 'Escape' && isDrawerOpen) {
          setDrawerOpen(false);
          if (hamburgerBtn) hamburgerBtn.focus();
        }
      };

      const onDrawerLinkClick = () => {
        setDrawerOpen(false);
      };

      if (hamburgerBtn) hamburgerBtn.addEventListener('click', onHamburgerClick);
      if (backdropEl) backdropEl.addEventListener('click', onBackdropClick);
      document.addEventListener('keydown', onKeyDown);
      if (drawerEl) {
        drawerEl.querySelectorAll('a').forEach((link) => {
          link.addEventListener('click', onDrawerLinkClick);
        });
      }

      window.addEventListener('scroll', updateStickyNav, { passive: true });
      window.addEventListener('resize', onResize, { passive: true });

      let ro = null;
      if (typeof ResizeObserver === 'function') {
        ro = new ResizeObserver(() => {
          checkOverflow();
          if (navEl.classList.contains('is-stuck')) {
            navSlot.style.minHeight = `${getBarHeight()}px`;
          }
        });
        ro.observe(navSlot);
      }

      if (document.fonts && typeof document.fonts.ready?.then === 'function') {
        document.fonts.ready.then(() => {
          checkOverflow();
        });
      }

      updateStickyNav();
      checkOverflow();

      stickyNavCleanup = () => {
        window.removeEventListener('scroll', updateStickyNav);
        window.removeEventListener('resize', onResize);
        document.removeEventListener('keydown', onKeyDown);
        if (hamburgerBtn) hamburgerBtn.removeEventListener('click', onHamburgerClick);
        if (backdropEl) backdropEl.removeEventListener('click', onBackdropClick);
        if (drawerEl) {
          drawerEl.querySelectorAll('a').forEach((link) => {
            link.removeEventListener('click', onDrawerLinkClick);
          });
        }
        if (ro) ro.disconnect();
      };
    }
  }

  const footerSlot = document.getElementById('site-footer');
  if (footerSlot) {
    footerSlot.innerHTML = `
      <footer class="site-footer">
        <div class="container">
          <a href="./index.html" class="footer-logo-wrap brand-lockup brand-lockup-footer" aria-label="${escapeHtml(config.siteName)}">
            <img src="${LOGO_URL}" alt="Logo ${escapeHtml(config.siteName)}" class="footer-logo-img" onerror="this.style.display='none';" />
            <span class="brand-lockup-text"><strong>Teras</strong> <span>Redaksi</span></span>
          </a>
          <div class="footer-links">
            <button type="button" id="open-about-btn">Tentang</button>
            <a href="./submit.html">Kirim Naskah</a>
            <a href="./author.html">Akun Penulis</a>
            <a href="./status.html">Cek Status</a>
            <a href="./category.html?cat=${encodeURIComponent('Kota & Nasional')}">Kota &amp; Nasional</a>
          </div>
          <div class="footer-bottom">
            <span>&copy; ${new Date().getFullYear()} ${escapeHtml(config.siteName)}. Seluruh hak cipta dilindungi.</span>
          </div>
        </div>
      </footer>
      <button type="button" id="back-to-top-btn" class="back-to-top" aria-label="Kembali ke atas" title="Kembali ke atas">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>
      </button>
    `;

    const aboutBtn = document.getElementById('open-about-btn');
    if (aboutBtn) {
      aboutBtn.addEventListener('click', () => openAboutModal(config));
    }

    const btt = document.getElementById('back-to-top-btn');
    if (btt) {
      btt.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
      window.addEventListener(
        'scroll',
        () => {
          btt.classList.toggle('visible', window.scrollY > 320);
        },
        { passive: true }
      );
    }
  }

  // Sinkronkan label akun penulis di navbar berdasarkan status login
  const authorLabel = document.getElementById('nav-author-label');
  if (authorLabel && isFirebaseConfigured) {
    onAuthStateChanged(auth, (user) => {
      if (user) {
        const display = user.displayName || (user.email ? user.email.split('@')[0] : 'Dasbor');
        const firstWord = String(display).trim().split(/\s+/)[0].slice(0, 14);
        authorLabel.textContent = firstWord || 'Dasbor';
        const link = document.getElementById('nav-author-link');
        if (link) link.title = `Dasbor Penulis — ${user.displayName || user.email || ''}`;
      } else {
        authorLabel.textContent = 'Masuk / Akun';
      }
    });
  }
}

function openAboutModal(config) {
  const existing = document.getElementById('about-modal');
  if (existing) existing.remove();

  const backdrop = document.createElement('div');
  backdrop.id = 'about-modal';
  backdrop.className = 'modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'about-modal-title');
  backdrop.innerHTML = `
    <div class="modal-panel">
      <div class="modal-header">
        <h2 class="modal-title" id="about-modal-title">Tentang ${escapeHtml(config.siteName)}</h2>
        <button type="button" class="modal-close" id="close-about-modal" aria-label="Tutup">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <p>${escapeHtml(config.tagline)}.</p>
      <p style="margin-top: 12px;">
        Portal ini menerima naskah dari pelajar, mahasiswa, pendidik, peneliti, dan penulis independen dalam 27 rubrik terkurasi—baik ditulis langsung dalam format Markdown maupun diunggah sebagai file PDF / Word (khususnya untuk berita dan laporan).
      </p>
      <p style="margin-top: 12px;">
        Setiap kiriman memperoleh kode pelacakan unik berformat <code>TR-YYYYMMDD-XXXX</code> agar kontributor dapat memantau proses penyuntingan tanpa membagikan data kontak pribadi ke ruang publik.
      </p>
      <div style="margin-top: 22px; display: flex; gap: 10px; flex-wrap: wrap;">
        <a class="btn btn-primary" href="./submit.html">Kirim Naskah</a>
        <a class="btn btn-outline" href="./status.html">Cek Status Naskah</a>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const close = () => backdrop.remove();
  backdrop.querySelector('#close-about-modal').addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  document.addEventListener(
    'keydown',
    function onKey(e) {
      if (e.key === 'Escape') {
        close();
        document.removeEventListener('keydown', onKey);
      }
    },
    { once: true }
  );
}

/* ----------------------------------------------------------------------------
   Article Card HTML Builder (Matches Reference Layout Anatomy)
---------------------------------------------------------------------------- */
export function buildArticleCardHtml(article, variant = 'compact') {
  const href = `./article.html?id=${encodeURIComponent(article.id)}`;
  const catHref = `./category.html?cat=${encodeURIComponent(article.category || 'Lainnya')}`;
  const cover = normalizeExternalUrl(article.coverUrl);
  const titleSafe = escapeHtml(article.title || 'Tanpa Judul');
  const catSafe = escapeHtml(article.category || 'Lainnya');
  const authorSafe = escapeHtml(article.authorName || 'Kontributor');
  const dateSafe = escapeHtml(formatDateID(article.publishedAt || article.createdAt));
  const readTime = escapeHtml(estimateReadingTime(article.content || article.excerpt || ''));
  const excerptSafe = escapeHtml(buildExcerpt(article, variant === 'featured' ? 165 : 115));
  const rawViews = Math.max(0, Math.floor(Number(article.views) || 0));
  const viewsFormatted = escapeHtml(formatViewCount(rawViews));

  const docTypeBadge = article.hasAttachment || article.attachmentUrl
    ? `<span class="card-doc-badge">${escapeHtml(getShortDocType(article.attachmentType, article.attachmentName))}</span>`
    : '';

  const mediaHtml = cover
    ? `<img src="${escapeHtml(cover)}" alt="${titleSafe}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
       <div class="card-media-fallback" style="display:none;"><span>${titleSafe}</span></div>`
    : `<div class="card-media-fallback"><span>${titleSafe}</span></div>`;

  return `
    <article class="article-card card-${variant}">
      <div class="card-media-wrap">
        <a class="card-media-link" href="${href}" aria-label="Baca ${titleSafe}">
          <div class="card-media">${mediaHtml}</div>
        </a>
        <div class="card-badge-row">
          <a class="card-category-badge" href="${catHref}">${catSafe}</a>
          ${docTypeBadge}
        </div>
      </div>
      <div class="card-body">
        <h3 class="card-title"><a href="${href}">${titleSafe}</a></h3>
        <div class="card-meta">
          <span class="card-meta-item">
            <span class="card-author-mini-avatar" ${article.authorUid ? `data-author-uid="${escapeHtml(article.authorUid)}"` : ''} data-author-name="${authorSafe}" aria-hidden="true">${escapeHtml(getInitials(article.authorName))}</span>
            <a class="card-author-link" href="${getWriterProfileUrl(article)}">${authorSafe}</a>
          </span>
          <span class="card-meta-item">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
            <span>${dateSafe}</span>
          </span>
          <span class="card-meta-item tabular-nums" title="${rawViews.toLocaleString('id-ID')} pengunjung">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
            <span>${viewsFormatted}</span>
          </span>
          ${variant === 'featured' ? `<span class="card-meta-item">· ${readTime}</span>` : ''}
        </div>
        ${variant !== 'compact' ? `<p class="card-excerpt">${excerptSafe}</p>` : ''}
      </div>
    </article>
  `;
}

export function formatViewCount(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n >= 1000000) return `${(n / 1000000).toFixed(1).replace(/\.0$/, '').replace('.', ',')} jt`;
  if (n >= 10000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '').replace('.', ',')} rb`;
  return new Intl.NumberFormat('id-ID').format(n);
}
