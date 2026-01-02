/**
 * Extract images from ZIP files downloaded from Dropbox
 */

import AdmZip from 'adm-zip';
import fs from 'fs/promises';
import path from 'path';
import { logger } from '../utils/logger';

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];

/**
 * Extract image files from a ZIP archive
 * Returns array of paths to extracted image files
 */
export async function extractImagesFromZip(
  zipPath: string,
  outputDir: string,
  productRef: string
): Promise<string[]> {
  const extractedImages: string[] = [];

  try {
    // Ensure output directory exists
    await fs.mkdir(outputDir, { recursive: true });

    // Open ZIP file
    const zip = new AdmZip(zipPath);
    const zipEntries = zip.getEntries();

    logger.info(`ZIP file contains ${zipEntries.length} entries`, { zipPath });

    let imageIndex = 0;

    for (const entry of zipEntries) {
      // Skip directories
      if (entry.isDirectory || entry.entryName.endsWith('/')) {
        continue;
      }

      // Skip absolute paths
      if (entry.entryName.startsWith('/')) {
        logger.warn(`Skipping absolute path entry: ${entry.entryName}`);
        continue;
      }

      // Check if it's an image file
      const ext = path.extname(entry.entryName).toLowerCase();
      if (!IMAGE_EXTENSIONS.includes(ext)) {
        continue;
      }

      try {
        imageIndex++;
        const finalName = `${productRef}_image${imageIndex}${ext}`;
        const outputPath = path.join(outputDir, finalName);

        // Extract the file
        const fileData = entry.getData();
        await fs.writeFile(outputPath, fileData);

        extractedImages.push(outputPath);
        logger.info(`Extracted image from ZIP: ${finalName}`, {
          originalName: entry.entryName,
          extractedPath: outputPath,
          size: fileData.length,
        });
      } catch (error) {
        logger.error('Error extracting ZIP entry', {
          error: error instanceof Error ? error.message : String(error),
          entry: entry.entryName,
        });
      }
    }

    logger.info(`Extracted ${extractedImages.length} images from ZIP`, {
      zipPath,
      totalEntries: zipEntries.length,
    });

    return extractedImages;
  } catch (error) {
    logger.error('Failed to extract images from ZIP', {
      error: error instanceof Error ? error.message : String(error),
      zipPath,
    });
    throw error;
  }
}
