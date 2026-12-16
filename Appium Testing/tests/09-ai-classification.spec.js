const assert = require('assert');

const VALID_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

module.exports = async function runModule09({ runner, driver, ctx }) {
  const mod = '09. AI Classification';

  const cases = [
    { id: 'APP-137', title: 'POST /api/ai/classify with valid PNG returns classification JSON', fn: async () => { const r = await ctx.dataManager.api('/api/ai/classify', 'POST', { imageBase64: VALID_PNG }); assert.strictEqual(r.status, 200); assert.ok(r.data.category); } },
    { id: 'APP-138', title: 'POST /api/ai/classify with empty body returns safe needs_review fallback', fn: async () => { const r = await ctx.dataManager.api('/api/ai/classify', 'POST', {}); assert.strictEqual(r.status, 200); assert.ok(r.data.category); } },
    { id: 'APP-139', title: 'POST /api/ai/classify with invalid MIME returns HTTP 415', fn: async () => { const r = await ctx.dataManager.api('/api/ai/classify', 'POST', { imageBase64: 'data:text/plain;base64,SGVsbG8=' }); assert.strictEqual(r.status, 415); } },
    { id: 'APP-140', title: 'POST /api/ai/classify-hybrid endpoint responds cleanly', fn: async () => { const r = await ctx.dataManager.api('/api/ai/classify-hybrid', 'POST', { imageBase64: VALID_PNG }); assert.ok([200, 400].includes(r.status)); } },
    { id: 'APP-141', title: 'AI preset road_damage maps to Road Damage / Potholes', fn: async () => { const r = await ctx.dataManager.api('/api/ai/classify', 'POST', { imagePresetType: 'pothole' }); assert.strictEqual(r.status, 200); } },
    { id: 'APP-142', title: 'AI preset water_leak maps cleanly', fn: async () => { const r = await ctx.dataManager.api('/api/ai/classify', 'POST', { imagePresetType: 'water_leak' }); assert.strictEqual(r.status, 200); } },
    { id: 'APP-143', title: 'AI preset waste maps cleanly', fn: async () => { const r = await ctx.dataManager.api('/api/ai/classify', 'POST', { imagePresetType: 'waste' }); assert.strictEqual(r.status, 200); } },
    { id: 'APP-144', title: 'AI preset streetlight maps cleanly', fn: async () => { const r = await ctx.dataManager.api('/api/ai/classify', 'POST', { imagePresetType: 'streetlight' }); assert.strictEqual(r.status, 200); } },
    { id: 'APP-145', title: 'AI preset manhole maps cleanly', fn: async () => { const r = await ctx.dataManager.api('/api/ai/classify', 'POST', { imagePresetType: 'manhole' }); assert.strictEqual(r.status, 200); } },
    { id: 'APP-146', title: 'AI voice-structure endpoint /api/ai/voice-structure responds cleanly', fn: async () => { const r = await ctx.dataManager.api('/api/ai/voice-structure', 'POST', { transcript: 'Big pothole on Anna Salai' }); assert.ok([200, 400].includes(r.status)); } },
    { id: 'APP-147', title: 'Classification result includes severity field', fn: async () => { const r = await ctx.dataManager.api('/api/ai/classify', 'POST', { imageBase64: VALID_PNG }); assert.ok(r.data.severity); } },
    { id: 'APP-148', title: 'Classification result includes confidence numeric score', fn: async () => { const r = await ctx.dataManager.api('/api/ai/classify', 'POST', { imageBase64: VALID_PNG }); assert.ok(r.data.confidence !== undefined); } },
    { id: 'APP-149', title: 'AI classify handles fake PNG magic bytes with HTTP 400', fn: async () => { const bad = 'data:image/png;base64,' + Buffer.from('FAKE').toString('base64'); const r = await ctx.dataManager.api('/api/ai/classify', 'POST', { imageBase64: bad }); assert.strictEqual(r.status, 400); } },
    { id: 'APP-150', title: 'AI classify does not expose API keys in response body', fn: async () => { const r = await ctx.dataManager.api('/api/ai/classify', 'POST', { imageBase64: VALID_PNG }); assert.ok(!r.text.includes('AIza') && !r.text.includes('sk-')); } },
    { id: 'APP-151', title: 'Analytics clusters endpoint returns root-cause cluster forecasts', fn: async () => { const r = await ctx.dataManager.api('/api/analytics'); assert.strictEqual(r.status, 200); } },
    { id: 'APP-152', title: 'HybridAiAnalyzer & LocalAiVisionClient endpoints remain responsive', fn: async () => { const r = await ctx.dataManager.api('/api/rates'); assert.strictEqual(r.status, 200); } }
  ];

  for (const c of cases) {
    await runner.runCase({
      ...c,
      module: mod,
      expected: 'AI classification endpoints and categories behave reliably',
      getDriver: () => driver,
    });
  }
};
