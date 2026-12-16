/**
 * CivicLens City Intelligence, Root-Cause Clustering, Risk Zone Forecasting,
 * Trust & Transparency Scoring, and Department Coaching Engine
 */

const http = require('http');

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizeCatKey(raw) {
  const s = (raw || 'pothole').toLowerCase();
  if (s.includes('manhole') || s.includes('drain')) return 'manhole';
  if (s.includes('waste') || s.includes('trash') || s.includes('garbage')) return 'waste';
  if (s.includes('light') || s.includes('pole') || s.includes('wire')) return 'streetlight';
  if (s.includes('water') || s.includes('leak') || s.includes('flood')) return 'water';
  return 'pothole';
}

function severityWeight(sev) {
  const s = (sev || 'MEDIUM').toUpperCase();
  if (s === 'CRITICAL') return 4;
  if (s === 'HIGH') return 3;
  if (s === 'MEDIUM') return 2;
  return 1;
}

/**
 * Spatial + Category Root-Cause Clustering (groups issues within 1.8 km of same category)
 */
function computeRootCauseClusters(reports) {
  const clusters = [];
  const visited = new Set();

  for (let i = 0; i < reports.length; i++) {
    if (visited.has(i)) continue;
    const seed = reports[i];
    const seedLat = parseFloat(seed.latitude ?? seed.lat ?? 13.0827);
    const seedLng = parseFloat(seed.longitude ?? seed.lng ?? 80.2707);
    const seedCat = normalizeCatKey(seed.category || seed.categoryName);

    const members = [seed];
    visited.add(i);

    for (let j = i + 1; j < reports.length; j++) {
      if (visited.has(j)) continue;
      const cand = reports[j];
      const candCat = normalizeCatKey(cand.category || cand.categoryName);
      if (candCat !== seedCat) continue;

      const candLat = parseFloat(cand.latitude ?? cand.lat ?? 13.0827);
      const candLng = parseFloat(cand.longitude ?? cand.lng ?? 80.2707);
      if (haversineKm(seedLat, seedLng, candLat, candLng) <= 1.8) {
        members.push(cand);
        visited.add(j);
      }
    }

    const avgLat = members.reduce((sum, r) => sum + parseFloat(r.latitude ?? r.lat ?? 13.0827), 0) / members.length;
    const avgLng = members.reduce((sum, r) => sum + parseFloat(r.longitude ?? r.lng ?? 80.2707), 0) / members.length;
    const openMembers = members.filter(r => (r.status || 'FILED').toUpperCase() !== 'RESOLVED' && r.communityCleared !== true);
    const unresolvedCount = openMembers.length;
    const activeWeight = openMembers.reduce((sum, r) => sum + severityWeight(r.severity) + Math.min(3, r.upvotes || 0), 0);
    const clearedCount = members.length - unresolvedCount;
    const areaName = (seed.address || 'Chennai Zone').split(',')[0].trim();
    const latestReport = members[members.length - 1];
    const latestTitle = (latestReport && latestReport.title) ? latestReport.title : seedCat;

    let rootCauseHypothesis = '';
    if (unresolvedCount === 0) {
      rootCauseHypothesis = `All ${members.length} ${seedCat} ticket(s) near ${areaName} are cleared. Monitoring zone for recurrence.`;
    } else if (seedCat === 'pothole') {
      rootCauseHypothesis = `${unresolvedCount} active & ${clearedCount} cleared road defect(s) within 1.8 km of ${areaName} (latest: "${latestTitle}").`;
    } else if (seedCat === 'waste') {
      rootCauseHypothesis = `${unresolvedCount} active & ${clearedCount} cleared waste hotspot(s) near ${areaName} (latest: "${latestTitle}").`;
    } else if (seedCat === 'manhole') {
      rootCauseHypothesis = `${unresolvedCount} open manhole hazard(s) near ${areaName} requiring immediate cover/barricade.`;
    } else if (seedCat === 'streetlight') {
      rootCauseHypothesis = `${unresolvedCount} active streetlight fault(s) near ${areaName} (latest: "${latestTitle}").`;
    } else if (seedCat === 'water') {
      rootCauseHypothesis = `${unresolvedCount} active water leak(s) near ${areaName} (latest: "${latestTitle}").`;
    } else {
      rootCauseHypothesis = `${unresolvedCount} active issue(s) near ${areaName} (latest: "${latestTitle}").`;
    }

    const riskScore = unresolvedCount === 0
      ? Math.min(25, members.length * 5)
      : Math.min(100, Math.round(activeWeight * 16 + unresolvedCount * 10));

    const riskLevel = (unresolvedCount >= 2 || riskScore >= 65)
      ? 'HIGH'
      : (unresolvedCount >= 1 && riskScore >= 30 ? 'MEDIUM' : 'LOW');

    clusters.push({
      clusterId: `CLU-${seedCat.toUpperCase()}-${clusters.length + 1}`,
      category: seedCat,
      categoryLabel: seed.categoryName || seed.category || seedCat,
      count: members.length,
      unresolvedCount,
      centerLat: Number(avgLat.toFixed(5)),
      centerLng: Number(avgLng.toFixed(5)),
      riskScore,
      riskLevel,
      areaLabel: areaName,
      rootCauseHypothesis,
      reportIds: members.map(m => m.id)
    });
  }

  return clusters.sort((a, b) => b.riskScore - a.riskScore);
}

