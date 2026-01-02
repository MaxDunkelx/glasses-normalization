/**
 * Dropbox Image URL Extractor
 * 
 * Handles different types of Dropbox links:
 * - Dropbox folder links (dropbox.com/sh/...) - These are PAGES with multiple images
 *   We keep them as-is since they're meant to be folder pages, not direct image URLs
 * - Dropbox file links (dropbox.com/s/... or /scl/...) - Converts to direct download URLs
 * - Other URLs - returns as-is
 * 
 * IMPORTANT: Folder links (/sh/) are pages containing multiple product images and information.
 * They cannot be converted to direct image URLs without using Dropbox API to list folder contents.
 */

/**
 * Extract image URLs from Dropbox links
 * 
 * Handles:
 * - Dropbox folder links (dropbox.com/sh/...) - Returns folder link as-is (it's a page with multiple images)
 * - Dropbox file links (dropbox.com/s/... or /scl/...) - Converts to direct download URLs
 * - Other URLs - returns as-is
 */
export async function extractDropboxImageUrls(
  dropboxLink: string
): Promise<string[]> {
  if (!dropboxLink) return [];

  const imageUrls: string[] = [];
  
  // Check if it's a Dropbox link
  if (!dropboxLink.includes('dropbox.com')) {
    // Not a Dropbox link, return as-is
    return [dropboxLink];
  }

  // Handle Dropbox file links (dropbox.com/s/...)
  if (dropboxLink.includes('/s/')) {
    // Convert to direct download link
    const directLink = dropboxLink.replace('?dl=0', '?raw=1').replace('&dl=0', '&raw=1');
    if (!directLink.includes('?raw=1') && !directLink.includes('&raw=1')) {
      // Add raw=1 if not present
      const separator = directLink.includes('?') ? '&' : '?';
      return [directLink + separator + 'raw=1'];
    }
    return [directLink];
  }

  // Handle Dropbox folder links (dropbox.com/sh/...)
  // IMPORTANT: These are FOLDER PAGES with multiple images, not direct image URLs
  // We keep them as-is since they're meant to be accessed as folder pages
  // To extract individual image URLs, you would need Dropbox API access
  if (dropboxLink.includes('/sh/')) {
    // Clean up the URL: remove ?dl=0 and ensure it's a proper folder link
    let folderLink = dropboxLink.split('?')[0].split('&')[0];
    return [folderLink];
  }
  
  // Handle Dropbox /scl/ links (newer file link format)
  if (dropboxLink.includes('/scl/')) {
    // Convert to direct download URL
    let directLink = dropboxLink
      .replace('www.dropbox.com', 'dl.dropboxusercontent.com')
      .replace('dropbox.com', 'dl.dropboxusercontent.com');
    
    // Remove query parameters
    const urlParts = directLink.split('?');
    directLink = urlParts[0];
    
    // Convert /scl/fo/ to /s/ for direct download
    directLink = directLink.replace('/scl/fo/', '/s/');
    
    return [directLink];
  }

  return imageUrls.length > 0 ? imageUrls : [dropboxLink];
}

/**
 * Extract multiple image URLs from a string containing Dropbox links
 * Handles both folder and file links
 */
export async function extractAllDropboxImages(
  linksString: string | undefined
): Promise<string[]> {
  if (!linksString) return [];

  const urlPattern = /https?:\/\/[^\s]+/g;
  const matches = linksString.match(urlPattern);
  
  if (!matches) return [];

  const allImages: string[] = [];
  
  for (const link of matches.slice(0, 3)) { // Max 3 images
    const extracted = await extractDropboxImageUrls(link);
    allImages.push(...extracted);
  }

  return allImages.slice(0, 3); // Ensure max 3 images
}

/**
 * Synchronous version for cases where async is not possible
 * Converts Dropbox links to direct download URLs
 */
export function extractDropboxImageUrlsSync(
  dropboxLink: string
): string[] {
  if (!dropboxLink) return [];

  // Check if it's a Dropbox link
  if (!dropboxLink.includes('dropbox.com')) {
    return [dropboxLink];
  }

  // Handle Dropbox file links (dropbox.com/s/...)
  if (dropboxLink.includes('/s/')) {
    // Try multiple formats to get direct download
    let directLink = dropboxLink.split('?')[0].split('&')[0];
    
    // Method 1: Try dl.dropboxusercontent.com format (most reliable for direct downloads)
    // Format: https://www.dropbox.com/s/ID/filename.jpg
    // To: https://dl.dropboxusercontent.com/s/ID/filename.jpg
    if (directLink.includes('www.dropbox.com')) {
      const dlLink = directLink.replace('www.dropbox.com', 'dl.dropboxusercontent.com');
      return [dlLink];
    } else if (directLink.includes('dropbox.com')) {
      const dlLink = directLink.replace('dropbox.com', 'dl.dropboxusercontent.com');
      return [dlLink];
    }
    
    // Method 2: Fallback to dl=1 parameter
    const separator = directLink.includes('?') ? '&' : '?';
    return [directLink + separator + 'dl=1'];
  }

  // Handle Dropbox folder links (dropbox.com/sh/...)
  // IMPORTANT: These are FOLDER PAGES with multiple images, not direct image URLs
  // We keep them as-is since they're meant to be accessed as folder pages
  // To extract individual image URLs, you would need Dropbox API access
  if (dropboxLink.includes('/sh/')) {
    // Clean up the URL: remove ?dl=0 and ensure it's a proper folder link
    // Format: https://www.dropbox.com/sh/FOLDER_KEY/FILE_ID?dl=0
    // We keep it as a folder link since it contains multiple images
    
    // Remove query parameters that force download
    let folderLink = dropboxLink.split('?')[0].split('&')[0];
    
    // Ensure it's a proper folder link format
    // If it has a specific file path, we could try to extract it, but
    // since these are folder pages with multiple images, we keep the folder link
    return [folderLink];
  }
  
  // Handle Dropbox /scl/ links (newer file link format)
  // Format: https://www.dropbox.com/scl/fo/...?rlkey=...&dl=0
  // IMPORTANT: /scl/ links with dl=1 download as ZIP files containing images
  // We need to convert dl=0 to dl=1 to trigger ZIP download
  if (dropboxLink.includes('/scl/')) {
    // Parse URL to preserve rlkey parameter
    try {
      const url = new URL(dropboxLink);
      // Change dl parameter to 1 for ZIP download
      url.searchParams.set('dl', '1');
      // Return the modified URL with rlkey preserved
      // The downloader will detect this and extract images from the ZIP
      return [url.toString()];
    } catch {
      // If URL parsing fails, try manual approach
      // Keep rlkey parameter and change dl=0 to dl=1
      let directLink = dropboxLink.replace(/[?&]dl=0/g, '');
      const separator = directLink.includes('?') ? '&' : '?';
      // Preserve rlkey if present
      if (dropboxLink.includes('rlkey=')) {
        // Extract rlkey
        const rlkeyMatch = dropboxLink.match(/rlkey=([^&]+)/);
        if (rlkeyMatch) {
          return [directLink + separator + `rlkey=${rlkeyMatch[1]}&dl=1`];
        }
      }
      return [directLink + separator + 'dl=1'];
    }
  }

  return [dropboxLink];
}

