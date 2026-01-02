import {
  NormalizedProduct,
  ProductFamily,
  RawInputRow,
} from '../types';
import { logNormalization, logError, logger } from '../utils/logger';
import {
  mergeFamilyData,
  getVariantSpecificData,
} from './familyDataMerger';

/**
 * Extract images from LINKS field
 * Handles Dropbox folder and file links
 */
import { extractDropboxImageUrlsSync } from '../utils/dropboxImageExtractor';
import { downloadImages } from './imageDownloader';

function extractImages(links: string | undefined): string[] {
  if (!links) return [];

  const imageUrls: string[] = [];
  const urlPattern = /https?:\/\/[^\s]+/g;
  const matches = links.match(urlPattern);

  if (matches) {
    // Process each URL to extract Dropbox images
    for (const url of matches.slice(0, 3)) {
      const extracted = extractDropboxImageUrlsSync(url);
      imageUrls.push(...extracted);
    }
  }

  return imageUrls.slice(0, 3); // Ensure max 3 images
}

/**
 * Extract brand from name or description
 */
function extractBrand(
  name?: string,
  description?: string
): string {
  const text = `${name || ''} ${description || ''}`.toLowerCase();

  // Look for common brand patterns
  if (text.includes('oceanglasses')) {
    return 'Oceanglasses';
  }

  // Extract from NAME if it contains brand
  if (name) {
    const nameParts = name.split(/\s+/);
    if (nameParts.length > 0) {
      // First word might be brand
      return nameParts[0];
    }
  }

  return 'Unknown';
}

/**
 * Extract collection from name
 */
function extractCollection(name?: string): string {
  if (!name) return '';

  // Collection is usually the second part of the name
  const parts = name.split(/\s+/);
  if (parts.length > 1) {
    return parts.slice(1).join(' ');
  }

  return name;
}

/**
 * Extract gender from description and name
 */
function extractGender(description?: string, name?: string): string {
  const text = `${name || ''} ${description || ''}`.toLowerCase();
  if (!text) return 'Unisex';

  // Check for women/female indicators
  if (text.includes('for women') || text.includes('women') || 
      text.includes('female') || text.includes('ladies') ||
      text.includes('fashion and trendiness for women')) {
    return 'Women';
  }

  // Check for men/male indicators
  if (text.includes('for men') || text.includes('men') || 
      text.includes('male') || text.includes('gentlemen')) {
    return 'Men';
  }

  // Check for unisex indicators
  if (text.includes('unisex') || text.includes('both men and women') ||
      text.includes('all genders') || text.includes('anyone')) {
    return 'Unisex';
  }

  return 'Unisex'; // Default
}

/**
 * Extract frame type from characteristics or description
 */
function extractFrameType(
  characteristics?: string,
  description?: string
): string {
  const text = `${characteristics || ''} ${description || ''}`.toLowerCase();

  if (text.includes('sunglasses')) return 'Sunglasses';
  if (text.includes('eyeglasses') || text.includes('prescription')) return 'Eyeglasses';
  if (text.includes('reading')) return 'Reading Glasses';

  return 'Sunglasses'; // Default
}

/**
 * Extract frame category (Optical vs Sunglasses)
 */
function extractFrameCategory(
  description?: string,
  characteristics?: string,
  name?: string
): string {
  const text = `${name || ''} ${description || ''} ${characteristics || ''}`.toLowerCase();
  
  // Check for optical/prescription indicators
  if (text.includes('prescription') || text.includes('optical') || 
      text.includes('eyeglasses') || text.includes('eye glasses') ||
      text.includes('reading glasses') || text.includes('reading')) {
    return 'Optical';
  }
  
  // Check for sunglasses indicators
  if (text.includes('sunglasses') || text.includes('sun glasses') ||
      text.includes('polarized') || text.includes('uv protection')) {
    return 'Sunglasses';
  }
  
  // Default to Sunglasses for this dataset
  return 'Sunglasses';
}

/**
 * Extract frame material from composition
 */
function extractFrameMaterial(composition?: string): string {
  if (!composition) return 'Acetate';

  const comp = composition.toLowerCase();
  if (comp.includes('acetate')) return 'Acetate';
  if (comp.includes('metal')) return 'Metal';
  if (comp.includes('titanium')) return 'Titanium';
  if (comp.includes('plastic')) return 'Plastic';

  return 'Acetate'; // Default
}