/**
 * Trust & Transparency Score (0-100) + Breakdown
 */
function computeTransparencyMetrics(reports) {
  const total = reports.length;
  if (total === 0) {
    return {
      trustScore: 100,
      resolutionRate: 0,
      communityAckRate: 0,
      proofBackedRate: 0,
      totalReports: 0,
      resolvedCount: 0,
      communityClearedCount: 0,
      actionSeenCount: 0,
      totalAllowancesDisbursed: 0,
      totalAllowancesApproved: 0,
      totalAllowancesPending: 0
    };
  }

  const resolved = reports.filter(r => (r.status || '').toUpperCase() === 'RESOLVED');
  const actionSeen = reports.filter(r => (r.status || '').toUpperCase() === 'ACTION_SEEN');
  const communityCleared = reports.filter(r => r.communityCleared === true);
  const proofBacked = resolved.filter(r => Boolean(r.afterImg) || (Array.isArray(r.clearanceAcknowledgements) && r.clearanceAcknowledgements.some(a => a.verdict === 'cleared')));

  const resolutionRate = Math.round((resolved.length / total) * 100);
  const communityAckRate = resolved.length > 0
    ? Math.round((communityCleared.length / resolved.length) * 100)
    : 0;
  const proofBackedRate = resolved.length > 0
    ? Math.round((proofBacked.length / resolved.length) * 100)
    : 0;

  // Composite transparency score: balances active tracking, verified closures, and community acks
  const trustScore = Math.min(
    100,
    Math.max(
      25,
      Math.round(
        40 +
        (resolutionRate * 0.25) +
        (communityAckRate * 0.20) +
        (proofBackedRate * 0.15)
      )
    )
  );

  let totalAllowancesDisbursed = 0;
  let totalAllowancesApproved = 0;
  let totalAllowancesPending = 0;
  for (const r of reports) {
    if (r.fixerAllowance && typeof r.fixerAllowance.amount === 'number') {
      if (r.fixerAllowance.status === 'CREDITED_TO_FIXER' || r.fixerAllowance.status === 'DISBURSED_BY_TREASURY') {
        totalAllowancesDisbursed += r.fixerAllowance.amount;
      } else if (r.fixerAllowance.status === 'APPROVED_BY_COMMUNITY') {
        totalAllowancesApproved += r.fixerAllowance.amount;
      } else if (r.fixerAllowance.status === 'PENDING_COMMUNITY_ACK' || r.fixerAllowance.status === 'IN_PROGRESS') {
        totalAllowancesPending += r.fixerAllowance.amount;
      }
    }
  }

  return {
    trustScore,
    resolutionRate,
    communityAckRate,
    proofBackedRate,
    totalReports: total,
    resolvedCount: resolved.length,
    communityClearedCount: communityCleared.length,
    actionSeenCount: actionSeen.length,
    totalAllowancesDisbursed,
    totalAllowancesApproved,
    totalAllowancesPending
  };
}

/**
 * Department Performance & Coaching Reports
 */
