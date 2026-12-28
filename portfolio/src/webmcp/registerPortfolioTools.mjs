import { tools } from './publicPortfolio.mjs';

const keys = {
  get_profile: 'profile',
  list_projects: 'projects',
  list_skills: 'skills',
  get_cv_links: 'cv',
  get_contact_links: 'contact',
};
const registrations = new WeakMap();

// Chromium moved modelContext from navigator to document in Chrome 150.
// Older browsers may expose neither API, so never make rendering depend on it.
export function findModelContext(doc, nav) {
  try {
    const current = doc?.modelContext;
    if (typeof current?.registerTool === 'function') return current;
    const legacy = nav?.modelContext;
    if (typeof legacy?.registerTool === 'function') return legacy;
  } catch {
    // Unsupported or unavailable API, not a rendering error.
  }
  return null;
}

export function createBrowserTools(data) {
  return tools.map(tool => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: { readOnlyHint: true },
    execute(input = {}) {
      if (!input || typeof input !== 'object' || Array.isArray(input) ||
          Object.keys(input).some(key => key !== 'language')) {
        return { error: 'Expected an object with optional language: es or en.' };
      }
      const language = Object.hasOwn(input, 'language') ? input.language : 'es';
      if (language !== 'es' && language !== 'en') {
        return { error: 'Language must be es or en.' };
      }
      // Return fresh JSON-compatible public data only. No requests or UI actions.
      return JSON.parse(JSON.stringify(data[keys[tool.name]][language]));
    },
  }));
}

export function registerPortfolioTools(context, data) {
  if (typeof context?.registerTool !== 'function') return Promise.resolve([]);
  if (registrations.has(context)) return registrations.get(context);
  // Invoke registerTool synchronously on page load for older implementations;
  // support newer implementations that return a Promise without blocking React.
  const pending = Promise.allSettled(createBrowserTools(data).map(tool => {
    try {
      return Promise.resolve(context.registerTool(tool));
    } catch (error) {
      return Promise.reject(error);
    }
  }));
  registrations.set(context, pending);
  try {
    context.waitForToolsUntil?.(pending);
  } catch {
    // This optional readiness signal is unavailable in earlier Chrome versions.
  }
  return pending;
}
