import Groq from 'groq-sdk';
import { ProductFamily, NormalizedProduct, GroqExtractionResponse } from '../types';
import { logGroqApiCall, logError, logger } from '../utils/logger';
import dotenv from 'dotenv';

dotenv.config();

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

// Use a currently available model
// Common available models: llama-3.1-8b-instant, gemma2-9b-it, llama-3.3-70b-versatile
const MODEL = 'llama-3.1-8b-instant';
const MAX_RETRIES = 3;
const RETRY_DELAY = 1000; // 1 second

/**
 * Create a structured prompt for Groq API
 */
function createExtractionPrompt(productFamily: ProductFamily): string {
  const { baseReference, variants, primaryRow } = productFamily;

  // Build variant information
  const variantInfo = variants.map((variant, idx) => {
    return `Variant ${idx + 1}:
- REFERENCE: ${variant.REFERENCE || 'N/A'}
- EAN: ${variant.EAN || 'N/A'}
- FRAME COLOR: ${variant['FRAME COLOR'] || 'N/A'}
- SIZE: ${variant.SIZE || 'N/A'}
- NAME: ${variant.NAME || 'N/A'}
- CHARACTERISTICS: ${variant.CHARACTERISTICS || 'N/A'}
- DESCRIPTION: ${variant.DESCRIPTION || 'N/A'}
- COMPOSITION: ${variant.COMPOSITION || 'N/A'}
- POLARIZED: ${variant.POLARIZED || 'N/A'}
- LINKS: ${variant.LINKS || 'N/A'}
- PVP: ${variant.PVP || 'N/A'}
- GoHub price: ${variant['GoHub price'] || 'N/A'}`;
  }).join('\n\n');

  return `You are a data extraction specialist for eyewear products. Extract and normalize product information from supplier data.

Product Family Reference: ${baseReference}
Number of Variants: ${variants.length}

Raw Product Data:
${variantInfo}

Primary Row (most complete data):
- REFERENCE: ${primaryRow.REFERENCE || 'N/A'}
- EAN: ${primaryRow.EAN || 'N/A'}
- FRAME COLOR: ${primaryRow['FRAME COLOR'] || 'N/A'}
- SIZE: ${primaryRow.SIZE || 'N/A'}
- NAME: ${primaryRow.NAME || 'N/A'}
- CHARACTERISTICS: ${primaryRow.CHARACTERISTICS || 'N/A'}
- DESCRIPTION: ${primaryRow.DESCRIPTION || 'N/A'}
- COMPOSITION: ${primaryRow.COMPOSITION || 'N/A'}
- POLARIZED: ${primaryRow.POLARIZED || 'N/A'}
- LINKS: ${primaryRow.LINKS || 'N/A'}
- PVP: ${primaryRow.PVP || 'N/A'}
- GoHub price: ${primaryRow['GoHub price'] || 'N/A'}

Instructions:
1. Extract information from the raw data and map it to the required output structure
2. For SIZE field, extract: Lens width, Bridge width, Temple length, Lens height (if available)
3. Extract Brand from NAME or DESCRIPTION (look for brand names like "Oceanglasses")
4. CRITICAL - Frame type vs Frame shape:
   - Frame type: MUST be one of: "Sunglasses", "Eyeglasses", or "Reading Glasses" (NOT material like "Acetate" or shape like "Round")
   - Frame shape: MUST be one of: "Round", "Square", "Rectangular", "Oval", "Cat-Eye", "Aviator", "Wayfarer" (NOT type like "Sunglasses")
   - Frame material: Extract from COMPOSITION (e.g., "Acetate", "Metal", "Titanium")
5. Frame category: Determine if "Optical" (prescription/reading) or "Sunglasses" (non-prescription)
6. Extract Color and Color description from FRAME COLOR field
7. Extract Collection from NAME field
8. Determine Gender from description ("Women", "Men", or "Unisex")
9. Extract images from LINKS field (up to 3 images)
10. Use EAN as UPC
11. Use REFERENCE as SKU or Manufacturer model #
12. Extract Price from "GoHub price" or PVP
13. For Description: Create a SHORT description (max 200 chars) with only key technical features:
    - Remove marketing language
    - Include: Polarized, UV Protection, Frame material, Lens type, Certifications
    - Keep it concise and technical
14. For each variant, create a separate normalized product entry
15. IMPORTANT: Share common data (Brand, Collection, Frame type, Frame material, Frame shape, Description) across all variants in the family
16. Only use variant-specific data (Color, EAN, Price, Images) from each individual variant
17. DO NOT confuse Frame type with Frame material or Frame shape - they are different fields!

Output Format (JSON):
{
  "products": [
    {
      "Brand": "string",
      "Frame category": "string",
      "SKU": "string",
      "Description": "string",
      "Collection": "string",
      "Gender": "string",
      "Frame type": "string",
      "Frame material": "string",
      "Frame shape": "string",
      "Color": "string",
      "Color description": "string",
      "Lens width": "string (number in mm)",
      "Bridge width": "string (number in mm)",
      "Temple length": "string (number in mm)",
      "Lens height": "string (number in mm)",
      "Rim type": "string",
      "Hinge type": "string",
      "Manufacturer model #": "string",
      "UPC": "string",
      "Season": "string",
      "Weight": "string",
      "Recommended Price": "string",
      "Price": "string",
      "Processing days": "string",
      "Image1": "string (URL)",
      "Image2": "string (URL)",
      "Image3": "string (URL)"
    }
  ],
  "confidence": "number (0-1)",
  "notes": "string (optional)"
}

Return ONLY valid JSON, no additional text.`;
}

