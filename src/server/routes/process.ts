import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { getFileData } from './upload';
import { groupProductsByFamily } from '../services/productGrouper';
import { extractProductsWithGroq } from '../services/groqService';
import {
  normalizeProductFamily,
  normalizeProduct,
} from '../services/dataNormalizer';
import { generateOutputCSV } from '../services/csvGenerator';
import {
  ProcessingJob,
  ProcessJobResponse,
  ProcessStatusResponse,
  ProcessResultResponse,
  LogEntry,
  NormalizedProduct,
} from '../types';
import { logOperation, logError } from '../utils/logger';

const router = Router();

// Store processing jobs in memory (in production, use Redis or database)
const processingJobs = new Map<string, ProcessingJob>();
// Track jobs by fileId to prevent duplicates
const jobsByFileId = new Map<string, string>(); // fileId -> jobId
// Lock to prevent race conditions when creating jobs
const jobCreationLocks = new Map<string, Promise<string>>(); // fileId -> Promise<jobId>

/**
 * Process a product family and update job status
 */
async function processProductFamily(
  job: ProcessingJob,
  familyIndex: number,
  family: any
): Promise<NormalizedProduct[]> {
  try {
    // Update current family
    job.currentFamily = family.baseReference;
    job.logs.push({
      timestamp: new Date().toISOString(),
      level: 'info',
      message: `Processing product family ${family.baseReference}`,
      context: { familyIndex, totalVariants: family.variants.length },
    });

    // Extract with Groq API - pass log callback to add API logs to job
    const logCallback = (log: {
      timestamp: string;
      level: 'info' | 'warn' | 'error' | 'debug';
      message: string;
      context?: Record<string, unknown>;
    }) => {
      job.logs.push(log);
    };
    
    const aiExtracted = await extractProductsWithGroq(family, job.jobId, logCallback);

    // Normalize products (downloads images)
    const normalized = await normalizeProductFamily(family, aiExtracted, job.jobId, logCallback);

    // Update progress
    job.processedFamilies++;
    job.progress = Math.round(
      (job.processedFamilies / job.totalFamilies) * 100
    );

    job.logs.push({
      timestamp: new Date().toISOString(),
      level: 'info',
      message: `Completed processing family ${family.baseReference}`,
      context: { productsGenerated: normalized.length },
    });

    return normalized;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorDetails = error instanceof Error ? {
      error: errorMessage,
      errorType: error.constructor.name,
      stack: error.stack,
    } : { error: errorMessage };
    
    job.logs.push({
      timestamp: new Date().toISOString(),
      level: 'error',
      message: `Error processing family ${family.baseReference}`,
      context: errorDetails,
    });
    throw error;
  }
}

/**
 * Process file asynchronously
 */
