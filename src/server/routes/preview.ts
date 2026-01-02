import { Router, Request, Response } from 'express';
import { getFileData } from './upload';
import { groupProductsByFamily } from '../services/productGrouper';
import { PreviewResponse } from '../types';
import { logError } from '../utils/logger';

const router = Router();

/**
 * GET /api/preview/:fileId
 * Get preview of uploaded file data
 */
router.get('/:fileId', (req: Request, res: Response) => {
  try {
    const { fileId } = req.params;
    const fileData = getFileData(fileId);

    if (!fileData) {
      return res.status(404).json({ error: 'File not found' });
    }

    // Limit rows for preview (first 100)
    const previewRows = fileData.rows.slice(0, 100);

    // Group products to get family count
    const families = groupProductsByFamily(fileData.rows, fileId);

    const response: PreviewResponse = {
      headers: fileData.headers,
      rows: previewRows,
      totalRows: fileData.totalRows,
      productFamilies: families.length,
    };

    res.json(response);
  } catch (error) {
    logError('FILE_PREVIEW', error as Error, { fileId: req.params.fileId });
    res.status(500).json({
      error: 'Failed to preview file',
      message: (error as Error).message,
    });
  }
});

export default router;

