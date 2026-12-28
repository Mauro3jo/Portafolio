// Shared public data for browser WebMCP and the HTTP MCP snapshot.
export const base = "https://www.maurotrejoportafolio.com";
export const versions = ["2025-11-25", "2025-06-18"];
export const identity = {
  name: "com.maurotrejoportafolio/portfolio",
  title: "Mauro Trejo Portfolio",
  version: "1.0.0",
  websiteUrl: base + "/"
};
export const description = "Read-only access to the public professional profile, portfolio projects, skills, CV and contact links of Mauro Trejo.";
const langs = ["es", "en"];
function bilingual(fn) {
  return Object.fromEntries(langs.map(lang => [lang, fn(lang)]));
}
export const tools = [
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
export function createPublicData(experience, projectData, skills) {
  return {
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
}
