/**
 * Extract direct image URLs from Dropbox HTML pages
 * When Dropbox returns HTML, we try to find actual image URLs in the page
 */

import { logger } from '../utils/logger';

/**
 * Extract image URLs from HTML content
 * Looks for img tags, data attributes, and JavaScript variables containing image URLs
 */
export function extractImageUrlsFromHtml(html: string, originalUrl: string): string[] {
  const imageUrls: string[] = [];
  
  if (!html || html.length < 100) {
    return imageUrls;
  }

  try {
    // Pattern 1: Look for img src attributes
    const imgSrcPattern = /<img[^>]+src=["']([^"']+\.(jpg|jpeg|png|gif|webp)[^"']*)["']/gi;
    let match;
    while ((match = imgSrcPattern.exec(html)) !== null) {
      const url = match[1];
      if (url && url.startsWith('http')) {
        imageUrls.push(url);
      }
    }

    // Pattern 2: Look for dropboxusercontent.com URLs in the HTML
    const dropboxUrlPattern = /https?:\/\/[^"'\s]*dropboxusercontent\.com[^"'\s]*\.(jpg|jpeg|png|gif|webp)/gi;
    while ((match = dropboxUrlPattern.exec(html)) !== null) {
      const url = match[0];
      if (url && !imageUrls.includes(url)) {
        imageUrls.push(url);
      }
    }

    // Pattern 3: Look for data-src or data-url attributes
    const dataSrcPattern = /data-(?:src|url|image)=["']([^"']+\.(jpg|jpeg|png|gif|webp)[^"']*)["']/gi;
    while ((match = dataSrcPattern.exec(html)) !== null) {
      const url = match[1];
      if (url && url.startsWith('http') && !imageUrls.includes(url)) {
        imageUrls.push(url);
      }
    }

    // Pattern 4: Look in JavaScript variables (common in SPA frameworks)
    const jsUrlPattern = /(?:url|src|image|thumbnail)\s*[:=]\s*["']([^"']*dropboxusercontent[^"']*\.(jpg|jpeg|png|gif|webp)[^"']*)["']/gi;
    while ((match = jsUrlPattern.exec(html)) !== null) {
      const url = match[1];
      if (url && url.startsWith('http') && !imageUrls.includes(url)) {
        imageUrls.push(url);
      }
    }

    // Pattern 5: Look for base64 images (data URIs) - less common but possible
    const base64Pattern = /data:image\/(jpeg|jpg|png|gif|webp);base64,[A-Za-z0-9+/=]+/gi;
    while ((match = base64Pattern.exec(html)) !== null) {
      // Base64 images are embedded, we could decode them, but for now skip
      // They're too large to be practical
    }

    logger.info(`Extracted ${imageUrls.length} image URLs from HTML`, {
      originalUrl,
      imageUrls: imageUrls.slice(0, 3), // Log first 3
    });

    return imageUrls.slice(0, 3); // Return max 3 images
  } catch (error) {
    logger.error('Error extracting image URLs from HTML', {
      error: error instanceof Error ? error.message : String(error),
      originalUrl,
    });
    return [];
  }
}

/**
 * Check if HTML contains image URLs we can extract
 */
export function hasExtractableImages(html: string): boolean {
  if (!html || html.length < 100) {
    return false;
  }

  // Quick check for common image URL patterns
  return /dropboxusercontent.*\.(jpg|jpeg|png|gif|webp)/i.test(html) ||
         /<img[^>]+src/i.test(html);
}

