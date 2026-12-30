import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import { getLeadById, listLeads } from '../leadService.js';
import { listFollowups } from '../followupService.js';
import { collapseWhitespace } from '../../utils/normalize.js';
import { buildZipArchive } from '../../utils/zipBuilder.js';

// AKorix Brand Palette (NO blue theme)
const COLORS = Object.freeze({
  primary: '#FE9A00',
  primaryDark: '#CC7A00',
  primarySoft: '#FFF6E5',
  primaryBorder: '#F7C97E',
  charcoal: '#18181B',
  slate: '#3F3F46',
  muted: '#71717A',
  border: '#E4E4E7',
  borderStrong: '#D4D4D8',
  surface: '#F7F7F5',
  surfaceAlt: '#FAFAFA',
  white: '#FFFFFF',
  successText: '#047857',
  successBg: '#ECFDF5',
  dangerText: '#BE123C',
  dangerBg: '#FFF1F2',
});

const PAGE_MARGIN = 40;
const HEADER_RULE_Y = 26;
const CONTENT_TOP_Y = 56;
const FOOTER_HEIGHT = 34;

// Detect Unicode TrueType fonts on host system with safe fallback to standard PDF fonts
const FONT_PATHS = Object.freeze({
  regular: '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  bold: '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  mono: '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',
});

function resolveFonts() {
  const hasRegular = fs.existsSync(FONT_PATHS.regular);
  const hasBold = fs.existsSync(FONT_PATHS.bold);
  const hasMono = fs.existsSync(FONT_PATHS.mono);
  return {
    useCustom: hasRegular && hasBold,
    regular: hasRegular && hasBold ? 'AKorixSans' : 'Helvetica',
    bold: hasRegular && hasBold ? 'AKorixSans-Bold' : 'Helvetica-Bold',
    mono: hasMono ? 'AKorixMono' : 'Courier',
    hasMono,
  };
}

const FONT_CONFIG = resolveFonts();

function registerFonts(doc) {
  if (FONT_CONFIG.useCustom) {
    doc.registerFont('AKorixSans', FONT_PATHS.regular);
    doc.registerFont('AKorixSans-Bold', FONT_PATHS.bold);
  }
  if (FONT_CONFIG.hasMono) {
    doc.registerFont('AKorixMono', FONT_PATHS.mono);
  }
}

function createAppError(message, statusCode = 400, code = 'VALIDATION_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

/**
 * Formats a value for display; returns "Not Provided" for empty values
 * so missing data is clearly communicated and never fabricated.
 */
function displayValue(value) {
  if (value === null || value === undefined) return 'Not Provided';
  if (Array.isArray(value)) {
    const cleaned = value.map((item) => String(item || '').trim()).filter(Boolean);
    return cleaned.length > 0 ? cleaned.join(', ') : 'Not Provided';
  }
  const str = String(value).trim();
  return str.length > 0 ? str : 'Not Provided';
}

function formatDateLabel(raw) {
  const str = String(raw || '').trim();
  if (!str) return 'Not Provided';
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];
    const monthName = months[Number(match[2]) - 1] || match[2];
    return `${monthName} ${Number(match[3])}, ${match[1]}`;
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return str;
  return d.toISOString().slice(0, 10);
}

