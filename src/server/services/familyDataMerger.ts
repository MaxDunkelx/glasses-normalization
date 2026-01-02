import { RawInputRow, ProductFamily } from '../types';

/**
 * Smart data merger that combines best data from all variants in a family
 * This ensures we get the most complete and accurate data by:
 * 1. Collecting all non-empty values from all variants
 * 2. Choosing the best/most complete value for shared fields
 * 3. Sharing common data across all variants
 * 4. Using variant-specific data only where appropriate
 */

export interface MergedFamilyData {
  // Shared data (same for all variants in family)
  shared: {
    brand?: string;
    collection?: string;
    frameType?: string;
    frameMaterial?: string;
    frameShape?: string;
    gender?: string;
    description?: string; // Shortened version
    characteristics?: string;
    composition?: string;
    name?: string;
    size?: string; // Full size string
    lensWidth?: string;
    bridgeWidth?: string;
    templeLength?: string;
    lensHeight?: string;
    recommendedPrice?: string;
    processingDays?: string;
    season?: string;
    weight?: string;
    rimType?: string;
    hingeType?: string;
    frameCategory?: string;
  };
  // Variant-specific data (different for each variant)
  variantSpecific: {
    reference: string;
    ean: string;
    frameColor: string;
    color: string;
    colorDescription: string;
    price: string;
    links: string;
    images: string[];
  };
}

/**
 * Extract and merge shared data from all variants in a family
 */
