import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { sheetElementNaming, type ExactPlanSheetKey } from '../lib/glossy-filters.ts';

// swarm/w4-glossy-simple: Design Studio step 09 "Glossy" (Preview & Export) in Simple. Source-text
// guard style, same as tests/design-simple-mode.test.ts: DesignGlossy is not a pure function of
// exported data, so this reads the real shipped file and asserts the wiring a farmer would hit.

const GLOSSY = readFileSync(new URL('../components/design/DesignGlossy.tsx', import.meta.url), 'utf8');

// Oblique adds another handler to the paid button. Its handler spelling does not decide whether
// Simple can spend money: execute the actual enclosing render conditions, for both viewpoints.
function paidButtonCondition(message: string): string {
  const tree = ts.createSourceFile('DesignGlossy.tsx', GLOSSY, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const buttons: ts.JsxElement[] = [];
  function visit(node: ts.Node) {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(tree) === 'button'
      && node.getText(tree).includes(message)) buttons.push(node);
    ts.forEachChild(node, visit);
  }
  visit(tree);
  assert.equal(buttons.length, 1, `one ${message} finish button`);
  const conditions: string[] = [];
  let parent: ts.Node | undefined = buttons[0].parent;
  while (parent) {
    if (ts.isJsxExpression(parent) && parent.expression && ts.isBinaryExpression(parent.expression)
      && parent.expression.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      conditions.push(`(${parent.expression.left.getText(tree)})`);
    }
    parent = parent.parent;
  }
  assert.ok(conditions.length, 'a paid finish must be gated');
  return conditions.join(' && ');
}

// Background, print quality, plant labels, engine and viewpoint share one closed panel. The panel
// carries the Simple gate, so one check covers every control inside it.
function moreOptions(): string {
  const start = GLOSSY.indexOf('{!compact && !simple && (\n        <div id="map-more-options"');
  const end = GLOSSY.indexOf("{t('designGlossyHowFinishesWork')}", start);
  assert.ok(start > 0 && end > start, 'More options must exist behind !simple');
  return GLOSSY.slice(start, end);
}

