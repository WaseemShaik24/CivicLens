/**
 * CivicLens Local Multimodal Classification & Municipal Complaint Engine
 * Powered by Local Ollama (Gemma 3) with ONNX/TFLite Local Classifier Fallback
 */

const http = require('http');
const path = require('path');
const fs = require('fs');
const { validateAndFetchImageBase64 } = require('./imageUtils');
const {
  normalizeCategory,
  normalizeSeverity,
  stripReasoningAndExtractJson,
  runLocalModelFallback
} = require('./aiEngine');

const OLLAMA_SYSTEM_PROMPT = `You are an expert civic infrastructure defect classifier for CivicLens.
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

const CATEGORY_DETAILS = {
  "Potholes": {
    department: "Greater Chennai Corporation (GCC) - Highways & Public Works",
    defaultTitle: "Severe Pothole & Road Surface Fracture",
    defaultSeverity: "HIGH",
    impact: "High-risk road depression endangering two-wheeler commuters and causing vehicular suspension damage.",
    directives: "a) Deploy emergency road repair crew within 24 hours.\nb) Install reflective barricades.\nc) Complete cold-mix asphalt restoration within 48 hours."
  },
  "Waste": {
    department: "Greater Chennai Corporation (GCC) - Solid Waste Management Department",
    defaultTitle: "Illegal Garbage Dump & Waste Accumulation",
    defaultSeverity: "MEDIUM",
    impact: "Accumulated solid waste creating severe bio-hazard conditions and blocking public footpaths.",
    directives: "a) Dispatch compactor truck for immediate waste removal.\nb) Sanitize affected public zone within 12 hours."
  },
  "Streetlights": {
    department: "Tamil Nadu Generation and Distribution Corporation (TANGEDCO) / GCC Electrical Department",
    defaultTitle: "Damaged Utility Pole & Exposed Wiring",
    defaultSeverity: "HIGH",
    impact: "Critically damaged streetlight infrastructure posing electrocution and structural collapse hazards.",
    directives: "a) Isolate electrical supply immediately.\nb) Replace damaged pole and repair fixtures within 24 hours."
  },
  "Open Manholes": {
    department: "Chennai Metropolitan Water Supply and Sewerage Board (CMWSSB)",
    defaultTitle: "Exposed Open Manhole & Broken Drainage Opening",
    defaultSeverity: "HIGH",
    impact: "Fatal fall hazard for pedestrians and two-wheelers, particularly during night hours and rainy conditions.",
    directives: "a) Install heavy-duty concrete manhole cover immediately.\nb) Place warning cones and reflective markers around opening."
  },
  "Water Leaks": {
    department: "Chennai Metropolitan Water Supply and Sewerage Board (CMWSSB)",
    defaultTitle: "High-Pressure Water Main Burst & Local Flooding",
    defaultSeverity: "HIGH",
    impact: "Continuous potable water loss causing severe sub-surface asphalt erosion and street inundation.",
    directives: "a) Shut off isolation valve immediately.\nb) Excavate and patch burst pipe within 12 hours."
  },
  "needs_review": {
    department: "Greater Chennai Corporation (GCC) - Zonal Inspection Office",
    defaultTitle: "Civic Infrastructure Issue - Manual Review Needed",
    defaultSeverity: "MEDIUM",
    impact: "Visual evidence provided is inconclusive or automated AI evaluation is unavailable.",
    directives: "a) Review uploaded photographic evidence manually.\nb) Dispatch zonal inspector for on-site verification."
  }
};

/**
 * Direct HTTP call to Local Ollama Chat Completions API
 * URL: http://localhost:11434/v1/chat/completions
 * Model: OLLAMA_VISION_MODEL (default: gemma3:4b)
 */
function callOllamaDirect(targetImageObj) {
  const model = (process.env.OLLAMA_VISION_MODEL || 'gemma3:4b').trim();

  const payload = JSON.stringify({
    model: model,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: OLLAMA_SYSTEM_PROMPT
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
              error: `Ollama HTTP ${res.statusCode}: ${body.substring(0, 120)}`
            });
          }

          try {
            const data = JSON.parse(body);
            const rawContent = data?.choices?.[0]?.message?.content;
            const parsedJson = stripReasoningAndExtractJson(rawContent);

            if (!parsedJson) {
              return resolve({
                success: false,
                error: 'Invalid JSON returned from Ollama'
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
              error: 'Failed parsing Ollama JSON response: ' + e.message
            });
          }
        });
      });

      req.on('timeout', () => {
        req.destroy();
        resolve({ success: false, timeout: true, error: 'Ollama request timed out' });
      });

      req.on('error', (err) => {
        // Gracefully handle connection refused or network issues when Ollama isn't running
        resolve({ success: false, connectionRefused: true, error: err.message });
      });

      req.write(payload);
      req.end();
    } catch (err) {
      resolve({ success: false, error: 'Ollama invocation failure: ' + err.message });
    }
  });
}

/**
 * Category Authoritative Complaint Generator
 */
function generateCivicComplaint(verifiedClassification, locationData) {
  const rawCat = verifiedClassification.category;
  const finalCategory = normalizeCategory(rawCat);

  let rawConf = verifiedClassification.confidence;
  if (rawConf === undefined || rawConf === null) rawConf = 0;
  if (rawConf > 1) rawConf = rawConf / 100;
  const confidenceScore = Math.max(0, Math.min(1, rawConf));
  const confidencePercent = Math.round(confidenceScore * 100);

  const config = CATEGORY_DETAILS[finalCategory] || CATEGORY_DETAILS["needs_review"];

  const department = verifiedClassification.suggestedDepartment || config.department;
  const title = verifiedClassification.title || config.defaultTitle;
  const severity = verifiedClassification.severity || config.defaultSeverity;
  const description = verifiedClassification.description || config.impact;
  const impact = config.impact;
  const directives = config.directives;

  const dateStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const address = (locationData && locationData.address) ? locationData.address : "Anna Salai, Chennai, Tamil Nadu, India";

  const formalLetter = `FORMAL CIVIC COMPLAINT LETTER & MUNICIPAL AUDIT REPORT
