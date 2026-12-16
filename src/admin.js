import { createClient } from '@supabase/supabase-js';
import logoUrl from '../assets/cspl-2027-logo.png';
import { config, supabaseConfigured } from './supabase-config.js';
import { buildPlayerWorkbook } from './excel-report.js';
import { buildPlayerReportHtml } from './player-report-pdf.js';
import { buildPlayerReportWordDocument } from './player-report-word.js';

const BUCKET = 'player-photos';
const supabase = supabaseConfigured
  ? createClient(config.supabaseUrl, config.supabaseAnonKey)
  : null;
const loginPanel = document.getElementById('loginPanel');
const dashboard = document.getElementById('dashboard');
const loginForm = document.getElementById('loginForm');
const loginNotice = document.getElementById('loginNotice');
const dashboardNotice = document.getElementById('dashboardNotice');
const registrationRows = document.getElementById('registrationRows');
const emptyState = document.getElementById('emptyState');
const searchInput = document.getElementById('searchInput');
const statusFilter = document.getElementById('statusFilter');
const selectAll = document.getElementById('selectAll');
const selectedIds = new Set();
let records = [];
let photoUrls = new Map();
let paymentScreenshotUrls = new Map();
let busy = false;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function displayDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function setNotice(message, isError = false, target = dashboardNotice) {
  target.textContent = message;
  target.classList.toggle('error', isError);
  target.classList.toggle('success', !isError && Boolean(message));
}

function currentRows() {
  const search = searchInput.value.trim().toLocaleLowerCase();
  const status = statusFilter.value;
  return records.filter(record => {
    const matchesStatus = status === 'all' || record.payment_status === status;
    const matchesSearch = !search
      || record.name.toLocaleLowerCase().includes(search)
      || record.whatsapp.includes(search);
    return matchesStatus && matchesSearch;
  });
}

function updateSummary() {
  const count = status => records.filter(record => record.payment_status === status).length;
  document.getElementById('totalCount').textContent = String(records.length);
  document.getElementById('awaitingPaymentCount').textContent = String(count('awaiting_payment'));
  document.getElementById('pendingCount').textContent = String(count('verification_pending'));
  const verified = count('verified');
  document.getElementById('verifiedCount').textContent = String(verified);
  document.getElementById('verifiedAmount').textContent = String(verified * 100);
  document.getElementById('rejectedCount').textContent = String(count('rejected'));
}

function renderRows() {
  const rows = currentRows();
  registrationRows.innerHTML = rows.map(record => {
    const id = escapeHtml(record.id);
    const photoUrl = photoUrls.get(record.id);
    const paymentScreenshotUrl = paymentScreenshotUrls.get(record.id);
    const state = escapeHtml(record.payment_status);
    const statusText = escapeHtml(readableStatus(record.payment_status));
    const batting = record.batting_hand;
    const bowling = formatBowling(record);
    const verifiedAt = record.approved_at ? `<span class="subline">Verified: ${escapeHtml(displayDate(record.approved_at))}</span>` : '';
    const confirmationRequestedAt = record.payment_confirmation_requested_at
      ? `<span class="subline">Confirmation requested: ${escapeHtml(displayDate(record.payment_confirmation_requested_at))}</span>`
      : '';
    return `<tr>
      <td class="select-column"><input class="row-select" type="checkbox" data-id="${id}" ${selectedIds.has(record.id) ? 'checked' : ''} aria-label="Select ${escapeHtml(record.name)}"></td>
      <td>${photoUrl ? `<img src="${escapeHtml(photoUrl)}" alt="Player photo" width="58" height="58">` : '<span>Photo unavailable</span>'}</td>
      <td><span class="player-name">${escapeHtml(record.name)}</span><span class="subline">Reference: ${id}</span><span class="subline">${escapeHtml(record.registration_id || 'Final Registration ID after payment verification')}</span><details class="details"><summary>संपूर्ण माहिती</summary><div>वय: ${escapeHtml(record.age)}<br>पत्ता: ${escapeHtml(record.address)}<br>फलंदाजी: ${escapeHtml(batting)}<br>गोलंदाजी: ${escapeHtml(bowling)}<br>किट आकार: ${escapeHtml(record.kit_size)}<br>नोंदणी: ${escapeHtml(displayDate(record.registered_at))}${confirmationRequestedAt}${verifiedAt}</div></details></td>
      <td>${escapeHtml(record.whatsapp)}</td>
      <td>${escapeHtml(record.role)}<span class="subline">${escapeHtml(batting)}</span><span class="subline">${escapeHtml(bowling)} · ${escapeHtml(record.kit_size)}</span></td>
      <td><span class="status ${state}">${statusText}</span>${paymentScreenshotUrl ? `<a class="payment-evidence-link" href="${escapeHtml(paymentScreenshotUrl)}" target="_blank" rel="noopener noreferrer">View payment screenshot</a>` : ''}</td>
      <td>${escapeHtml(displayDate(record.registered_at))}</td>
      <td><div class="row-actions">
        ${record.payment_status === 'verification_pending' ? `<button class="btn" type="button" data-action="verified" data-id="${id}">Approve payment</button><button class="btn danger" type="button" data-action="rejected" data-id="${id}">Reject</button>` : ''}
      </div></td>
    </tr>`;
  }).join('');
  emptyState.hidden = rows.length > 0;
  const visibleSelected = rows.filter(record => selectedIds.has(record.id)).length;
  selectAll.checked = rows.length > 0 && visibleSelected === rows.length;
  selectAll.indeterminate = visibleSelected > 0 && visibleSelected < rows.length;
  document.getElementById('exportHint').textContent = selectedIds.size
    ? `${selectedIds.size} निवडलेल्या नोंदी निर्यात होतील.`
    : `${rows.length} फिल्टर केलेल्या नोंदी निर्यात होतील.`;
}