/**
 * Parse SIZE field to extract measurements
 */
function parseSizeField(size: string | undefined): {
  lensWidth?: string;
  bridgeWidth?: string;
  templeLength?: string;
  lensHeight?: string;
} {
  if (!size) return {};

  const result: {
    lensWidth?: string;
    bridgeWidth?: string;
    templeLength?: string;
    lensHeight?: string;
  } = {};

  // Extract Lens Width
  const lensWidthMatch = size.match(/Lens\s+Width[:\s]+(\d+)/i);
  if (lensWidthMatch) {
    result.lensWidth = lensWidthMatch[1];
  }

  // Extract Bridge Width
  const bridgeMatch = size.match(/Bridge[:\s]+(\d+)/i);
  if (bridgeMatch) {
    result.bridgeWidth = bridgeMatch[1];
  }

  // Extract Temple Length / Arms
  const templeMatch = size.match(/(?:Temple|Arms)[:\s]+(\d+)/i);
  if (templeMatch) {
    result.templeLength = templeMatch[1];
  }

  // Extract Lens Height
  const lensHeightMatch = size.match(/Lens\s+Height[:\s]+(\d+)/i);
  if (lensHeightMatch) {
    result.lensHeight = lensHeightMatch[1];
  }

  return result;
}

/**
 * Call Groq API with retry logic
 */
