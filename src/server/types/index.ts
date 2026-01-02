// Input data types
export interface RawInputRow {
  [key: string]: string | number | undefined;
  REFERENCE?: string;
  EAN?: string;
  'FRAME COLOR'?: string;
  SIZE?: string;
  NAME?: string;
  CHARACTERISTICS?: string;
  DESCRIPTION?: string;
  COMPOSITION?: string;
  POLARIZED?: string;
  'CUSTOMS CODE'?: string;
  LINKS?: string;
  PVP?: string | number;
  'GoHub price'?: string | number;
  quantity?: string | number;
  total?: string | number;
}

// Product family grouping
export interface ProductFamily {
  baseReference: string;
  variants: RawInputRow[];
  primaryRow: RawInputRow; // Row with most complete data
}

// Normalized output structure
export interface NormalizedProduct {
  Brand: string;
  'Frame category': string;
  SKU: string;
  Description: string;
  Collection: string;
  Gender: string;
  'Frame type': string;
  'Frame material': string;
  'Frame shape': string;
  Color: string;
  'Color description': string;
  'Lens width': string;
  'Bridge width': string;
  'Temple length': string;
  'Lens height': string;
  'Rim type': string;
  'Hinge type': string;
  'Manufacturer model #': string;
  UPC: string;
  Season: string;
  Weight: string;
  'Recommended Price': string;
  Price: string;
  'Processing days': string;
  Image1: string;
  Image2: string;
  Image3: string;
}

// API Response types
export interface UploadResponse {
  fileId: string;
  filename: string;
  size: number;
  rows: number;
  columns: string[];
}

export interface PreviewResponse {
  headers: string[];
  rows: RawInputRow[];
  totalRows: number;
  productFamilies: number;
}

export interface ProcessJobResponse {
  jobId: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  message: string;
}

export interface ProcessStatusResponse {
  jobId: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  progress: number;
  currentFamily?: string;
  totalFamilies: number;
  processedFamilies: number;
  logs: LogEntry[];
  error?: string;
}

export interface LogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'debug';
  message: string;
  context?: Record<string, unknown>;
}

export interface ProcessResultResponse {
  jobId: string;
  status: 'completed' | 'failed';
  outputId: string;
  filename: string;
  totalProducts: number;
  downloadUrl: string;
  errors?: string[];
}

// Groq API types
export interface GroqExtractionRequest {
  productFamily: ProductFamily;
  outputSchema: string;
}

export interface GroqExtractionResponse {
  products: Partial<NormalizedProduct>[];
  confidence: number;
  notes?: string;
}

// Processing job state
export interface ProcessingJob {
  jobId: string;
  fileId: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  progress: number;
  totalFamilies: number;
  processedFamilies: number;
  currentFamily?: string;
  logs: LogEntry[];
  result?: {
    outputId: string;
    filename: string;
    totalProducts: number;
  };
  error?: string;
  startTime: Date;
  endTime?: Date;
}

