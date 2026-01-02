import { Router, Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { getOutputFilePath, outputFileExists } from '../services/csvGenerator';
import { logError } from '../utils/logger';

const router = Router();

/**
 * GET /api/download/:outputId
 * Download generated output file
 */
router.get('/:outputId', (req: Request, res: Response) => {
  try {
    const { outputId } = req.params;

    if (!outputFileExists(outputId)) {
      return res.status(404).json({ error: 'Output file not found' });
    }

    const filePath = getOutputFilePath(outputId);
    const filename = `output_${outputId}.csv`;

    // Set headers for file download
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`
    );

    // Stream file to response
    const fileStream = fs.createReadStream(filePath);
    fileStream.pipe(res);

    fileStream.on('error', (error) => {
      logError('FILE_DOWNLOAD', error as Error, { outputId });
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to download file' });
      }
    });
  } catch (error) {
    logError('DOWNLOAD_ERROR', error as Error, {
      outputId: req.params.outputId,
    });
    res.status(500).json({
      error: 'Failed to download file',
      message: (error as Error).message,
    });
  }
});

export default router;

