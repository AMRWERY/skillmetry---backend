CREATE TABLE skills (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  required INTEGER NOT NULL,
  theory_weight INTEGER NOT NULL,
  practical_weight INTEGER NOT NULL,
  min_coverage INTEGER NOT NULL,
  active INTEGER NOT NULL,
  CHECK (theory_weight + practical_weight = 100)
);
CREATE UNIQUE INDEX skills_name ON skills (lower(name));

CREATE TABLE skill_prerequisites (
  skill_id TEXT NOT NULL REFERENCES skills (id),
  prerequisite_id TEXT NOT NULL REFERENCES skills (id),
  PRIMARY KEY (skill_id, prerequisite_id)
);

-- The starting catalog. Inserted once with the tables, so later edits are never overwritten.
INSERT INTO skills (id, name, category, required, theory_weight, practical_weight, min_coverage, active) VALUES
  ('html', 'HTML Semantics & Forms', 'webFoundations', 1, 40, 60, 70, 1),
  ('a11y', 'Accessibility Basics', 'webFoundations', 1, 40, 60, 70, 1),
  ('css-layout', 'Flexbox & Grid Layout', 'css', 1, 40, 60, 70, 1),
  ('css-responsive', 'Responsive Design', 'css', 1, 40, 60, 70, 1),
  ('js-core', 'JavaScript Scope & Closures', 'javascript', 1, 40, 60, 70, 1),
  ('js-async', 'Async JavaScript', 'javascript', 1, 40, 60, 70, 1),
  ('typescript', 'TypeScript for Vue Components', 'typescript', 1, 40, 60, 70, 1),
  ('git', 'Git Branching & Pull Requests', 'git', 1, 100, 0, 70, 1),
  ('composition', 'Vue 3 Composition API', 'vue3', 1, 40, 60, 70, 1),
  ('vue-lifecycle', 'Lifecycle & Watchers', 'vue3', 1, 40, 60, 70, 1),
  ('pinia', 'Pinia State Management', 'vueEcosystem', 1, 40, 60, 70, 1),
  ('router', 'Vue Router', 'vueEcosystem', 0, 40, 60, 70, 1),
  ('nuxtSsr', 'Nuxt 3 SSR & Route Middleware', 'nuxt', 1, 40, 60, 70, 1),
  ('nuxt-data', 'Nuxt Data Fetching', 'nuxt', 1, 40, 60, 70, 1),
  ('testing', 'Vitest & Component Testing', 'engineering', 0, 0, 100, 70, 1),
  ('debugging', 'Debugging & Decomposition', 'engineering', 1, 40, 60, 70, 0);

INSERT INTO skill_prerequisites (skill_id, prerequisite_id) VALUES
  ('a11y', 'html'),
  ('css-layout', 'html'),
  ('css-responsive', 'css-layout'),
  ('js-async', 'js-core'),
  ('typescript', 'js-core'),
  ('composition', 'js-async'),
  ('vue-lifecycle', 'composition'),
  ('pinia', 'composition'),
  ('router', 'composition'),
  ('nuxtSsr', 'router'),
  ('nuxtSsr', 'composition'),
  ('nuxt-data', 'nuxtSsr'),
  ('testing', 'composition');
