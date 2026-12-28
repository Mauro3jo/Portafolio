const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const dir = path.resolve(__dirname,"../build");
const read = name => fs.readFileSync(path.join(dir,name),"utf8");
const html = read("index.html");
if (process.env.GITHUB_SHA && /^[0-9a-f]{40}$/.test(process.env.GITHUB_SHA)) {
  assert.ok(html.includes('name="portfolio-release" content="' + process.env.GITHUB_SHA + '"'), "Release SHA marker");
}
const robots = read("robots.txt");
const sitemap = read("sitemap.xml");
const markdown = read("portfolio.md");
const llms = read("llms.txt");
assert.equal((html.match(/<h1[\s>]/gi)||[]).length,1,"Exactly one H1");
for (const id of ["about","experience","education","skills","projects","contact"]) {
  assert.match(html,new RegExp('<section id="'+id+'">'),id+" must have static HTML");
}
for (const term of ["PinApp","DIRECTV LATAM","Trinidad Salud","React Native","PHP","Laravel","GitHub","mailto:maurocrsiete@gmail.com"]) {
  assert.ok(html.includes(term),"Missing static content: "+term);
}
assert.match(html,/<link rel="canonical" href="https:\/\/www\.maurotrejoportafolio\.com\/"\s*\/?\s*>/i);
const match=html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
assert.ok(match,"Missing JSON-LD");
const graph=JSON.parse(match[1])["@graph"];
for (const type of ["Person", "WebSite", "Organization", "ProfilePage", "Service"]) {
  assert.ok(graph.some(node => node["@type"] === type), "Missing structured entity: " + type);
}
const practice=graph.find(x=>x["@type"]==="Organization");
assert.deepEqual(practice.address, { "@type": "PostalAddress", addressRegion: "Tucumán", addressCountry: "AR" }, "Only the already public regional location may appear in the practice address");
const person=graph.find(x=>x["@type"]==="Person");
const website=graph.find(x=>x["@type"]==="WebSite");
assert.ok(person&&website);
assert.equal(website.publisher["@id"],person["@id"]);
assert.ok(Array.isArray(person.sameAs), "sameAs must be an array");
assert.deepEqual(person.sameAs, [
  "https://github.com/Mauro3jo",
  "https://www.linkedin.com/in/mauro-trejo-98968b1ab/"
], "Only the verified exact public-profile URLs are allowed");
assert.match(robots,/Content-Signal: search=yes, ai-train=no/);
assert.match(robots,/Sitemap: https:\/\/www\.maurotrejoportafolio\.com\/sitemap\.xml/);
assert.match(sitemap,/<loc>https:\/\/www\.maurotrejoportafolio\.com\/<\/loc>/);
const base = "https://www.maurotrejoportafolio.com";
const pages = ["about", "contact", "privacy", "terms", "mcp-info"];
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
assert.deepEqual(sitemapUrls.sort(), [base + "/", ...pages.map(p => base + "/" + p + "/")].sort());
for (const p of pages) {
  const page = read(p + "/index.html");
  assert.equal((page.match(/<h1[\s>]/gi)||[]).length,1, p + " H1");
  const canonical = page.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i);
  assert.ok(canonical, p + " canonical");
  assert.equal(canonical[1], base + "/" + p + "/");
  assert.ok(html.includes('href="/' + p + '/"'), p + " link must be discoverable without JS");
}
assert.match(llms,/# Mauro Trejo/);
assert.ok(llms.includes("/portfolio.md"));
assert.ok(markdown.includes("## Experiencia profesional")&&markdown.includes("## Proyectos")&&markdown.includes("## Contacto"));
for (const f of ["CV_mauro_trejo.pdf","CV_mauro_trejo_en.pdf"]) {
  assert.equal(fs.readFileSync(path.join(dir,f)).subarray(0,5).toString(),"%PDF-",f);
}
const data = JSON.parse(read("data/mcp-public.json"));
const legacy = JSON.parse(read(".well-known/mcp/server-card.json"));
const modern = JSON.parse(read(".well-known/mcp/modern-server-card.json"));
const catalog = JSON.parse(read(".well-known/ai-catalog.json"));
assert.deepEqual(legacy.serverInfo, data.serverInfo);
assert.deepEqual(legacy.tools, data.tools);
assert.equal(legacy.transport.type, "streamable-http");
assert.equal(legacy.transport.endpoint, "/mcp");
assert.equal(legacy.authentication.required, false);
assert.equal(modern.name, data.serverInfo.name);
assert.equal(modern.version, data.serverInfo.version);
assert.equal(modern.remotes[0].url, base + "/mcp");
assert.deepEqual(modern.remotes[0].supportedProtocolVersions, ["2025-11-25", "2025-06-18"]);
assert.equal(catalog.entries[0].url, base + "/mcp/server-card");
assert.deepEqual(data.tools.map(t => t.name), ["get_profile","list_projects","list_skills","get_cv_links","get_contact_links"]);
assert.ok(data.tools.every(t => t.annotations.readOnlyHint === true && t.annotations.destructiveHint === false));
assert.equal(data.data.projects.es.length, data.data.projects.en.length);
assert.ok(read("mcp.php").startsWith("<?php"));
console.log("AI-readiness build: HTML, structured data, real linked pages, sitemap, robots, discovery cards, public MCP data and CVs verified.");