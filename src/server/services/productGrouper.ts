import { RawInputRow, ProductFamily } from '../types';
import { logProductGrouping, logError } from '../utils/logger';

/**
 * Extract base reference from a reference string
 * Examples: "8785.1" -> "8785", "8064.2" -> "8064"
 */
export function extractBaseReference(reference: string | undefined): string | null {
  if (!reference || typeof reference !== 'string') {
    return null;
  }

  // Remove whitespace
  const cleaned = reference.trim();

  // Match pattern like "8785.1" or "8064.2" where base is before the dot
  const match = cleaned.match(/^(\d+)/);
  if (match) {
    return match[1];
  }

  // If no dot pattern, try to extract numeric prefix
  const numericMatch = cleaned.match(/^(\d+)/);
  return numericMatch ? numericMatch[1] : null;
}

/**
 * Find the row with the most complete data in a family
 */
function findPrimaryRow(rows: RawInputRow[]): RawInputRow {
  // Score rows by number of non-empty fields
  let bestRow = rows[0];
  let maxScore = 0;

  for (const row of rows) {
    let score = 0;
    for (const key in row) {
      const value = row[key];
      if (value !== undefined && value !== null && value !== '') {
        score++;
      }
    }
    if (score > maxScore) {
      maxScore = score;
      bestRow = row;
    }
  }

  return bestRow;
}

/**
 * Group rows by product family based on REFERENCE column
 */
export function groupProductsByFamily(
  rows: RawInputRow[],
  fileId?: string
): ProductFamily[] {
  try {
    const familyMap = new Map<string, RawInputRow[]>();

    // Group rows by base reference
    for (const row of rows) {
      const reference = row.REFERENCE || row.Reference || row.reference;
      const referenceStr: string | undefined =
        reference !== undefined && reference !== null
          ? String(reference)
          : undefined;
      const baseRef = extractBaseReference(referenceStr);

      if (!baseRef) {
        // Skip rows without valid reference
        continue;
      }

      if (!familyMap.has(baseRef)) {
        familyMap.set(baseRef, []);
      }

      familyMap.get(baseRef)!.push(row);
    }

    // Convert to ProductFamily array
    const families: ProductFamily[] = [];

    for (const [baseRef, variantRows] of familyMap.entries()) {
      if (variantRows.length === 0) continue;

      const primaryRow = findPrimaryRow(variantRows);

      families.push({
        baseReference: baseRef,
        variants: variantRows,
        primaryRow,
      });
    }

    // Sort by base reference
    families.sort((a, b) => a.baseReference.localeCompare(b.baseReference));

    if (fileId) {
      logProductGrouping(fileId, rows.length, families.length);
    }

    return families;
  } catch (error) {
    logError('PRODUCT_GROUPING', error as Error, { fileId });
    throw new Error(`Failed to group products: ${(error as Error).message}`);
  }
}

/**
 * Get statistics about product families
 */
export function getFamilyStatistics(families: ProductFamily[]): {
  totalFamilies: number;
  totalVariants: number;
  averageVariantsPerFamily: number;
  minVariants: number;
  maxVariants: number;
} {
  const totalVariants = families.reduce((sum, f) => sum + f.variants.length, 0);
  const variantCounts = families.map((f) => f.variants.length);

  return {
    totalFamilies: families.length,
    totalVariants,
    averageVariantsPerFamily:
      families.length > 0 ? totalVariants / families.length : 0,
    minVariants: variantCounts.length > 0 ? Math.min(...variantCounts) : 0,
    maxVariants: variantCounts.length > 0 ? Math.max(...variantCounts) : 0,
  };
}

