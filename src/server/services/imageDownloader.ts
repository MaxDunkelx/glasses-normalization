import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import https from 'https';
import http from 'http';
import { logger } from '../utils/logger';
import { extractImagesFromZip } from './zipExtractor';

const IMAGES_DIR = path.join(process.cwd(), 'outputs', 'images');
const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;

/**
 * Ensure images directory exists
 */
async function ensureImagesDir(): Promise<void> {
  try {
    await fs.mkdir(IMAGES_DIR, { recursive: true });
  } catch (error) {
    logger.error('Failed to create images directory', { error });
    throw error;
  }
}

/**
 * Download ZIP file from Dropbox and extract images
 */
async function downloadAndExtractZip(
  zipUrl: string,
  filename: string,
  jobId: string
): Promise<string | null> {
  try {
    await ensureImagesDir();
    const jobDir = path.join(IMAGES_DIR, jobId);
    await fs.mkdir(jobDir, { recursive: true });

    const tempZipPath = path.join(jobDir, `${filename}_temp.zip`);

    return new Promise((resolve, reject) => {
      const protocol = zipUrl.startsWith('https') ? https : http;
      
      const urlObj = new URL(zipUrl);
      const options = {
        hostname: urlObj.hostname,
        path: urlObj.pathname + urlObj.search,
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
          'Accept': '*/*',
        },
      };

      const request = protocol.get(options, async (response) => {
        // Follow redirects
        if (response.statusCode === 301 || response.statusCode === 302 || 
            response.statusCode === 307 || response.statusCode === 308) {
          const redirectUrl = response.headers.location;
          if (redirectUrl) {
            const fullRedirectUrl = redirectUrl.startsWith('http') 
              ? redirectUrl 
              : new URL(redirectUrl, zipUrl).href;
            return downloadAndExtractZip(fullRedirectUrl, filename, jobId)
              .then(resolve)
              .catch(reject);
          }
        }

        if (response.statusCode && response.statusCode >= 400) {
          logger.warn(`Failed to download ZIP: ${response.statusCode}`, {
            zipUrl,
            statusCode: response.statusCode,
          });
          return resolve(null);
        }

        // Check if it's actually a ZIP file
        const contentType = (response.headers['content-type'] || '').toLowerCase();
        const isZip = contentType.includes('application/zip') || 
                     contentType.includes('application/x-zip-compressed') ||
                     zipUrl.includes('zip_download_get');

        if (!isZip && response.statusCode === 200) {
          // Might still be a ZIP even if content-type is wrong
          logger.info(`Downloading as ZIP (content-type: ${contentType})`, { zipUrl });
        }

        const fileStream = fsSync.createWriteStream(tempZipPath);
        response.pipe(fileStream);

        fileStream.on('finish', async () => {
          fileStream.close();
          
          try {
            // Verify it's a ZIP file
            const stats = await fs.stat(tempZipPath);
            if (stats.size < 100) {
              await fs.unlink(tempZipPath);
              logger.warn(`Downloaded ZIP file is too small`, { zipUrl, size: stats.size });
              return resolve(null);
            }

            // Check file header (ZIP files start with PK)
            const fullBuffer = await fs.readFile(tempZipPath);
            const buffer = fullBuffer.slice(0, 2);
            if (buffer[0] !== 0x50 || buffer[1] !== 0x4B) { // PK
              await fs.unlink(tempZipPath);
              logger.warn(`Downloaded file is not a ZIP (starts with: ${buffer[0]}, ${buffer[1]})`, { zipUrl });
              return resolve(null);
            }

            // Extract images from ZIP
            const productRef = filename.replace(/[^a-zA-Z0-9]/g, '_');
            const extractedPaths = await extractImagesFromZip(tempZipPath, jobDir, productRef);

            // Delete temp ZIP file
            await fs.unlink(tempZipPath);

            if (extractedPaths.length === 0) {
              logger.warn(`No images found in ZIP file`, { zipUrl });
              return resolve(null);
            }

            // Return URL to first extracted image
            const firstImage = path.basename(extractedPaths[0]);
            logger.info(`Extracted ${extractedPaths.length} images from ZIP`, {
              zipUrl,
              extractedCount: extractedPaths.length,
              firstImage,
            });

            resolve(`${BASE_URL}/images/${jobId}/${firstImage}`);
          } catch (error) {
            logger.error('Error processing ZIP file', { error, zipUrl });
            fs.unlink(tempZipPath).catch(() => {});
            resolve(null);
          }
        });

        fileStream.on('error', (error) => {
          fs.unlink(tempZipPath).catch(() => {});
          logger.error('Error saving ZIP file', { error, zipUrl });
          reject(error);
        });
      });

      request.on('error', (error) => {
        logger.error('Error downloading ZIP', { error, zipUrl });
        reject(error);
      });

      request.setTimeout(60000, () => {
        request.destroy();
        logger.warn(`ZIP download timeout`, { zipUrl });
        reject(new Error('Download timeout'));
      });
    });
  } catch (error) {
    logger.error('Failed to download ZIP', { error, zipUrl });
    return null;
  }
}