function formatDateTimeUtc(raw) {
  if (!raw) return 'Not Provided';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/**
 * Sanitizes a segment for use in Content-Disposition download filenames.
 */
export function sanitizeFilenameSegment(value, maxLen = 48) {
  const normalized = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
  return normalized;
}

/**
 * Produces a meaningful sanitized filename such as:
 * AKorix-Lead-92-15-ABC-Dental-Clinic.pdf
 */
export function buildLeadPdfFilename(lead) {
  const serial = sanitizeFilenameSegment(lead?.serialNumber || '', 20);
  const name = sanitizeFilenameSegment(lead?.businessName || lead?.companyName || '', 50);
  const idFallback = sanitizeFilenameSegment(lead?.id || 'record', 16);
  const parts = ['AKorix-Lead'];
  if (serial) parts.push(serial);
  parts.push(name || idFallback);
  return `${parts.join('-')}.pdf`;
}

export function buildReportFilename(reportType = 'all', extension = 'pdf') {
  const labelMap = {
    all: 'All-Leads-Report',
    selected: 'Selected-Leads-Report',
    country: 'Country-Wise-Report',
    category: 'Category-Wise-Report',
    status: 'Status-Wise-Report',
    priority: 'Priority-Wise-Report',
    followup: 'Follow-Up-Report',
    'date-range': 'Date-Range-Report',
    'bulk-combined': 'Bulk-Combined-Leads-Report',
    'bulk-zip': 'Leads-Individual-PDFs',
  };
  const label = labelMap[reportType] || 'Leads-Report';
  const dateStamp = new Date().toISOString().slice(0, 10);
  return `AKorix-${label}-${dateStamp}.${extension}`;
}

export function createContentDispositionHeader(filename) {
  const safeAscii = String(filename || 'AKorix-Report.pdf')
    .replace(/["\\\r\n]/g, '')
    .replace(/[^\x20-\x7E]/g, '-');
  return `attachment; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(safeAscii)}`;
}

function getContentWidth(doc) {
  return doc.page.width - PAGE_MARGIN * 2;
}

function getBottomLimit(doc) {
  return doc.page.height - PAGE_MARGIN - FOOTER_HEIGHT;
}

function drawAkorixBadge(doc, x, y, size = 26) {
  doc.save();
  doc.roundedRect(x, y, size, size, 5).fill(COLORS.primary);
  doc
    .font(FONT_CONFIG.bold)
    .fontSize(Math.round(size * 0.56))
    .fillColor(COLORS.charcoal)
    .text('A', x, y + size * 0.2, {
      width: size,
      align: 'center',
      lineBreak: false,
    });
  doc.restore();
}

function drawContinuationHeader(doc, runningTitle) {
  const width = getContentWidth(doc);
  doc.save();
  // Top thin orange accent bar
  doc.rect(0, 0, doc.page.width, 4).fill(COLORS.primary);
  doc
    .font(FONT_CONFIG.bold)
    .fontSize(7.5)
    .fillColor(COLORS.charcoal)
    .text('AKorix Digital Solutions', PAGE_MARGIN, 18, {
      width: width * 0.5,
      lineBreak: false,
    });
  doc
    .font(FONT_CONFIG.regular)
    .fontSize(7.5)
    .fillColor(COLORS.muted)
    .text(runningTitle, PAGE_MARGIN + width * 0.45, 18, {
      width: width * 0.55,
      align: 'right',
      lineBreak: false,
    });
  doc
    .moveTo(PAGE_MARGIN, 34)
    .lineTo(PAGE_MARGIN + width, 34)
    .lineWidth(0.6)
    .strokeColor(COLORS.border)
    .stroke();
  doc.restore();
  doc.y = CONTENT_TOP_Y - 10;
}

function stampHeadersAndFooters(doc, { runningTitle, generatedAtText }) {
  const range = doc.bufferedPageRange();
  const totalPages = range.count;

  for (let i = 0; i < totalPages; i += 1) {
    doc.switchToPage(range.start + i);
    const width = getContentWidth(doc);
    const footerY = doc.page.height - PAGE_MARGIN - 16;

    // Top orange brand bar on every page
    doc.save();
    doc.rect(0, 0, doc.page.width, 4).fill(COLORS.primary);

    // Light running header on pages after the first (first page has full banner)
    if (i > 0) {
      doc
        .font(FONT_CONFIG.bold)
        .fontSize(7.5)
        .fillColor(COLORS.charcoal)
        .text('AKorix Digital Solutions', PAGE_MARGIN, 18, {
          width: width * 0.45,
          lineBreak: false,
        });
      doc
        .font(FONT_CONFIG.regular)
        .fontSize(7.5)
        .fillColor(COLORS.muted)
        .text(runningTitle, PAGE_MARGIN + width * 0.45, 18, {
          width: width * 0.55,
          align: 'right',
          lineBreak: false,
        });
      doc
        .moveTo(PAGE_MARGIN, 33)
        .lineTo(PAGE_MARGIN + width, 33)
        .lineWidth(0.6)
        .strokeColor(COLORS.border)
        .stroke();
    }

    // Footer rule & metadata
    doc
      .moveTo(PAGE_MARGIN, footerY - 7)
      .lineTo(PAGE_MARGIN + width, footerY - 7)
      .lineWidth(0.6)
      .strokeColor(COLORS.border)
      .stroke();

    doc
      .font(FONT_CONFIG.regular)
      .fontSize(7.5)
      .fillColor(COLORS.muted)
      .text(
        `AKorix Lead Management CRM  |  Generated ${generatedAtText}`,
        PAGE_MARGIN,
        footerY,
        {
          width: width * 0.72,
          lineBreak: false,
        }
      );

    doc
      .font(FONT_CONFIG.bold)
      .fontSize(7.5)
      .fillColor(COLORS.slate)
      .text(`Page ${i + 1} of ${totalPages}`, PAGE_MARGIN + width * 0.72, footerY, {
        width: width * 0.28,
        align: 'right',
        lineBreak: false,
      });

    doc.restore();
  }
}

function createPdfDocument(title) {
  const doc = new PDFDocument({
    size: 'A4',
    margin: PAGE_MARGIN,
    bufferPages: true,
    autoFirstPage: true,
    info: {
      Title: title,
      Author: 'AKorix Digital Solutions',
      Subject: 'AKorix Lead Management CRM Report',
      Creator: 'AKorix CRM PDF Engine',
    },
  });
  registerFonts(doc);
  return doc;
}

function collectPdfBuffer(doc) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
}

function addCleanPage(doc) {
  doc.addPage({
    size: 'A4',
    margin: PAGE_MARGIN,
  });
  doc.y = CONTENT_TOP_Y - 10;
}

function ensureSpace(doc, neededHeight) {
  if (doc.y + neededHeight > getBottomLimit(doc)) {
    addCleanPage(doc);
    return true;
  }
  return false;
}

function drawReportBanner(doc, { reportTitle, subtitle, rightBadgeLabel, rightBadgeValue, generatedAtText }) {
  const width = getContentWidth(doc);
  const startY = 22;
  const bannerHeight = 68;

  doc.save();
  doc.roundedRect(PAGE_MARGIN, startY, width, bannerHeight, 8).fill(COLORS.charcoal);

  // Subtle orange left edge inside banner
  doc.rect(PAGE_MARGIN, startY, 5, bannerHeight).fill(COLORS.primary);

  drawAkorixBadge(doc, PAGE_MARGIN + 18, startY + 20, 28);

  const textX = PAGE_MARGIN + 56;
  const textWidth = rightBadgeValue ? width - 210 : width - 76;

  doc
    .font(FONT_CONFIG.bold)
    .fontSize(8.5)
    .fillColor(COLORS.primary)
    .text('AKORIX DIGITAL SOLUTIONS', textX, startY + 13, {
      width: textWidth,
      lineBreak: false,
    });

  doc
    .font(FONT_CONFIG.bold)
    .fontSize(15)
    .fillColor(COLORS.white)
    .text(reportTitle, textX, startY + 26, {
      width: textWidth,
      ellipsis: true,
      lineBreak: false,
    });

  doc
    .font(FONT_CONFIG.regular)
    .fontSize(8)
    .fillColor('#D4D4D8')
    .text(subtitle || `Generated ${generatedAtText}`, textX, startY + 47, {
      width: textWidth,
      ellipsis: true,
      lineBreak: false,
    });

  if (rightBadgeValue) {
    const boxW = 132;
    const boxX = PAGE_MARGIN + width - boxW - 14;
    const boxY = startY + 14;
    doc.roundedRect(boxX, boxY, boxW, 40, 6).fill('#27272A');
    doc
      .font(FONT_CONFIG.regular)
      .fontSize(6.8)
      .fillColor('#A1A1AA')
      .text(String(rightBadgeLabel || 'SERIAL NUMBER').toUpperCase(), boxX + 8, boxY + 8, {
        width: boxW - 16,
        align: 'center',
        lineBreak: false,
      });
    doc
      .font(FONT_CONFIG.mono)
      .fontSize(12)
      .fillColor(COLORS.primary)
      .text(String(rightBadgeValue), boxX + 8, boxY + 20, {
        width: boxW - 16,
        align: 'center',
        lineBreak: false,
        ellipsis: true,
      });
  }

  doc.restore();
  doc.y = startY + bannerHeight + 14;
}

function drawLeadQuickStrip(doc, lead) {
  const width = getContentWidth(doc);
  const y = doc.y;
  const height = 38;
  const items = [
    { label: 'STATUS', value: displayValue(lead.status) },
    { label: 'PRIORITY', value: displayValue(lead.priority) },
    { label: 'SOURCE', value: displayValue(lead.source) },
    {
      label: 'LOCATION',
      value:
        [lead.city, lead.countryName].filter(Boolean).join(', ') || 'Not Provided',
    },
  ];
  const colW = width / items.length;

  doc.save();
  doc
    .roundedRect(PAGE_MARGIN, y, width, height, 6)
    .fillAndStroke(COLORS.surface, COLORS.border);

  items.forEach((item, idx) => {
    const cx = PAGE_MARGIN + idx * colW;
    if (idx > 0) {
      doc
        .moveTo(cx, y + 7)
        .lineTo(cx, y + height - 7)
        .lineWidth(0.5)
        .strokeColor(COLORS.borderStrong)
        .stroke();
    }
    doc
      .font(FONT_CONFIG.bold)
      .fontSize(6.2)
      .fillColor(COLORS.muted)
      .text(item.label, cx + 10, y + 7, { width: colW - 20, lineBreak: false });

    const valColor =
      item.label === 'PRIORITY' && item.value === 'Urgent'
        ? COLORS.dangerText
        : item.label === 'STATUS' && item.value === 'Won'
          ? COLORS.successText
          : COLORS.charcoal;

    doc
      .font(FONT_CONFIG.bold)
      .fontSize(9)
      .fillColor(valColor)
      .text(item.value, cx + 10, y + 18, {
        width: colW - 20,
        ellipsis: true,
        lineBreak: false,
      });
  });

  doc.restore();
  doc.y = y + height + 14;
}

function drawSectionHeader(doc, title, stepLabel = '') {
  const width = getContentWidth(doc);
  // Keep header attached to at least ~44pt of following content
  ensureSpace(doc, 60);
  const y = doc.y;

  doc.save();
  doc.rect(PAGE_MARGIN, y + 1, 4, 15).fill(COLORS.primary);
  doc
    .font(FONT_CONFIG.bold)
    .fontSize(10.5)
    .fillColor(COLORS.charcoal)
    .text(stepLabel ? `${stepLabel}  ${title}` : title, PAGE_MARGIN + 10, y + 2, {
      width: width - 12,
      lineBreak: false,
    });
  doc
    .moveTo(PAGE_MARGIN, y + 20)
    .lineTo(PAGE_MARGIN + width, y + 20)
    .lineWidth(0.8)
    .strokeColor(COLORS.border)
    .stroke();
  doc.restore();
  doc.y = y + 27;
}

function drawKeyValueGrid(doc, pairs, columns = 2) {
  const width = getContentWidth(doc);
  const gap = 12;
  const colWidth = (width - gap * (columns - 1)) / columns;
  const labelFontSize = 7;
  const valueFontSize = 8.5;

  for (let i = 0; i < pairs.length; i += columns) {
    const rowItems = pairs.slice(i, i + columns);

    // Measure height of each cell in the row
    let rowHeight = 0;
    const measured = rowItems.map(([label, rawVal]) => {
      const valueText = displayValue(rawVal);
      const isMissing = valueText === 'Not Provided';
      doc.font(FONT_CONFIG.regular).fontSize(valueFontSize);
      const valH = doc.heightOfString(valueText, {
        width: colWidth - 16,
        lineGap: 1.5,
      });
      const cellH = Math.max(28, 13 + valH + 8);
      if (cellH > rowHeight) rowHeight = cellH;
      return { label, valueText, isMissing };
    });

    // If single row exceeds remaining space on page, start a new page cleanly
    if (doc.y + rowHeight > getBottomLimit(doc) && rowHeight < getBottomLimit(doc) - CONTENT_TOP_Y) {
      addCleanPage(doc);
    }

    const rowY = doc.y;
    measured.forEach((cell, colIdx) => {
      const x = PAGE_MARGIN + colIdx * (colWidth + gap);
      doc.save();
      doc
        .roundedRect(x, rowY, colWidth, rowHeight, 4)
        .fillAndStroke(COLORS.surfaceAlt, COLORS.border);
      doc
        .font(FONT_CONFIG.bold)
        .fontSize(labelFontSize)
        .fillColor(COLORS.muted)
        .text(String(cell.label || '').toUpperCase(), x + 8, rowY + 5, {
          width: colWidth - 16,
          lineBreak: false,
        });
      doc
        .font(FONT_CONFIG.regular)
        .fontSize(valueFontSize)
        .fillColor(cell.isMissing ? '#A1A1AA' : COLORS.charcoal)
        .text(cell.valueText, x + 8, rowY + 16, {
          width: colWidth - 16,
          lineGap: 1.5,
        });
      doc.restore();
    });

    doc.y = rowY + rowHeight + 6;
  }

  doc.y += 4;
}

/**
 * Renders long free-text fields (Description, Notes, Research Notes, Suggested Solution)
 * safely across multiple pages without clipping or overlapping.
 */
function drawLongTextBlock(doc, label, rawText) {
  const width = getContentWidth(doc);
  const valueText = displayValue(rawText);
  const isMissing = valueText === 'Not Provided';
  const paddingX = 10;
  const textWidth = width - paddingX * 2;
  const fontSize = 8.5;

  doc.font(FONT_CONFIG.regular).fontSize(fontSize);
  const fullHeight = doc.heightOfString(valueText, { width: textWidth, lineGap: 2 });

  // Fits on a single box on current or next page
  if (fullHeight + 28 <= getBottomLimit(doc) - CONTENT_TOP_Y) {
    ensureSpace(doc, fullHeight + 28);
    const y = doc.y;
    const boxH = Math.max(32, 16 + fullHeight + 10);
    doc.save();
    doc.roundedRect(PAGE_MARGIN, y, width, boxH, 4).fillAndStroke(COLORS.surfaceAlt, COLORS.border);
    doc.rect(PAGE_MARGIN, y, 2.5, boxH).fill(COLORS.primaryBorder);
    doc
      .font(FONT_CONFIG.bold)
      .fontSize(7)
      .fillColor(COLORS.muted)
      .text(label.toUpperCase(), PAGE_MARGIN + paddingX, y + 6, {
        width: textWidth,
        lineBreak: false,
      });
    doc
      .font(FONT_CONFIG.regular)
      .fontSize(fontSize)
      .fillColor(isMissing ? '#A1A1AA' : COLORS.slate)
      .text(valueText, PAGE_MARGIN + paddingX, y + 17, {
        width: textWidth,
        lineGap: 2,
      });
    doc.restore();
    doc.y = y + boxH + 8;
    return;
  }

  // Very long multi-page text block — chunk by line/words so nothing clips
  ensureSpace(doc, 46);
  doc
    .font(FONT_CONFIG.bold)
    .fontSize(7)
    .fillColor(COLORS.muted)
    .text(label.toUpperCase(), PAGE_MARGIN, doc.y, { width });
  doc.y += 4;

  const paragraphs = valueText.split(/\r?\n/);
  doc.font(FONT_CONFIG.regular).fontSize(fontSize).fillColor(isMissing ? '#A1A1AA' : COLORS.slate);

  for (const paragraph of paragraphs) {
    const lineText = paragraph.trim() ? paragraph : ' ';
    const chunks = lineText.length > 900 ? lineText.match(/.{1,900}(?:\s|$)/g) || [lineText] : [lineText];
    for (const chunk of chunks) {
      const h = doc.heightOfString(chunk, { width: textWidth, lineGap: 2 });
      ensureSpace(doc, h + 10);
      const y = doc.y;
      doc.save();
      doc.rect(PAGE_MARGIN, y, 2.5, h + 4).fill(COLORS.primaryBorder);
      doc.text(chunk, PAGE_MARGIN + paddingX, y + 1, {
        width: textWidth,
        lineGap: 2,
      });
      doc.restore();
      doc.y = y + h + 5;
    }
  }
  doc.y += 6;
}

function drawTable(doc, columns, rows, { emptyMessage = 'No records available.' } = {}) {
  const width = getContentWidth(doc);
  const totalWeight = columns.reduce((sum, c) => sum + (c.width || 1), 0);
  const colWidths = columns.map((c) => ((c.width || 1) / totalWeight) * width);

  if (!rows || rows.length === 0) {
    ensureSpace(doc, 36);
    const y = doc.y;
    doc.save();
    doc
      .roundedRect(PAGE_MARGIN, y, width, 28, 4)
      .fillAndStroke(COLORS.surfaceAlt, COLORS.border);
    doc
      .font(FONT_CONFIG.regular)
      .fontSize(8)
      .fillColor(COLORS.muted)
      .text(emptyMessage, PAGE_MARGIN + 10, y + 9, { width: width - 20 });
    doc.restore();
    doc.y = y + 36;
    return;
  }

  const drawHeader = () => {
    const hy = doc.y;
    const hh = 22;
    doc.save();
    doc.rect(PAGE_MARGIN, hy, width, hh).fill(COLORS.charcoal);
    let cx = PAGE_MARGIN;
    columns.forEach((col, idx) => {
      doc
        .font(FONT_CONFIG.bold)
        .fontSize(7.2)
        .fillColor(COLORS.white)
        .text(col.label.toUpperCase(), cx + 6, hy + 7, {
          width: colWidths[idx] - 12,
          align: col.align || 'left',
          lineBreak: false,
          ellipsis: true,
        });
      cx += colWidths[idx];
    });
    doc.restore();
    doc.y = hy + hh;
  };

  ensureSpace(doc, 46);
  drawHeader();

  rows.forEach((row, rowIdx) => {
    const cellTexts = columns.map((col) => {
      const val = typeof col.render === 'function' ? col.render(row) : row[col.key];
      return displayValue(val);
    });

    let rowHeight = 20;
    doc.font(FONT_CONFIG.regular).fontSize(7.6);
    cellTexts.forEach((text, idx) => {
      const h = doc.heightOfString(text, {
        width: colWidths[idx] - 12,
        lineGap: 1.2,
      });
      if (h + 10 > rowHeight) rowHeight = h + 10;
    });

    // Cap absurd single-cell overflow gracefully
    const maxSingleRow = getBottomLimit(doc) - CONTENT_TOP_Y - 30;
    if (doc.y + Math.min(rowHeight, maxSingleRow) > getBottomLimit(doc)) {
      addCleanPage(doc);
      drawHeader();
    }

    const ry = doc.y;
    const bg = rowIdx % 2 === 1 ? COLORS.surfaceAlt : COLORS.white;
    doc.save();
    doc.rect(PAGE_MARGIN, ry, width, rowHeight).fillAndStroke(bg, COLORS.border);

    let cx = PAGE_MARGIN;
    cellTexts.forEach((text, idx) => {
      const col = columns[idx];
      doc
        .font(col.mono ? FONT_CONFIG.mono : col.bold ? FONT_CONFIG.bold : FONT_CONFIG.regular)
        .fontSize(col.mono ? 7.1 : 7.5)
        .fillColor(text === 'Not Provided' ? '#A1A1AA' : COLORS.charcoal)
        .text(text, cx + 6, ry + 5, {
          width: colWidths[idx] - 12,
          align: col.align || 'left',
          lineGap: 1.2,
        });
      cx += colWidths[idx];
    });
    doc.restore();
    doc.y = ry + rowHeight;
  });

  doc.y += 10;
}

function drawSummaryKpiStrip(doc, kpis) {
  const width = getContentWidth(doc);
  const gap = 8;
  const colW = (width - gap * (kpis.length - 1)) / kpis.length;
  const cardH = 44;

  ensureSpace(doc, cardH + 14);
  const y = doc.y;

  kpis.forEach((kpi, idx) => {
    const x = PAGE_MARGIN + idx * (colW + gap);
    doc.save();
    doc
      .roundedRect(x, y, colW, cardH, 6)
      .fillAndStroke(kpi.highlight ? COLORS.primarySoft : COLORS.surface, kpi.highlight ? COLORS.primaryBorder : COLORS.border);
    doc
      .font(FONT_CONFIG.bold)
      .fontSize(6.5)
      .fillColor(COLORS.muted)
      .text(kpi.label.toUpperCase(), x + 9, y + 8, {
        width: colW - 18,
        lineBreak: false,
      });
    doc
      .font(FONT_CONFIG.bold)
      .fontSize(14)
      .fillColor(kpi.accentColor || COLORS.charcoal)
      .text(String(kpi.value), x + 9, y + 20, {
        width: colW - 18,
        lineBreak: false,
      });
    doc.restore();
  });

  doc.y = y + cardH + 14;
}

/**
 * Renders a complete Individual Lead Report (Sections A–I) onto the active PDFDocument.
 */
function renderLeadReportContent(doc, lead, followups, generatedAtText) {
  const wa = lead.websiteAnalysis || {};
  const opp = lead.opportunity || {};
  const pData = lead.platformData || {};
  const history = Array.isArray(lead.contactHistory) ? [...lead.contactHistory] : [];

  // Consistent chronological order: newest first
  history.sort((a, b) => {
    const dateDiff = String(b.contactDate || '').localeCompare(String(a.contactDate || ''));
    if (dateDiff !== 0) return dateDiff;
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });

  const sortedFollowups = [...(Array.isArray(followups) ? followups : [])].sort((a, b) => {
    const dateDiff = String(b.dueDate || '').localeCompare(String(a.dueDate || ''));
    if (dateDiff !== 0) return dateDiff;
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });

  // A. Report Header
  drawReportBanner(doc, {
    reportTitle: 'Individual Lead Report',
    subtitle: `${displayValue(lead.businessName)}  ·  Generated ${generatedAtText}`,
    rightBadgeLabel: 'Lead Serial #',
    rightBadgeValue: lead.serialNumber || 'Not Assigned',
    generatedAtText,
  });
  drawLeadQuickStrip(doc, lead);

  // B. Business Information
  drawSectionHeader(doc, 'Business Information', 'B.');
  drawKeyValueGrid(doc, [
    ['Business Name', lead.businessName],
    ['Business Category', lead.categoryName],
    [
      'Country',
      lead.countryName
        ? `${lead.countryName}${lead.countryISO2 ? ` (${lead.countryISO2}${lead.callingCode ? ` ${lead.callingCode}` : ''})` : ''}`
        : '',
    ],
    ['State / Province', lead.state],
    ['City', lead.city],
    ['Complete Address', lead.address],
    ['Google Maps Listing URL', pData.listingUrl || (lead.sourcePlatform === 'google_maps' ? lead.sourceUrl : '')],
    ['Google Maps Place ID', pData.placeId],
    ['Business Rating', pData.rating !== null && pData.rating !== undefined ? `${pData.rating} / 5` : ''],
    ['Total Reviews', pData.totalReviews !== null && pData.totalReviews !== undefined ? String(pData.totalReviews) : ''],
    ['Opening Hours', pData.openingHours],
    ['Business Status', pData.businessStatus],
  ]);
  drawLongTextBlock(doc, 'Business Description', lead.description);

  // C. Contact Information
  drawSectionHeader(doc, 'Contact Information', 'C.');
  drawKeyValueGrid(doc, [
    ['Business Phone', lead.phone],
    ['WhatsApp Number', lead.whatsapp],
    ['Business Email', lead.email],
    ['Website URL', lead.website],
    ['Facebook Page URL', lead.facebookUrl || pData.pageUrl],
    ['Instagram URL', lead.instagramUrl],
    ['LinkedIn URL', lead.linkedinUrl],
    ['Contact Person Name', lead.contactPerson],
    ['Contact Person Position', lead.contactPosition],
    ['Decision Maker Name', lead.decisionMaker],
    ['Decision Maker Contact', lead.decisionMakerContact],
  ]);

  // D. Website & Online Presence Analysis
  drawSectionHeader(doc, 'Website & Online Presence Analysis', 'D.');
  drawKeyValueGrid(
    doc,
    [
      ['Website Status', wa.websiteStatus],
      ['Website Quality', wa.websiteQuality],
      ['Mobile Friendly', wa.mobileFriendly],
      ['SEO Condition', wa.seoCondition],
      ['Website Speed', wa.websiteSpeed],
      ['Google Business Profile', wa.googleBusinessProfile],
      ['Social Media Presence', wa.socialMediaPresence],
      ['Online Booking', wa.onlineBooking],
      ['WhatsApp Button', wa.whatsappButton],
    ],
    3
  );

  // E. Business Opportunity Analysis
  drawSectionHeader(doc, 'Business Opportunity Analysis', 'E.');
  drawKeyValueGrid(
    doc,
    [
      ['Opportunity Level', opp.opportunityLevel],
      ['Lead Fit', opp.leadFit],
      [
        'Estimated Deal Value',
        opp.estimatedDealValue !== null && opp.estimatedDealValue !== undefined
          ? Number(opp.estimatedDealValue).toLocaleString()
          : '',
      ],
    ],
    3
  );
  drawKeyValueGrid(doc, [
    ['Identified Problems', lead.identifiedProblems],
    ['Potential AKorix Services', lead.potentialServices],
  ]);
  drawLongTextBlock(doc, 'Suggested Solution', opp.suggestedSolution);
  drawLongTextBlock(doc, 'Research Notes', opp.researchNotes);

  // F. Lead Management
  drawSectionHeader(doc, 'Lead Management', 'F.');
  drawKeyValueGrid(
    doc,
    [
      ['Lead Serial Number', lead.serialNumber],
      ['Lead Source', lead.source],
      ['Lead Status', lead.status],
      ['Priority', lead.priority],
      ['Assigned To', lead.assignedTo],
      ['Date Found', formatDateLabel(lead.dateFound)],
      ['First Contact Date', formatDateLabel(lead.firstContactDate)],
      ['Last Contact Date', formatDateLabel(lead.lastContactDate)],
      ['Next Follow-up Date', formatDateLabel(lead.nextFollowupDate)],
    ],
    3
  );
  drawKeyValueGrid(doc, [['Next Action', lead.nextAction]], 1);
  drawLongTextBlock(doc, 'Internal Notes', lead.notes);

  // G. Complete Contact History (newest first)
  drawSectionHeader(doc, `Complete Contact History (${history.length})`, 'G.');
  drawTable(
    doc,
    [
      { label: 'Date', width: 1.2, render: (r) => formatDateLabel(r.contactDate) },
      { label: 'Method', width: 1.0, key: 'method' },
      { label: 'Outcome', width: 1.8, key: 'outcome', bold: true },
      { label: 'Notes', width: 2.8, key: 'notes' },
      { label: 'Next Follow-up', width: 1.2, render: (r) => formatDateLabel(r.nextFollowupDate) },
    ],
    history,
    { emptyMessage: 'No contact history entries recorded for this lead yet.' }
  );

  // H. Complete Follow-up History
  drawSectionHeader(doc, `Complete Follow-up History (${sortedFollowups.length})`, 'H.');
  drawTable(
    doc,
    [
      { label: 'Due Date', width: 1.2, render: (r) => formatDateLabel(r.dueDate) },
      { label: 'Channel', width: 1.0, key: 'channel' },
      { label: 'Status', width: 1.1, render: (r) => (r.status ? r.status.charAt(0).toUpperCase() + r.status.slice(1) : 'Pending') },
      { label: 'Notes', width: 3.1, key: 'note' },
      { label: 'Completed', width: 1.3, render: (r) => (r.completedAt ? formatDateLabel(r.completedAt) : '—') },
    ],
    sortedFollowups,
    { emptyMessage: 'No follow-up tasks associated with this lead yet.' }
  );

  // I. Record Information
  drawSectionHeader(doc, 'Record Information', 'I.');
  drawKeyValueGrid(
    doc,
    [
      ['Created Date', formatDateTimeUtc(lead.createdAt)],
      ['Updated Date', formatDateTimeUtc(lead.updatedAt)],
      ['Lead ID', lead.id],
    ],
    3
  );
}

/**
 * Fetches latest saved lead + contact history + follow-ups directly from local JSON storage
 * and produces a complete Individual Lead PDF Report.
 */
export async function generateIndividualLeadPdf(leadId) {
  const cleanId = collapseWhitespace(leadId);
  if (!cleanId) {
    throw createAppError('Lead ID is required.', 400, 'LEAD_ID_REQUIRED');
  }

  const lead = await getLeadById(cleanId);
  if (!lead) {
    throw createAppError('Lead not found or has been deleted.', 404, 'LEAD_NOT_FOUND');
  }

  const { items: followups } = await listFollowups({ leadId: cleanId });
  const generatedAtText = formatDateTimeUtc(new Date().toISOString());
  const doc = createPdfDocument(`AKorix Individual Lead Report — ${lead.businessName || lead.id}`);
  const bufferPromise = collectPdfBuffer(doc);

  renderLeadReportContent(doc, lead, followups, generatedAtText);

  const runningTitle = `Individual Lead Report · ${lead.serialNumber || lead.businessName || ''}`.trim();
  stampHeadersAndFooters(doc, { runningTitle, generatedAtText });
  doc.end();

  const buffer = await bufferPromise;
  const filename = buildLeadPdfFilename(lead);
  return { buffer, filename, lead };
}

/**
 * Resolves leads using explicit leadIds and/or structured CRM filters.
 */
async function resolveTargetLeads({ leadIds = [], filters = {} } = {}) {
  const listParams = {
    limit: 'all',
    search: filters.search || '',
    countryId: filters.countryId || '',
    categoryId: filters.categoryId || '',
    status: filters.status || '',
    priority: filters.priority || '',
    source: filters.source || '',
    sourcePlatform: filters.sourcePlatform || '',
    followupDate: filters.followupDate || '',
    createdFrom: filters.dateFrom || filters.createdFrom || '',
    createdTo: filters.dateTo || filters.createdTo || '',
    sortBy: filters.sortBy || 'createdAt',
    sortDir: filters.sortDir || 'desc',
  };

  const result = await listLeads(listParams);
  let leads = result.data || [];

  if (Array.isArray(leadIds) && leadIds.length > 0) {
    const idSet = new Set(leadIds.map((id) => String(id || '').trim()).filter(Boolean));
    leads = leads.filter((lead) => idSet.has(lead.id));
  }

  return leads;
}

const REPORT_TYPE_LABELS = Object.freeze({
  all: 'All Leads Report',
  selected: 'Selected Leads Report',
  country: 'Country-wise Leads Report',
  category: 'Category-wise Leads Report',
  status: 'Status-wise Leads Report',
  priority: 'Priority-wise Leads Report',
  followup: 'Follow-up Report',
  'date-range': 'Date-range Leads Report',
});

const PRIORITY_ORDER = ['Urgent', 'High', 'Medium', 'Low'];

function groupByField(leads, getKey, sortOrder = null) {
  const map = new Map();
  for (const lead of leads) {
    const key = getKey(lead) || 'Unassigned';
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(lead);
  }
  const entries = Array.from(map.entries());
  if (sortOrder) {
    entries.sort((a, b) => {
      const ia = sortOrder.indexOf(a[0]);
      const ib = sortOrder.indexOf(b[0]);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  } else {
    entries.sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  }
  return entries;
}

function summarizeAppliedFilters(filters = {}, reportType = 'all', selectedCount = 0) {
  const parts = [];
  if (reportType === 'selected' && selectedCount > 0) {
    parts.push(`${selectedCount} selected lead(s)`);
  }
  if (filters.search) parts.push(`Search: "${filters.search}"`);
  if (filters.status) parts.push(`Status: ${filters.status}`);
  if (filters.priority) parts.push(`Priority: ${filters.priority}`);
  if (filters.source) parts.push(`Source: ${filters.source}`);
  if (filters.dateFrom || filters.createdFrom) {
    parts.push(`From: ${filters.dateFrom || filters.createdFrom}`);
  }
  if (filters.dateTo || filters.createdTo) {
    parts.push(`To: ${filters.dateTo || filters.createdTo}`);
  }
  if (filters.followupDate) parts.push(`Follow-up date: ${filters.followupDate}`);
  if (filters.bucket && filters.bucket !== 'all') parts.push(`Bucket: ${filters.bucket}`);
  return parts.length > 0 ? parts.join('  ·  ') : 'No extra filters applied (all matching records)';
}

/**
 * Generates an Advanced CRM PDF Report supporting all 8 report types:
 * all, selected, country, category, status, priority, followup, date-range.
 */
export async function generateAdvancedLeadsPdf({
  reportType = 'all',
  filters = {},
  leadIds = [],
} = {}) {
  const normalizedType = REPORT_TYPE_LABELS[reportType] ? reportType : 'all';
  if (normalizedType === 'selected' && (!Array.isArray(leadIds) || leadIds.length === 0)) {
    throw createAppError(
      'Select at least one lead to generate a Selected Leads Report.',
      400,
      'NO_LEADS_SELECTED'
    );
  }

  const reportTitle = REPORT_TYPE_LABELS[normalizedType];
  const generatedAtText = formatDateTimeUtc(new Date().toISOString());
  const doc = createPdfDocument(`AKorix CRM — ${reportTitle}`);
  const bufferPromise = collectPdfBuffer(doc);

  // Follow-up Report has its own dedicated dataset + KPI layout
  if (normalizedType === 'followup') {
    const fupRes = await listFollowups({
      bucket: filters.bucket || '',
      status: filters.followupStatus || '',
      dueDate: filters.followupDate || '',
      dateFrom: filters.dateFrom || filters.createdFrom || '',
      dateTo: filters.dateTo || filters.createdTo || '',
      search: filters.search || '',
    });

    const leadIdFilterSet =
      Array.isArray(leadIds) && leadIds.length > 0
        ? new Set(leadIds.map((id) => String(id).trim()))
        : null;
    const items = leadIdFilterSet
      ? fupRes.items.filter((i) => leadIdFilterSet.has(i.leadId))
      : fupRes.items;

    drawReportBanner(doc, {
      reportTitle,
      subtitle: summarizeAppliedFilters(filters, normalizedType, leadIds.length),
      rightBadgeLabel: 'Total Tasks',
      rightBadgeValue: String(items.length),
      generatedAtText,
    });

    drawSummaryKpiStrip(doc, [
      { label: 'Total Follow-ups', value: items.length, highlight: true },
      { label: 'Overdue', value: items.filter((f) => f.bucket === 'overdue').length, accentColor: COLORS.dangerText },
      { label: 'Due Today', value: items.filter((f) => f.bucket === 'today').length, accentColor: COLORS.primaryDark },
      { label: 'Upcoming', value: items.filter((f) => f.bucket === 'upcoming').length },
      { label: 'Completed', value: items.filter((f) => f.bucket === 'completed').length, accentColor: COLORS.successText },
    ]);

    drawSectionHeader(doc, `Follow-up Schedule (${items.length})`);
    drawTable(
      doc,
      [
        { label: 'Due Date', width: 1.2, render: (r) => formatDateLabel(r.dueDate) },
        { label: 'Business Name', width: 2.0, key: 'leadBusinessName', bold: true },
        { label: 'Channel', width: 1.0, key: 'channel' },
        { label: 'Bucket / Status', width: 1.2, render: (r) => `${r.bucket.toUpperCase()} (${r.status})` },
        { label: 'Phone', width: 1.3, key: 'leadPhone' },
        { label: 'Notes', width: 2.4, key: 'note' },
      ],
      items,
      { emptyMessage: 'No follow-up tasks match the selected criteria.' }
    );

    stampHeadersAndFooters(doc, { runningTitle: reportTitle, generatedAtText });
    doc.end();
    const buffer = await bufferPromise;
    return { buffer, filename: buildReportFilename(normalizedType, 'pdf'), count: items.length };
  }

  const leads = await resolveTargetLeads({
    leadIds: normalizedType === 'selected' ? leadIds : leadIds,
    filters,
  });

  // Resolve applied country/category names if IDs supplied
  const appliedSubtitle = summarizeAppliedFilters(filters, normalizedType, leadIds.length);
  drawReportBanner(doc, {
    reportTitle,
    subtitle: appliedSubtitle,
    rightBadgeLabel: 'Total Leads',
    rightBadgeValue: String(leads.length),
    generatedAtText,
  });

  const wonCount = leads.filter((l) => l.status === 'Won').length;
  const interestedCount = leads.filter((l) =>
    ['Interested', 'Meeting Scheduled', 'Proposal Sent', 'Negotiation'].includes(l.status)
  ).length;
  const highPriorityCount = leads.filter((l) => ['High', 'Urgent'].includes(l.priority)).length;
  const countriesCovered = new Set(leads.map((l) => l.countryName).filter(Boolean)).size;

  drawSummaryKpiStrip(doc, [
    { label: 'Total Leads', value: leads.length, highlight: true },
    { label: 'Active Hot', value: interestedCount, accentColor: COLORS.primaryDark },
    { label: 'High / Urgent', value: highPriorityCount, accentColor: COLORS.dangerText },
    { label: 'Won Deals', value: wonCount, accentColor: COLORS.successText },
    { label: 'Countries', value: countriesCovered },
  ]);

  const leadTableColumns = [
    { label: 'Serial #', width: 1.0, mono: true, render: (r) => r.serialNumber || '—' },
    { label: 'Business Name', width: 2.1, key: 'businessName', bold: true },
    { label: 'Country / City', width: 1.6, render: (r) => [r.city, r.countryName].filter(Boolean).join(', ') || 'Not Provided' },
    { label: 'Category', width: 1.3, key: 'categoryName' },
    { label: 'Phone / Email', width: 1.8, render: (r) => [r.phone, r.email].filter(Boolean).join('\n') || 'Not Provided' },
    { label: 'Status', width: 1.2, key: 'status' },
    { label: 'Priority', width: 0.9, key: 'priority' },
  ];

  const groupedConfigs = {
    country: { label: 'Country', getKey: (l) => l.countryName || 'Unspecified Country' },
    category: { label: 'Category', getKey: (l) => l.categoryName || 'Uncategorized' },
    status: { label: 'Status', getKey: (l) => l.status || 'New Lead' },
    priority: { label: 'Priority', getKey: (l) => l.priority || 'Medium', order: PRIORITY_ORDER },
  };

  if (groupedConfigs[normalizedType]) {
    const cfg = groupedConfigs[normalizedType];
    const groups = groupByField(leads, cfg.getKey, cfg.order);

    drawSectionHeader(doc, `${cfg.label} Summary Breakdown`);
    drawTable(
      doc,
      [
        { label: cfg.label, width: 3.0, key: 'name', bold: true },
        { label: 'Leads', width: 1.0, key: 'count', align: 'right' },
        { label: 'Share', width: 1.0, key: 'share', align: 'right' },
        { label: 'High / Urgent', width: 1.2, key: 'high', align: 'right' },
        { label: 'Won', width: 1.0, key: 'won', align: 'right' },
      ],
      groups.map(([name, groupLeads]) => ({
        name,
        count: groupLeads.length,
        share: leads.length > 0 ? `${Math.round((groupLeads.length / leads.length) * 100)}%` : '0%',
        high: groupLeads.filter((l) => ['High', 'Urgent'].includes(l.priority)).length,
        won: groupLeads.filter((l) => l.status === 'Won').length,
      })),
      { emptyMessage: 'No leads match the selected filters.' }
    );

    for (const [groupName, groupLeads] of groups) {
      drawSectionHeader(doc, `${groupName} (${groupLeads.length})`);
      drawTable(doc, leadTableColumns, groupLeads);
    }
  } else {
    drawSectionHeader(doc, `Leads Directory (${leads.length})`);
    drawTable(doc, leadTableColumns, leads, {
      emptyMessage: 'No leads match the selected criteria.',
    });
  }

  stampHeadersAndFooters(doc, { runningTitle: reportTitle, generatedAtText });
  doc.end();

  const buffer = await bufferPromise;
  return {
    buffer,
    filename: buildReportFilename(normalizedType, 'pdf'),
    count: leads.length,
  };
}

/**
 * Mode A — Combined Bulk PDF:
 * Summary / Index cover page followed by one complete Individual Lead Report
 * starting on a fresh page per selected lead.
 */
export async function generateBulkCombinedPdf({ leadIds = [], filters = {} } = {}) {
  const leads = await resolveTargetLeads({ leadIds, filters });
  if (leads.length === 0) {
    throw createAppError(
      'No leads matched your selection for bulk PDF export.',
      400,
      'NO_LEADS_SELECTED'
    );
  }

  // Fetch full lead details (sorted contactHistory) and follow-ups for every selected lead
  const detailedEntries = await Promise.all(
    leads.map(async (item) => {
      const [fullLead, fupRes] = await Promise.all([
        getLeadById(item.id),
        listFollowups({ leadId: item.id }),
      ]);
      return {
        lead: fullLead || item,
        followups: fupRes.items || [],
      };
    })
  );

  const generatedAtText = formatDateTimeUtc(new Date().toISOString());
  const doc = createPdfDocument(`AKorix Bulk Leads Report (${detailedEntries.length} Leads)`);
  const bufferPromise = collectPdfBuffer(doc);

  // Index / Summary page
  drawReportBanner(doc, {
    reportTitle: 'Bulk Leads Combined Report',
    subtitle: `${detailedEntries.length} complete lead report(s)  ·  Each lead starts on a new page`,
    rightBadgeLabel: 'Leads Included',
    rightBadgeValue: String(detailedEntries.length),
    generatedAtText,
  });

  drawSummaryKpiStrip(doc, [
    { label: 'Total Leads', value: detailedEntries.length, highlight: true },
    {
      label: 'With History',
      value: detailedEntries.filter((e) => (e.lead.contactHistory || []).length > 0).length,
    },
    {
      label: 'With Follow-ups',
      value: detailedEntries.filter((e) => (e.followups || []).length > 0).length,
    },
    {
      label: 'Countries',
      value: new Set(detailedEntries.map((e) => e.lead.countryName).filter(Boolean)).size,
    },
  ]);

  drawSectionHeader(doc, 'Report Index & Contents');
  drawTable(
    doc,
    [
      { label: '#', width: 0.5, key: 'idx', align: 'right' },
      { label: 'Serial #', width: 1.0, mono: true, render: (r) => r.serialNumber || '—' },
      { label: 'Business Name', width: 2.3, key: 'businessName', bold: true },
      { label: 'Location', width: 1.7, render: (r) => [r.city, r.countryName].filter(Boolean).join(', ') || 'Not Provided' },
      { label: 'Status', width: 1.2, key: 'status' },
      { label: 'Priority', width: 0.9, key: 'priority' },
    ],
    detailedEntries.map((entry, idx) => ({
      idx: idx + 1,
      serialNumber: entry.lead.serialNumber,
      businessName: entry.lead.businessName,
      city: entry.lead.city,
      countryName: entry.lead.countryName,
      status: entry.lead.status,
      priority: entry.lead.priority,
    }))
  );

  // Each lead starts cleanly on its own new page
  for (const entry of detailedEntries) {
    addCleanPage(doc);
    renderLeadReportContent(doc, entry.lead, entry.followups, generatedAtText);
  }

  stampHeadersAndFooters(doc, {
    runningTitle: `Bulk Combined Report · ${detailedEntries.length} Lead(s)`,
    generatedAtText,
  });
  doc.end();

  const buffer = await bufferPromise;
  return {
    buffer,
    filename: buildReportFilename('bulk-combined', 'pdf'),
    count: detailedEntries.length,
  };
}

/**
 * Mode B — Separate Individual PDF Files packaged inside a standards-compliant ZIP archive.
 */
export async function generateBulkZipPdf({ leadIds = [], filters = {} } = {}) {
  const leads = await resolveTargetLeads({ leadIds, filters });
  if (leads.length === 0) {
    throw createAppError(
      'No leads matched your selection for ZIP PDF export.',
      400,
      'NO_LEADS_SELECTED'
    );
  }

  const archiveEntries = [];
  for (const item of leads) {
    const { buffer, filename } = await generateIndividualLeadPdf(item.id);
    archiveEntries.push({ name: filename, data: buffer });
  }

  const zipBuffer = buildZipArchive(archiveEntries);
  return {
    buffer: zipBuffer,
    filename: buildReportFilename('bulk-zip', 'zip'),
    count: archiveEntries.length,
  };
}
