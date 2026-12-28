import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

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