// Whole now has a grouped legend, so an extra sheet-naming guard is legitimate. Execute the
// real heading's enclosing condition instead of pinning the old two-clause source spelling.
function plantLabelCondition(source: string): string {
  const tree = ts.createSourceFile('DesignGlossy.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let heading: ts.JsxElement | undefined;
  function visit(node: ts.Node) {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(tree) === 'OptionHeading'
      && node.children.map((child) => child.getText(tree)).join('').trim() === 'Plant labels') {
      assert.equal(heading, undefined, 'the plant-label chooser has one heading');
      heading = node;
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  assert.ok(heading, 'keep the individual plant-label chooser available');
  let parent: ts.Node | undefined = heading.parent;
  while (parent && !ts.isJsxExpression(parent)) parent = parent.parent;
  assert.ok(parent && ts.isJsxExpression(parent) && parent.expression
    && ts.isBinaryExpression(parent.expression)
    && parent.expression.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken,
  'the chooser must have an enclosing visibility condition');
  return parent.expression.left.getText(tree);
}

function assertPlantLabelVisibility(condition: string) {
  const visible = new Function('sheetHasPlantCodes', 'filter', 'sheetElementNaming',
    `return Boolean(${condition});`) as (
      hasPlants: boolean, sheet: ExactPlanSheetKey, naming: typeof sheetElementNaming,
    ) => boolean;
  assert.equal(visible(true, 'planting', sheetElementNaming), true,
    'All tools must retain the individual Planting label chooser');
  assert.equal(visible(false, 'planting', sheetElementNaming), false,
    'an empty sheet must not offer plant-label controls');
  assert.equal(visible(true, 'all', sheetElementNaming), false,
    'Whole uses its grouped legend');
}

test('DesignGlossy computes simple from useAppLevel(), called unconditionally', () => {
  assert.match(GLOSSY, /from '@\/lib\/app-level'/, 'DesignGlossy must import useAppLevel');
  assert.match(
    GLOSSY,
    /const \{ t \} = useLanguage\(\);\n\s*const simple = useAppLevel\(\) === 'simple';/,
    'useAppLevel must be called unconditionally at the top of the component, before any other hook',
  );
});

// Rory, 1 January 2027: "please simplify the export map gemerator ai generator page". The header
// repeated the sheet, the style and the AI button that the numbered steps already hold.
test('the header keeps Export & Share and repeats nothing from the steps', () => {
  const header = GLOSSY.slice(GLOSSY.indexOf('<header className={styles.workspaceHeader}>'), GLOSSY.indexOf('</header>'));
  assert.match(header, /<Upload size=\{16\} \/> \{t\('designGlossyExportShare'\)\}/,
    'the header Export & Share button must still exist for every mode');
  assert.doesNotMatch(header, /contextStrip|AI map generator|designGlossyOpenSaved/);
});

test('Simple hides Background and Print quality, which All tools keeps in More options', () => {
  const more = moreOptions();
  for (const heading of ['Background', 'Print quality']) {
    assert.equal(GLOSSY.split(`<OptionHeading>${heading}</OptionHeading>`).length, 2, `${heading} appears once`);
    assert.ok(more.includes(`<OptionHeading>${heading}</OptionHeading>`), `${heading} must sit in More options`);
  }
});

test('Simple hides plant labels while All tools keeps the Planting chooser and Whole grouping', () => {
  assert.ok(moreOptions().includes('<OptionHeading>Plant labels</OptionHeading>'),
    'the chooser must inherit the Simple gate of More options');
  assertPlantLabelVisibility(plantLabelCondition(GLOSSY));
});

test('plant-label coverage rejects hidden Planting controls and missing sheet guards', () => {
  const condition = plantLabelCondition(GLOSSY);
  assert.throws(() => assertPlantLabelVisibility(`(${condition}) && false`),
    /All tools must retain/);
  assert.throws(() => assertPlantLabelVisibility(condition.replace('sheetHasPlantCodes', 'true')),
    /empty sheet must not offer/);
  assert.throws(() => assertPlantLabelVisibility(condition.replace("sheetElementNaming(filter) === 'individual'", 'true')),
    /Whole uses its grouped legend/);
});

test('Simple hides the style-pack picker and "More style packs"', () => {
  assert.match(
    GLOSSY,
    /\{aiLayerMode && !simple && \(\s*\n\s*<>\s*\n\s*<WorkflowHeading number=\{2\} title=\{t\('designGlossyStyle'\)\} \/>/,
    'the Style heading + style cards must not render in Simple',
  );
  assert.match(GLOSSY, /\{t\('designGlossyMoreStyles'\)\}/, '"More style packs" must still exist for All tools');
});

test('Simple hides the paid AI finish buttons, the AI engine/quality controls and "More options"', () => {
  assert.match(moreOptions(),
    /\{aiRenderOn && selectedSheet && enginePicker\}\s*\n\s*\{aiRenderOn && selectedSheet && qualityPicker\}/,
    'the engine and quality pickers must both live inside More options',
  );
  // The old hidden full-treatment purchase must no longer be reachable.
  assert.doesNotMatch(GLOSSY, /onClick=\{\(\) => runLockedPolishFlow/);
  for (const message of ["'AI-generated map'"]) {
    const condition = paidButtonCondition(message);
    const visible = new Function('simple', 'aiRenderOn', 'aiView', 'fullTreatmentVisible',
      `return Boolean(${condition});`) as (simple: boolean, allowed: boolean, view: string, full: boolean) => boolean;
    for (const view of ['top-down', 'oblique']) for (const full of [true, false]) {
      assert.equal(visible(true, true, view, full), false, `${message}: Simple hides both paid viewpoints`);
      assert.equal(visible(false, false, view, full), false, `${message}: no unapproved paid finish`);
      assert.equal(visible(false, true, view, full), true,
        'approved users can review a single purchase regardless of legacy settings');
    }
    const withoutSimpleGate = new Function('simple', 'aiRenderOn', 'aiView', 'fullTreatmentVisible',
      `return Boolean(${condition.replace(/!simple/g, 'true')});`);
    assert.equal(withoutSimpleGate(true, true, 'top-down', true), true,
      'removing the Simple gate must expose the button, so the check above would catch it');
  }
  assert.match(moreOptions(), /generateAllSheets/, 'the whole-set actions sit in More options');
});

// Moving a cost setting out of sight would be a worse page, not a simpler one.
test('All tools shows the background, engine and quality beside the button they affect', () => {
  const step = GLOSSY.slice(GLOSSY.indexOf('title="Make the map"'), GLOSSY.indexOf('onClick={runExactStep}'));
  assert.match(step, /\{selectedSheet && !simple && \([\s\S]*?currentSettings[\s\S]*?setMoreOpen\(true\)/,
    'the summary must be shown and must open the panel that changes it');
  const summary = GLOSSY.slice(GLOSSY.indexOf('const currentSettings = ['), GLOSSY.indexOf("].join(' · ');"));
  assert.match(summary, /UNDERLAY_LABEL\[underlay\]/);
  assert.match(summary, /aiRenderOn \? \[selectedEngineLabel[\s\S]*?quality/);
});

test('Simple always shows this sheet — the "This sheet / All sheets" tabs do not render', () => {
  assert.match(
    GLOSSY,
    /\{!compact && !simple && \(\s*\n\s*<div className=\{styles\.stageToolbar\}>/,
    'the stage tabs toolbar must require !simple',
  );
  assert.match(
    GLOSSY,
    /\{stageScope === 'saved' && !compact && !simple \? \(/,
    'the saved-gallery stage must not show in Simple even if stageScope was left on \'saved\'',
  );
});

test('Simple hides the right rail\'s site picker and keeps the saved-maps list', () => {
  assert.match(
    GLOSSY,
    /\{!simple && \(\s*\n\s*<label className=\{styles\.sitePicker\}>/,
    'the saved-maps rail site picker must not render in Simple',
  );
  assert.doesNotMatch(
    GLOSSY,
    /\{!simple && \([^)]*savedRailItems\.map/,
    'the Saved maps list itself must stay visible in Simple',
  );
});

test('the exact finish choices stay beside the sheet in Simple and move to More options otherwise', () => {
  assert.match(GLOSSY, /\{simple && <div className=\{styles\.exactChoices\}>\{exactChoices\}<\/div>\}/);
  assert.ok(moreOptions().includes('{exactChoices}'));
  assert.equal(GLOSSY.split('{exactChoices}').length, 3, 'nowhere else');
});

test('the Design Map action, sheet picker, Download and Export & Share are not gated on simple', () => {
  assert.match(GLOSSY, /onClick=\{runExactStep\}/, 'the free Design Map action (runExactStep) must exist for every mode');
  assert.match(
    GLOSSY,
    /<WorkflowHeading number=\{1\} title=\{t\('designGlossyPlanSet'\)\} \/>\s*\n\s*\{!compact \? \(\s*\n\s*<select/,
    'the sheet picker must render right after the plan-set heading in both compact and desktop, in every mode',
  );
  assert.match(GLOSSY, /onClick=\{handleStageDownload\}/, 'the Download action must exist for every mode');
});

test('the last step is numbered with no gap: 3 after Style, otherwise 2', () => {
  const number = /\{selectedSheet && <WorkflowHeading number=\{([^}]+)\} title="Make the map" \/>\}/.exec(GLOSSY);
  assert.ok(number, 'the last step needs its heading');
  const step = new Function('aiLayerMode', 'simple', `return ${number[1]};`);
  assert.equal(step(true, false), 3);
  assert.equal(step(true, true), 2, 'Simple has no Style step');
  assert.equal(step(false, false), 2, 'an account without AI maps has no Style step');
});
