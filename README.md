# Glasses Data Normalization Pipeline

AI-powered data extraction and normalization pipeline for supplier glasses product data. This system processes CSV/Excel files containing supplier product information and normalizes them into a standardized format using Groq AI.

## Features

- **File Upload**: Support for CSV and Excel files (.csv, .xls, .xlsx)
- **Data Preview**: View uploaded data before processing
- **Product Grouping**: Automatically groups product variants by reference number
- **AI Extraction**: Uses Groq API (Llama model) to intelligently extract and structure data
- **Data Normalization**: Converts supplier-specific formats to standardized output
- **Image Extraction**: Automatically downloads and extracts images from Dropbox ZIP files
- **Image Preview**: Local image URLs for easy preview in output CSV
- **Real-time Progress**: Track processing status with live updates
- **Comprehensive Logging**: Detailed logs for all operations
- **Modern UI**: React-based web interface

## Architecture

- **Backend**: Node.js/Express with TypeScript
- **Frontend**: React with TypeScript
- **AI**: Groq API (Llama-3.1-8b-instant)
- **Logging**: Winston for structured logging

## Setup

### Prerequisites

- Node.js 18+ and npm
- Groq API key ([Get one here](https://console.groq.com/))

### Installation

1. **Install root dependencies:**
```bash
npm install
```

2. **Install React client dependencies:**
```bash
cd src/client
npm install
cd ../..
```

Or use the convenience script:
```bash
npm run install:all
```

3. **Create `.env` file in the root directory:**
```env
GROQ_API_KEY=your_groq_api_key_here
PORT=3000
NODE_ENV=development
LOG_LEVEL=info
```

4. **Build the project:**
```bash
npm run build
```

## Running the Application

### Development Mode

**Terminal 1 - Backend:**
```bash
npm run dev
```

**Terminal 2 - Frontend:**
```bash
npm run dev:client
```

The backend will run on `http://localhost:3000` and the frontend on `http://localhost:3001` (or next available port).

### Production Mode

1. Build both backend and frontend:
```bash
npm run build
```

2. Start the server:
```bash
npm start
```

The application will be available at `http://localhost:3000`

## Usage

1. **Upload File**: Drag and drop or browse to upload a CSV/Excel file
2. **Preview Data**: Review the uploaded data and see product family statistics
3. **Start Processing**: Click "Start Processing" to begin AI extraction
4. **Monitor Progress**: Watch real-time progress as each product family is processed
5. **Download Results**: Download the normalized CSV file when processing completes

## Image Processing

The system automatically handles Dropbox image links:
- **Dropbox Links**: Detects `/scl/` links and converts them to downloadable ZIP format
- **ZIP Extraction**: Downloads ZIP files and extracts image files (JPG, PNG, GIF, WebP)
- **Local Storage**: Saves images locally and generates previewable URLs
- **CSV Integration**: Adds local image URLs to output CSV for easy preview

## Output Format

The normalized output CSV contains the following columns (in exact order):

- Brand
- Frame category
- SKU
- Description
- Collection
- Gender
- Frame type
- Frame material
- Frame shape
- Color
- Color description
- Lens width
- Bridge width
- Temple length
- Lens height
- Rim type
- Hinge type
- Manufacturer model #
- UPC
- Season
- Weight
- Recommended Price
- Price
- Processing days
- Image1 (local URL for preview)
- Image2 (local URL for preview)
- Image3 (local URL for preview)

## Project Structure

```
glasses-normalization/
├── src/
│   ├── server/              # Backend code
│   │   ├── routes/          # API endpoints
│   │   ├── services/        # Business logic
│   │   ├── utils/           # Utilities (logger, etc.)
│   │   └── types/           # TypeScript types
│   └── client/              # React frontend
│       └── src/
│           ├── components/  # React components
│           └── services/    # API client
├── uploads/                 # Uploaded files (temporary)
├── outputs/                 # Generated output files
├── logs/                    # Application logs
└── samples/                 # Sample input files
```

## API Endpoints

- `POST /api/upload` - Upload a file
- `GET /api/preview/:fileId` - Get file preview
- `POST /api/process/:fileId` - Start processing
- `GET /api/process/:jobId/status` - Get processing status
- `GET /api/process/:jobId/result` - Get processing result
- `GET /api/download/:outputId` - Download output file
- `GET /api/health` - Health check

## Logging

All operations are logged to:
- `logs/combined.log` - All logs
- `logs/error.log` - Error logs only

Logs include:
- File uploads and parsing
- Product grouping statistics
- Each Groq API call
- Normalization steps
- Output generation
- Errors and warnings

## Error Handling

The system includes comprehensive error handling:
- File format validation
- API rate limit handling with retries
- Graceful degradation for missing data
- User-friendly error messages
- Detailed error logging

## Development

### Code Organization

- **Services**: Each service handles a specific responsibility (parsing, grouping, AI, normalization)
- **Type Safety**: Full TypeScript coverage with strict types
- **Separation of Concerns**: Clear separation between parsing, grouping, AI, and normalization
- **Testability**: Services are designed to be independently testable

### Key Services

- `fileParser.ts`: Handles CSV/Excel parsing
- `productGrouper.ts`: Groups product variants by family
- `groqService.ts`: Groq API client with structured prompts
- `dataNormalizer.ts`: Post-processes AI responses and fills missing data
- `csvGenerator.ts`: Generates output CSV with exact column structure

## Troubleshooting

1. **Groq API errors**: Check your API key in `.env` and ensure you have sufficient credits
2. **File parsing errors**: Ensure files are valid CSV/Excel format
3. **Processing fails**: Check logs in `logs/` directory for detailed error information
4. **Port conflicts**: Change `PORT` in `.env` if port 3000 is in use

## License

ISC