async function loadRegistrations() {
  if (!supabase || busy) return;
  busy = true;
  dashboard.classList.add('loading');
  setNotice('नोंदी सुरक्षितपणे लोड करत आहोत…');
  try {
    const pageSize = 500;
    records = [];
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from('registrations')
        .select('id, registration_id, name, age, address, whatsapp, role, batting_hand, bowling_type, bowling_arm, kit_size, photo_path, photo_url, payment_screenshot_path, payment_status, registered_at, payment_confirmation_requested_at, approved_at')
        .order('registered_at', { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      records.push(...data);
      if (data.length < pageSize) break;
    }
    for (const id of selectedIds) {
      if (!records.some(record => record.id === id)) selectedIds.delete(id);
    }
    photoUrls = new Map();
    paymentScreenshotUrls = new Map();
    if (records.length) {
      for (let offset = 0; offset < records.length; offset += 100) {
        const batch = records.slice(offset, offset + 100);
        const { data: signedPhotos, error: photoError } = await supabase.storage
          .from(BUCKET)
          .createSignedUrls(batch.map(record => record.photo_path), 600);
        if (photoError) throw photoError;
        const unavailable = signedPhotos.find(photo => photo.error || !photo.signedUrl);
        if (unavailable) throw new Error(`खेळाडूचा फोटो लोड करता आला नाही: ${unavailable.path || 'unknown file'}`);
        signedPhotos.forEach((photo, index) => photoUrls.set(batch[index].id, photo.signedUrl));
      }
      const recordsWithScreenshots = records.filter(record => record.payment_screenshot_path);
      for (let offset = 0; offset < recordsWithScreenshots.length; offset += 100) {
        const batch = recordsWithScreenshots.slice(offset, offset + 100);
        const { data: signedScreenshots, error: screenshotError } = await supabase.storage
          .from('payment-screenshots')
          .createSignedUrls(batch.map(record => record.payment_screenshot_path), 600);
        if (screenshotError) throw screenshotError;
        const unavailable = signedScreenshots.find(screenshot => screenshot.error || !screenshot.signedUrl);
        if (unavailable) {
          throw new Error(`पेमेंट स्क्रीनशॉट लोड करता आला नाही: ${unavailable.path || 'unknown file'}`);
        }
        signedScreenshots.forEach((screenshot, index) => {
          paymentScreenshotUrls.set(batch[index].id, screenshot.signedUrl);
        });
      }
    }
    updateSummary();
    renderRows();
    setNotice('');
  } catch (error) {
    setNotice(`नोंदी लोड करता आल्या नाहीत: ${error.message}`, true);
  } finally {
    busy = false;
    dashboard.classList.remove('loading');
  }
}

async function checkAdmin(user) {
  const { data, error } = await supabase.rpc('is_cspl_admin');
  if (error) throw error;
  if (data !== true) {
    await supabase.auth.signOut();
    throw new Error('या Supabase खात्याला Admin परवानगी नाही.');
  }
  loginPanel.hidden = true;
  dashboard.hidden = false;
  setNotice(`Signed in as ${user.email || 'administrator'}.`);
  await loadRegistrations();
}

if (!supabase) {
  loginNotice.textContent = 'Supabase URL / publishable anon key सेट नाहीत. Setup instructions पाहा.';
  document.getElementById('loginButton').disabled = true;
}

loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!supabase) return;
  const loginButton = document.getElementById('loginButton');
  loginButton.disabled = true;
  loginNotice.textContent = 'साइन इन करत आहोत…';
  try {
    const form = new FormData(loginForm);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: String(form.get('email')).trim(),
      password: String(form.get('password')),
    });
    if (error) throw error;
    await checkAdmin(data.user);
    loginForm.reset();
  } catch (error) {
    loginNotice.textContent = error.message || 'साइन इन करता आले नाही.';
  } finally {
    loginButton.disabled = false;
  }
});

