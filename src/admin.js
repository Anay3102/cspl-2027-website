import { createClient } from '@supabase/supabase-js';
import logoUrl from '../assets/cspl-2027-logo.png';
import { config, supabaseConfigured } from './supabase-config.js';
import { buildPlayerWorkbook } from './excel-report.js';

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
      <td><span class="status ${state}">${statusText}</span></td>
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
        .select('id, registration_id, name, age, address, whatsapp, role, batting_hand, bowling_type, bowling_arm, kit_size, photo_path, photo_url, payment_status, registered_at, payment_confirmation_requested_at, approved_at')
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

function reportFields(record) {
  return [
    ['Registration reference', record.id],
    ['Registration ID', record.registration_id || 'Issued after payment verification'],
    ['Player name', record.name],
    ['Age', record.age],
    ['Address', record.address],
    ['WhatsApp number', record.whatsapp],
    ['Player role', record.role],
    ['Batting hand', record.batting_hand],
    ['Bowling', formatBowling(record)],
    ['Jersey / kit size', record.kit_size],
    ['Payment status', readableStatus(record.payment_status)],
    ['Registration date', displayDate(record.registered_at)],
    ['Payment verification requested date', displayDate(record.payment_confirmation_requested_at)],
    ['Payment verified date', displayDate(record.approved_at)],
  ];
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
    photoBlob: await getPhotoBlob(record),
  })));
  await Promise.all(prepared.map(async item => {
    item.photoDataUrl = await blobToDataUrl(item.photoBlob);
  }));
  return { logoDataUrl, prepared };
}

function reportFileName(extension) {
  const status = selectedIds.size ? 'selected' : statusFilter.value;
  const date = new Date().toISOString().slice(0, 10);
  return `CSPL-2027-players-${status}-${date}.${extension}`;
}

async function exportExcel(rows) {
  const workbook = buildPlayerWorkbook(rows);
  downloadBlob(new Blob([workbook], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), reportFileName('xlsx'));
}