/**
 * Extract frame shape from description and characteristics
 */
function extractFrameShape(description?: string, characteristics?: string): string {
  const text = `${description || ''} ${characteristics || ''}`.toLowerCase();
  if (!text) return 'Square';

  // Check for specific shapes (order matters - more specific first)
  if (text.includes('cat-eye') || text.includes('cat eye')) return 'Cat-Eye';
  if (text.includes('aviator')) return 'Aviator';
  if (text.includes('round') || text.includes('circular') || text.includes('round lenses')) return 'Round';
  if (text.includes('square') || text.includes('square shape') || text.includes('square lenses')) return 'Square';
  if (text.includes('rectangular')) return 'Rectangular';
  if (text.includes('oval')) return 'Oval';
  if (text.includes('wayfarer')) return 'Wayfarer';

  return 'Square'; // Default
}

/**
 * Extract color information from frame color field
 */
function extractColor(frameColor?: string): { color: string; colorDescription: string } {
  if (!frameColor) {
    return { color: '', colorDescription: '' };
  }

  // Frame color often contains both color and description
  return {
    color: frameColor.split(/\s+/)[0] || '',
    colorDescription: frameColor,
  };
}

/**
 * Parse size measurements from SIZE field
 */
function parseSizeMeasurements(size?: string): {
  lensWidth: string;
  bridgeWidth: string;
  templeLength: string;
  lensHeight: string;
} {
  const result = {
    lensWidth: '',
    bridgeWidth: '',
    templeLength: '',
    lensHeight: '',
  };

  if (!size) return result;

  // Extract Lens Width
  const lensWidthMatch = size.match(/Lens\s+Width[:\s]+(\d+)/i);
  if (lensWidthMatch) {
    result.lensWidth = lensWidthMatch[1];
  }

  // Extract Bridge Width
  const bridgeMatch = size.match(/Bridge[:\s]+(\d+)/i);
  if (bridgeMatch) {
    result.bridgeWidth = bridgeMatch[1];
  }

  // Extract Temple Length / Arms
  const templeMatch = size.match(/(?:Temple|Arms)[:\s]+(\d+)/i);
  if (templeMatch) {
    result.templeLength = templeMatch[1];
  }

  // Extract Lens Height
  const lensHeightMatch = size.match(/Lens\s+Height[:\s]+(\d+)/i);
  if (lensHeightMatch) {
    result.lensHeight = lensHeightMatch[1];
  }

  return result;
}

/**
 * Normalize a single product from AI extraction and raw data
 * Uses smart family data merging for high confidence data extraction
 * Downloads images and returns local URLs
 */
