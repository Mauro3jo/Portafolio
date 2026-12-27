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
assert.equal(graph.length,2);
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
assert.equal((sitemap.match(/<loc>/g)||[]).length,1,"Only genuinely canonical homepage URL");
assert.match(llms,/# Mauro Trejo/);
assert.ok(llms.includes("/portfolio.md"));
assert.ok(markdown.includes("## Experiencia profesional")&&markdown.includes("## Proyectos")&&markdown.includes("## Contacto"));
for (const f of ["CV_mauro_trejo.pdf","CV_mauro_trejo_en.pdf"]) {
  assert.equal(fs.readFileSync(path.join(dir,f)).subarray(0,5).toString(),"%PDF-",f);
}
console.log("AI-readiness build: all static content, JSON-LD, sitemap, robots, links, Markdown and PDF signatures verified.");