async function processFileAsync(fileId: string, jobId: string) {
  const job = processingJobs.get(jobId);
  if (!job) return;

  try {
    job.status = 'processing';
    job.startTime = new Date();

    const fileData = getFileData(fileId);
    if (!fileData) {
      throw new Error('File data not found');
    }

    // Group products by family
    job.logs.push({
      timestamp: new Date().toISOString(),
      level: 'info',
      message: 'Grouping products by family',
    });

    const families = groupProductsByFamily(fileData.rows, fileId);
    job.totalFamilies = families.length;
    job.processedFamilies = 0;

    job.logs.push({
      timestamp: new Date().toISOString(),
      level: 'info',
      message: `Found ${families.length} product families`,
    });

    // Process each family
    const allNormalizedProducts: NormalizedProduct[] = [];

    for (let i = 0; i < families.length; i++) {
      const family = families[i];
      
      // Log family data BEFORE processing
      job.logs.push({
        timestamp: new Date().toISOString(),
        level: 'info',
        message: `[STEP 1: RAW FAMILY DATA] Family ${family.baseReference} - Before Processing`,
        context: {
          familyRef: family.baseReference,
          variantCount: family.variants.length,
          rawData: {
            variants: family.variants.map(v => ({
              REFERENCE: v.REFERENCE,
              NAME: v.NAME,
              'FRAME COLOR': v['FRAME COLOR'],
              SIZE: v.SIZE,
              DESCRIPTION: v.DESCRIPTION,
              CHARACTERISTICS: v.CHARACTERISTICS,
              COMPOSITION: v.COMPOSITION,
              EAN: v.EAN,
              LINKS: v.LINKS,
              PVP: v.PVP,
              'GoHub price': v['GoHub price'],
            })),
            primaryRow: {
              REFERENCE: family.primaryRow.REFERENCE,
              NAME: family.primaryRow.NAME,
              DESCRIPTION: family.primaryRow.DESCRIPTION,
            },
          },
        },
      });
      
      try {
        const normalized = await processProductFamily(job, i, family);
        allNormalizedProducts.push(...normalized);
      } catch (error) {
        logError('FAMILY_PROCESSING', error as Error, {
          jobId,
          familyRef: family.baseReference,
        });
        
        // Fallback: Generate products without AI if API fails
        job.logs.push({
          timestamp: new Date().toISOString(),
          level: 'warn',
          message: `AI extraction failed for family ${family.baseReference}, using fallback normalization`,
          context: { error: (error as Error).message.substring(0, 100) },
        });
        
        try {
          // Generate one product per variant using fallback normalization
          const fallbackProducts: NormalizedProduct[] = [];
          const fallbackLogCallback = (log: {
            timestamp: string;
            level: 'info' | 'warn' | 'error' | 'debug';
            message: string;
            context?: Record<string, unknown>;
          }) => {
            job.logs.push(log);
          };
          for (const variant of family.variants) {
            const normalized = await normalizeProduct(
              {}, // Empty AI extraction - will use smart family merging
              variant,
              family, // Pass full family for intelligent data merging
              job.jobId,
              fallbackLogCallback
            );
            fallbackProducts.push(normalized);
          }
          
          allNormalizedProducts.push(...fallbackProducts);
          job.processedFamilies++;
          job.progress = Math.round(
            (job.processedFamilies / job.totalFamilies) * 100
          );
          
          job.logs.push({
            timestamp: new Date().toISOString(),
            level: 'info',
            message: `Fallback normalization successful for family ${family.baseReference}`,
            context: { productsGenerated: fallbackProducts.length },
          });
        } catch (fallbackError) {
          logError('FALLBACK_NORMALIZATION', fallbackError as Error, {
            jobId,
            familyRef: family.baseReference,
          });
          job.logs.push({
            timestamp: new Date().toISOString(),
            level: 'error',
            message: `Fallback normalization also failed for family ${family.baseReference}`,
            context: { error: (fallbackError as Error).message },
          });
          // Continue with next family even if fallback fails
        }
      }
    }

    // Generate output CSV
    job.logs.push({
      timestamp: new Date().toISOString(),
      level: 'info',
      message: 'Generating output CSV',
    });

    const outputId = uuidv4();
    const outputPath = await generateOutputCSV(
      allNormalizedProducts,
      outputId,
      jobId
    );

    // Update job with result
    job.status = 'completed';
    job.endTime = new Date();
    job.progress = 100;
    job.result = {
      outputId,
      filename: `output_${outputId}.csv`,
      totalProducts: allNormalizedProducts.length,
    };

    job.logs.push({
      timestamp: new Date().toISOString(),
      level: 'info',
      message: 'Processing completed successfully',
      context: {
        totalProducts: allNormalizedProducts.length,
        outputId,
      },
    });
  } catch (error) {
    job.status = 'failed';
    job.endTime = new Date();
    job.error = (error as Error).message;

    job.logs.push({
      timestamp: new Date().toISOString(),
      level: 'error',
      message: 'Processing failed',
      context: { error: (error as Error).message },
    });

    logError('FILE_PROCESSING', error as Error, { jobId, fileId });
  }
}

/**
 * POST /api/process/:fileId
 * Start processing a file
 * Uses atomic job creation to prevent race conditions
 */