function reportHtml(logo, prepared) {
  const players = prepared.map(({ record, photoDataUrl }) => {
    const photo = photoDataUrl;
    const fields = reportFields(record).map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`).join('');
    return `<article class="profile"><div class="top"><img class="logo" src="${logo}" alt="CSPL 2027"><div><h1>CSPL 2027</h1><p>Chhatrapati Shivaji Maharaj Premier League<br>Chhatrapati Shivaji Chowk, Urun-Ishwarpur</p></div></div><h2>Player Registration Profile</h2><div class="identity"><img src="${photo}" alt="Player photo"><div><strong>${escapeHtml(record.name)}</strong><span>Reference: ${escapeHtml(record.id)}</span><span>${escapeHtml(record.registration_id || 'Registration ID will be issued after payment verification')}</span><span class="payment ${escapeHtml(record.payment_status)}">${escapeHtml(readableStatus(record.payment_status))}</span></div></div><table>${fields}</table><footer>CSPL 2027 • Registration submitted ${escapeHtml(displayDate(record.registered_at))}</footer></article>`;
  }).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>CSPL 2027 Player Registration Report</title><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Tiro+Devanagari+Marathi&display=swap" rel="stylesheet"><style>
    @page{size:A4;margin:12mm}*{box-sizing:border-box}body{margin:0;color:#2a211b;font:11px 'Tiro Devanagari Marathi','Noto Sans Devanagari',sans-serif}.profile{min-height:260mm;page-break-after:always;break-after:page;page-break-inside:avoid;break-inside:avoid;padding:0 2mm}.profile:last-child{page-break-after:auto;break-after:auto}.top{display:flex;align-items:center;gap:14px;border-bottom:2px solid #9a3412;padding-bottom:9px}.logo{width:72px;height:72px;object-fit:contain}.top h1{margin:0;color:#7c2d12;font-size:23px}.top p{margin:5px 0 0;line-height:1.45;color:#786b63}.profile h2{margin:14px 0;color:#431407;font-size:17px}.identity{display:flex;align-items:center;gap:15px;margin-bottom:12px;padding:10px;background:#fff7ed;border:1px solid #fed7aa;border-radius:8px}.identity>img{width:104px;height:104px;object-fit:cover;border-radius:7px}.identity strong,.identity span{display:block;margin:4px 0}.identity strong{font-size:15px;color:#431407}.identity span{font-size:10px}.payment{display:inline-block!important;width:max-content;padding:4px 7px;border-radius:12px;font-weight:bold}.payment.awaiting_payment{background:#ffedd5;color:#9a3412}.payment.verification_pending{background:#fff7cc;color:#854d0e}.payment.verified{background:#dcfce7;color:#166534}.payment.rejected{background:#fee2e2;color:#b42318}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #e8ddd3;padding:6px 8px;vertical-align:top;overflow-wrap:anywhere;line-height:1.35}th{width:33%;text-align:left;background:#fff7ed;color:#7c2d12}footer{margin-top:12px;padding-top:7px;border-top:1px solid #e8ddd3;color:#786b63;font-size:9px}
    </style></head><body>${players}</body></html>`;
}

async function exportPdf(rows) {
  const html2canvas = (await import('html2canvas')).default;
  const { jsPDF } = await import('jspdf');
  const { logoDataUrl, prepared } = await prepareReportAssets(rows);
  const frame = document.createElement('iframe');
  frame.title = 'CSPL player report PDF renderer';
  Object.assign(frame.style, {
    position: 'fixed',
    left: '-10000px',
    top: '0',
    width: '794px',
    height: '1123px',
    border: '0',
  });
  document.body.appendChild(frame);
  try {
    const reportDocument = frame.contentDocument;
    if (!reportDocument) throw new Error('PDF रिपोर्ट तयार करता आली नाही.');
    reportDocument.open();
    reportDocument.write(reportHtml(logoDataUrl, prepared));
    reportDocument.close();
    await reportDocument.fonts.ready;
    await Promise.all(Array.from(reportDocument.images, image => image.decode()));
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    const pageWidth = 210;
    const pageHeight = 297;
    for (let index = 0; index < prepared.length; index += 1) {
      const profile = reportDocument.querySelectorAll('.profile')[index];
      const canvas = await html2canvas(profile, {
        backgroundColor: '#ffffff',
        scale: 2,
        windowWidth: 794,
        windowHeight: 1123,
      });
      const scale = Math.min(pageWidth / canvas.width, pageHeight / canvas.height);
      const width = canvas.width * scale;
      const height = canvas.height * scale;
      if (index > 0) pdf.addPage();
      pdf.addImage(
        canvas.toDataURL('image/jpeg', 0.9),
        'JPEG',
        (pageWidth - width) / 2,
        (pageHeight - height) / 2,
        width,
        height,
        undefined,
        'FAST',
      );
    }
    pdf.save(reportFileName('pdf'));
  } catch (error) {
    throw error;
  } finally {
    frame.remove();
  }
}

function makeWordTable(record, { Table, TableRow, TableCell, Paragraph, TextRun, WidthType }) {
  const rows = reportFields(record).map(([label, value]) => new TableRow({
    children: [
      new TableCell({
        width: { size: 34, type: WidthType.PERCENTAGE },
        children: [new Paragraph({ children: [new TextRun({ text: label, bold: true, color: '7C2D12' })] })],
      }),
      new TableCell({
        width: { size: 66, type: WidthType.PERCENTAGE },
        children: [new Paragraph({ children: [new TextRun(String(value ?? '—'))] })],
      }),
    ],
  }));
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows,
  });
}

async function exportWord(rows) {
  const {
    AlignmentType,
    Document,
    HeadingLevel,
    ImageRun,
    PageBreak,
    Packer,
    Paragraph,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = await import('docx');
  const { logoDataUrl, prepared } = await prepareReportAssets(rows);
  const logoBytes = new Uint8Array(await (await fetch(logoDataUrl)).arrayBuffer());
  const children = [];

  for (let index = 0; index < prepared.length; index += 1) {
    const { record, photoBlob } = prepared[index];
    if (index > 0) children.push(new Paragraph({ children: [new PageBreak()] }));
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new ImageRun({ data: logoBytes, transformation: { width: 72, height: 72 } })],
    }));
    children.push(new Paragraph({
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: 'CSPL 2027 Player Registration', bold: true, color: '7C2D12' })],
    }));
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun('Chhatrapati Shivaji Maharaj Premier League · Chhatrapati Shivaji Chowk, Urun-Ishwarpur')],
    }));
    children.push(new Paragraph({ text: 'Player Profile', heading: HeadingLevel.HEADING_2 }));
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new ImageRun({
        data: new Uint8Array(await photoBlob.arrayBuffer()),
        transformation: { width: 112, height: 112 },
      })],
    }));
    children.push(makeWordTable(record, { Table, TableRow, TableCell, Paragraph, TextRun, WidthType }));
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: `CSPL 2027 · Registration submitted ${displayDate(record.registered_at)}`, size: 18, color: '786B63' })],
    }));
  }

  const document = new Document({
    creator: 'CSPL 2027',
    title: 'CSPL 2027 Player Registration Report',
    sections: [{ children }],
  });
  downloadBlob(
    await Packer.toBlob(document),
    reportFileName('docx'),
  );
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