function computeDepartmentCoaching(reports) {
  const deptMap = new Map();

  for (const r of reports) {
    const deptName = (r.department || 'Greater Chennai Corporation (GCC)').trim();
    if (!deptMap.has(deptName)) {
      deptMap.set(deptName, {
        department: deptName,
        total: 0,
        open: 0,
        actionSeen: 0,
        resolved: 0,
        communityCleared: 0,
        criticalCount: 0,
        allowanceApproved: 0,
        allowancePending: 0
      });
    }
    const entry = deptMap.get(deptName);
    entry.total += 1;
    const st = (r.status || 'FILED').toUpperCase();
    if (st === 'RESOLVED') entry.resolved += 1;
    else if (st === 'ACTION_SEEN') entry.actionSeen += 1;
    else entry.open += 1;

    if (r.communityCleared) entry.communityCleared += 1;
    if ((r.severity || '').toUpperCase() === 'CRITICAL' || (r.severity || '').toUpperCase() === 'HIGH') {
      entry.criticalCount += 1;
    }

    if (r.fixerAllowance && typeof r.fixerAllowance.amount === 'number') {
      if (r.fixerAllowance.status === 'CREDITED_TO_FIXER' || r.fixerAllowance.status === 'APPROVED_BY_COMMUNITY' || r.fixerAllowance.status === 'DISBURSED_BY_TREASURY') {
        entry.allowanceApproved += r.fixerAllowance.amount;
      } else if (r.fixerAllowance.status === 'PENDING_COMMUNITY_ACK' || r.fixerAllowance.status === 'IN_PROGRESS') {
        entry.allowancePending += r.fixerAllowance.amount;
      }
    }
  }

  return Array.from(deptMap.values()).map(d => {
    const clearanceRate = d.total > 0 ? Math.round((d.resolved / d.total) * 100) : 0;
    const verifiedRate = d.resolved > 0 ? Math.round((d.communityCleared / d.resolved) * 100) : 0;

    let coachingAdvice = 'Maintain current field dispatch SLA and attach before/after photographic proof on every ticket closure.';
    if (d.open > d.resolved && d.criticalCount > 0) {
      coachingAdvice = `Priority bottleneck: ${d.open} open tickets (${d.criticalCount} high/critical). Dispatch a field fixer unit to transition tickets to Action Seen and attach repair proof.`;
    } else if (d.resolved > d.communityCleared) {
      coachingAdvice = `${d.resolved - d.communityCleared} resolved ticket(s) await Community Feed acknowledgement. Notify nearby citizens to confirm clearance so fixer allowances unlock.`;
    } else if (d.communityCleared > 0 && d.open === 0) {
      coachingAdvice = 'Exemplary transparency: 100% of resolved issues are verified by community clearance acknowledgements.';
    }

    return {
      ...d,
      clearanceRate,
      verifiedRate,
      slaGrade: clearanceRate >= 75 && verifiedRate >= 60 ? 'A' : (clearanceRate >= 40 ? 'B' : 'C'),
      coachingAdvice
    };
  });
}

/**
 * Full Analytics Payload
 */
function buildAnalyticsSnapshot(reports) {
  const safeReports = Array.isArray(reports) ? reports : [];
  const clusters = computeRootCauseClusters(safeReports);
  const transparency = computeTransparencyMetrics(safeReports);
  const departments = computeDepartmentCoaching(safeReports);

  // Risk zones for Map Heatmap overlay (exclude cleared/archived tickets)
  const riskZones = safeReports
    .filter(r => !(r.communityCleared === true || r.lockedInHistory === true))
    .map(r => ({
      id: r.id,
      lat: parseFloat(r.latitude ?? r.lat ?? 13.0827),
      lng: parseFloat(r.longitude ?? r.lng ?? 80.2707),
      intensity: (r.status || '').toUpperCase() === 'RESOLVED'
        ? 0.25
        : Math.min(1, (severityWeight(r.severity) * 0.22) + ((r.upvotes || 0) * 0.08)),
      severity: (r.severity || 'MEDIUM').toUpperCase(),
      category: normalizeCatKey(r.category || r.categoryName),
      status: (r.status || 'FILED').toUpperCase()
    }));

  return {
    generatedAt: new Date().toISOString(),
    transparency,
    clusters,
    departments,
    riskZones
  };
}

