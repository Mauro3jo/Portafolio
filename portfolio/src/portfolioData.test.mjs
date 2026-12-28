import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createPublicData } from './webmcp/publicPortfolio.mjs';
import { findModelContext, registerPortfolioTools } from './webmcp/registerPortfolioTools.mjs';

// Load the same data modules (including imported image assets) through
// Vite's resolver without starting a network listener.
const server = await createServer({ optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, ws: false }, appType: 'custom' });
after(() => server.close());
const { default: experience } = await server.ssrLoadModule('/src/experience/experienceData.js');
const { default: projects } = await server.ssrLoadModule('/src/projects/projectsData.js');
const { default: skills } = await server.ssrLoadModule('/src/skills/skillsData.js');

test('professional experience has five matching localized records', () => {
  assert.equal(experience.es.length, 5);
  assert.deepEqual(experience.en.map(x => x.id), experience.es.map(x => x.id));
  for (const job of [...experience.es, ...experience.en]) {
    assert.ok(job.role);
    assert.ok(job.company);
    assert.ok(job.period);
    assert.ok(job.description);
    assert.ok(job.stack.length > 0);
  }
});

test('skills contain distinct PHP, Laravel and the established stack', () => {
  const all = Object.values(skills).flat();
  assert.equal(new Set(all).size, all.length);
  for (const required of ['PHP','Laravel','C#','React','React Native','SQL Server']) {
    assert.ok(all.includes(required));
  }
});

test('project data is localized and uses HTTPS public links', () => {
  const es = projects('es');
  const en = projects('en');
  assert.ok(es.length > 0);
  assert.equal(en.length, es.length);
  for (const p of [...es, ...en]) {
    assert.ok(p.title);
    assert.ok(p.description);
    assert.ok(p.stack.length > 0);
    for (const link of p.links || []) {
      assert.equal(new URL(link.url).protocol, 'https:');
    }
  }
});

test('WebMCP discovers modern and legacy APIs without affecting unsupported browsers', () => {
  const modern = { registerTool() {} };
  const legacy = { registerTool() {} };
  assert.equal(findModelContext({ modelContext: modern }, { modelContext: legacy }), modern);
  assert.equal(findModelContext({}, { modelContext: legacy }), legacy);
  assert.equal(findModelContext({ modelContext: {} }, {}), null);
  assert.equal(findModelContext({ get modelContext() { throw new Error('Unavailable'); } }, {}), null);
});

test('WebMCP registers five real read-only tools with the same public bilingual data', async () => {
  const snapshot = createPublicData(experience, projects, skills);
  const registered = [];
  let readiness;
  const registry = {
    registerTool(tool) { registered.push(tool); },
    waitForToolsUntil(promise) { readiness = promise; },
  };
  const first = registerPortfolioTools(registry, snapshot.data);
  assert.equal(registered.length, 5, 'register synchronously for legacy implementations');
  assert.equal(readiness, first);
  assert.equal(registerPortfolioTools(registry, snapshot.data), first, 'prevent duplicate registration');
  assert.ok((await first).every(result => result.status === 'fulfilled'));

  const names = ['get_profile', 'list_projects', 'list_skills', 'get_cv_links', 'get_contact_links'];
  const resourceKeys = ['profile', 'projects', 'skills', 'cv', 'contact'];
  assert.deepEqual(registered.map(tool => tool.name), names);
  for (const [index, tool] of registered.entries()) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.deepEqual(tool.inputSchema, snapshot.tools[index].inputSchema);
    for (const language of ['es', 'en']) {
      assert.deepEqual(tool.execute({ language }), JSON.parse(JSON.stringify(snapshot.data[resourceKeys[index]][language])));
    }
    assert.deepEqual(tool.execute(), tool.execute({ language: 'es' }));
    // The returned object is independent of the shared public dataset.
    const value = tool.execute();
    const before = JSON.stringify(value);
    if (Array.isArray(value)) value.length = 0;
    else value.unexpected = true;
    assert.equal(JSON.stringify(tool.execute()), before);
    for (const invalid of [null, [], 'en', { language: 'fr' }, { language: null }, { language: 'en', extra: true }, { language: '__proto__' }]) {
      assert.equal(typeof tool.execute(invalid).error, 'string');
    }
  }
  assert.equal(registered[3].execute({ language: 'en' }).pdf, 'https://www.maurotrejoportafolio.com/CV_mauro_trejo_en.pdf');
  assert.equal(registered[1].execute({ language: 'es' }).length, 16);
});

test('WebMCP registration failures are isolated and unsupported APIs are no-ops', async () => {
  const snapshot = createPublicData(experience, projects, skills);
  const attempted = [];
  const registry = {
    registerTool(tool) {
      attempted.push(tool.name);
      if (tool.name === 'get_profile') throw new Error('Sync failure');
      if (tool.name === 'list_projects') return Promise.reject(new Error('Async failure'));
      return Promise.resolve();
    },
    waitForToolsUntil() { throw new Error('Optional API unavailable'); },
  };
  const result = await registerPortfolioTools(registry, snapshot.data);
  assert.equal(attempted.length, 5);
  assert.deepEqual(result.map(item => item.status), ['rejected', 'rejected', 'fulfilled', 'fulfilled', 'fulfilled']);
  assert.deepEqual(await registerPortfolioTools(null, snapshot.data), []);
});
