import React, { useEffect, useState } from 'react';
import { getPreview, startProcessing } from '../services/api';
import './DataPreview.css';

interface FileData {
  fileId: string;
  filename: string;
  size: number;
  rows: number;
  columns: string[];
}

interface PreviewData {
  headers: string[];
  rows: any[];
  totalRows: number;
  productFamilies: number;
}

interface DataPreviewProps {
  fileData: FileData;
  previewData: PreviewData | null;
  onPreviewLoaded: (data: PreviewData) => void;
  onStartProcessing: (jobId: string) => void;
  onReset: () => void;
}

const DataPreview: React.FC<DataPreviewProps> = ({
  fileData,
  previewData,
  onPreviewLoaded,
  onStartProcessing,
  onReset,
}) => {
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadPreview();
  }, [fileData.fileId]);

  const loadPreview = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getPreview(fileData.fileId);
      onPreviewLoaded(data);
    } catch (err: any) {
      setError(
        err.response?.data?.message ||
          err.message ||
          'Failed to load preview'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleStartProcessing = async () => {
    setIsProcessing(true);
    setError(null);
    try {
      const response = await startProcessing(fileData.fileId);
      onStartProcessing(response.jobId);
    } catch (err: any) {
      setError(
        err.response?.data?.message ||
          err.message ||
          'Failed to start processing'
      );
      setIsProcessing(false);
    }
  };

  if (isLoading) {
    return (
      <div className="data-preview-container">
        <div className="loading">Loading preview...</div>
      </div>
    );
  }

  if (error && !previewData) {
    return (
      <div className="data-preview-container">
        <div className="error-message">
          <span>⚠️</span> {error}
          <button onClick={onReset} className="reset-button">
            Start Over
          </button>
        </div>
      </div>
    );
  }

  if (!previewData) {
    return null;
  }

  return (
    <div className="data-preview-container">
      <div className="preview-header">
        <div>
          <h2>File Preview</h2>
          <p className="file-info">
            {fileData.filename} • {fileData.rows} rows •{' '}
            {previewData.productFamilies} product families
          </p>
        </div>
        <button onClick={onReset} className="reset-button">
          Upload New File
        </button>
      </div>

      <div className="preview-stats">
        <div className="stat">
          <span className="stat-label">Total Rows:</span>
          <span className="stat-value">{previewData.totalRows}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Columns:</span>
          <span className="stat-value">{previewData.headers.length}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Product Families:</span>
          <span className="stat-value">{previewData.productFamilies}</span>
        </div>
      </div>

      <div className="table-container">
        <table className="preview-table">
          <thead>
            <tr>
              {previewData.headers.map((header, idx) => (
                <th key={idx}>{header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {previewData.rows.slice(0, 50).map((row, rowIdx) => (
              <tr key={rowIdx}>
                {previewData.headers.map((header, colIdx) => (
                  <td key={colIdx}>
                    {row[header] !== undefined && row[header] !== null
                      ? String(row[header]).substring(0, 100)
                      : ''}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {previewData.rows.length > 50 && (
          <p className="table-note">
            Showing first 50 rows of {previewData.totalRows} total rows
          </p>
        )}
      </div>

      {error && (
        <div className="error-message">
          <span>⚠️</span> {error}
        </div>
      )}

      <div className="preview-actions">
        <button
          onClick={handleStartProcessing}
          disabled={isProcessing}
          className="process-button"
        >
          {isProcessing ? 'Starting...' : 'Start Processing'}
        </button>
      </div>
    </div>
  );
};

export default DataPreview;

