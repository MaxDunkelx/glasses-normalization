import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { logger } from './utils/logger';

// Load environment variables
dotenv.config();

// Import routes
import uploadRouter from './routes/upload';
import previewRouter from './routes/preview';
import processRouter from './routes/process';
import downloadRouter from './routes/download';

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// API routes (register BEFORE static files to take precedence)
app.use('/api/upload', uploadRouter);
app.use('/api/preview', previewRouter);
app.use('/api/process', processRouter);
app.use('/api/download', downloadRouter);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Serve HTML interface (register BEFORE static files)
app.get('/', (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    res.sendFile(path.join(__dirname, '../../client/build/index.html'));
  } else {
    const simpleHtmlPath = path.join(process.cwd(), 'src/client/public/simple.html');
    if (fs.existsSync(simpleHtmlPath)) {
      res.sendFile(simpleHtmlPath);
    } else {
      res.json({ message: 'Frontend not available. Please build the React app or use the API directly.' });
    }
  }
});

// Serve downloaded images
const imagesPath = path.join(process.cwd(), 'outputs', 'images');
if (fs.existsSync(imagesPath)) {
  app.use('/images', express.static(imagesPath));
  logger.info('Serving images from', { imagesPath });
}

// Serve static files from React app (AFTER routes to not override them)
if (process.env.NODE_ENV === 'production') {
  const clientBuildPath = path.join(__dirname, '../../client/build');
  app.use(express.static(clientBuildPath));
} else {
  // In development, serve simple HTML interface static files (but not index.html)
  const clientPublicPath = path.join(process.cwd(), 'src/client/public');
  if (fs.existsSync(clientPublicPath)) {
    // Serve static files but exclude index.html to prevent conflicts
    app.use(express.static(clientPublicPath, {
      index: false, // Don't serve index.html automatically
    }));
  }
}

// Error handling middleware
app.use(
  (
    err: Error,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    logger.error('Unhandled error', {
      error: err.message,
      stack: err.stack,
      path: req.path,
    });

    res.status(500).json({
      error: 'Internal server error',
      message: process.env.NODE_ENV === 'development' ? err.message : undefined,
    });
  }
);

// Start server
app.listen(PORT, () => {
  logger.info(`Server running on port ${PORT}`, {
    env: process.env.NODE_ENV || 'development',
    port: PORT,
  });
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});

export default app;

