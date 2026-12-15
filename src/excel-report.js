import { zipSync } from 'fflate';
import {
  PLAYER_REPORT_COLUMNS,
  PLAYER_REPORT_COLUMN_WIDTHS,
  PLAYER_REPORT_COLORS,
  PLAYER_REPORT_TITLE,
  PLAYER_REPORT_SUBTITLE,
  getPlayerReportValues,
} from './player-report-data.js';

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

function worksheetXml(records, hasImages) {
  const lastColumn = columnName(PLAYER_REPORT_COLUMNS.length);
  const lastRow = records.length + 5;
  const widths = PLAYER_REPORT_COLUMN_WIDTHS.map((width, index) => (
    `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`
  )).join('');
  const titleRows = [
    `<row r="1" ht="36" customHeight="1">${cellXml('C1', PLAYER_REPORT_TITLE, 2)}</row>`,
    `<row r="2" ht="24" customHeight="1">${cellXml('C2', PLAYER_REPORT_SUBTITLE, 3)}</row>`,
    `<row r="3" ht="22" customHeight="1">${cellXml('C3', `Total players: ${records.length}`, 3)}</row>`,
    '<row r="4" ht="10" customHeight="1"/>',
  ].join('');
  const header = `<row r="5" ht="34" customHeight="1">${PLAYER_REPORT_COLUMNS
    .map((label, index) => cellXml(`${columnName(index + 1)}5`, label, 1))
    .join('')}</row>`;
  const body = records.map((record, rowIndex) => {
    const rowNumber = rowIndex + 6;
    const values = getPlayerReportValues(record, rowIndex);
    const cells = values.map((value, columnIndex) => {
      const style = rowIndex % 2 === 0 ? 0 : 4;
      return cellXml(
        `${columnName(columnIndex + 1)}${rowNumber}`,
        value,
        style,
        columnIndex === 0,
      );
    }).join('');
    return `<row r="${rowNumber}" ht="62" customHeight="1">${cells}</row>`;
  }).join('');
  const drawing = hasImages ? '<drawing r:id="rId1"/>' : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <dimension ref="A1:${lastColumn}${Math.max(lastRow, 5)}"/>
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A6" sqref="A6"/></sheetView></sheetViews>
  <sheetFormatPr defaultRowHeight="18"/><cols>${widths}</cols><sheetData>${titleRows}${header}${body}</sheetData>
  <autoFilter ref="A5:${lastColumn}${lastRow}"/>
  <mergeCells count="4"><mergeCell ref="A1:B3"/><mergeCell ref="C1:${lastColumn}1"/><mergeCell ref="C2:${lastColumn}2"/><mergeCell ref="C3:${lastColumn}3"/></mergeCells>
  ${drawing}
</worksheet>`;
}

const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="4">
    <font><sz val="10"/><color rgb="FF${PLAYER_REPORT_COLORS.ink}"/><name val="Aptos"/></font>
    <font><b/><color rgb="FF${PLAYER_REPORT_COLORS.white}"/><sz val="10"/><name val="Aptos"/></font>
    <font><b/><color rgb="FF${PLAYER_REPORT_COLORS.navy}"/><sz val="17"/><name val="Aptos Display"/></font>
    <font><b/><color rgb="FF${PLAYER_REPORT_COLORS.gold}"/><sz val="11"/><name val="Aptos"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF${PLAYER_REPORT_COLORS.navy}"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF${PLAYER_REPORT_COLORS.alternate}"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="3">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left style="thin"><color rgb="FF${PLAYER_REPORT_COLORS.border}"/></left><right style="thin"><color rgb="FF${PLAYER_REPORT_COLORS.border}"/></right><top style="thin"><color rgb="FF${PLAYER_REPORT_COLORS.border}"/></top><bottom style="thin"><color rgb="FF${PLAYER_REPORT_COLORS.border}"/></bottom><diagonal/></border>
    <border><left style="thin"><color rgb="FF${PLAYER_REPORT_COLORS.gold}"/></left><right style="thin"><color rgb="FF${PLAYER_REPORT_COLORS.gold}"/></right><top style="thin"><color rgb="FF${PLAYER_REPORT_COLORS.gold}"/></top><bottom style="medium"><color rgb="FF${PLAYER_REPORT_COLORS.gold}"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="5">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1"/>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function relationshipXml(items) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${items.map(item => `<Relationship Id="${item.id}" Type="${item.type}" Target="${item.target}"/>`).join('')}
</Relationships>`;
}

