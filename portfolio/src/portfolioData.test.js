import experience from "./experience/experienceData";
import projects from "./projects/projectsData";
import skills from "./skills/skillsData";

test("professional experience has five matching localized records", () => {
  expect(experience.es).toHaveLength(5);
  expect(experience.en.map(x => x.id)).toEqual(experience.es.map(x => x.id));
  for (const job of [...experience.es, ...experience.en]) {
    expect(job.role).toBeTruthy();
    expect(job.company).toBeTruthy();
    expect(job.period).toBeTruthy();
    expect(job.description).toBeTruthy();
    expect(job.stack.length).toBeGreaterThan(0);
  }
});

test("skills contain distinct PHP, Laravel and the established stack", () => {
  const all=Object.values(skills).flat();
  expect(new Set(all).size).toBe(all.length);
  for (const required of ["PHP","Laravel","C#","React","React Native","SQL Server"]) {
    expect(all).toContain(required);
  }
});

test("project data is localized and uses HTTPS public links", () => {
  const es=projects("es");
  const en=projects("en");
  expect(es.length).toBeGreaterThan(0);
  expect(en).toHaveLength(es.length);
  for (const p of [...es,...en]) {
    expect(p.title).toBeTruthy();
    expect(p.description).toBeTruthy();
    expect(p.stack.length).toBeGreaterThan(0);
    for(const link of p.links||[]) {
      expect(new URL(link.url).protocol).toBe("https:");
    }
  }
});