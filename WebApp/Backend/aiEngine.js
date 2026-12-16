const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { validateAndFetchImageBase64 } = require('./imageUtils');

// Load environment variables
try {
  require('dotenv').config({ path: path.join(__dirname, '../.env') });
} catch {
  const envPath = path.join(__dirname, '../.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
        const eqIdx = trimmed.indexOf('=');
        const k = trimmed.substring(0, eqIdx).trim();
        const v = trimmed.substring(eqIdx + 1).trim();
        if (k && !process.env[k]) process.env[k] = v;
      }
    }
  }
}

// Local cache storage
const DB_DIR = path.join(__dirname, '../Database');
const CACHE_FILE = path.join(DB_DIR, 'ai_cache.json');
let aiCache = {};

function loadCache() {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      aiCache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
    }
  } catch (e) {
    aiCache = {};
  }
}
loadCache();

function getCachedResult(hash) {
  return aiCache[hash] || null;
}

function setCachedResult(hash, data) {
  aiCache[hash] = data;
  try {
    if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(aiCache, null, 2));
  } catch (e) {
    console.warn('[AI Engine] Failed writing cache:', e.message);
  }
}

const ALLOWED_CATEGORIES = [
  "Open Manholes",
  "Potholes",
  "Waste",
  "Streetlights",
  "Water Leaks",
  "needs_review"
];

function normalizeCategory(raw) {
  if (!raw || typeof raw !== 'string') return "needs_review";
  const str = raw.trim().toLowerCase();
  if (str.includes('pothole') || str.includes('road surface') || str.includes('asphalt') || str.includes('road damage')) {
    return "Potholes";
  }
  if (str.includes('waste') || str.includes('trash') || str.includes('garbage') || str.includes('dump') || str.includes('refuse')) {
    return "Waste";
  }
  if (str.includes('streetlight') || str.includes('street light') || str.includes('lamp') || str.includes('pole') || str.includes('wire')) {
    return "Streetlights";
  }
  if (str.includes('manhole') || str.includes('drain cover') || str.includes('drainage opening')) {
    return "Open Manholes";
  }
  if (str.includes('water leak') || str.includes('water pipe') || str.includes('flood') || str.includes('burst pipe') || str.includes('pipe leak')) {
    return "Water Leaks";
  }
  if (str.includes('review') || str.includes('unknown') || str.includes('unverified')) {
    return "needs_review";
  }
  const exact = ALLOWED_CATEGORIES.find(c => c.toLowerCase() === str);
  return exact || "needs_review";
}

function normalizeSeverity(raw) {
  if (!raw || typeof raw !== 'string') return "MEDIUM";
  const s = raw.trim().toUpperCase();
  if (s === 'CRITICAL' || s === 'HIGH') return "HIGH";
  if (s === 'LOW') return "LOW";
  return "MEDIUM";
}

function stripReasoningAndExtractJson(text) {
  if (!text || typeof text !== 'string') return null;

  // Strip <think>, <thought>, <reasoning> tags
  let cleaned = text
    .replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '')
    .replace(/<thought>[\s\S]*?(?:<\/thought>|$)/gi, '')
    .replace(/<reasoning>[\s\S]*?(?:<\/reasoning>|$)/gi, '')
    .replace(/^(?:Thinking Process|Reasoning):[\s\S]*?\n\n/i, '')
    .trim();

  // Strip markdown code block
  const mdMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (mdMatch && mdMatch[1]) {
    cleaned = mdMatch[1].trim();
  }

  // Parse JSON
  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.substring(firstBrace, lastBrace + 1));
      } catch {}
    }
  }

  // Regex fallback
  const catMatch = cleaned.match(/"category"\s*:\s*"([^"]+)"/i);
  const sevMatch = cleaned.match(/"severity"\s*:\s*"([^"]+)"/i);
  const titleMatch = cleaned.match(/"title"\s*:\s*"([^"]+)"/i);
  const descMatch = cleaned.match(/"description"\s*:\s*"([^"]+)"/i);
  const confMatch = cleaned.match(/"confidence"\s*:\s*([0-9.]+)/i);

  if (catMatch) {
    return {
      category: catMatch[1],
      severity: sevMatch ? sevMatch[1] : "MEDIUM",
      title: titleMatch ? titleMatch[1] : "Civic Defect Identified",
      description: descMatch ? descMatch[1] : "Visual inspection completed.",
      confidence: confMatch ? parseFloat(confMatch[1]) : 0.8
    };
  }

  return null;
}