/**
 * Download an image from URL and save it locally
 * Returns the full URL to access the image (e.g., http://localhost:3000/images/jobId/filename.jpg)
 */
export async function downloadImage(
  imageUrl: string,
  filename: string,
  jobId: string
): Promise<string | null> {
  if (!imageUrl || !imageUrl.startsWith('http')) {
    return null;
  }

  // Skip Dropbox folder links (/sh/) - these are folder pages, not downloadable
  if (imageUrl.includes('dropbox.com/sh/') || imageUrl.includes('/sh/')) {
    logger.warn(`Skipping Dropbox folder link (cannot download as image)`, {
      imageUrl,
      filename,
    });
    return null;
  }

  // Check if this is a Dropbox /scl/ link that will download as ZIP
  const isDropboxZipLink = imageUrl.includes('dropbox.com/scl/') && 
                           (imageUrl.includes('dl=1') || imageUrl.includes('&dl=1'));
  
  if (isDropboxZipLink) {
    // Download ZIP and extract images
    return downloadAndExtractZip(imageUrl, filename, jobId);
  }

  try {
    await ensureImagesDir();
    
    // Create job-specific subdirectory
    const jobDir = path.join(IMAGES_DIR, jobId);
    await fs.mkdir(jobDir, { recursive: true });

    // Sanitize filename
    const sanitizedFilename = filename
      .replace(/[^a-zA-Z0-9.-]/g, '_')
      .substring(0, 200); // Limit filename length

    // Get file extension from URL or default to .jpg
    let urlExtension = '.jpg';
    try {
      const urlPath = new URL(imageUrl).pathname;
      const ext = path.extname(urlPath);
      if (ext && ['.jpg', '.jpeg', '.png', '.gif', '.webp'].includes(ext.toLowerCase())) {
        urlExtension = ext.toLowerCase();
      }
    } catch {
      // If URL parsing fails, use default extension
    }

    const finalFilename = sanitizedFilename + urlExtension;
    const filePath = path.join(jobDir, finalFilename);

    // Check if file already exists
    try {
      await fs.access(filePath);
      logger.info(`Image already exists: ${finalFilename}`, { jobId, imageUrl });
      return `${BASE_URL}/images/${jobId}/${finalFilename}`;
    } catch {
      // File doesn't exist, proceed with download
    }

    // Download the image
    return new Promise((resolve, reject) => {
      const protocol = imageUrl.startsWith('https') ? https : http;
      
      // Use proper headers to mimic browser request
      const urlObj = new URL(imageUrl);
      const options = {
        hostname: urlObj.hostname,
        path: urlObj.pathname + urlObj.search,
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'image/*,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          'Accept-Encoding': 'identity', // Don't use compression to avoid issues
          'Referer': 'https://www.dropbox.com/',
        },
      };
      
      const request = protocol.get(options, (response) => {
        // Handle redirects (follow up to 5 redirects)
        if (response.statusCode === 301 || response.statusCode === 302 || response.statusCode === 307 || response.statusCode === 308) {
          const redirectUrl = response.headers.location;
          if (redirectUrl) {
            // Handle relative redirects
            const fullRedirectUrl = redirectUrl.startsWith('http') 
              ? redirectUrl 
              : new URL(redirectUrl, imageUrl).href;
            
            // Check if redirect is to a zip download (Dropbox folder)
            if (fullRedirectUrl.includes('zip_download_get') || fullRedirectUrl.includes('/sh/')) {
              logger.warn(`Redirect leads to zip download (folder), not a direct image`, {
                originalUrl: imageUrl,
                redirectUrl: fullRedirectUrl,
              });
              response.resume();
              return resolve(null);
            }
            
            // Check Content-Type of redirect response - if it's HTML, the redirect is bad
            const redirectContentType = response.headers['content-type'] || '';
            if (redirectContentType.includes('text/html')) {
              logger.warn(`Redirect response is HTML, not an image - redirect likely failed`, {
                originalUrl: imageUrl,
                redirectUrl: fullRedirectUrl,
                contentType: redirectContentType,
              });
              response.resume();
              return resolve(null);
            }
            
            return downloadImage(fullRedirectUrl, filename, jobId)
              .then(resolve)
              .catch(reject);
          }
        }

        // Validate Content-Type FIRST, before checking status code
        // This prevents downloading HTML pages that return 200 status
        const contentType = (response.headers['content-type'] || '').toLowerCase();
        const isImage = contentType.startsWith('image/') || 
                       ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'].includes(contentType);
        const isHtml = contentType.includes('text/html') || contentType.includes('text/plain');
        
        // CRITICAL: Check for HTML BEFORE downloading anything
        if (isHtml) {
          // Try to extract image URLs from HTML (for Dropbox pages)
          logger.warn(`URL returns HTML, attempting to extract image URLs from page`, {
            imageUrl,
            contentType,
            statusCode: response.statusCode,
          });
          
          // Read HTML to extract image URLs
          let htmlContent = '';
          response.on('data', (chunk) => {
            htmlContent += chunk.toString();
            // Limit HTML reading to 1MB to avoid memory issues
            if (htmlContent.length > 1024 * 1024) {
              response.destroy();
            }
          });
          
          response.on('end', async () => {
            try {
              const { extractImageUrlsFromHtml, hasExtractableImages } = await import('./htmlImageExtractor');
              
              if (hasExtractableImages(htmlContent)) {
                const extractedUrls = extractImageUrlsFromHtml(htmlContent, imageUrl);
                
                if (extractedUrls.length > 0) {
                  logger.info(`Found ${extractedUrls.length} image URLs in HTML, trying first one`, {
                    originalUrl: imageUrl,
                    extractedUrls: extractedUrls.slice(0, 1),
                  });
                  
                  // Try to download the first extracted URL
                  const extractedUrl = extractedUrls[0];
                  if (extractedUrl) {
                    const result = await downloadImage(extractedUrl, filename, jobId);
                    return resolve(result);
                  }
                }
              }
              
              // No images found in HTML, skip
              logger.warn(`No extractable image URLs found in HTML page`, {
                imageUrl,
                htmlLength: htmlContent.length,
              });
              resolve(null);
            } catch (error) {
              logger.error('Error extracting images from HTML', {
                error: error instanceof Error ? error.message : String(error),
                imageUrl,
              });
              resolve(null);
            }
          });
          
          return; // Don't pipe to file, we're handling it manually
        }
        
        // Check for non-image content types
        if (!isImage && response.statusCode === 200) {
          logger.warn(`URL does not return an image (Content-Type: ${contentType}), skipping download`, {
            imageUrl,
            contentType,
            statusCode: response.statusCode,
          });
          response.resume(); // Drain the response
          return resolve(null);
        }
        
        if (response.statusCode && response.statusCode >= 400) {
          logger.warn(`Failed to download image: ${response.statusCode}`, {
            imageUrl,
            statusCode: response.statusCode,
          });
          response.resume();
          return resolve(null);
        }
        
        // Final check: if we still don't have an image content type, skip
        if (!isImage) {
          logger.warn(`Unexpected Content-Type for image download: ${contentType}`, {
            imageUrl,
            contentType,
            statusCode: response.statusCode,
          });
          response.resume();
          return resolve(null);
        }

        const fileStream = fsSync.createWriteStream(filePath);
        response.pipe(fileStream);

        fileStream.on('finish', async () => {
          fileStream.close();
          
          // Validate the downloaded file is actually an image
          try {
            const stats = await fs.stat(filePath);
            if (stats.size < 100) {
              // File too small to be a real image
              await fs.unlink(filePath);
              logger.warn(`Downloaded file too small (${stats.size} bytes), not a valid image`, {
                imageUrl,
                filePath,
              });
              return resolve(null);
            }

            // Check file header to verify it's an image
            const fullBuffer = await fs.readFile(filePath);
            const buffer = fullBuffer.slice(0, 12); // First 12 bytes for header check
            const isValidImage = 
              // JPEG: FF D8 FF
              (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) ||
              // PNG: 89 50 4E 47
              (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) ||
              // GIF: 47 49 46 38
              (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) ||
              // WebP: RIFF...WEBP
              (buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
               buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50);

            if (!isValidImage) {
              // Check if it's HTML (starts with <)
              const textStart = buffer.toString('utf-8', 0, Math.min(100, buffer.length));
              if (textStart.trim().startsWith('<')) {
                await fs.unlink(filePath);
                logger.warn(`Downloaded file is HTML, not an image`, {
                  imageUrl,
                  filePath,
                  preview: textStart.substring(0, 50),
                });
                return resolve(null);
              }
            }

            logger.info(`Image downloaded and validated: ${finalFilename}`, {
              jobId,
              imageUrl,
              localPath: `images/${jobId}/${finalFilename}`,
              size: stats.size,
            });
            resolve(`${BASE_URL}/images/${jobId}/${finalFilename}`);
          } catch (validationError) {
            logger.error(`Error validating downloaded image: ${finalFilename}`, {
              error: validationError,
              imageUrl,
            });
            fs.unlink(filePath).catch(() => {});
            resolve(null);
          }
        });

        fileStream.on('error', (error: Error) => {
          fs.unlink(filePath).catch(() => {}); // Delete partial file
          logger.error(`Error saving image: ${finalFilename}`, { error, imageUrl });
          reject(error);
        });
      });

      request.on('error', (error: Error) => {
        logger.error(`Error downloading image: ${imageUrl}`, { error });
        reject(error);
      });

      request.setTimeout(30000, () => {
        request.destroy();
        logger.warn(`Image download timeout: ${imageUrl}`, { jobId, filename });
        reject(new Error('Download timeout'));
      });
    });
  } catch (error) {
    logger.error(`Failed to download image: ${imageUrl}`, { error, filename });
    return null;
  }
}

