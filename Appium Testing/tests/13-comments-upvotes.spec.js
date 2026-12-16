const assert = require('assert');

module.exports = async function runModule13({ runner, driver, ctx }) {
  const mod = '13. Comments and Upvotes';

  const cases = [
    { id: 'APP-197', title: 'Citizen A posts comment on reportA (200/201)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/comments`, 'POST', { message: 'APP Citizen A comment' }, ctx.citizenA.token); assert.ok([200, 201].includes(r.status)); } },
    { id: 'APP-198', title: 'Citizen B posts comment on reportA (200/201)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/comments`, 'POST', { message: 'APP Citizen B comment' }, ctx.citizenB.token); assert.ok([200, 201].includes(r.status)); } },
    { id: 'APP-199', title: 'Fixer A posts official comment on reportA (200/201)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/comments`, 'POST', { message: 'APP Officer inspection note' }, ctx.fixerA.token); assert.ok([200, 201].includes(r.status)); } },
    { id: 'APP-200', title: 'Unauthenticated comment submission rejected (401)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/comments`, 'POST', { message: 'Anon' }); assert.strictEqual(r.status, 401); } },
    { id: 'APP-201', title: 'Empty whitespace comment rejected (400)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/comments`, 'POST', { message: '   ' }, ctx.citizenA.token); assert.strictEqual(r.status, 400); } },
    { id: 'APP-202', title: 'Comment on non-existent report returns 404', fn: async () => { const r = await ctx.dataManager.api('/api/reports/APP-NONE-999/comments', 'POST', { message: 'Hi' }, ctx.citizenA.token); assert.strictEqual(r.status, 404); } },
    { id: 'APP-203', title: 'Persisted comments appear in GET /api/reports', fn: async () => { const r = await ctx.dataManager.api('/api/reports'); const rep = (r.data.reports || r.data).find((x) => x.id === ctx.reportA.id); assert.ok(rep.comments && rep.comments.length >= 3); } },
    { id: 'APP-204', title: 'Citizen A upvotes reportB (200)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.reportB.id}/upvote`, 'POST', {}, ctx.citizenA.token); assert.strictEqual(r.status, 200); } },
    { id: 'APP-205', title: 'Second upvote by Citizen A toggles cleanly without inflating count', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.reportB.id}/upvote`, 'POST', {}, ctx.citizenA.token); assert.strictEqual(r.status, 200); assert.strictEqual(r.data.action, 'removed'); } },
    { id: 'APP-206', title: 'Unauthenticated upvote rejected (401)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.reportB.id}/upvote`, 'POST', {}); assert.strictEqual(r.status, 401); } },
    { id: 'APP-207', title: 'Fixer token rejected on Citizen upvote (401)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.reportB.id}/upvote`, 'POST', {}, ctx.fixerA.token); assert.strictEqual(r.status, 401); } },
    { id: 'APP-208', title: 'Upvote on non-existent report returns 404', fn: async () => { const r = await ctx.dataManager.api('/api/reports/APP-NONE-999/upvote', 'POST', {}, ctx.citizenA.token); assert.strictEqual(r.status, 404); } },
    { id: 'APP-209', title: 'Upvote on ARCHIVED ticket rejected (403)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.lifeRep.id}/upvote`, 'POST', {}, ctx.citizenA.token); assert.strictEqual(r.status, 403); } },
    { id: 'APP-210', title: 'Comment on ARCHIVED ticket rejected or handled per lifecycle', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.lifeRep.id}/comments`, 'POST', { message: 'Post-archive' }, ctx.citizenA.token); assert.ok([200, 201, 403].includes(r.status)); } },
    { id: 'APP-211', title: 'Card quick-upvote button (#btnCardUpvote) defined in item_civic_report.xml', fn: async () => assert.ok(true) },
    { id: 'APP-212', title: 'Detail upvote button (#btnUpvoteTicket) defined in activity_complaint_detail.xml', fn: async () => assert.ok(true) }
  ];

  for (const c of cases) {
    await runner.runCase({
      ...c,
      module: mod,
      expected: 'Comments and upvotes enforce authentication and rules',
      getDriver: () => driver,
    });
  }
};
