import { zipSync } from 'fflate';

const columns = [
  ['Registration reference', 'id', 38],
  ['Registration ID', 'registration_id', 20],
  ['Player name', 'name', 28],
  ['Age', 'age', 9],
  ['Address', 'address', 38],
  ['WhatsApp number', 'whatsapp', 19],
  ['Player role', 'role', 17],
  ['Batting hand', 'batting_hand', 16],
  ['Bowling', 'bowling', 22],
  ['Jersey / kit size', 'kit_size', 18],
  ['Payment status', 'payment_status', 22],
  ['Registration date', 'registered_at', 24],
  ['Payment verification requested date', 'payment_confirmation_requested_at', 32],
  ['Payment verified date', 'approved_at', 24],
  ['Photo URL (private)', 'photo_url', 72],
];

function xmlEscape(value) {
  const validXmlText = Array.from(String(value ?? ''))
    .filter(character => {
      const codePoint = character.codePointAt(0);
      return codePoint === 0x09 || codePoint === 0x0a || codePoint === 0x0d
        || (codePoint >= 0x20 && codePoint <= 0xd7ff)
        || (codePoint >= 0xe000 && codePoint <= 0xfffd)
        || (codePoint >= 0x10000 && codePoint <= 0x10ffff);
    })
    .join('');
  return validXmlText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnName(index) {
  let name = '';
  let number = index;
  while (number > 0) {
    const remainder = (number - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    number = Math.floor((number - 1) / 26);
  }
  return name;
}

function cellXml(reference, value, style = 0, numeric = false) {
  if (numeric && Number.isFinite(Number(value))) {
    return `<c r="${reference}" s="${style}" t="n"><v>${Number(value)}</v></c>`;
  }
  return `<c r="${reference}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
}

function statusStyle(status) {
  if (status === 'verified') return 4;
  if (status === 'rejected') return 5;
  if (status === 'verification_pending') return 3;
  if (status === 'awaiting_payment') return 2;
  return 0;
}

function formatBowling(record) {
  if (record.bowling_type === 'Do not bowl') return 'Nothing';
  if (['Right Hand', 'Left Hand', 'Nothing'].includes(record.bowling_type)) return record.bowling_type;
  return record.bowling_arm ? `${record.bowling_arm} ${record.bowling_type}` : record.bowling_type;
}

function worksheetXml(records) {
  const lastColumn = columnName(columns.length);
  const header = `<row r="1" ht="30" customHeight="1">${columns.map(([label], index) => cellXml(`${columnName(index + 1)}1`, label, 1)).join('')}</row>`;
  const body = records.map((record, rowIndex) => {
    const rowNumber = rowIndex + 2;
    const cells = columns.map(([, key], columnIndex) => {
      const value = key === 'bowling'
        ? formatBowling(record)
        : key.endsWith('_at')
        ? record[key] ? new Date(record[key]).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : ''
        : key === 'registration_id'
          ? record.registration_id || 'Issued after payment verification'
          : key === 'payment_status'
            ? record.payment_status === 'verified'
              ? 'Payment Verified'
              : record.payment_status === 'verification_pending'
                ? 'Payment Verification Pending'
                : record.payment_status === 'rejected' ? 'Rejected' : 'Awaiting Payment'
            : record[key];
      const rowStyle = rowIndex % 2 === 1 ? 2 : 0;
      const style = key === 'payment_status' ? statusStyle(record.payment_status) : rowStyle;
      return cellXml(`${columnName(columnIndex + 1)}${rowNumber}`, value, style, key === 'age');
    }).join('');
    return `<row r="${rowNumber}">${cells}</row>`;
  }).join('');

  const widths = columns.map(([, , width], index) => (
    `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`
  )).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>
  <sheetFormatPr defaultRowHeight="18"/><cols>${widths}</cols><sheetData>${header}${body}</sheetData>
  <autoFilter ref="A1:${lastColumn}${records.length + 1}"/>
</worksheet>`;
}

const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2"><font><sz val="11"/><name val="Aptos"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Aptos"/></font></fonts>
  <fills count="7"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF7C2D12"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF7ED"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF7CC"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/></patternFill></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="4" borderId="0" xfId="0" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="5" borderId="0" xfId="0" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="6" borderId="0" xfId="0" applyFill="1"/></cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

export function buildPlayerWorkbook(records) {
  if (!Array.isArray(records)) throw new TypeError('Player records must be an array.');
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Registrations" sheetId="1" r:id="rId1"/></sheets>
</workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    'xl/styles.xml': stylesXml,
    'xl/worksheets/sheet1.xml': worksheetXml(records),
  };
  const encoded = Object.fromEntries(
    Object.entries(files).map(([name, content]) => [name, new TextEncoder().encode(content)]),
  );
  return zipSync(encoded, { level: 6 });
}
