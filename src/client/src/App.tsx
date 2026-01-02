import React, { useState } from 'react';
import './App.css';
import FileUpload from './components/FileUpload';
import DataPreview from './components/DataPreview';
import ProcessingProgress from './components/ProcessingProgress';
import ResultsView from './components/ResultsView';

type Step = 'upload' | 'preview' | 'processing' | 'results';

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

interface ProcessResult {
  jobId: string;
  outputId: string;
  filename: string;
  totalProducts: number;
  downloadUrl: string;
}

function App() {
  const [step, setStep] = useState<Step>('upload');
  const [fileData, setFileData] = useState<FileData | null>(null);
  const [previewData, setPreviewData] = useState<PreviewData | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessResult | null>(null);

  const handleFileUploaded = (data: FileData) => {
    setFileData(data);
    setStep('preview');
  };

  const handlePreviewLoaded = (data: PreviewData) => {
    setPreviewData(data);
  };

  const handleProcessingStarted = (jobId: string) => {
    setJobId(jobId);
    setStep('processing');
  };

  const handleProcessingComplete = (result: ProcessResult) => {
    setResult(result);
    setStep('results');
  };

  const handleReset = () => {
    setStep('upload');
    setFileData(null);
    setPreviewData(null);
    setJobId(null);
    setResult(null);
  };

  return (
    <div className="App">
      <header className="App-header">
        <h1>Glasses Data Normalization Pipeline</h1>
        <p>AI-powered data extraction and normalization</p>
      </header>

      <main className="App-main">
        {step === 'upload' && (
          <FileUpload onFileUploaded={handleFileUploaded} />
        )}

        {step === 'preview' && fileData && (
          <DataPreview
            fileData={fileData}
            previewData={previewData}
            onPreviewLoaded={handlePreviewLoaded}
            onStartProcessing={handleProcessingStarted}
            onReset={handleReset}
          />
        )}

        {step === 'processing' && jobId && (
          <ProcessingProgress
            jobId={jobId}
            onComplete={handleProcessingComplete}
            onError={() => setStep('preview')}
          />
        )}

        {step === 'results' && result && (
          <ResultsView result={result} onReset={handleReset} />
        )}
      </main>
    </div>
  );
}

export default App;

