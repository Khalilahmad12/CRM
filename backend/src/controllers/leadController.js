import {
  addContactHistoryEntry,
  checkLeadDuplicates,
  createLead,
  deleteContactHistoryEntry,
  deleteLead,
  findDuplicateLeads,
  getLeadById,
  listLeads,
  updateLead,
  updateLeadContactTracking,
} from '../services/leadService.js';
import {
  validateContactHistoryInput,
  validateContactTrackingToggleInput,
  validateDuplicateCheckInput,
  validateLeadInput,
} from '../validators/leadValidator.js';
import {
  createContentDispositionHeader,
  generateAdvancedLeadsPdf,
  generateBulkCombinedPdf,
  generateBulkZipPdf,
  generateIndividualLeadPdf,
} from '../services/importExport/pdfReportService.js';
import { logActivity } from '../services/activityLogService.js';
import { getStorageRepository } from '../services/storage/index.js';

const ALLOWED_PDF_REPORT_TYPES = new Set([
  'all',
  'selected',
  'country',
  'category',
  'status',
  'priority',
  'followup',
  'date-range',
]);

export async function handleListLeads(req, res, next) {
  try {
    const {
      search,
      countryId,
      categoryId,
      status,
      contactStatus,
      priority,
      source,
      sourcePlatform,
      followupDate,
      createdFrom,
      createdTo,
      sortBy,
      sortDir,
      page,
      limit,
    } = req.query;

    const result = await listLeads({
      search,
      countryId,
      categoryId,
      status,
      contactStatus,
      priority,
      source,
      sourcePlatform,
      followupDate,
      createdFrom,
      createdTo,
      sortBy,
      sortDir,
      page,
      limit,
    });

    res.json({
      ok: true,
      count: result.data.length,
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages,
      sources: result.sources,
      data: result.data,
    });
  } catch (error) {
    next(error);
  }
}

export async function handleGetLead(req, res, next) {
  try {
    const lead = await getLeadById(req.params.id);
    if (!lead) {
      return res.status(404).json({
        ok: false,
        error: { code: 'LEAD_NOT_FOUND', message: 'Lead not found.' },
      });
    }
    return res.json({ ok: true, data: lead });
  } catch (error) {
    return next(error);
  }
}

export async function handleCreateLead(req, res, next) {
  try {
    const validation = validateLeadInput(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: validation.errors.join(' '),
          details: validation.errors,
        },
      });
    }

    const result = await createLead(validation.data, {
      source: validation.data.source || 'Manual',
      allowDuplicate: Boolean(req.body?.allowDuplicate),
      duplicateOverrideReason: String(req.body?.duplicateOverrideReason || '').slice(0, 500),
    });

    return res.status(201).json({
      ok: true,
      data: result.lead,
      autoCreated: result.autoCreated,
    });
  } catch (error) {
    return next(error);
  }
}

export async function handleUpdateLead(req, res, next) {
  try {
    const validation = validateLeadInput(req.body, { partial: true });
    if (!validation.valid) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: validation.errors.join(' '),
          details: validation.errors,
        },
      });
    }

    const result = await updateLead(req.params.id, validation.data);
    return res.json({
      ok: true,
      data: result.lead,
      autoCreated: result.autoCreated,
    });
  } catch (error) {
    return next(error);
  }
}

export async function handleDeleteLead(req, res, next) {
  try {
    const result = await deleteLead(req.params.id);
    return res.json({
      ok: true,
      data: result.lead,
      removedFollowups: result.removedFollowups,
    });
  } catch (error) {
    return next(error);
  }
}

export async function handleAddContactHistory(req, res, next) {
  try {
    const validation = validateContactHistoryInput(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: validation.errors.join(' '),
          details: validation.errors,
        },
      });
    }

    const result = await addContactHistoryEntry(req.params.id, validation.data);
    return res.status(201).json({
      ok: true,
      data: result.entry,
      lead: result.lead,
      followup: result.followup,
    });
  } catch (error) {
    return next(error);
  }
}

export async function handleUpdateContactTracking(req, res, next) {
  try {
    const validation = validateContactTrackingToggleInput(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: validation.errors.join(' '),
          details: validation.errors,
        },
      });
    }

    const result = await updateLeadContactTracking(
      req.params.id,
      validation.data
    );
    return res.json({
      ok: true,
      data: result.lead,
      followup: result.followup,
    });
  } catch (error) {
    return next(error);
  }
}

export async function handleCheckDuplicates(req, res, next) {
  try {
    const validation = validateDuplicateCheckInput(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: validation.errors.join(' '),
          details: validation.errors,
        },
      });
    }

    const result = await checkLeadDuplicates(validation.data, { logCheck: true });
    return res.json({
      ok: true,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function handleCheckDuplicate(req, res, next) {
  try {
    const validation = validateDuplicateCheckInput(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: validation.errors.join(' '),
          details: validation.errors,
        },
      });
    }

    const duplicates = await findDuplicateLeads(validation.data);
    return res.json({
      ok: true,
      hasDuplicates: duplicates.length > 0,
      count: duplicates.length,
      duplicates,
    });
  } catch (error) {
    return next(error);
  }
}

