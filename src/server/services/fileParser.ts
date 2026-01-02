import { parse } from 'csv-parse/sync';
import * as XLSX from 'xlsx';
import fs from 'fs';
import path from 'path';
import { RawInputRow } from '../types';
import { logParsing, logError } from '../utils/logger';

export interface ParseResult {
  headers: string[];
  rows: RawInputRow[];
  totalRows: number;
}

/**
 * Parse CSV file
 */
export async function parseCSV(filePath: string): Promise<ParseResult> {
  try {
    const fileContent = fs.readFileSync(filePath, 'utf-8');
    
    const records = parse(fileContent, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
      relax_quotes: true,
    }) as RawInputRow[];

    const headers = records.length > 0 ? Object.keys(records[0]) : [];
    
    logParsing(path.basename(filePath), records.length, headers.length);

    return {
      headers,
      rows: records,
      totalRows: records.length,
    };
  } catch (error) {
    logError('CSV_PARSING', error as Error, { filePath });
    throw new Error(`Failed to parse CSV file: ${(error as Error).message}`);
  }
}

/**
 * Parse Excel file (XLS, XLSX)
 */
export async function parseExcel(filePath: string): Promise<ParseResult> {
  try {
    const workbook = XLSX.readFile(filePath, {
      cellDates: false,
      cellNF: false,
      cellText: false,
    });

    // Get first sheet
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];

    // Convert to JSON
    const records = XLSX.utils.sheet_to_json(worksheet, {
      raw: false,
      defval: '',
    }) as RawInputRow[];

    const headers = records.length > 0 ? Object.keys(records[0]) : [];

    logParsing(path.basename(filePath), records.length, headers.length);

    return {
      headers,
      rows: records,
      totalRows: records.length,
    };
  } catch (error) {
    logError('EXCEL_PARSING', error as Error, { filePath });
    throw new Error(`Failed to parse Excel file: ${(error as Error).message}`);
  }
}

/**
 * Parse file based on extension
 */
export async function parseFile(filePath: string): Promise<ParseResult> {
  const ext = path.extname(filePath).toLowerCase();

  switch (ext) {
    case '.csv':
      return parseCSV(filePath);
    case '.xls':
    case '.xlsx':
      return parseExcel(filePath);
    default:
      throw new Error(`Unsupported file format: ${ext}`);
  }
}

/**
 * Get file extension
 */
export function getFileExtension(filename: string): string {
  return path.extname(filename).toLowerCase();
}

/**
 * Check if file is supported
 */
export function isSupportedFile(filename: string): boolean {
  const ext = getFileExtension(filename);
  return ['.csv', '.xls', '.xlsx'].includes(ext);
}

