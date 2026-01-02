import React from 'react';
import { getDownloadUrl, ProcessResultResponse } from '../services/api';
import './ResultsView.css';

interface ResultsViewProps {
  result: ProcessResultResponse;
  onReset: () => void;
}

const ResultsView: React.FC<ResultsViewProps> = ({ result, onReset }) => {
  const handleDownload = () => {
    const url = getDownloadUrl(result.outputId);
    window.open(url, '_blank');
  };

  return (
    <div className="results-container">
      <div className="results-header">
        <div className="success-icon">✅</div>
        <h2>Processing Complete!</h2>
        <p>Your data has been successfully normalized</p>
      </div>

      <div className="results-stats">
        <div className="result-stat">
          <span className="stat-label">Total Products:</span>
          <span className="stat-value">{result.totalProducts}</span>
        </div>
        <div className="result-stat">
          <span className="stat-label">Output File:</span>
          <span className="stat-value">{result.filename}</span>
        </div>
      </div>

      <div className="results-actions">
        <button onClick={handleDownload} className="download-button">
          📥 Download CSV
        </button>
        <button onClick={onReset} className="reset-button">
          Process Another File
        </button>
      </div>

      <div className="results-info">
        <h3>What's Next?</h3>
        <ul>
          <li>Download the normalized CSV file</li>
          <li>Review the extracted data</li>
          <li>Check the logs directory for detailed processing information</li>
        </ul>
      </div>
    </div>
  );
};

export default ResultsView;