const SYSTEM_PROMPT = `You are an expert civic infrastructure defect classifier for CivicLens.
Analyze the provided image and classify the civic infrastructure issue into exactly ONE of the following categories:
- Open Manholes
- Potholes
- Waste
- Streetlights
- Water Leaks
- needs_review

Determine:
1. category: Exactly one of the six categories above. If the image is unclear, ambiguous, or does not clearly show civic infrastructure defect, choose "needs_review".
2. severity: Exactly "LOW", "MEDIUM", or "HIGH".
3. title: A concise, descriptive headline of the issue (e.g. "Severe Pothole on Roadway").
4. description: description must be 3 to 5 full sentences describing: (1) exactly what is visible in the photo, (2) the scale or severity of the issue, (3) the specific risk it poses to pedestrians, vehicles, or public health, and (4) what action the municipal department should take. Do not write a single generic sentence. Be specific to what is visible in this exact image, not a generic category description.
5. confidence: A float between 0.0 and 1.0 representing classification certainty.

Return ONLY a valid JSON object in this exact format:
{
  "category": "Potholes",
  "severity": "HIGH",
  "title": "Severe Pothole on Roadway",
  "description": "Deep asphalt depression endangering vehicles and pedestrians.",
  "confidence": 0.95
}`;

/**
 * Call Local Ollama Vision Provider
 * Endpoint: http://localhost:11434/v1/chat/completions
 */
function callOllamaProvider(targetImageObj) {
  const model = (process.env.OLLAMA_VISION_MODEL || 'gemma3:4b').trim();

  const payload = JSON.stringify({
    model: model,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: SYSTEM_PROMPT
          },
          {
            type: "image_url",
            image_url: {
              url: `data:${targetImageObj.mimeType};base64,${targetImageObj.base64}`
            }
          }
        ]
      }
    ],
    temperature: 0.1,
    max_tokens: 1000
  });

  return new Promise((resolve) => {
    try {
      const req = http.request({
        hostname: '127.0.0.1',
        port: 11434,
        path: '/v1/chat/completions',
        method: 'POST',
        timeout: 180000,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload)
        }
      }, (res) => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          if (res.statusCode !== 200) {
            return resolve({
              success: false,
              statusCode: res.statusCode,
              error: `Ollama error (${res.statusCode}): ${body.substring(0, 150)}`
            });
          }

          try {
            const data = JSON.parse(body);
            const rawContent = data?.choices?.[0]?.message?.content;
            const parsedJson = stripReasoningAndExtractJson(rawContent);

            if (!parsedJson) {
              return resolve({
                success: false,
                statusCode: 200,
                error: 'Invalid JSON returned by Ollama'
              });
            }

            const category = normalizeCategory(parsedJson.category);
            const severity = normalizeSeverity(parsedJson.severity);
            let conf = parseFloat(parsedJson.confidence);
            if (isNaN(conf)) conf = 0.85;
            if (conf > 1) conf = conf / 100;
            conf = Math.max(0, Math.min(1, conf));

            return resolve({
              success: true,
              provider: 'ollama',
              model: model,
              category: category,
              severity: severity,
              title: parsedJson.title || `${category} Identified`,
              description: parsedJson.description || `Municipal audit assessment for ${category}.`,
              confidence: conf
            });
          } catch (e) {
            return resolve({
              success: false,
              statusCode: 200,
              error: 'Failed to parse Ollama response: ' + e.message
            });
          }
        });
      });

      req.on('timeout', () => {
        req.destroy();
        resolve({ success: false, timeout: true, error: 'Ollama request timed out' });
      });

      req.on('error', (err) => {
        // Catches ECONNREFUSED and other connection issues when Ollama is not running
        resolve({ success: false, connectionRefused: true, error: err.message });
      });

      req.write(payload);
      req.end();
    } catch (err) {
      resolve({ success: false, error: 'Ollama call failure: ' + err.message });
    }
  });
}