export async function normalizeProduct(
  aiExtracted: Partial<NormalizedProduct>,
  variant: RawInputRow,
  family: ProductFamily, // Changed from primaryRow to full family
  jobId?: string,
  logCallback?: (log: { timestamp: string; level: 'info' | 'warn' | 'error' | 'debug'; message: string; context?: Record<string, unknown> }) => void
): Promise<NormalizedProduct> {
  try {
    // Get shared family data (intelligently merged from all variants)
    const sharedData = mergeFamilyData(family);
    
    // Log merged family data
    if (logCallback) {
      logCallback({
        timestamp: new Date().toISOString(),
        level: 'debug',
        message: `[DATA MERGING RESULT] Family ${family.baseReference} - Shared Data Extracted`,
        context: {
          familyRef: family.baseReference,
          sharedData: {
            brand: sharedData.brand,
            collection: sharedData.collection,
            frameType: sharedData.frameType,
            frameMaterial: sharedData.frameMaterial,
            frameShape: sharedData.frameShape,
            gender: sharedData.gender,
            description: sharedData.description,
            lensWidth: sharedData.lensWidth,
            bridgeWidth: sharedData.bridgeWidth,
            templeLength: sharedData.templeLength,
            lensHeight: sharedData.lensHeight,
          },
        },
      });
    }
    
    // Get variant-specific data (unique to this variant)
    const variantData = getVariantSpecificData(variant);
    
    // Log variant-specific data
    if (logCallback) {
      logCallback({
        timestamp: new Date().toISOString(),
        level: 'debug',
        message: `[VARIANT DATA] Family ${family.baseReference}, Variant ${variant.REFERENCE} - Variant-Specific Data`,
        context: {
          familyRef: family.baseReference,
          variantRef: variant.REFERENCE,
          variantData: {
            reference: variantData.reference,
            ean: variantData.ean,
            frameColor: variantData.frameColor,
            color: variantData.color,
            colorDescription: variantData.colorDescription,
            price: variantData.price,
            images: variantData.images,
          },
        },
      });
    }

    // Build normalized product using:
    // 1. AI extracted data (highest priority)
    // 2. Shared family data (high confidence - from multiple variants)
    // 3. Variant-specific data (for this variant only)
    // 4. Fallback extraction functions
    
    const normalized: NormalizedProduct = {
      Brand:
        aiExtracted.Brand ||
        sharedData.brand ||
        extractBrand(sharedData.name, sharedData.description),
      'Frame category':
        aiExtracted['Frame category'] ||
        sharedData.frameCategory ||
        extractFrameCategory(
          sharedData.description || '',
          sharedData.characteristics || '',
          sharedData.name || ''
        ),
      SKU: aiExtracted.SKU || variantData.reference || '',
      Description:
        aiExtracted.Description ||
        sharedData.description || // Already shortened
        sharedData.characteristics ||
        '',
      Collection:
        aiExtracted.Collection ||
        sharedData.collection ||
        extractCollection(sharedData.name) ||
        '',
      Gender:
        aiExtracted.Gender ||
        sharedData.gender ||
        extractGender(sharedData.description || '', sharedData.name || ''),
      'Frame type':
        // Validate AI extraction - must be Sunglasses/Eyeglasses/Reading Glasses, not material or shape
        (aiExtracted['Frame type'] && 
         ['Sunglasses', 'Eyeglasses', 'Reading Glasses'].includes(aiExtracted['Frame type'])) 
          ? aiExtracted['Frame type']
          : sharedData.frameType ||
            extractFrameType(sharedData.characteristics, sharedData.description),
      'Frame material':
        aiExtracted['Frame material'] ||
        sharedData.frameMaterial ||
        extractFrameMaterial(sharedData.composition),
      'Frame shape':
        // Validate AI extraction - must be a valid shape, not type or material
        (aiExtracted['Frame shape'] && 
         ['Round', 'Square', 'Rectangular', 'Oval', 'Cat-Eye', 'Aviator', 'Wayfarer'].includes(aiExtracted['Frame shape']))
          ? aiExtracted['Frame shape']
          : sharedData.frameShape ||
            extractFrameShape(sharedData.description || '', sharedData.characteristics || ''),
      Color:
        aiExtracted.Color ||
        variantData.color ||
        '',
      'Color description':
        aiExtracted['Color description'] ||
        variantData.colorDescription ||
        variantData.frameColor ||
        '',
      'Lens width':
        aiExtracted['Lens width'] ||
        sharedData.lensWidth ||
        '',
      'Bridge width':
        aiExtracted['Bridge width'] ||
        sharedData.bridgeWidth ||
        '',
      'Temple length':
        aiExtracted['Temple length'] ||
        sharedData.templeLength ||
        '',
      'Lens height':
        aiExtracted['Lens height'] ||
        sharedData.lensHeight ||
        '',
      'Rim type':
        aiExtracted['Rim type'] ||
        sharedData.rimType ||
        'Full Rim',
      'Hinge type':
        aiExtracted['Hinge type'] ||
        sharedData.hingeType ||
        'Standard',
      'Manufacturer model #':
        aiExtracted['Manufacturer model #'] ||
        variantData.reference ||
        '',
      UPC: aiExtracted.UPC || variantData.ean || '',
      Season: aiExtracted.Season || sharedData.season || '',
      Weight: aiExtracted.Weight || sharedData.weight || '',
      'Recommended Price':
        aiExtracted['Recommended Price'] ||
        sharedData.recommendedPrice ||
        '',
      Price:
        aiExtracted.Price ||
        variantData.price ||
        '',
      'Processing days':
        aiExtracted['Processing days'] ||
        sharedData.processingDays ||
        '',
      // Images will be set after download
      Image1: '',
      Image2: '',
      Image3: '',
    };

    // Collect all image URLs (from AI and variant data)
    const imageUrls: string[] = [];
    
    // Add AI-extracted images (convert Dropbox URLs first)
    if (aiExtracted.Image1) {
      const converted = extractDropboxImageUrlsSync(aiExtracted.Image1);
      if (converted[0]) imageUrls.push(converted[0]);
    }
    if (aiExtracted.Image2) {
      const converted = extractDropboxImageUrlsSync(aiExtracted.Image2);
      if (converted[0]) imageUrls.push(converted[0]);
    }
    if (aiExtracted.Image3) {
      const converted = extractDropboxImageUrlsSync(aiExtracted.Image3);
      if (converted[0]) imageUrls.push(converted[0]);
    }
    
    // Add variant-specific images (already converted by familyDataMerger)
    imageUrls.push(...variantData.images.filter(url => url && url.length > 0));
    
    // Remove duplicates and limit to 3
    const uniqueUrls = Array.from(new Set(imageUrls)).slice(0, 3);
    
    // Download images and get local URLs
    if (jobId && uniqueUrls.length > 0) {
      try {
        const productRef = String(variant.REFERENCE || 'unknown').replace(/[^a-zA-Z0-9]/g, '_');
        const downloadedUrls = await downloadImages(uniqueUrls, productRef, jobId);
        
        // Use downloaded URLs if available, otherwise fallback to original URLs
        // This ensures we always have URLs in the CSV, even if download failed
        normalized.Image1 = downloadedUrls[0] || uniqueUrls[0] || '';
        normalized.Image2 = downloadedUrls[1] || uniqueUrls[1] || '';
        normalized.Image3 = downloadedUrls[2] || uniqueUrls[2] || '';
        
        const downloadedCount = downloadedUrls.filter(u => u).length;
        const fallbackCount = [normalized.Image1, normalized.Image2, normalized.Image3]
          .filter((url, idx) => url && url === uniqueUrls[idx]).length;
        
        if (logCallback) {
          logCallback({
            timestamp: new Date().toISOString(),
            level: downloadedCount > 0 ? 'info' : 'warn',
            message: `[IMAGE DOWNLOAD] Family ${family.baseReference}, Variant ${variant.REFERENCE} - Downloaded ${downloadedCount} images, ${fallbackCount} using original URLs`,
            context: {
              familyRef: family.baseReference,
              variantRef: variant.REFERENCE,
              originalUrls: uniqueUrls,
              downloadedUrls: downloadedUrls.filter(u => u),
              fallbackUrls: [normalized.Image1, normalized.Image2, normalized.Image3].filter((url, idx) => url && url === uniqueUrls[idx]),
            },
          });
        }
      } catch (error) {
        logger.error('Failed to download images', { error, jobId, variantRef: variant.REFERENCE });
        // Fallback to original URLs if download fails
        normalized.Image1 = uniqueUrls[0] || '';
        normalized.Image2 = uniqueUrls[1] || '';
        normalized.Image3 = uniqueUrls[2] || '';
      }
    } else {
      // No jobId or no URLs - use original URLs
      normalized.Image1 = uniqueUrls[0] || '';
      normalized.Image2 = uniqueUrls[1] || '';
      normalized.Image3 = uniqueUrls[2] || '';
    }

    return normalized;
  } catch (error) {
    logError('PRODUCT_NORMALIZATION', error as Error, {
      jobId,
      variantRef: variant.REFERENCE,
    });
    throw error;
  }
}