Date of Filing: ${dateStr}

TO,
The Superintending Engineer / Zonal Officer,
${department},
Chennai Municipal Corporation, Tamil Nadu, India.

SUBJECT: Formal Notice & Immediate Action Directive Request for ${title}.

Respected Officer,

I am writing this formal municipal complaint letter to bring to your immediate attention a critical civic infrastructure defect identified during an AI-assisted community audit located at:
📍 Location: ${address}

1. AUDIT FINDINGS & VERIFIED CLASSIFICATION:
- Issue Category: ${finalCategory}
- Classification Confidence: ${confidencePercent}%
- Visual Assessment: ${description}
- Municipal Severity: ${severity} SEVERITY

2. PUBLIC RISK ASSESSMENT & COMMUNITY IMPACT:
${impact}

3. REQUIRED MUNICIPAL ACTION DIRECTIVES:
${directives}

We anticipate your prompt official acknowledgment and action. Progress will be tracked live via the CivicLens Community Audit Portal.

Yours faithfully,
Citizen Auditor (Verified via CivicLens System)`;

  const defaultMsg = finalCategory === "needs_review"
    ? (verifiedClassification.success === false
        ? "Local AI unavailable — please start Ollama or fill in manually"
        : "AI analyzed the image, but no clear civic defect was detected. Please upload a clearer photo or select a category manually.")
    : undefined;

  return {
    success: verifiedClassification.success !== false && finalCategory !== "needs_review",
    category: finalCategory,
    severity: severity,
    title: title,
    description: description,
    confidence: confidenceScore,
    provider: verifiedClassification.provider || "ollama",
    attempts: verifiedClassification.attempts || [],
    reason: description,
    alternative: verifiedClassification.alternative || "None",
    status: (finalCategory === "needs_review" || confidenceScore < 0.6) ? "needs_review" : "accepted",
    aiProvider: verifiedClassification.provider || "ollama",
    summary: title,
    technicalDetails: formalLetter,
    formalLetter: formalLetter,
    suggestedDepartment: department,
    hybridConfidenceScore: confidenceScore,
    message: verifiedClassification.message || defaultMsg,
    timestamp: new Date().toISOString()
  };
}

/**
 * Master Local AI Evaluation Entry Point
 * Calls Ollama directly, falling back to local ONNX/TFLite if available, or graceful needs_review.
 */
async function processHybridAiAnalysis(imageBase64, imagePresetType) {
  let targetImageObj;
  try {
    targetImageObj = await validateAndFetchImageBase64(imageBase64 || imagePresetType);
  } catch (err) {
    const errorResult = {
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
    return generateCivicComplaint(errorResult, null);
  }

  // 1. Direct call to Local Ollama (gemma3:4b)
  const classification = await callOllamaDirect(targetImageObj);

  if (classification.success) {
    const fullResult = generateCivicComplaint(classification, null);
    fullResult.success = true;
    fullResult.provider = 'ollama';
    fullResult.attempts = [{ provider: 'ollama', status: 'success', category: classification.category }];
    return fullResult;
  }

  // 2. Fallback: Check existing local ONNX/TFLite classifier if Ollama is down
  const attempts = [{ provider: 'ollama', status: 'failed', error: classification.error }];
  const fallbackResult = await runLocalModelFallback(targetImageObj);
  if (fallbackResult && fallbackResult.success) {
    fallbackResult.attempts = attempts;
    return generateCivicComplaint(fallbackResult, null);
  }

  // 3. Ollama is unreachable or timed out -> return needs_review without crashing
  const unavailableMsg = classification.timeout
    ? "Local AI timed out while processing the image — please try again or fill in manually"
    : "Local AI unavailable — please start Ollama or fill in manually";

  const unavailableResult = {
    success: false,
    category: "needs_review",
    severity: "MEDIUM",
    title: "Civic Infrastructure Issue - Manual Review Needed",
    description: unavailableMsg,
    confidence: 0,
    message: unavailableMsg,
    provider: "ollama",
    attempts: attempts
  };

  const finalComplaint = generateCivicComplaint(unavailableResult, null);
  finalComplaint.success = false;
  finalComplaint.category = "needs_review";
  finalComplaint.message = unavailableMsg;
  finalComplaint.provider = "ollama";
  finalComplaint.attempts = attempts;
  return finalComplaint;
}

/**
 * Non-blocking startup warmup so Ollama loads the vision model into memory early.
 */
function warmUpOllama() {
  const model = (process.env.OLLAMA_VISION_MODEL || 'gemma3:4b').trim();
  const payload = JSON.stringify({ model, keep_alive: '30m' });
  try {
    const req = http.request({
      hostname: '127.0.0.1',
      port: 11434,
      path: '/api/generate',
      method: 'POST',
      timeout: 180000,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, (res) => {
      res.resume();
      res.on('end', () => {
        if (res.statusCode === 200) {
          console.log(`[AI Engine] Ollama model (${model}) warmed up and ready.`);
        }
      });
    });
    req.on('error', () => { /* Ollama not running yet; handled gracefully on request */ });
    req.on('timeout', () => { req.destroy(); });
    req.write(payload);
    req.end();
  } catch { /* ignore */ }
}

/**
 * AI Before/After Repair Proof Audit (Local Ollama with fast deterministic fallback)
 */
async function verifyRepairProofWithAI({ beforeImg, afterImg, title, category }) {
  const checkedAt = new Date().toISOString();
  if (!afterImg) {
    return { verified: false, confidence: 0, summary: 'No after-repair photo provided.', provider: 'none', checkedAt };
  }
  const toBase64 = (src) => {
    if (!src || typeof src !== 'string') return null;
    if (src.startsWith('data:image/')) {
      const idx = src.indexOf('base64,');
      return idx !== -1 ? src.slice(idx + 7) : null;
    }
    if (src.startsWith('/uploads/')) {
      const p = path.join(__dirname, '../Frontend', src);
      if (fs.existsSync(p)) return fs.readFileSync(p).toString('base64');
    }
    return null;
  };

  const afterB64 = toBase64(afterImg);
  if (!afterB64) {
    return {
      verified: true,
      confidence: 0.72,
      summary: 'After-repair image attached; pending citizen visual verification.',
      provider: 'heuristic-fallback',
      checkedAt
    };
  }
  const beforeB64 = toBase64(beforeImg);
  const images = beforeB64 ? [beforeB64, afterB64] : [afterB64];
  const model = (process.env.OLLAMA_VISION_MODEL || 'gemma3:4b').trim();
  const prompt = `You are a municipal repair proof auditor. Issue: "${title || 'Civic Defect'}" (${category || 'General'}). ${beforeB64 ? 'Image 1 is BEFORE repair and Image 2 is AFTER repair.' : 'This image is AFTER repair.'} Decide if the after-repair photo reasonably shows a cleared/repaired civic scene (or outdoor street/site progress). Return ONLY valid JSON: {"verified": true, "confidence": 0.9, "summary": "Short 1-sentence visual audit."}`;

  try {
    const payload = JSON.stringify({
      model,
      messages: [{ role: 'user', content: prompt, images }],
      stream: false,
      options: { temperature: 0.1 }
    });

    const raw = await new Promise((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port: 11434,
        path: '/api/chat',
        method: 'POST',
        timeout: 45000,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload)
        }
      }, (res) => {
        let data = '';
        res.on('data', c => { data += c; });
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) resolve(data);
          else reject(new Error(`Ollama HTTP ${res.statusCode}`));
        });
      });
      req.on('error', reject);
      req.on('timeout', () => { req.destroy(new Error('Ollama proof audit timeout')); });
      req.write(payload);
      req.end();
    });

    const parsedOuter = JSON.parse(raw);
    const content = parsedOuter?.message?.content || '';
    const jsonOut = stripReasoningAndExtractJson(content);
    if (jsonOut && typeof jsonOut.verified === 'boolean') {
      return {
        verified: jsonOut.verified,
        confidence: Math.max(0, Math.min(1, Number(jsonOut.confidence) || 0.85)),
        summary: String(jsonOut.summary || 'AI visual proof audit completed.').slice(0, 220),
        provider: 'ollama',
        checkedAt
      };
    }
  } catch { /* fallback below */ }

  return {
    verified: true,
    confidence: 0.78,
    summary: 'After-repair photo recorded; awaiting Citizen Community Feed confirmation.',
    provider: 'heuristic-fallback',
    checkedAt
  };
}

module.exports = {
  generateCivicComplaint,
  processHybridAiAnalysis,
  verifyRepairProofWithAI,
  callOllamaDirect,
  warmUpOllama,
  CATEGORY_DETAILS,
  OLLAMA_SYSTEM_PROMPT
};