/**
 * Download multiple images and return local URLs
 * Returns array of URLs (or original URLs if download fails)
 */
export async function downloadImages(
  imageUrls: string[],
  productRef: string,
  jobId: string
): Promise<string[]> {
  const localUrls: string[] = [];

  for (let i = 0; i < imageUrls.length && i < 3; i++) {
    const url = imageUrls[i];
    if (!url || url.trim().length === 0) {
      localUrls.push('');
      continue;
    }

    // Skip Dropbox folder links - they can't be downloaded as images
    if (url.includes('dropbox.com/sh/')) {
      logger.warn(`Skipping Dropbox folder link (cannot download as image)`, { url, productRef });
      localUrls.push(''); // Skip folder links
      continue;
    }

    const filename = `${productRef}_image${i + 1}`;
    try {
      const localUrl = await downloadImage(url.trim(), filename, jobId);
      
      if (localUrl) {
        localUrls.push(localUrl);
        logger.info(`Successfully downloaded image ${i + 1} for product ${productRef}`, {
          originalUrl: url,
          localUrl,
        });
      } else {
        // If download fails, don't use the original URL if it's a folder link
        if (url.includes('dropbox.com/sh/')) {
          logger.warn(`Dropbox folder link cannot be downloaded, skipping`, { url, productRef });
          localUrls.push('');
        } else {
          logger.warn(`Image download failed, keeping original URL as fallback`, { url, productRef });
          localUrls.push(url);
        }
      }
    } catch (error) {
      logger.error(`Error downloading image ${i + 1} for product ${productRef}`, { error, url });
      // Only keep original URL if it's not a folder link
      if (!url.includes('dropbox.com/sh/')) {
        localUrls.push(url);
      } else {
        localUrls.push('');
      }
    }
  }

  // Ensure we always return 3 items
  while (localUrls.length < 3) {
    localUrls.push('');
  }

  return localUrls.slice(0, 3);
}