/**
 * Normalize all products from a product family
 * Downloads images for each product
 */
export async function normalizeProductFamily(
  productFamily: ProductFamily,
  aiExtractedProducts: Partial<NormalizedProduct>[],
  jobId?: string,
  logCallback?: (log: { timestamp: string; level: 'info' | 'warn' | 'error' | 'debug'; message: string; context?: Record<string, unknown> }) => void
): Promise<NormalizedProduct[]> {
  try {
    const normalized: NormalizedProduct[] = [];

    // Merge family data once (shared across all variants)
    const sharedData = mergeFamilyData(productFamily);

    for (let i = 0; i < productFamily.variants.length; i++) {
      const variant = productFamily.variants[i];
      const aiExtracted =
        aiExtractedProducts[i] || aiExtractedProducts[0] || {};

      // Pass full family for smart data merging
      const normalizedProduct = await normalizeProduct(
        aiExtracted,
        variant,
        productFamily, // Pass full family instead of just primaryRow
        jobId,
        logCallback
      );

      normalized.push(normalizedProduct);
    }

    logNormalization(
      jobId || 'unknown',
      productFamily.baseReference,
      normalized.length
    );

    return normalized;
  } catch (error) {
    logError('FAMILY_NORMALIZATION', error as Error, {
      jobId,
      familyRef: productFamily.baseReference,
    });
    throw error;
  }
}