async function resumeAdminSession() {
  if (!supabase) return;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (data.session?.user) await checkAdmin(data.session.user);
  } catch (error) {
    loginNotice.textContent = error.message || 'Admin session तपासता आली नाही.';
  }
}

document.getElementById('signOutButton').addEventListener('click', async () => {
  const { error } = await supabase.auth.signOut();
  if (error) {
    setNotice(`Sign out करता आले नाही: ${error.message}`, true);
    return;
  }
  dashboard.hidden = true;
  loginPanel.hidden = false;
  records = [];
  photoUrls.clear();
  selectedIds.clear();
});

async function changePaymentStatus(id, status) {
  const record = records.find(item => item.id === id);
  if (!record) return;
  const isVerified = status === 'verified';
  const verb = isVerified ? 'मंजूर' : 'नाकार';
  if (!window.confirm(`${record.name} यांचे पेमेंट ${verb} करायचे? मंजुरीपूर्वी UPI खात्याचे विवरण तपासा.`)) return;
  setNotice('पेमेंट स्थिती अपडेट करत आहोत…');
  try {
    const { error } = await supabase.rpc('set_registration_payment_status', {
      p_registration_id: id,
      p_status: status,
    });
    if (error) throw error;
    setNotice(isVerified
      ? 'पेमेंट मंजूर. अंतिम Registration ID तयार झाला.'
      : 'पेमेंट पडताळणी नाकारली.', false);
    await loadRegistrations();
  } catch (error) {
    setNotice(`स्थिती बदलता आली नाही: ${error.message}`, true);
  }
}

searchInput.addEventListener('input', renderRows);
statusFilter.addEventListener('change', renderRows);
document.getElementById('refreshButton').addEventListener('click', loadRegistrations);
selectAll.addEventListener('change', () => {
  currentRows().forEach(record => {
    if (selectAll.checked) selectedIds.add(record.id);
    else selectedIds.delete(record.id);
  });
  renderRows();
});
registrationRows.addEventListener('change', event => {
  if (!event.target.matches('.row-select')) return;
  if (event.target.checked) selectedIds.add(event.target.dataset.id);
  else selectedIds.delete(event.target.dataset.id);
  renderRows();
});
registrationRows.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (button) changePaymentStatus(button.dataset.id, button.dataset.action);
});

function selectedRecords() {
  if (selectedIds.size) return records.filter(record => selectedIds.has(record.id));
  return currentRows();
}

function readableStatus(status) {
  if (status === 'verification_pending') return 'Payment Verification Pending';
  if (status === 'verified') return 'Payment Verified';
  if (status === 'rejected') return 'Rejected';
  return 'Awaiting Payment';
}

function formatBowling(record) {
  if (record.bowling_type === 'Do not bowl') return 'Nothing';
  if (['Right Hand', 'Left Hand', 'Nothing'].includes(record.bowling_type)) return record.bowling_type;
  return record.bowling_arm ? `${record.bowling_arm} ${record.bowling_type}` : record.bowling_type;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function getPhotoBlob(record) {
  if (!record.photo_path) return null;
  const { data, error } = await supabase.storage.from(BUCKET).download(record.photo_path);
  if (error) throw new Error(`"${record.name}" यांचा फोटो डाउनलोड करता आला नाही: ${error.message}`);
  return data;
}

async function getLogoDataUrl() {
  const response = await fetch(logoUrl);
  if (!response.ok) throw new Error('CSPL लोगो रिपोर्टसाठी लोड करता आला नाही.');
  const image = await createImageBitmap(await response.blob());
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('CSPL लोगो रिपोर्टसाठी प्रक्रिया करता आला नाही.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const scale = Math.min(canvas.width / image.width, canvas.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
  return blobToDataUrl(await new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('CSPL लोगो रूपांतरित करता आला नाही.')), 'image/jpeg', 0.88);
  }));
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Report image वाचता आली नाही.'));
    reader.readAsDataURL(blob);
  });
}

