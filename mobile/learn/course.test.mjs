import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const generator = fileURLToPath(new URL('./generate-course.mjs', import.meta.url));
const course = JSON.parse(readFileSync(new URL('./course.generated.json', import.meta.url), 'utf8'));

test('offline learners get the exact current text that passes the web course access and review rules', () => {
  execFileSync(process.execPath, [generator, '--check'], { stdio: 'inherit' });
});

test('each offline quiz can reveal a valid answer and its original rationale', () => {
  assert.ok(course.lessons.length > 0);
  for (const lesson of course.lessons) {
    assert.ok(lesson.en.quiz.length > 0, lesson.id);
    const isiZulu = lesson.zu.content;
    if (lesson.zu.status === 'english-fallback') {
      assert.equal(isiZulu, null, lesson.id);
    } else {
      assert.equal(isiZulu.quiz.length, lesson.en.quiz.length, lesson.id);
    }
    for (const [index, question] of lesson.en.quiz.entries()) {
      assert.ok(question.options[question.correct], lesson.id);
      assert.ok(question.rationale.trim(), lesson.id);
      if (isiZulu) {
        const translation = isiZulu.quiz[index];
        assert.equal(translation.correct, question.correct, lesson.id);
        assert.equal(translation.options.length, question.options.length, lesson.id);
        assert.ok(translation.rationale.trim(), lesson.id);
      }
    }
  }
});
