import axios from 'axios';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:3000/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

export interface UploadResponse {
  fileId: string;
  filename: string;
  size: number;
  rows: number;
  columns: string[];
}

export interface PreviewResponse {
  headers: string[];
  rows: any[];
  totalRows: number;
  productFamilies: number;
}

export interface ProcessJobResponse {
  jobId: string;
  status: string;
  message: string;
}

export interface ProcessStatusResponse {
  jobId: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  progress: number;
  currentFamily?: string;
  totalFamilies: number;
  processedFamilies: number;
  logs: Array<{
    timestamp: string;
    level: string;
    message: string;
    context?: any;
  }>;
  error?: string;
}

export interface ProcessResultResponse {
  jobId: string;
  status: string;
  outputId: string;
  filename: string;
  totalProducts: number;
  downloadUrl: string;
}

/**
 * Upload a file
 */
export async function uploadFile(file: File): Promise<UploadResponse> {
  const formData = new FormData();
  formData.append('file', file);

  const response = await api.post<UploadResponse>('/upload', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });

  return response.data;
}

/**
 * Get file preview
 */
export async function getPreview(fileId: string): Promise<PreviewResponse> {
  const response = await api.get<PreviewResponse>(`/preview/${fileId}`);
  return response.data;
}

/**
 * Start processing a file
 */
export async function startProcessing(fileId: string): Promise<ProcessJobResponse> {
  const response = await api.post<ProcessJobResponse>(`/process/${fileId}`);
  return response.data;
}

/**
 * Get processing status
 */
export async function getProcessingStatus(
  jobId: string
): Promise<ProcessStatusResponse> {
  const response = await api.get<ProcessStatusResponse>(`/process/${jobId}/status`);
  return response.data;
}

/**
 * Get processing result
 */
export async function getProcessingResult(
  jobId: string
): Promise<ProcessResultResponse> {
  const response = await api.get<ProcessResultResponse>(`/process/${jobId}/result`);
  return response.data;
}

/**
 * Download output file
 */
export function getDownloadUrl(outputId: string): string {
  return `${API_BASE_URL}/download/${outputId}`;
}

export default api;

