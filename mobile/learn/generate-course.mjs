import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { extname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const lib = new URL('../../lib/', import.meta.url).href;
const output = new URL('./course.generated.json', import.meta.url);

// Read the same pure TypeScript modules as the web course, including in the sparse native checkout.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(lib) && specifier.startsWith('./')) {
      const url = new URL(specifier, context.parentURL);
      if (!extname(url.pathname)) url.pathname += '.ts';
      return { url: url.href, shortCircuit: true };
    }
    if (specifier.startsWith(lib)) return { url: specifier, shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith(lib) || !url.endsWith('.ts')) return next(url, context);
    const path = fileURLToPath(url);
    let source;
    try {
      source = readFileSync(path, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      source = execFileSync('git', ['show', 'HEAD:' + relative(repo, path)], {
        cwd: repo,
        encoding: 'utf8',
      });
    }
    return { format: 'module-typescript', source, shortCircuit: true };
  },
});

async function loadCourse() {
  const { COURSE_MODULES } = await import(lib + 'course-modules.ts');
  const { isModuleUnlocked } = await import(lib + 'course-gating.ts');
  const { resolveLearnerLessonPresentation } = await import(lib + 'course-localization.ts');
  const { resolveCourseModulePresentation } = await import(lib + 'course-module-translation-drafts.ts');
  const courseModule = COURSE_MODULES.find(module => module.id === 'intro-permaculture');

  if (!courseModule || !isModuleUnlocked(courseModule.id, {
    moduleIds: COURSE_MODULES.map(module => module.id),
    role: 'farmer',
    doneIds: new Set(),
    submittedIds: new Set(),
    assignments: [],
  })) {
    throw new Error('The offline module must be available to a farmer without course progress.');
  }

  return {
    id: courseModule.id,
    durationMins: courseModule.durationMins,
    en: { title: courseModule.title, description: courseModule.description },
    zu: resolveCourseModulePresentation(courseModule, 'zu'),
    lessons: courseModule.lessons.map(lesson => {
      const en = resolveLearnerLessonPresentation(lesson, 'en');
      const zu = resolveLearnerLessonPresentation(lesson, 'zu');
      const text = ({ title, body, keyPoints, quiz }) => ({ title, body, keyPoints, quiz });

      return {
        id: lesson.id,
        en: text(en.content),
        zu: {
          status: zu.status,
          content: zu.status === 'english-fallback' ? null : text(zu.content),
        },
      };
    }),
  };
}

let moduleData;
try {
  moduleData = await loadCourse();
} finally {
  hooks.deregister();
}

const snapshot = JSON.stringify(moduleData, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== snapshot) {
    throw new Error('The offline lessons are out of date. Run node mobile/learn/generate-course.mjs.');
  }
} else {
  writeFileSync(output, snapshot);
}