/**
 * Local ONNX / TFLite classifier fallback check
 * Preserves existing model files (best.onnx, best.tflite) as an additional fallback
 */
async function runLocalModelFallback(targetImageObj) {
  const onnxPath = path.join(__dirname, 'best.onnx');
  const tflitePath = path.join(__dirname, 'best.tflite');

  if (fs.existsSync(onnxPath) || fs.existsSync(tflitePath)) {
    try {
      // If onnxruntime-node is available, run inference
      const ort = require('onnxruntime-node');
      if (ort && fs.existsSync(onnxPath)) {
        // Model inference placeholder if runtime is present
        return null;
      }
    } catch {
      // onnxruntime not installed; preserve files without crashing
      return null;
    }
  }
  return null;
}

/**
 * Primary classification entry point using Local Ollama (gemma3:4b)
 */
async function classifyWithOllama(targetImageInput) {
  let targetImageObj;
  try {
    targetImageObj = await validateAndFetchImageBase64(targetImageInput);
  } catch (err) {
    return {
      success: false,
      category: "needs_review",
      severity: "MEDIUM",
      title: "Civic Infrastructure Issue - Manual Review Needed",
      description: "Local AI unavailable — please start Ollama or fill in manually",
      confidence: 0,
      message: "Local AI unavailable — please start Ollama or fill in manually",
      provider: "ollama",
      attempts: [{ provider: 'validation', error: err.message }]
    };
  }

  // Check SHA-256 Hash Cache
  const imageHash = crypto.createHash('sha256').update(targetImageObj.base64).digest('hex');
  const cached = getCachedResult(imageHash);
  if (cached && cached.success) {
    return {
      ...cached,
      fromCache: true
    };
  }

  const attempts = [];
  const res = await callOllamaProvider(targetImageObj);

  if (res.success) {
    const finalResult = {
      success: true,
      category: res.category,
      severity: res.severity,
      title: res.title,
      description: res.description,
      confidence: res.confidence,
      provider: 'ollama',
      attempts: [{ provider: 'ollama', status: 'success', category: res.category, confidence: res.confidence }]
    };
    setCachedResult(imageHash, finalResult);
    return finalResult;
  }

  attempts.push({ provider: 'ollama', status: 'failed', error: res.error });

  // Additional fallback: Check existing local ONNX/TFLite model
  const fallbackResult = await runLocalModelFallback(targetImageObj);
  if (fallbackResult && fallbackResult.success) {
    fallbackResult.attempts = attempts;
    setCachedResult(imageHash, fallbackResult);
    return fallbackResult;
  }

  // Ollama unreachable (connection refused, etc.) or timed out
  const failMsg = res.timeout
    ? "Local AI timed out while processing the image — please try again or fill in manually"
    : "Local AI unavailable — please start Ollama or fill in manually";

  return {
    success: false,
    category: "needs_review",
    severity: "MEDIUM",
    title: "Civic Infrastructure Issue - Manual Review Needed",
    description: failMsg,
    confidence: 0,
    message: failMsg,
    provider: "ollama",
    attempts: attempts
  };
}

module.exports = {
  callOllamaProvider,
  classifyWithOllama,
  classifyWithProviderChain: classifyWithOllama,
  runLocalModelFallback,
  ALLOWED_CATEGORIES,
  normalizeCategory,
  normalizeSeverity,
  stripReasoningAndExtractJson,
  SYSTEM_PROMPT
};