function pictureXml(image, pictureId) {
  const size = image.kind === 'logo' ? 571500 : 514350;
  const colOffset = image.kind === 'logo' ? 47625 : 190500;
  const rowOffset = image.kind === 'logo' ? 47625 : 95250;
  return `<xdr:oneCellAnchor>
    <xdr:from><xdr:col>${image.col}</xdr:col><xdr:colOff>${colOffset}</xdr:colOff><xdr:row>${image.row}</xdr:row><xdr:rowOff>${rowOffset}</xdr:rowOff></xdr:from>
    <xdr:ext cx="${size}" cy="${size}"/>
    <xdr:pic>
      <xdr:nvPicPr><xdr:cNvPr id="${pictureId}" name="${xmlEscape(image.name)}" descr="${xmlEscape(image.description)}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>
      <xdr:blipFill><a:blip r:embed="${image.relationshipId}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>
      <xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${size}" cy="${size}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr>
    </xdr:pic>
    <xdr:clientData/>
  </xdr:oneCellAnchor>`;
}

function drawingFiles(images) {
  if (!images.length) return {};
  const drawing = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  ${images.map((image, index) => pictureXml(image, index + 1)).join('')}
</xdr:wsDr>`;
  const drawingRels = relationshipXml(images.map(image => ({
    id: image.relationshipId,
    type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
    target: `../media/${image.fileName}`,
  })));
  return {
    'xl/drawings/drawing1.xml': drawing,
    'xl/drawings/_rels/drawing1.xml.rels': drawingRels,
    ...Object.fromEntries(images.map(image => [`xl/media/${image.fileName}`, image.bytes])),
  };
}

function prepareImages(records, logoImage, playerImages) {
  const images = [];
  if (logoImage) {
    images.push({
      bytes: logoImage,
      col: 0,
      row: 0,
      kind: 'logo',
      name: 'CSPL 2027 Logo',
      description: 'CSPL 2027 logo',
    });
  }
  records.forEach((record, index) => {
    const bytes = playerImages[index];
    if (!bytes) return;
    images.push({
      bytes,
      col: 1,
      row: index + 5,
      kind: 'photo',
      name: `PlayerPhoto${index + 1}`,
      description: `Player photo for report row ${index + 1}`,
    });
  });
  return images.map((image, index) => ({
    ...image,
    relationshipId: `rId${index + 1}`,
    fileName: `image${index + 1}.jpg`,
  }));
}

function contentTypesXml(hasImages) {
  const imageTypes = hasImages ? '<Default Extension="jpg" ContentType="image/jpeg"/>' : '';
  const drawingType = hasImages
    ? '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>'
    : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${imageTypes}
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${drawingType}
</Types>`;
}

export function buildPlayerWorkbook(records, { logoImage = null, playerImages = [] } = {}) {
  if (!Array.isArray(records)) throw new TypeError('Player records must be an array.');
  if (!Array.isArray(playerImages) || playerImages.length !== records.length) {
    throw new TypeError('A photo entry is required for every player record.');
  }
  if (logoImage !== null && !(logoImage instanceof Uint8Array)) {
    throw new TypeError('The report logo must be image bytes.');
  }
  if (playerImages.some(image => image !== null && !(image instanceof Uint8Array))) {
    throw new TypeError('Player photos must be image bytes or null.');
  }

  const images = prepareImages(records, logoImage, playerImages);
  const hasImages = images.length > 0;
  const files = {
    '[Content_Types].xml': contentTypesXml(hasImages),
    '_rels/.rels': relationshipXml([{
      id: 'rId1',
      type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument',
      target: 'xl/workbook.xml',
    }]),
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Registered Players" sheetId="1" r:id="rId1"/></sheets>
</workbook>`,
    'xl/_rels/workbook.xml.rels': relationshipXml([
      {
        id: 'rId1',
        type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet',
        target: 'worksheets/sheet1.xml',
      },
      {
        id: 'rId2',
        type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles',
        target: 'styles.xml',
      },
    ]),
    'xl/styles.xml': stylesXml,
    'xl/worksheets/sheet1.xml': worksheetXml(records, hasImages),
    ...drawingFiles(images),
  };
  if (hasImages) {
    files['xl/worksheets/_rels/sheet1.xml.rels'] = relationshipXml([{
      id: 'rId1',
      type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing',
      target: '../drawings/drawing1.xml',
    }]);
  }
  const encoded = Object.fromEntries(
    Object.entries(files).map(([name, content]) => [
      name,
      typeof content === 'string' ? new TextEncoder().encode(content) : content,
    ]),
  );
  return zipSync(encoded, { level: 6 });
}
