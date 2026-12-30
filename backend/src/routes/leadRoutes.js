import { Router } from 'express';
import {
  handleAddContactHistory,
  handleCheckDuplicate,
  handleCheckDuplicates,
  handleCreateLead,
  handleDeleteContactHistory,
  handleDeleteLead,
  handleExportLeadPdf,
  handleExportLeadsBulkPdf,
  handleExportLeadsPdf,
  handleGetLead,
  handleListLeads,
  handleUpdateContactTracking,
  handleUpdateLead,
} from '../controllers/leadController.js';

const router = Router();

router.get('/', handleListLeads);
router.post('/check-duplicates', handleCheckDuplicates);
router.post('/check-duplicate', handleCheckDuplicate);
router.post('/export/pdf/bulk', handleExportLeadsBulkPdf);
router.post('/export/pdf', handleExportLeadsPdf);
router.get('/:id/pdf', handleExportLeadPdf);
router.get('/:id', handleGetLead);
router.post('/', handleCreateLead);
router.put('/:id', handleUpdateLead);
router.patch('/:id', handleUpdateLead);
router.delete('/:id', handleDeleteLead);
router.patch('/:id/contact-tracking', handleUpdateContactTracking);
router.post('/:id/history', handleAddContactHistory);
router.delete('/:id/history/:entryId', handleDeleteContactHistory);

export default router;
