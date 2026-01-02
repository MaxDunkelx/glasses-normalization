import winston from 'winston';
import path from 'path';
import fs from 'fs';

// Ensure logs directory exists
const logsDir = path.join(process.cwd(), 'logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

// Custom format for log entries
const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.splat(),
  winston.format.json()
);

// Console format for development
const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    let msg = `${timestamp} [${level}]: ${message}`;
    if (Object.keys(meta).length > 0) {
      msg += ` ${JSON.stringify(meta)}`;
    }
    return msg;
  })
);

// Create logger instance
export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: logFormat,
  defaultMeta: { service: 'glasses-normalization' },
  transports: [
    // Write all logs to combined.log
    new winston.transports.File({
      filename: path.join(logsDir, 'combined.log'),
      maxsize: 5242880, // 5MB
      maxFiles: 5,
    }),
    // Write errors to error.log
    new winston.transports.File({
      filename: path.join(logsDir, 'error.log'),
      level: 'error',
      maxsize: 5242880,
      maxFiles: 5,
    }),
  ],
});

// Add console transport in development
if (process.env.NODE_ENV !== 'production') {
  logger.add(
    new winston.transports.Console({
      format: consoleFormat,
    })
  );
}

// Helper functions for structured logging
export const logOperation = (
  operation: string,
  context: Record<string, unknown>,
  level: 'info' | 'warn' | 'error' | 'debug' = 'info'
) => {
  logger.log(level, `[${operation}]`, context);
};

export const logFileUpload = (fileId: string, filename: string, size: number) => {
  logOperation('FILE_UPLOAD', { fileId, filename, size });
};

export const logParsing = (fileId: string, rows: number, columns: number) => {
  logOperation('FILE_PARSING', { fileId, rows, columns });
};

export const logProductGrouping = (
  fileId: string,
  totalRows: number,
  families: number
) => {
  logOperation('PRODUCT_GROUPING', { fileId, totalRows, families });
};

export const logGroqApiCall = (
  jobId: string,
  familyRef: string,
  requestTokens?: number,
  responseTokens?: number
) => {
  logOperation('GROQ_API_CALL', {
    jobId,
    familyRef,
    requestTokens,
    responseTokens,
  });
};

export const logNormalization = (
  jobId: string,
  familyRef: string,
  productsGenerated: number
) => {
  logOperation('NORMALIZATION', {
    jobId,
    familyRef,
    productsGenerated,
  });
};

export const logOutputGeneration = (
  jobId: string,
  outputId: string,
  totalProducts: number
) => {
  logOperation('OUTPUT_GENERATION', {
    jobId,
    outputId,
    totalProducts,
  });
};

export const logError = (
  operation: string,
  error: Error | string,
  context?: Record<string, unknown>
) => {
  const errorContext = {
    ...context,
    error: error instanceof Error ? error.message : error,
    stack: error instanceof Error ? error.stack : undefined,
  };
  logOperation(operation, errorContext, 'error');
};

