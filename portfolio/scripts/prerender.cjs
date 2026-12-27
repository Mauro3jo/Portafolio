// Build a visible, semantic fallback from the same public data the SPA uses.
// createRoot replaces this markup on normal client boot; no hidden SEO text.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
function loadData(file) {
  const source = fs.readFileSync(path.join(root, file), "utf8")
    .replace(/^import (\w+) from ["'][^"']+["'];$/gm, 'const $1 = "";')
    .replace(/export default (\w+);/, "module.exports = $1;");
  const sandbox = { module: { exports: undefined } };
  vm.runInNewContext(source, sandbox, { filename: file, timeout: 1000 });
  return sandbox.module.exports;
}
const experiences = loadData("src/experience/experienceData.js").es;
const projects = loadData("src/projects/projectsData.js")("es");
const skills = loadData("src/skills/skillsData.js");
const escape = value => String(value).replace(/[&<>"']/g, c => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
}[c]));
const e = escape;
const list = values => values.map(x => e(x)).join(", ");
const experienceHTML = experiences.map(j => `<article><h3>${e(j.role)} - ${e(j.company)}${j.client ? " / " + e(j.client) : ""}</h3><p>${e(j.period)}</p><p>${e(j.description)}</p><p>${list(j.stack)}</p></article>`).join("");
const projectHTML = projects.map(p => `<article><h3>${e(p.title)}</h3><p>${e(p.description)}</p><p>${list(p.stack)}</p>${(p.links || []).filter(l => /^https:\/\//.test(l.url)).map(l => `<a href="${e(l.url)}">${e(l.label)}</a> `).join("")}</article>`).join("");
const html = `<main style="max-width:960px;margin:2rem auto;padding:1rem;font-family:system-ui,sans-serif;line-height:1.55">
<section id="about"><h1>Mauro Nicolás Trejo</h1>
<p>Senior Full Stack Developer especializado en React Native, React, .NET y C#.</p>
<p>Tucumán, Argentina · <a href="/CV_mauro_trejo.pdf">CV en español</a> · <a href="/CV_mauro_trejo_en.pdf">CV en inglés</a> · <a href="https://github.com/Mauro3jo">GitHub</a> · <a href="https://www.linkedin.com/in/mauro-trejo-98968b1ab/">LinkedIn</a></p></section>
<section id="experience"><h2>Experiencia profesional</h2>${experienceHTML}</section>
<section id="education"><h2>Educación</h2><p>Técnico Universitario en Programación, Universidad Tecnológica Nacional (UTN), 2018–2021.</p></section>
<section id="skills"><h2>Tecnologías</h2><p>${list(Object.values(skills).flat())}</p></section>
<section id="projects"><h2>Proyectos</h2>${projectHTML}</section>
<section id="contact"><h2>Contacto profesional</h2><address><a href="mailto:maurocrsiete@gmail.com">maurocrsiete@gmail.com</a> · <a href="tel:+543814767206">+54 381 4767206</a></address></section>
<footer><nav aria-label="Información del sitio"><a href="/about/">Sobre mí</a> · <a href="/contact/">Contacto</a> · <a href="/privacy/">Privacidad y cookies</a> · <a href="/terms/">Términos de uso</a> · <a href="/mcp-info/">MCP</a></nav></footer></main>`;
const file = path.join(root, "build", "index.html");
const original = fs.readFileSync(file, "utf8");
const placeholder = '<div id="root"></div>';
if (!original.includes(placeholder)) throw new Error("Missing empty React root");
let rendered = original.replace(placeholder, '<div id="root">' + html + '</div>');
const release = process.env.GITHUB_SHA;
if (release && /^[0-9a-f]{40}$/.test(release)) {
  rendered = rendered.replace("</head>", '<meta name="portfolio-release" content="' + release + '"></head>');
}
fs.writeFileSync(file, rendered);
console.log("Prerendered public experience, education, skills and projects in build/index.html");

// Public Markdown resource intentionally mirrors the actual data, not fabricated claims.
const md = [
  "# Mauro Nicolás Trejo",
  "Senior Full Stack Developer especializado en React Native, React, .NET y C#.",
  "Tucumán, Argentina. Español nativo, inglés B1.",
  "## Experiencia profesional",
  ...experiences.map(j => ["### " + j.role + " - " + j.company + (j.client ? " / " + j.client : ""), j.period, j.description, "Tecnologías: " + j.stack.join(", ")].join("\n\n")),
  "## Formación",
  "Técnico Universitario en Programación, Universidad Tecnológica Nacional (UTN), 2018–2021.",
  "## Tecnologías",
  Object.values(skills).flat().join(", "),
  "## Proyectos",
  ...projects.map(p => ["### " + p.title, p.description, "Tecnologías: " + p.stack.join(", "), ...(p.links || []).map(l => "[" + l.label + "](" + l.url + ")")].join("\n\n")),
  "## Contacto",
  "maurocrsiete@gmail.com | +54 381 4767206",
  "[GitHub](https://github.com/Mauro3jo) | [LinkedIn](https://www.linkedin.com/in/mauro-trejo-98968b1ab/) | [CV español](https://www.maurotrejoportafolio.com/CV_mauro_trejo.pdf) | [CV inglés](https://www.maurotrejoportafolio.com/CV_mauro_trejo_en.pdf)"
].join("\n\n");
fs.writeFileSync(path.join(root, "build", "portfolio.md"), md + "\n");