async function callGroqAPI(
  prompt: string,
  familyRef: string,
  jobId?: string,
  retries = MAX_RETRIES,
  logCallback?: LogCallback
): Promise<string> {
  const requestPayload = {
    messages: [
      {
        role: 'system' as const,
        content:
          'You are a data extraction specialist. Always return valid JSON only, no additional text or markdown formatting.',
      },
      {
        role: 'user' as const,
        content: prompt,
      },
    ],
    model: MODEL,
    temperature: 0.3,
    max_tokens: 4096,
    response_format: { type: 'json_object' as const },
  };

  // Log what we're sending to the API
  const requestLog = {
    jobId,
    familyRef,
    model: MODEL,
    promptLength: prompt.length,
    promptPreview: prompt.substring(0, 500) + '...',
    fullPrompt: prompt, // Full prompt for debugging
  };
  
  logger.info(`[GROQ_API_REQUEST] Family: ${familyRef}`, requestLog);
  
  // Also add to job logs if callback provided
  if (logCallback) {
    logCallback({
      timestamp: new Date().toISOString(),
      level: 'info',
      message: `[API REQUEST] Sending to Groq API for family ${familyRef}`,
      context: {
        model: MODEL,
        promptLength: prompt.length,
        promptPreview: prompt.substring(0, 500) + '...',
        fullPrompt: prompt, // Full prompt visible in browser
      },
    });
  }

  try {
    const completion = await groq.chat.completions.create(requestPayload);

    const response = completion.choices[0]?.message?.content || '{}';
    const usage = completion.usage;

    // Log what we received from the API
    const responseLog = {
      jobId,
      familyRef,
      responseLength: response.length,
      responsePreview: response.substring(0, 500) + '...',
      fullResponse: response, // Full response for debugging
      usage: {
        promptTokens: usage?.prompt_tokens,
        completionTokens: usage?.completion_tokens,
        totalTokens: usage?.total_tokens,
      },
      model: completion.model,
      finishReason: completion.choices[0]?.finish_reason,
    };
    
    logger.info(`[GROQ_API_RESPONSE] Family: ${familyRef}`, responseLog);
    
    // Also add to job logs if callback provided
    if (logCallback) {
      logCallback({
        timestamp: new Date().toISOString(),
        level: 'info',
        message: `[API RESPONSE] Received from Groq API for family ${familyRef}`,
        context: {
          responseLength: response.length,
          responsePreview: response.substring(0, 500) + '...',
          fullResponse: response, // Full response visible in browser
          tokens: {
            prompt: usage?.prompt_tokens,
            completion: usage?.completion_tokens,
            total: usage?.total_tokens,
          },
          model: completion.model,
        },
      });
    }

    return response;
  } catch (error: any) {
    // Log API error details
    const errorLog = {
      jobId,
      familyRef,
      error: error.message,
      errorStatus: error.status,
      errorCode: error.code,
      errorType: error.type,
      retriesLeft: retries,
      stack: error.stack,
    };
    
    logger.error(`[GROQ_API_ERROR] Family: ${familyRef}`, errorLog);
    
    // Also add to job logs if callback provided
    if (logCallback) {
      logCallback({
        timestamp: new Date().toISOString(),
        level: 'error',
        message: `[API ERROR] Groq API error for family ${familyRef}`,
        context: {
          error: error.message,
          status: error.status,
          code: error.code,
          type: error.type,
          retriesLeft: retries,
          fullError: JSON.stringify(errorLog, null, 2),
        },
      });
    }

    if (retries > 0 && (error.status === 429 || error.status >= 500)) {
      // Rate limit or server error - retry
      logger.warn(`[GROQ_API_RETRY] Family: ${familyRef}, retries left: ${retries - 1}`);
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY));
      return callGroqAPI(prompt, familyRef, jobId, retries - 1);
    }
    throw error;
  }
}

/**
 * Callback function to add logs to job
 */
export type LogCallback = (log: {
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'debug';
  message: string;
  context?: Record<string, unknown>;
}) => void;

/**
 * Extract normalized products from a product family using Groq API
 */