export async function handleDeleteContactHistory(req, res, next) {
  try {
    const updatedLead = await deleteContactHistoryEntry(
      req.params.id,
      req.params.entryId
    );
    return res.json({ ok: true, data: updatedLead });
  } catch (error) {
    return next(error);
  }
}

export async function handleExportLeadPdf(req, res, next) {
  try {
    const leadId = String(req.params.id || '').trim();
    if (!leadId) {
      return res.status(400).json({
        ok: false,
        error: { code: 'INVALID_ID', message: 'A valid lead ID is required.' },
      });
    }

    const { buffer, filename, lead } = await generateIndividualLeadPdf(leadId);
    const storage = getStorageRepository();
    const stored = await storage.storeFileObject({
      kind: 'export',
      filename,
      buffer,
      contentType: 'application/pdf',
      format: 'pdf',
      reportType: 'individual-lead',
      relatedLeadId: lead.id,
    });

    logActivity({
      action: 'lead.pdf_exported',
      entityType: 'lead',
      entityId: lead.id,
      summary: `Exported individual PDF report for "${lead.businessName || lead.id}".`,
    }).catch(() => {});

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', createContentDispositionHeader(filename));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Export-File-Id', stored.id);
    return res.send(buffer);
  } catch (error) {
    return next(error);
  }
}

export async function handleExportLeadsPdf(req, res, next) {
  try {
    const { reportType = 'all', filters = {}, leadIds = [] } = req.body || {};
    const normalizedType = String(reportType || 'all').trim().toLowerCase();

    if (!ALLOWED_PDF_REPORT_TYPES.has(normalizedType)) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_REPORT_TYPE',
          message: `Report type must be one of: ${Array.from(ALLOWED_PDF_REPORT_TYPES).join(', ')}.`,
        },
      });
    }

    const cleanFilters = filters && typeof filters === 'object' ? filters : {};
    const cleanLeadIds = Array.isArray(leadIds)
      ? leadIds.map((id) => String(id || '').trim()).filter(Boolean)
      : [];

    if (normalizedType === 'selected' && cleanLeadIds.length === 0) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'NO_LEADS_SELECTED',
          message: 'Select at least one lead to generate a Selected Leads Report.',
        },
      });
    }

    const { buffer, filename, count } = await generateAdvancedLeadsPdf({
      reportType: normalizedType,
      filters: cleanFilters,
      leadIds: cleanLeadIds,
    });
    const storage = getStorageRepository();
    const stored = await storage.storeFileObject({
      kind: 'export',
      filename,
      buffer,
      contentType: 'application/pdf',
      format: 'pdf',
      reportType: normalizedType,
      metadata: { recordCount: count },
    });

    logActivity({
      action: 'leads.pdf_report_exported',
      entityType: 'lead',
      entityId: normalizedType,
      summary: `Exported ${normalizedType} PDF report (${count} record(s)).`,
    }).catch(() => {});

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', createContentDispositionHeader(filename));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Export-File-Id', stored.id);
    return res.send(buffer);
  } catch (error) {
    return next(error);
  }
}

export async function handleExportLeadsBulkPdf(req, res, next) {
  try {
    const { mode = 'combined', leadIds = [], filters = {} } = req.body || {};
    const normalizedMode = String(mode || 'combined').trim().toLowerCase();

    if (normalizedMode !== 'combined' && normalizedMode !== 'zip') {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_BULK_MODE',
          message: 'Bulk PDF export mode must be either "combined" or "zip".',
        },
      });
    }

    const cleanLeadIds = Array.isArray(leadIds)
      ? leadIds.map((id) => String(id || '').trim()).filter(Boolean)
      : [];
    const cleanFilters = filters && typeof filters === 'object' ? filters : {};

    if (normalizedMode === 'zip') {
      const { buffer, filename, count } = await generateBulkZipPdf({
        leadIds: cleanLeadIds,
        filters: cleanFilters,
      });
      const storage = getStorageRepository();
      const stored = await storage.storeFileObject({
        kind: 'export',
        filename,
        buffer,
        contentType: 'application/zip',
        format: 'zip',
        reportType: 'bulk-zip',
        metadata: { recordCount: count },
      });

      logActivity({
        action: 'leads.bulk_zip_exported',
        entityType: 'lead',
        entityId: 'bulk-zip',
        summary: `Exported ${count} individual lead PDF(s) as ZIP archive.`,
      }).catch(() => {});

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', createContentDispositionHeader(filename));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Export-File-Id', stored.id);
      return res.send(buffer);
    }

    const { buffer, filename, count } = await generateBulkCombinedPdf({
      leadIds: cleanLeadIds,
      filters: cleanFilters,
    });
    const storage = getStorageRepository();
    const stored = await storage.storeFileObject({
      kind: 'export',
      filename,
      buffer,
      contentType: 'application/pdf',
      format: 'pdf',
      reportType: 'bulk-combined',
      metadata: { recordCount: count },
    });

    logActivity({
      action: 'leads.bulk_pdf_exported',
      entityType: 'lead',
      entityId: 'bulk-combined',
      summary: `Exported combined bulk PDF report for ${count} lead(s).`,
    }).catch(() => {});

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', createContentDispositionHeader(filename));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Export-File-Id', stored.id);
    return res.send(buffer);
  } catch (error) {
    return next(error);
  }
}
