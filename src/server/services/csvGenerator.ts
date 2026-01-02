import { NormalizedProduct } from '../types';
import { logOutputGeneration, logError } from '../utils/logger';
import fs from 'fs';
import path from 'path';

// Exact output column structure as specified
const OUTPUT_COLUMNS: (keyof NormalizedProduct)[] = [
  'Brand',
  'Frame category',
  'SKU',
  'Description',
  'Collection',
  'Gender',
  'Frame type',
  'Frame material',
  'Frame shape',
  'Color',
  'Color description',
  'Lens width',
  'Bridge width',
  'Temple length',
  'Lens height',
  'Rim type',
  'Hinge type',
  'Manufacturer model #',
  'UPC',
  'Season',
  'Weight',
  'Recommended Price',
  'Price',
  'Processing days',
  'Image1',
  'Image2',
  'Image3',
];

/**
 * Escape CSV field value
 */
function escapeCSVField(value: string | number | undefined): string {
  if (value === undefined || value === null) {
    return '';
  }

  const str = String(value);

  // If field contains comma, newline, or quote, wrap in quotes and escape quotes
  if (str.includes(',') || str.includes('\n') || str.includes('"')) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

/**
 * Generate CSV content from normalized products
 */
function generateCSVContent(products: NormalizedProduct[]): string {
  // Create header row
  const headerRow = OUTPUT_COLUMNS.map((col) => escapeCSVField(col)).join(',');

  // Create data rows
  const dataRows = products.map((product) => {
    return OUTPUT_COLUMNS.map((col) =>
      escapeCSVField(product[col])
    ).join(',');
  });

  return [headerRow, ...dataRows].join('\n');
}

/**
 * Generate output CSV file
 */
export async function generateOutputCSV(
  products: NormalizedProduct[],
  outputId: string,
  jobId?: string
): Promise<string> {
  try {
    // Ensure outputs directory exists
    const outputsDir = path.join(process.cwd(), 'outputs');
    if (!fs.existsSync(outputsDir)) {
      fs.mkdirSync(outputsDir, { recursive: true });
    }

    // Generate CSV content
    const csvContent = generateCSVContent(products);

    // Write to file
    const filename = `output_${outputId}.csv`;
    const filePath = path.join(outputsDir, filename);

    fs.writeFileSync(filePath, csvContent, 'utf-8');

    logOutputGeneration(jobId || 'unknown', outputId, products.length);

    return filePath;
  } catch (error) {
    logError('CSV_GENERATION', error as Error, {
      jobId,
      outputId,
      productCount: products.length,
    });
    throw new Error(`Failed to generate CSV: ${(error as Error).message}`);
  }
}

/**
 * Get output file path
 */
export function getOutputFilePath(outputId: string): string {
  const filename = `output_${outputId}.csv`;
  return path.join(process.cwd(), 'outputs', filename);
}

/**
 * Check if output file exists
 */
export function outputFileExists(outputId: string): boolean {
  const filePath = getOutputFilePath(outputId);
  return fs.existsSync(filePath);
}