async function prepareReportAssets(rows) {
  const logoDataUrl = await getLogoDataUrl();
  const prepared = await Promise.all(rows.map(async record => ({
    record,
    photoBlob: record.photo_path ? await getPhotoBlob(record) : null,
  })));
  await Promise.all(prepared.map(async item => {
    item.photoDataUrl = item.photoBlob ? await blobToDataUrl(item.photoBlob) : '';
  }));
  return { logoDataUrl, prepared };
}

function reportFileName(extension) {
  const status = selectedIds.size ? 'selected' : statusFilter.value;
  const date = new Date().toISOString().slice(0, 10);
  return `CSPL-2027-All-Players-Report-${status}-${date}.${extension}`;
}

function dataUrlToBytes(dataUrl) {
  const [metadata, encoded] = dataUrl.split(',', 2);
  if (metadata !== 'data:image/jpeg;base64' || !encoded) {
    throw new Error('Report image data is not a JPEG image.');
  }
  const binary = atob(encoded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function exportExcel(rows) {
  const { logoDataUrl, prepared } = await prepareReportAssets(rows);
  const workbook = buildPlayerWorkbook(rows, {
    logoImage: dataUrlToBytes(logoDataUrl),
    playerImages: prepared.map(item => item.photoDataUrl ? dataUrlToBytes(item.photoDataUrl) : null),
  });
  downloadBlob(
    new Blob([workbook], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    reportFileName('xlsx'),
  );
}

async function exportPdf(rows) {
  const html2canvas = (await import('html2canvas')).default;
  const { jsPDF } = await import('jspdf');
  const { logoDataUrl, prepared } = await prepareReportAssets(rows);
  const frame = document.createElement('iframe');
  frame.title = 'CSPL all players report PDF renderer';
  Object.assign(frame.style, {
    position: 'fixed',
    left: '-1200px',
    top: '0',
    width: '1123px',
    height: '794px',
    border: '0',
  });
  document.body.appendChild(frame);
  try {
    const reportDocument = frame.contentDocument;
    if (!reportDocument) throw new Error('PDF report could not be prepared.');
    reportDocument.open();
    reportDocument.write(buildPlayerReportHtml(logoDataUrl, prepared));
    reportDocument.close();
    await reportDocument.fonts.ready;
    await Promise.all(Array.from(reportDocument.images, image => image.decode()));
    const pages = Array.from(reportDocument.querySelectorAll('.report-page'));
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
    for (let index = 0; index < pages.length; index += 1) {
      const page = pages[index];
      const originalPosition = page.style.position;
      const originalLeft = page.style.left;
      const originalTop = page.style.top;
      page.style.position = 'fixed';
      page.style.left = '0';
      page.style.top = '0';
      try {
        const canvas = await html2canvas(page, {
          backgroundColor: '#ffffff',
          scale: 2,
          windowWidth: 1123,
          windowHeight: 794,
        });
        if (index > 0) pdf.addPage();
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 297, 210, undefined, 'FAST');
      } finally {
        page.style.position = originalPosition;
        page.style.left = originalLeft;
        page.style.top = originalTop;
      }
    }
    pdf.save(reportFileName('pdf'));
  } finally {
    frame.remove();
  }
}

async function exportWord(rows) {
  const { logoDataUrl, prepared } = await prepareReportAssets(rows);
  const logoBytes = dataUrlToBytes(logoDataUrl);
  const playerPhotoBytes = prepared.map(item => (
    item.photoDataUrl ? dataUrlToBytes(item.photoDataUrl) : null
  ));
  const document = await buildPlayerReportWordDocument(rows, logoBytes, playerPhotoBytes);
  const { Packer } = await import('docx');
  downloadBlob(await Packer.toBlob(document), reportFileName('docx'));
}

document.querySelectorAll('[data-export]').forEach(button => {
  button.addEventListener('click', async () => {
    if (busy) return;
    const rows = selectedRecords();
    if (!rows.length) {
      setNotice('निर्यात करण्यासाठी नोंदी उपलब्ध नाहीत.', true);
      return;
    }
    busy = true;
    dashboard.classList.add('loading');
    setNotice(`${rows.length} नोंदींचा रिपोर्ट तयार करत आहोत…`);
    try {
      if (button.dataset.export === 'pdf') await exportPdf(rows);
      else if (button.dataset.export === 'excel') await exportExcel(rows);
      else await exportWord(rows);
      setNotice('रिपोर्ट तयार झाला.');
    } catch (error) {
      setNotice(`रिपोर्ट तयार करता आला नाही: ${error.message}`, true);
    } finally {
      busy = false;
      dashboard.classList.remove('loading');
    }
  });
});

resumeAdminSession();