export async function extractProductsWithGroq(
  productFamily: ProductFamily,
  jobId?: string,
  logCallback?: LogCallback
): Promise<Partial<NormalizedProduct>[]> {
  try {
    const prompt = createExtractionPrompt(productFamily);

    logGroqApiCall(
      jobId || 'unknown',
      productFamily.baseReference
    );

    logger.info(`[GROQ_EXTRACTION_START] Family: ${productFamily.baseReference}`, {
      jobId,
      familyRef: productFamily.baseReference,
      variantCount: productFamily.variants.length,
    });

    const responseText = await callGroqAPI(
      prompt, 
      productFamily.baseReference, 
      jobId,
      MAX_RETRIES,
      logCallback
    );
    
    // Parse JSON response
    let response: GroqExtractionResponse;
    try {
      // Remove any markdown code blocks if present
      const cleanedResponse = responseText
        .replace(/```json\n?/g, '')
        .replace(/```\n?/g, '')
        .trim();
      
      response = JSON.parse(cleanedResponse);
      
      logger.info(`[GROQ_RESPONSE_PARSED] Family: ${productFamily.baseReference}`, {
        jobId,
        familyRef: productFamily.baseReference,
        productsCount: response.products?.length || 0,
        confidence: response.confidence,
        notes: response.notes,
        parsedData: response, // Full parsed data for debugging
      });
      
      // Also log to job logs if callback provided
      if (logCallback) {
        logCallback({
          timestamp: new Date().toISOString(),
          level: 'info',
          message: `[API RESPONSE PARSED] Family ${productFamily.baseReference} - JSON Parsed Successfully`,
          context: {
            familyRef: productFamily.baseReference,
            productsCount: response.products?.length || 0,
            parsedProducts: response.products?.map((p, idx) => ({
              index: idx + 1,
              Brand: p.Brand,
              SKU: p.SKU,
              'Frame type': p['Frame type'],
              'Frame shape': p['Frame shape'],
              Collection: p.Collection,
              Color: p.Color,
              Image1: p.Image1,
            })) || [],
            fullParsedResponse: response,
          },
        });
      }
    } catch (parseError) {
      logger.error(`[GROQ_RESPONSE_PARSE_ERROR] Family: ${productFamily.baseReference}`, {
        jobId,
        familyRef: productFamily.baseReference,
        responseText: responseText,
        error: parseError instanceof Error ? parseError.message : String(parseError),
        stack: parseError instanceof Error ? parseError.stack : undefined,
      });
      
      // Also log to job logs if callback provided
      if (logCallback) {
        logCallback({
          timestamp: new Date().toISOString(),
          level: 'error',
          message: `[API RESPONSE PARSE ERROR] Family ${productFamily.baseReference} - Failed to parse JSON`,
          context: {
            familyRef: productFamily.baseReference,
            error: parseError instanceof Error ? parseError.message : String(parseError),
            rawResponse: responseText.substring(0, 1000),
          },
        });
      }
      
      logError('GROQ_RESPONSE_PARSE', parseError as Error, {
        jobId,
        familyRef: productFamily.baseReference,
        responseText: responseText.substring(0, 500),
      });
      throw new Error('Failed to parse Groq API response as JSON');
    }

    if (!response.products || !Array.isArray(response.products)) {
      throw new Error('Invalid response format: products array missing');
    }

    // Ensure we have at least one product per variant
    const extractedProducts = response.products;
    
    // If we got fewer products than variants, duplicate the last one
    while (extractedProducts.length < productFamily.variants.length) {
      const lastProduct = extractedProducts[extractedProducts.length - 1];
      if (lastProduct) {
        extractedProducts.push({ ...lastProduct });
      } else {
        break;
      }
    }

    logger.info(`[GROQ_EXTRACTION_SUCCESS] Family: ${productFamily.baseReference}`, {
      jobId,
      familyRef: productFamily.baseReference,
      productsExtracted: extractedProducts.length,
    });
    
    return extractedProducts;
  } catch (error) {
    logger.error(`[GROQ_EXTRACTION_FAILED] Family: ${productFamily.baseReference}`, {
      jobId,
      familyRef: productFamily.baseReference,
      error: error instanceof Error ? error.message : String(error),
      errorType: error instanceof Error ? error.constructor.name : typeof error,
      stack: error instanceof Error ? error.stack : undefined,
    });
    
    logError('GROQ_EXTRACTION', error as Error, {
      jobId,
      familyRef: productFamily.baseReference,
    });
    throw error;
  }
}

