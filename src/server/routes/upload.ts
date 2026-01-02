import { Router, Request, Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { parseFile, isSupportedFile } from '../services/fileParser';
import { logFileUpload, logError } from '../utils/logger';
import { UploadResponse } from '../types';

const router = Router();

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadsDir = path.join(process.cwd(), 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const fileId = uuidv4();
    const ext = path.extname(file.originalname);
    cb(null, `${fileId}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB
  },
  fileFilter: (req, file, cb) => {
    if (isSupportedFile(file.originalname)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file format. Please upload CSV or Excel files.'));
    }
  },
});

// Store parsed file data in memory (in production, use Redis or database)
const fileDataCache = new Map<string, any>();

/**
 * POST /api/upload
 * Upload and parse a CSV/Excel file
 */
router.post('/', upload.single('file'), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const fileId = path.basename(req.file.filename, path.extname(req.file.filename));
    const filePath = req.file.path;

    // Parse the file
    const parseResult = await parseFile(filePath);

    // Store parsed data
    fileDataCache.set(fileId, {
      filename: req.file.originalname,
      path: filePath,
      ...parseResult,
    });

    logFileUpload(fileId, req.file.originalname, req.file.size);

    const response: UploadResponse = {
      fileId,
      filename: req.file.originalname,
      size: req.file.size,
      rows: parseResult.totalRows,
      columns: parseResult.headers,
    };

    res.json(response);
  } catch (error) {
    logError('FILE_UPLOAD', error as Error);
    res.status(500).json({
      error: 'Failed to upload file',
      message: (error as Error).message,
    });
  }
});

/**
 * Get file data from cache
 */
export function getFileData(fileId: string) {
  return fileDataCache.get(fileId);
}

export default router;