router.post('/:fileId', async (req: Request, res: Response) => {
  try {
    const { fileId } = req.params;
    const fileData = getFileData(fileId);

    if (!fileData) {
      return res.status(404).json({ error: 'File not found' });
    }

    // Atomic job creation to prevent race conditions
    let jobId: string;
    
    // Check if there's already a job creation in progress for this fileId
    const existingLock = jobCreationLocks.get(fileId);
    if (existingLock) {
      // Wait for the existing job creation to complete
      jobId = await existingLock;
    logOperation('PROCESS_START', {
      fileId,
      jobId,
      message: 'Duplicate request - waiting for existing job creation',
      duplicateRequest: true,
    });
    } else {
      // Create a new job creation lock
      const jobCreationPromise = (async () => {
        // Double-check if job already exists (another request might have created it)
        const existingJobId = jobsByFileId.get(fileId);
        if (existingJobId) {
          const existingJob = processingJobs.get(existingJobId);
          if (existingJob) {
            // If job is still processing or queued, return existing job
            if (existingJob.status === 'queued' || existingJob.status === 'processing') {
              logOperation('PROCESS_START', {
                fileId,
                jobId: existingJobId,
                message: 'Returning existing job (double-check)',
              });
              return existingJobId;
            }
            // If job is completed or failed, allow creating a new one
            jobsByFileId.delete(fileId);
            processingJobs.delete(existingJobId);
          }
        }

        // Create new processing job
        const newJobId = uuidv4();
        const job: ProcessingJob = {
          jobId: newJobId,
          fileId,
          status: 'queued',
          progress: 0,
          totalFamilies: 0,
          processedFamilies: 0,
          logs: [
            {
              timestamp: new Date().toISOString(),
              level: 'info',
              message: 'Processing job created',
            },
          ],
          startTime: new Date(),
        };

        processingJobs.set(newJobId, job);
        jobsByFileId.set(fileId, newJobId);

        // Start processing asynchronously
        processFileAsync(fileId, newJobId).catch((error) => {
          logError('ASYNC_PROCESSING', error as Error, { jobId: newJobId, fileId });
        });

        logOperation('PROCESS_START', {
          fileId,
          jobId: newJobId,
          message: 'New job created',
          duplicateRequest: false,
          timestamp: new Date().toISOString(),
        });

        return newJobId;
      })();

      // Store the promise as a lock
      jobCreationLocks.set(fileId, jobCreationPromise);
      
      try {
        jobId = await jobCreationPromise;
      } finally {
        // Remove the lock after job creation completes
        jobCreationLocks.delete(fileId);
      }
    }

    // Get the job to return its status
    const job = processingJobs.get(jobId);
    if (!job) {
      return res.status(500).json({ error: 'Job creation failed' });
    }

    const response: ProcessJobResponse = {
      jobId,
      status: job.status,
      message: job.status === 'queued' || job.status === 'processing' 
        ? 'Processing started' 
        : 'Job already exists',
    };

    res.json(response);
  } catch (error) {
    logError('PROCESS_START', error as Error, { fileId: req.params.fileId });
    res.status(500).json({
      error: 'Failed to start processing',
      message: (error as Error).message,
    });
  }
});

/**
 * GET /api/process/:jobId/status
 * Get processing status
 */
router.get('/:jobId/status', (req: Request, res: Response) => {
  try {
    const { jobId } = req.params;
    const job = processingJobs.get(jobId);

    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    const response: ProcessStatusResponse = {
      jobId,
      status: job.status,
      progress: job.progress,
      currentFamily: job.currentFamily,
      totalFamilies: job.totalFamilies,
      processedFamilies: job.processedFamilies,
      logs: job.logs.slice(-50), // Last 50 logs
      error: job.error,
    };

    res.json(response);
  } catch (error) {
    logError('STATUS_CHECK', error as Error, { jobId: req.params.jobId });
    res.status(500).json({
      error: 'Failed to get status',
      message: (error as Error).message,
    });
  }
});

/**
 * GET /api/process/:jobId/result
 * Get processing result
 */
router.get('/:jobId/result', (req: Request, res: Response) => {
  try {
    const { jobId } = req.params;
    const job = processingJobs.get(jobId);

    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    if (job.status !== 'completed') {
      return res.status(400).json({
        error: 'Job not completed',
        status: job.status,
      });
    }

    if (!job.result) {
      return res.status(500).json({ error: 'Result not available' });
    }

    const response: ProcessResultResponse = {
      jobId,
      status: 'completed',
      outputId: job.result.outputId,
      filename: job.result.filename,
      totalProducts: job.result.totalProducts,
      downloadUrl: `/api/download/${job.result.outputId}`,
    };

    res.json(response);
  } catch (error) {
    logError('RESULT_FETCH', error as Error, { jobId: req.params.jobId });
    res.status(500).json({
      error: 'Failed to get result',
      message: (error as Error).message,
    });
  }
});

/**
 * Get job from cache
 */
export function getJob(jobId: string): ProcessingJob | undefined {
  return processingJobs.get(jobId);
}

export default router;