export function mergeFamilyData(
  family: ProductFamily
): MergedFamilyData['shared'] {
  const shared: MergedFamilyData['shared'] = {};

  // Collect all non-empty values for each field
  const fieldValues: Record<string, string[]> = {};

  for (const variant of family.variants) {
    // Collect NAME values
    if (variant.NAME) fieldValues.NAME = fieldValues.NAME || [];
    if (variant.NAME && !fieldValues.NAME.includes(variant.NAME)) {
      fieldValues.NAME.push(String(variant.NAME));
    }

    // Collect DESCRIPTION values
    if (variant.DESCRIPTION) {
      fieldValues.DESCRIPTION = fieldValues.DESCRIPTION || [];
      const desc = String(variant.DESCRIPTION).trim();
      if (desc && !fieldValues.DESCRIPTION.includes(desc)) {
        fieldValues.DESCRIPTION.push(desc);
      }
    }

    // Collect CHARACTERISTICS
    if (variant.CHARACTERISTICS) {
      fieldValues.CHARACTERISTICS = fieldValues.CHARACTERISTICS || [];
      const chars = String(variant.CHARACTERISTICS).trim();
      if (chars && !fieldValues.CHARACTERISTICS.includes(chars)) {
        fieldValues.CHARACTERISTICS.push(chars);
      }
    }

    // Collect COMPOSITION
    if (variant.COMPOSITION) {
      fieldValues.COMPOSITION = fieldValues.COMPOSITION || [];
      const comp = String(variant.COMPOSITION).trim();
      if (comp && !fieldValues.COMPOSITION.includes(comp)) {
        fieldValues.COMPOSITION.push(comp);
      }
    }

    // Collect SIZE
    if (variant.SIZE) {
      fieldValues.SIZE = fieldValues.SIZE || [];
      const size = String(variant.SIZE).trim();
      if (size && !fieldValues.SIZE.includes(size)) {
        fieldValues.SIZE.push(size);
      }
    }

    // Collect PVP (Recommended Price)
    if (variant.PVP) {
      fieldValues.PVP = fieldValues.PVP || [];
      const pvp = String(variant.PVP).trim();
      if (pvp && !fieldValues.PVP.includes(pvp)) {
        fieldValues.PVP.push(pvp);
      }
    }
  }

  // Choose best value for each shared field
  // Priority: longest/most complete value, or primary row value

  // NAME: Use longest non-empty value
  if (fieldValues.NAME && fieldValues.NAME.length > 0) {
    shared.name = fieldValues.NAME.reduce((a, b) =>
      a.length > b.length ? a : b
    );
  } else if (family.primaryRow.NAME) {
    shared.name = String(family.primaryRow.NAME);
  }

  // DESCRIPTION: Use longest, then shorten it
  if (fieldValues.DESCRIPTION && fieldValues.DESCRIPTION.length > 0) {
    const longestDesc = fieldValues.DESCRIPTION.reduce((a, b) =>
      a.length > b.length ? a : b
    );
    shared.description = shortenDescription(longestDesc);
  } else if (family.primaryRow.DESCRIPTION) {
    shared.description = shortenDescription(
      String(family.primaryRow.DESCRIPTION)
    );
  }

  // CHARACTERISTICS: Use most complete
  if (fieldValues.CHARACTERISTICS && fieldValues.CHARACTERISTICS.length > 0) {
    shared.characteristics = fieldValues.CHARACTERISTICS.reduce((a, b) =>
      a.length > b.length ? a : b
    );
  } else if (family.primaryRow.CHARACTERISTICS) {
    shared.characteristics = String(family.primaryRow.CHARACTERISTICS);
  }

  // COMPOSITION: Use most complete
  if (fieldValues.COMPOSITION && fieldValues.COMPOSITION.length > 0) {
    shared.composition = fieldValues.COMPOSITION.reduce((a, b) =>
      a.length > b.length ? a : b
    );
  } else if (family.primaryRow.COMPOSITION) {
    shared.composition = String(family.primaryRow.COMPOSITION);
  }

  // SIZE: Use most complete (usually in primary row)
  if (fieldValues.SIZE && fieldValues.SIZE.length > 0) {
    shared.size = fieldValues.SIZE.reduce((a, b) =>
      a.length > b.length ? a : b
    );
  } else if (family.primaryRow.SIZE) {
    shared.size = String(family.primaryRow.SIZE);
  }

  // Extract measurements from size
  if (shared.size) {
    const measurements = parseSizeMeasurements(shared.size);
    shared.lensWidth = measurements.lensWidth;
    shared.bridgeWidth = measurements.bridgeWidth;
    shared.templeLength = measurements.templeLength;
    shared.lensHeight = measurements.lensHeight;
  }

  // Recommended Price: Use first non-empty value (should be same for all)
  if (fieldValues.PVP && fieldValues.PVP.length > 0) {
    shared.recommendedPrice = fieldValues.PVP[0];
  } else if (family.primaryRow.PVP) {
    shared.recommendedPrice = String(family.primaryRow.PVP);
  }

  // Extract derived fields from collected data
  if (shared.name) {
    shared.brand = extractBrand(shared.name, shared.description || '');
    shared.collection = extractCollection(shared.name);
  }

  if (shared.characteristics || shared.description) {
    shared.frameType = extractFrameType(
      shared.characteristics || '',
      shared.description || ''
    );
    shared.frameShape = extractFrameShape(
      shared.description || '',
      shared.characteristics || ''
    );
  }

  if (shared.composition) {
    shared.frameMaterial = extractFrameMaterial(shared.composition);
  }

  if (shared.description || shared.name) {
    shared.gender = extractGender(shared.description, shared.name);
  }

  // Extract frame category
  if (shared.description || shared.characteristics || shared.name) {
    shared.frameCategory = extractFrameCategory(
      shared.description || '',
      shared.characteristics || '',
      shared.name || ''
    );
  }

  // Defaults
  shared.rimType = 'Full Rim';
  shared.hingeType = 'Standard';

  return shared;
}

/**
 * Get variant-specific data (different for each variant)
 */
export function getVariantSpecificData(
  variant: RawInputRow
): MergedFamilyData['variantSpecific'] {
  // Extract images
  const links = variant.LINKS || '';
  const images = extractImages(links);

  // Extract color
  const frameColor = variant['FRAME COLOR'] || '';
  const colorInfo = extractColor(frameColor);

  return {
    reference: String(variant.REFERENCE || ''),
    ean: String(variant.EAN || ''),
    frameColor: frameColor,
    color: colorInfo.color,
    colorDescription: colorInfo.colorDescription,
    price: String(variant['GoHub price'] || variant.PVP || ''),
    links: links,
    images: images,
  };
}

/**
 * Shorten description to key features only (max 200 chars)
 */