/**
 * Lightweight Voice Transcript Structuring (Local Ollama with instant deterministic fallback)
 */
async function structureVoiceTranscript(transcript) {
  const cleanText = (transcript || '').trim();
  if (!cleanText) {
    return {
      category: 'Potholes',
      severity: 'MEDIUM',
      title: 'Civic Infrastructure Defect Reported via Voice',
      description: 'Voice intake received with no transcript text.',
      department: 'Greater Chennai Corporation (GCC) - Public Works',
      source: 'fallback'
    };
  }

  // Deterministic rule-based baseline (instant & guaranteed)
  const lower = cleanText.toLowerCase();
  let category = 'Potholes';
  let department = 'Greater Chennai Corporation (GCC) - Public Works';
  if (lower.includes('manhole') || lower.includes('drain') || lower.includes('sewer')) {
    category = 'Open Manholes';
    department = 'Chennai Metropolitan Water Supply and Sewerage Board (CMWSSB)';
  } else if (lower.includes('garbage') || lower.includes('waste') || lower.includes('trash') || lower.includes('dump') || lower.includes('smell')) {
    category = 'Waste';
    department = 'Greater Chennai Corporation (GCC) - Solid Waste Management Department';
  } else if (lower.includes('light') || lower.includes('lamp') || lower.includes('pole') || lower.includes('wire') || lower.includes('dark')) {
    category = 'Streetlights';
    department = 'TANGEDCO & GCC Electrical Department';
  } else if (lower.includes('water') || lower.includes('leak') || lower.includes('pipe') || lower.includes('flood')) {
    category = 'Water Leaks';
    department = 'Chennai Metropolitan Water Supply and Sewerage Board (CMWSSB)';
  }

  let severity = 'HIGH';
  if (lower.includes('critical') || lower.includes('danger') || lower.includes('fatal') || lower.includes('accident') || lower.includes('burst') || lower.includes('open manhole')) {
    severity = 'CRITICAL';
  } else if (lower.includes('minor') || lower.includes('small') || lower.includes('low')) {
    severity = 'LOW';
  }

  const fallback = {
    category,
    severity,
    title: `${category} Issue Reported via Voice Intake`,
    description: cleanText,
    department,
    source: 'nlp-rules'
  };

  // Try quick local Ollama refinement (15s timeout so UI stays snappy)
  const model = (process.env.OLLAMA_VISION_MODEL || 'gemma3:4b').trim();
  const prompt = `Extract structured civic complaint JSON from this citizen voice transcript.
Transcript: "${cleanText}"
Allowed categories: "Open Manholes", "Potholes", "Waste", "Streetlights", "Water Leaks".
Allowed severities: "LOW", "MEDIUM", "HIGH", "CRITICAL".
Return ONLY valid JSON: {"category":"...","severity":"...","title":"concise 6-10 word title","description":"polished 2-3 sentence civic issue description"}`;

  const payload = JSON.stringify({
    model,
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.1,
    max_tokens: 250
  });

  return new Promise((resolve) => {
    try {
      const req = http.request({
        hostname: '127.0.0.1',
        port: 11434,
        path: '/v1/chat/completions',
        method: 'POST',
        timeout: 15000,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload)
        }
      }, (res) => {
        let body = '';
        res.on('data', c => body += c);
        res.on('end', () => {
          if (res.statusCode !== 200) return resolve(fallback);
          try {
            const parsed = JSON.parse(body);
            const raw = parsed?.choices?.[0]?.message?.content || '';
            const match = raw.match(/\{[\s\S]*\}/);
            if (!match) return resolve(fallback);
            const obj = JSON.parse(match[0]);
            return resolve({
              category: obj.category || fallback.category,
              severity: (obj.severity || fallback.severity).toUpperCase(),
              title: obj.title || fallback.title,
              description: obj.description || fallback.description,
              department: fallback.department,
              source: 'ollama'
            });
          } catch {
            return resolve(fallback);
          }
        });
      });
      req.on('timeout', () => { req.destroy(); resolve(fallback); });
      req.on('error', () => resolve(fallback));
      req.write(payload);
      req.end();
    } catch {
      resolve(fallback);
    }
  });
}

module.exports = {
  buildAnalyticsSnapshot,
  structureVoiceTranscript
};
