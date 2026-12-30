import ExcelJS from 'exceljs';
import { listLeads } from '../leadService.js';
import { sanitizeCsvCell } from '../../utils/normalize.js';
import { generateAdvancedLeadsPdf } from './pdfReportService.js';

const EXPORT_COLUMNS = [
  { header: 'Serial Number', key: 'serialNumber', width: 16 },
  { header: 'Lead ID', key: 'id', width: 28 },
  { header: 'Business Name', key: 'businessName', width: 26 },
  { header: 'Category', key: 'categoryName', width: 22 },
  { header: 'Country', key: 'countryName', width: 18 },
  { header: 'Country ISO2', key: 'countryISO2', width: 14 },
  { header: 'Calling Code', key: 'callingCode', width: 14 },
  { header: 'State', key: 'state', width: 16 },
  { header: 'City', key: 'city', width: 16 },
  { header: 'Contact Person', key: 'contactPerson', width: 22 },
  { header: 'Decision Maker', key: 'decisionMaker', width: 22 },
  { header: 'Email', key: 'email', width: 28 },
  { header: 'Phone', key: 'phone', width: 18 },
  { header: 'WhatsApp', key: 'whatsapp', width: 18 },
  { header: 'Website', key: 'website', width: 24 },
  { header: 'Source', key: 'source', width: 16 },
  { header: 'Status', key: 'status', width: 18 },
  { header: 'Priority', key: 'priority', width: 12 },
  { header: 'Last Contact', key: 'lastContactDate', width: 14 },
  { header: 'Next Follow-up', key: 'nextFollowupDate', width: 14 },
  { header: 'Created At', key: 'createdAt', width: 22 },
];

async function getAllFilteredLeads(filters = {}) {
  const result = await listLeads({ ...filters, limit: 'all' });
  return result.data || [];
}

export async function exportLeadsAsCsv(filters = {}) {
  const leads = await getAllFilteredLeads(filters);
  const headerLine = EXPORT_COLUMNS.map((col) => `"${col.header}"`).join(',');
  const dataLines = leads.map((lead) =>
    EXPORT_COLUMNS.map((col) => {
      const safe = sanitizeCsvCell(lead[col.key] ?? '').replace(/"/g, '""');
      return `"${safe}"`;
    }).join(',')
  );
  return [headerLine, ...dataLines].join('\r\n');
}

export async function exportLeadsAsExcel(filters = {}) {
  const leads = await getAllFilteredLeads(filters);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'AKorix Lead Management CRM';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Leads');
  sheet.columns = EXPORT_COLUMNS;
  sheet.getRow(1).font = { bold: true };

  for (const lead of leads) {
    sheet.addRow(lead);
  }

  return workbook.xlsx.writeBuffer();
}

export async function exportLeadsAsPdf(filters = {}) {
  const { buffer } = await generateAdvancedLeadsPdf({
    reportType: 'all',
    filters,
  });
  return buffer;
}
