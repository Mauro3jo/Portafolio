// Generate discovery metadata and the MCP's read-only data from the source
// that already renders the public portfolio. No project files are accessed.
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
const base = "https://www.maurotrejoportafolio.com";
const versions = ["2025-11-25", "2025-06-18"];
const identity = {
  name: "com.maurotrejoportafolio/portfolio",
  title: "Mauro Trejo Portfolio",
  version: "1.0.0",
  websiteUrl: base + "/"
};
const description = "Read-only access to the public professional profile, portfolio projects, skills, CV and contact links of Mauro Trejo.";
const experience = loadData("src/experience/experienceData.js");
const projectData = loadData("src/projects/projectsData.js");
const skills = loadData("src/skills/skillsData.js");
const langs = ["es", "en"];
function bilingual(fn) {
  return Object.fromEntries(langs.map(lang => [lang, fn(lang)]));
}
const tools = [
  ["get_profile", "Retrieve the public professional profile and experience"],
  ["list_projects", "List the projects described on the public portfolio"],
  ["list_skills", "List the publicly documented technical skills"],
  ["get_cv_links", "Return the public Spanish and English CV links"],
  ["get_contact_links", "Return public contact and professional profile links; does not send messages"]
].map(([name, title]) => ({
  name, description: title,
  inputSchema: {
    type: "object",
    properties: { language: { type: "string", enum: langs, default: "es" } },
    additionalProperties: false
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
}));
const publicData = {
  serverInfo: identity,
  tools,
  data: {
    profile: bilingual(lang => ({
      name: "Mauro Nicolás Trejo",
      role: "Senior Full Stack Developer",
      location: "Tucumán, Argentina",
      website: base + "/",
      education: lang === "es" ? "Técnico Universitario en Programación, Universidad Tecnológica Nacional (UTN), 2018–2021." : "University Programming Technician, Universidad Tecnológica Nacional (UTN), 2018–2021.",
      languages: { es: "native", en: "B1" },
      experience: experience[lang].map(({role, company, client, period, description, stack}) => ({role, company, client, period, description, stack}))
    })),
    projects: bilingual(lang => projectData(lang).map(({title, description, stack, links = []}) => ({title, description, stack, links}))),
    skills: bilingual(() => skills),
    cv: bilingual(lang => ({
      language: lang, pdf: base + (lang === "es" ? "/CV_mauro_trejo.pdf" : "/CV_mauro_trejo_en.pdf"),
      versions: { es: base + "/CV_mauro_trejo.pdf", en: base + "/CV_mauro_trejo_en.pdf" }
    })),
    contact: bilingual(() => ({
      website: base + "/", contactPage: base + "/contact/",
      email: "mailto:maurocrsiete@gmail.com",
      linkedIn: "https://www.linkedin.com/in/mauro-trejo-98968b1ab/",
      github: "https://github.com/Mauro3jo",
      whatsapp: "https://wa.me/543814767206"
    }))
  }
};
const build = path.join(root, "build");
function write(relativePath, data) {
  const file = path.join(build, relativePath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data, null, 2) + "\n", "utf8");
}
write("data/mcp-public.json", publicData);
// Compatibility metadata for the earlier, closed SEP-1649 discovery draft.
// This card's advertised tools and identity are the actual endpoint's data.
write(".well-known/mcp/server-card.json", {
  $schema: "https://static.modelcontextprotocol.io/schemas/mcp-server-card/v1.json",
  version: "1.0", protocolVersion: versions[0], serverInfo: identity, description,
  documentationUrl: base + "/mcp-info/",
  transport: { type: "streamable-http", endpoint: "/mcp" },
  capabilities: { tools: { listChanged: false } },
  authentication: { required: false, schemes: [] },
  tools
});
// Successor SEP-2127: the Server Card describes identity and remote transport;
// the runtime remains the source of truth for tools/capabilities.
write(".well-known/mcp/modern-server-card.json", {
  $schema: "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
  ...identity, description,
  remotes: [{ type: "streamable-http", url: base + "/mcp", supportedProtocolVersions: versions }]
});
write(".well-known/ai-catalog.json", {
  specVersion: "1.0",
  entries: [{ identifier: "urn:air:maurotrejoportafolio.com:mcp:portfolio", type: "application/mcp-server-card+json", url: base + "/mcp/server-card" }]
});
write("mcp-info/index.html", `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MCP público | Mauro Trejo</title><meta name="description" content="Documentación del servidor MCP de solo lectura del portfolio profesional de Mauro Trejo."><link rel="canonical" href="${base}/mcp-info/"><link rel="stylesheet" href="/portfolio-pages.css"></head><body>
<header><nav aria-label="Navegación"><a href="/">Portfolio</a> · <a href="/about/">Sobre mí</a> · <a href="/contact/">Contacto</a> · <a href="/privacy/">Privacidad</a> · <a href="/terms/">Términos</a></nav></header>
<main><h1>Servidor MCP del portfolio</h1><p>Interfaz pública de solo lectura para consultar el perfil, experiencia, proyectos, tecnologías y enlaces profesionales publicados en este sitio. No envía mensajes, no accede a cuentas, no realiza compras ni modifica datos.</p>
<h2>Conexión</h2><p>Endpoint Streamable HTTP: <code>${base}/mcp</code>. Versiones MCP compatibles: 2025-11-25 y 2025-06-18. No requiere autenticación porque solo ofrece información ya pública. No ofrece sesiones ni streaming SSE.</p>
<p>Los clientes envían mensajes JSON-RPC 2.0 por POST con <code>Content-Type: application/json</code> y <code>Accept: application/json, text/event-stream</code>.</p>
<ul><li><a href="/.well-known/mcp/server-card.json">Server Card de compatibilidad (SEP-1649, borrador anterior)</a></li><li><a href="/mcp/server-card">Server Card (SEP-2127)</a></li><li><a href="/.well-known/ai-catalog.json">AI Catalog</a></li></ul>
<h2>Herramientas públicas</h2><ul>${tools.map(t => "<li><code>" + t.name + "</code> — " + t.description + "</li>").join("")}</ul>
<p>El parámetro opcional <code>language</code> acepta <code>es</code> o <code>en</code>. Los datos proceden del propio portfolio y de sus enlaces públicos.</p></main><footer><a href="/">Volver al portfolio</a></footer></body></html>\n`);
console.log("Generated public MCP data and both discovery card formats.");