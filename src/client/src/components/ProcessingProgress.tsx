import React, { useEffect, useState } from 'react';
import {
  getProcessingStatus,
  getProcessingResult,
  ProcessStatusResponse,
  ProcessResultResponse,
} from '../services/api';
import './ProcessingProgress.css';

interface ProcessingProgressProps {
  jobId: string;
  onComplete: (result: ProcessResultResponse) => void;
  onError: () => void;
}

const ProcessingProgress: React.FC<ProcessingProgressProps> = ({
  jobId,
  onComplete,
  onError,
}) => {
  const [status, setStatus] = useState<ProcessStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const pollStatus = async () => {
      try {
        const currentStatus = await getProcessingStatus(jobId);
        setStatus(currentStatus);

        if (currentStatus.status === 'completed') {
          // Get final result
          const result = await getProcessingResult(jobId);
          onComplete(result);
        } else if (currentStatus.status === 'failed') {
          setError(currentStatus.error || 'Processing failed');
          setTimeout(() => onError(), 3000);
        }
      } catch (err: any) {
        setError(
          err.response?.data?.message ||
            err.message ||
            'Failed to get processing status'
        );
        setTimeout(() => onError(), 3000);
      }
    };

    // Poll immediately
    pollStatus();

    // Poll every 2 seconds
    const interval = setInterval(pollStatus, 2000);

    return () => clearInterval(interval);
  }, [jobId, onComplete, onError]);

  if (!status) {
    return (
      <div className="processing-container">
        <div className="loading">Loading status...</div>
      </div>
    );
  }

  const progressPercentage = status.progress || 0;

  return (
    <div className="processing-container">
      <div className="processing-header">
        <h2>Processing Your Data</h2>
        <p>AI is extracting and normalizing your product information...</p>
      </div>

      <div className="progress-section">
        <div className="progress-bar-container">
          <div
            className="progress-bar"
            style={{ width: `${progressPercentage}%` }}
          >
            <span className="progress-text">{progressPercentage}%</span>
          </div>
        </div>

        <div className="progress-info">
          <div className="progress-stat">
            <span className="stat-label">Status:</span>
            <span className={`stat-value status-${status.status}`}>
              {status.status.charAt(0).toUpperCase() + status.status.slice(1)}
            </span>
          </div>
          {status.currentFamily && (
            <div className="progress-stat">
              <span className="stat-label">Current Family:</span>
              <span className="stat-value">{status.currentFamily}</span>
            </div>
          )}
          <div className="progress-stat">
            <span className="stat-label">Progress:</span>
            <span className="stat-value">
              {status.processedFamilies} / {status.totalFamilies} families
            </span>
          </div>
        </div>
      </div>

      {status.logs && status.logs.length > 0 && (
        <div className="logs-section">
          <h3>Processing Logs</h3>
          <div className="logs-container">
            {status.logs.slice(-10).map((log, idx) => (
              <div key={idx} className={`log-entry log-${log.level}`}>
                <span className="log-time">
                  {new Date(log.timestamp).toLocaleTimeString()}
                </span>
                <span className="log-message">{log.message}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="error-message">
          <span>⚠️</span> {error}
        </div>
      )}
    </div>
  );
};

export default ProcessingProgress;

