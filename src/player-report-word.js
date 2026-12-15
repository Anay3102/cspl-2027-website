import {
  PLAYER_REPORT_COLUMNS,
  PLAYER_REPORT_COLORS,
  PLAYER_REPORT_TITLE,
  PLAYER_REPORT_SUBTITLE,
  getPlayerReportValues,
} from './player-report-data.js';

const columnWidths = [650, 1000, 2250, 1800, 1500, 1700, 1400, 1750, 2200, 1508];
const tableWidth = columnWidths.reduce((total, width) => total + width, 0);

function makeBorders(BorderStyle) {
  const border = { style: BorderStyle.SINGLE, size: 4, color: PLAYER_REPORT_COLORS.border };
  return {
    top: border,
    bottom: border,
    left: border,
    right: border,
    insideHorizontal: border,
    insideVertical: border,
  };
}

function makeCell(value, width, rowIndex, docx, photoBytes = null, isHeader = false) {
  const { AlignmentType, ImageRun, Paragraph, TableCell, TextRun, VerticalAlignTable, WidthType } = docx;
  const shading = isHeader
    ? { fill: PLAYER_REPORT_COLORS.navy }
    : rowIndex % 2 === 0
      ? { fill: PLAYER_REPORT_COLORS.alternate }
      : undefined;
  const children = photoBytes
    ? [new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new ImageRun({
        data: photoBytes,
        transformation: { width: 44, height: 44 },
      })],
    })]
    : [new Paragraph({
      children: [new TextRun({
        text: String(value ?? ''),
        bold: isHeader,
        color: isHeader ? PLAYER_REPORT_COLORS.white : PLAYER_REPORT_COLORS.ink,
        size: isHeader ? 16 : 17,
        font: 'Aptos',
      })],
    })];

  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    margins: { top: 70, bottom: 70, left: 55, right: 55 },
    verticalAlign: VerticalAlignTable.CENTER,
    shading,
    children,
  });
}

export async function buildPlayerReportWordDocument(records, logoBytes, playerPhotoBytes) {
  const docx = await import('docx');
  const {
    AlignmentType,
    BorderStyle,
    Document,
    ImageRun,
    PageOrientation,
    Paragraph,
    Table,
    TableLayoutType,
    TableRow,
    TextRun,
    WidthType,
  } = docx;

  if (!Array.isArray(records)) throw new TypeError('Player records must be an array.');
  if (!Array.isArray(playerPhotoBytes) || playerPhotoBytes.length !== records.length) {
    throw new TypeError('A photo entry is required for every player record.');
  }

  const headerRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: PLAYER_REPORT_COLUMNS.map((column, index) => (
      makeCell(column, columnWidths[index], -1, docx, null, true)
    )),
  });
  const playerRows = records.map((record, rowIndex) => {
    const values = getPlayerReportValues(record, rowIndex);
    return new TableRow({
      cantSplit: true,
      children: values.map((value, columnIndex) => (
        makeCell(
          value,
          columnWidths[columnIndex],
          rowIndex,
          docx,
          columnIndex === 1 ? playerPhotoBytes[rowIndex] : null,
        )
      )),
    });
  });
  const borders = makeBorders(BorderStyle);

  return new Document({
    creator: 'CSPL 2027',
    title: 'CSPL 2027 All Players Report',
    sections: [{
      properties: {
        page: {
          size: { width: 16838, height: 11906, orientation: PageOrientation.LANDSCAPE },
          margin: { top: 520, right: 540, bottom: 650, left: 540 },
        },
      },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 70 },
          children: [new ImageRun({
            data: logoBytes,
            transformation: { width: 54, height: 54 },
          })],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 55 },
          children: [new TextRun({
            text: PLAYER_REPORT_TITLE,
            bold: true,
            color: PLAYER_REPORT_COLORS.navy,
            size: 32,
            font: 'Aptos Display',
          })],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 180 },
          children: [new TextRun({
            text: PLAYER_REPORT_SUBTITLE,
            bold: true,
            color: PLAYER_REPORT_COLORS.gold,
            size: 22,
            font: 'Aptos',
          })],
        }),
        new Table({
          width: { size: tableWidth, type: WidthType.DXA },
          columnWidths,
          layout: TableLayoutType.FIXED,
          borders,
          rows: [headerRow, ...playerRows],
        }),
      ],
    }],
  });
}
