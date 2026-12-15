import {
  PLAYER_REPORT_COLUMNS,
  PLAYER_REPORT_COLORS,
  PLAYER_REPORT_SUBTITLE,
  PLAYER_REPORT_TITLE,
  getPlayerReportValues,
} from './player-report-data.js';

const playersPerPage = 8;
const columnWidths = [5, 7, 15, 12, 10, 11, 9, 10, 12, 9];

function escapeReportText(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

export function buildPlayerReportHtml(logoDataUrl, prepared) {
  if (!Array.isArray(prepared)) throw new TypeError('Prepared player reports must be an array.');
  const pageCount = Math.ceil(prepared.length / playersPerPage);
  const pages = [];

  for (let start = 0; start < prepared.length; start += playersPerPage) {
    const pageIndex = pages.length;
    const pagePlayers = prepared.slice(start, start + playersPerPage);
    const rows = pagePlayers.map(({ record, photoDataUrl }, pageRowIndex) => {
      const values = getPlayerReportValues(record, start + pageRowIndex);
      const cells = values.map((value, columnIndex) => {
        if (columnIndex === 1) {
          return `<td class="photo">${photoDataUrl ? `<img src="${escapeReportText(photoDataUrl)}" alt="Player photo">` : ''}</td>`;
        }
        return `<td>${escapeReportText(value)}</td>`;
      }).join('');
      return `<tr>${cells}</tr>`;
    }).join('');
    const columns = columnWidths.map(width => `<col style="width:${width}%">`).join('');
    const headings = PLAYER_REPORT_COLUMNS.map(column => `<th scope="col">${escapeReportText(column)}</th>`).join('');
    pages.push(`<section class="report-page">
      <header class="report-heading">
        <img class="report-logo" src="${escapeReportText(logoDataUrl)}" alt="CSPL 2027 logo">
        <div><h1>${escapeReportText(PLAYER_REPORT_TITLE)}</h1><p>${escapeReportText(PLAYER_REPORT_SUBTITLE)}</p></div>
      </header>
      <table><colgroup>${columns}</colgroup><thead><tr>${headings}</tr></thead><tbody>${rows}</tbody></table>
      <footer><span>Total players: ${prepared.length} · CSPL 2027 – Cricket Sports Premier League</span><span>Page ${pageIndex + 1} of ${pageCount}</span></footer>
    </section>`);
  }

  return `<!doctype html><html><head><meta charset="utf-8"><title>CSPL 2027 All Players Report</title><style>
    *{box-sizing:border-box}body{margin:0;background:#e8edf2;color:#${PLAYER_REPORT_COLORS.ink};font:14px Arial,sans-serif}
    .report-page{width:1123px;height:794px;padding:24px 28px;background:#fff;display:flex;flex-direction:column;overflow:hidden}
    .report-heading{height:70px;display:flex;align-items:center;gap:18px;border-bottom:3px solid #${PLAYER_REPORT_COLORS.gold};padding-bottom:10px;flex-shrink:0}
    .report-logo{width:58px;height:58px;object-fit:contain}.report-heading h1{margin:0;color:#${PLAYER_REPORT_COLORS.navy};font-size:22px;line-height:1.25}
    .report-heading p{margin:5px 0 0;color:#${PLAYER_REPORT_COLORS.gold};font-size:14px;font-weight:700}
    table{width:100%;flex:1;min-height:0;margin-top:12px;border-collapse:collapse;table-layout:fixed}
    thead{display:table-header-group}th{height:36px;padding:6px 5px;background:#${PLAYER_REPORT_COLORS.navy};border:1px solid #${PLAYER_REPORT_COLORS.gold};color:#fff;text-align:left;font-size:10px;line-height:1.2}
    td{height:58px;padding:4px 5px;border:1px solid #${PLAYER_REPORT_COLORS.border};font-size:10px;line-height:1.25;overflow-wrap:anywhere;vertical-align:middle}
    tbody tr:nth-child(even){background:#${PLAYER_REPORT_COLORS.alternate}}td.photo{text-align:center}td.photo img{width:48px;height:48px;object-fit:cover}
    footer{margin-top:auto;padding-top:8px;border-top:2px solid #${PLAYER_REPORT_COLORS.gold};display:flex;justify-content:space-between;color:#${PLAYER_REPORT_COLORS.navy};font-size:10px;font-weight:700}
    </style></head><body>${pages.join('')}</body></html>`;
}