function shortenDescription(description: string): string {
  if (!description) return '';

  // Remove excessive marketing language
  let shortened = description
    .replace(/Introducing\s+/gi, '')
    .replace(/the\s+epitome\s+of/gi, '')
    .replace(/elevate\s+your/gi, '')
    .replace(/Stay\s+effortlessly/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Extract key technical features
  const features: string[] = [];

  // Polarized
  if (/polarized/i.test(shortened)) {
    features.push('Polarized');
  }

  // UV Protection
  if (/UV|100%/i.test(shortened)) {
    features.push('UV100% Protection');
  }

  // CE/ANSI
  if (/CE|ANSI/i.test(shortened)) {
    features.push('CE/ANSI Certified');
  }

  // Frame material
  if (/acetate/i.test(shortened)) {
    features.push('Acetate Frame');
  }

  // Lens type
  if (/polycarbonate/i.test(shortened)) {
    features.push('Polycarbonate Lens');
  }

  // If we found features, use them; otherwise use shortened original
  if (features.length > 0) {
    shortened = features.join(', ');
  }

  // Limit to 200 characters
  if (shortened.length > 200) {
    shortened = shortened.substring(0, 197) + '...';
  }

  return shortened;
}

/**
 * Parse size measurements
 */
function parseSizeMeasurements(size: string): {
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

  const lensWidthMatch = size.match(/Lens\s+Width[:\s]+(\d+)/i);
  if (lensWidthMatch) result.lensWidth = lensWidthMatch[1];

  const bridgeMatch = size.match(/Bridge[:\s]+(\d+)/i);
  if (bridgeMatch) result.bridgeWidth = bridgeMatch[1];

  const templeMatch = size.match(/(?:Temple|Arms)[:\s]+(\d+)/i);
  if (templeMatch) result.templeLength = templeMatch[1];

  const lensHeightMatch = size.match(/Lens\s+Height[:\s]+(\d+)/i);
  if (lensHeightMatch) result.lensHeight = lensHeightMatch[1];

  return result;
}

/**
 * Extract brand from name or description
 */
function extractBrand(name?: string, description?: string): string {
  const text = `${name || ''} ${description || ''}`.toLowerCase();
  if (text.includes('oceanglasses')) return 'Oceanglasses';
  if (name) {
    const parts = name.split(/\s+/);
    if (parts.length > 0) return parts[0];
  }
  return 'Unknown';
}

/**
 * Extract collection from name
 */
function extractCollection(name?: string): string {
  if (!name) return '';
  const parts = name.split(/\s+/);
  if (parts.length > 1) {
    return parts.slice(1).join(' ');
  }
  return name;
}

/**
 * Extract frame type (Sunglasses/Eyeglasses, NOT material)
 */
function extractFrameType(characteristics?: string, description?: string): string {
  const text = `${characteristics || ''} ${description || ''}`.toLowerCase();
  // Explicitly check for sunglasses first
  if (text.includes('sunglasses') || text.includes('sun glasses')) {
    return 'Sunglasses';
  }
  if (text.includes('eyeglasses') || text.includes('eye glasses') || text.includes('prescription')) {
    return 'Eyeglasses';
  }
  if (text.includes('reading')) {
    return 'Reading Glasses';
  }
  // Default to Sunglasses for this dataset (all are sunglasses)
  return 'Sunglasses';
}

/**
 * Extract frame material
 */
function extractFrameMaterial(composition?: string): string {
  if (!composition) return 'Acetate';
  const comp = composition.toLowerCase();
  if (comp.includes('acetate')) return 'Acetate';
  if (comp.includes('metal')) return 'Metal';
  if (comp.includes('titanium')) return 'Titanium';
  return 'Acetate';
}

/**
 * Extract frame shape - check both description and characteristics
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
 * Extract gender - check for explicit mentions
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
 * Extract color information
 */
function extractColor(frameColor?: string): {
  color: string;
  colorDescription: string;
} {
  if (!frameColor) return { color: '', colorDescription: '' };
  return {
    color: frameColor.split(/\s+/)[0] || '',
    colorDescription: frameColor,
  };
}

/**
 * Extract images from links
 * Handles Dropbox folder and file links
 */
import { extractDropboxImageUrlsSync } from '../utils/dropboxImageExtractor';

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

