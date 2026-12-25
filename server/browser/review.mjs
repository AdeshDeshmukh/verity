import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { chromium } from 'playwright';
import { createApp } from '../dist/app.js';
import { createDatabase } from '../dist/db.js';
import { createReportStore } from '../dist/report-store.js';

const project = 'P'.repeat(98);
const expected = 'two  spaces';
const viewport = { width: 390, height: 844 };

async function checkPageWidth(page) {
  await page.getByText(project, { exact: false }).waitFor();
  const [visible, full] = await page.locator('html').evaluate(root => [root.clientWidth, root.scrollWidth]);
  assert.equal(visible, viewport.width);
  assert.equal(full, visible, `Page overflow at ${page.url()}`);
}

async function checkKeyboardScroll(page, region) {
  // Use actual Tab navigation so a missing tabIndex fails the test.
  const focused = () => region.evaluate(el => el.matches(':focus'));
  for (let i = 0; i < 24 && !await focused(); i++) await page.keyboard.press('Tab');
  assert.ok(await focused(), 'Tab must reach the comparison table');
  const table = await region.elementHandle();
  assert.equal(await region.evaluate(el => el.scrollLeft), 0);
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(el => el.scrollLeft > 0, table);
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(el => el.scrollLeft === 0, table);
  assert.ok(await focused());
}

async function checkSpacing(region) {
  const candidate = region.getByRole('row').nth(1).getByRole('cell').nth(1);
  const actual = candidate.locator('dd').nth(1);
  assert.equal(await actual.innerText(), JSON.stringify(expected));
  // textContent alone preserves both spaces even when CSS collapses one.
  const widths = await actual.evaluate(element => {
    const text = element.firstChild;
    const start = text.data.indexOf('  ');
    const range = element.ownerDocument.createRange();
    return [start, start + 1].map(index => {
      range.setStart(text, index);
      range.setEnd(text, index + 1);
      return range.getBoundingClientRect().width;
    });
  });
  assert.ok(widths.every(width => width > 0), 'Both literal spaces must occupy visible width');
}

async function startWorkspace(t) {
  const uri = process.env.MONGODB_TEST_URI;
  assert.ok(uri, 'Set MONGODB_TEST_URI to a dedicated test database.');
  const name = 'verity_browser_' + randomUUID().replaceAll('-', '');
  const database = createDatabase(uri, name);
  let db, server, browser;
  t.after(async () => {
    try {
      await browser?.close();
      if (server?.listening) await new Promise(resolve => server.close(resolve));
      if (db?.databaseName === name) await db.dropDatabase();
    } finally {
      await database.close();
    }
  });

  db = await database.getDb();
  assert.equal(db.databaseName, name);
  const dist = fileURLToPath(new URL('../../client/dist/', import.meta.url));
  const api = createApp(database, createReportStore(database.getDb));
  server = express().use(express.static(dist)).use(api).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseURL = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH });
  const page = await browser.newPage({ baseURL, viewport, isMobile: true });
  page.setDefaultTimeout(5000);
  t.diagnostic(`Chromium ${browser.version()} at ${viewport.width} × ${viewport.height}`);
  return { page, baseURL, reports: db.collection('reports'), snapshots: db.collection('verifications') };
}

async function fillRuns(page) {
  const original = page.getByRole('group', { name: 'Original evidence' });
  const candidate = page.getByRole('group', { name: 'Candidate evidence' });
  await original.getByLabel('Revision').fill('before');
  await candidate.getByLabel('Revision').fill('after');
  await original.getByLabel('Dataset').fill('fixture');
  await original.getByLabel('Environment').fill('UTC');
  await page.getByRole('button', { name: /Copy original/ }).click();
  await original.getByLabel('Status').selectOption('fail');
  await original.getByLabel('Actual output', { exact: true }).fill('two spaces');
  await original.getByLabel('Failure reason').selectOption('reported-symptom');
  await original.getByLabel('Failure detail').fill('One space missing');
  await candidate.getByLabel('Status').selectOption('pass');
  return candidate.getByLabel('Actual output', { exact: true });
}

test('narrow report and review preserve spacing and keyboard scrolling after a 413 retry', async t => {
  const { page, baseURL, snapshots } = await startWorkspace(t);
  const created = await page.request.post('/api/reports', { data: {
    mode: 'manual', project, title: 'Exact spacing', observedProblem: 'One space missing',
    steps: ['Compare rendered output'], targetId: 'S1',
    scenarios: [{ id: 'S1', label: 'Spacing', input: 'sample', expected, assertionMode: 'exact', testReference: 'S1' }],
  } });
  assert.equal(created.status(), 201);
  const { report } = await created.json();
  await page.goto('/#/reports/' + report.id);
  await checkPageWidth(page);

  const output = await fillRuns(page);
  const submit = async () => {
    const response = page.waitForResponse(r => r.request().method() === 'POST' &&
      r.url() === baseURL + '/api/reports/' + report.id + '/verifications');
    await page.getByRole('button', { name: 'Save verification' }).click();
    return response;
  };
  // Simulate additional bytes in transit so the server's 413 path still runs
  // even though the form now blocks oversized submissions locally.
  await page.route('**/verifications', route => route.continue({
    postData: route.request().postData() + ' '.repeat(1024 * 1024),
  }), { times: 1 });
  const oversized = 'x'.repeat(256 * 1024 + 1);
  await output.fill(oversized);
  assert.equal((await submit()).status(), 413);
  await page.getByRole('alert').filter({ hasText: '1024 KiB' }).waitFor();
  assert.equal(await snapshots.countDocuments(), 0);
  assert.ok((await output.inputValue()) === oversized, 'Oversized draft must remain intact');
  await output.fill(expected);
  assert.equal((await submit()).status(), 201);
  const region = page.getByRole('region', { name: 'Scenario comparison table' });
  await region.waitFor();
  const records = await snapshots.find().toArray();
  assert.equal(records.length, 1);
  assert.equal(records[0].original.evidence.observations[0].actual, 'two spaces');
  assert.equal(records[0].candidate.evidence.observations[0].actual, expected);
  assert.equal(records[0].comparison.verdict, 'verified');
  await checkPageWidth(page);
  await checkSpacing(region);
  await checkKeyboardScroll(page, region);
});

test('pastel workspace replays without writes and reopens the saved result at phone and desktop widths', async t => {
  const { page, snapshots, reports } = await startWorkspace(t);
  const button = name => page.getByRole('button', { name, exact: true });
  const screenFits = async width => {
    await page.setViewportSize({ width, height: 844 });
    const dimensions = await page.locator('html').evaluate(el => [el.clientWidth, el.scrollWidth]);
    assert.deepEqual(dimensions, [width, width], 'Workspace must fit at ' + width + 'px');
  };
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await button('Motion off').waitFor();
  await button('Flip between September 30 and October 1').click();
  await page.getByText('OCTOBER', { exact: true }).waitFor();
  await screenFits(320);
  await button('Explore demo').click();
  const verdict = page.getByRole('heading', { name: 'Regression detected' });
  await verdict.waitFor();
  for (const width of [320, 390, 655, 743, 1280]) {
    await screenFits(width);
    const matrix = await page.getByRole('table').boundingBox();
    const inspector = await page.getByRole('complementary').boundingBox();
    if (width >= 655) assert.ok(matrix.x + matrix.width <= inspector.x, 'Side-by-side inspector');
    else assert.ok(matrix.y + matrix.height <= inspector.y, 'Stacked inspector');
  }
  await button('Original, S4, fail').focus();
  await page.keyboard.press('Enter');
  await page.getByText('S4 · Resolved').waitFor();
  await button('Changes only').click();
  assert.equal(await page.getByRole('row').count(), 3);
  await button('Motion off').click();
  await button('Replay fix').click();
  await page.getByText('Original filter', { exact: true }).waitFor();
  assert.equal(await button('Save snapshot').count(), 0);
  await verdict.waitFor();
  assert.ok(await button('Save snapshot').isDisabled());
  await page.getByText('S5 · Regression').waitFor();
  const verified = page.getByRole('heading', { name: 'Verified for recorded scenarios' });
  await verified.waitFor();
  assert.equal(await reports.countDocuments(), 0);
  assert.equal(await snapshots.countDocuments(), 0);
  await button('Save snapshot').click();
  const saved = page.getByRole('link', { name: 'Open saved snapshot' });
  await saved.waitFor();
  assert.equal(await snapshots.countDocuments(), 1);
  assert.equal(await reports.countDocuments(), 1);
  const record = await snapshots.findOne();
  assert.equal(record.demo.candidateVariant, 'correct');
  assert.equal(record.demo.endDate, '2026-09-30');
  const url = await saved.getAttribute('href');
  await button('Reset demo').click();
  await verdict.waitFor();
  await page.goto('/' + url);
  await verified.waitFor();
  assert.equal(await button('Replay fix').count(), 0);
  assert.equal(await button('Save snapshot').count(), 0);
  await screenFits(390);
  await page.getByText('Detailed evidence and test inputs').click();
  await page.getByText('S4 · Sep 30 at 15:00 · Target · Exact value').waitFor();
  await screenFits(390);
});

test('the calendar travels between the dashboard and review, with an instant reduced-motion path', async t => {
  const { page } = await startWorkspace(t);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 655, height: 824 });
  await page.goto('/');
  const button = name => page.getByRole('button', { name, exact: true });
  const size = () => page.locator('.calendar').evaluate(el => el.offsetWidth);
  const full = await size();
  // Observe the animation itself, not just the two static endpoints.
  await page.evaluate(() => {
    globalThis.calendarTransitions = [];
    globalThis.document.addEventListener('animationstart', event => {
      if (event.pseudoElement === '::view-transition-group(calendar)') {
        globalThis.calendarTransitions.push(event.animationName);
      }
    });
  });
  await button('Explore demo').click();
  await page.getByText('Regression detected').waitFor();
  await page.waitForFunction(() => globalThis.calendarTransitions.length === 1);
  assert.ok(await size() < full / 2);
  await button('Back to workspace').click();
  await page.waitForFunction(() => globalThis.calendarTransitions.length === 2);
  assert.equal(await size(), full);
  await button('Motion on').click();
  await button('Explore demo').click();
  await page.getByText('Regression detected').waitFor();
  assert.equal(await page.evaluate(() => globalThis.calendarTransitions.length), 2);
  await page.getByRole('radio', { name: 'Correct fix' }).check();
  await page.getByText('Verified for recorded scenarios').waitFor();
});

test('returning from a demo save refreshes history without losing a manual draft', async t => {
  const { page, snapshots } = await startWorkspace(t);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const button = name => page.getByRole('button', { name, exact: true });
  await page.goto('/');
  await button('Explore demo').click();
  await button('Save snapshot').click();
  const saved = page.getByRole('link', { name: 'Open saved snapshot' });
  await saved.waitFor();
  const first = await snapshots.findOne();
  await page.goto('/#/reports/' + first.reportId);
  const revision = page.getByLabel('Revision', { exact: true }).first();
  await revision.fill('work in progress');
  const history = page.locator('a[href^="#/verifications/"]');
  assert.equal(await history.count(), 1);
  await button('Explore demo').click();
  await page.getByRole('radio', { name: 'Correct fix' }).check();
  await button('Save snapshot').click();
  await saved.waitFor();
  const href = await saved.getAttribute('href');
  await button('Back to workspace').click();
  await page.locator(`a[href="${href}"]`).waitFor();
  assert.equal(await history.count(), 2);
  assert.equal(await revision.inputValue(), 'work in progress');
  const reports = page.getByRole('link', { name: 'Reports', exact: true });
  page.once('dialog', dialog => dialog.dismiss());
  await reports.click();
  assert.equal(await revision.inputValue(), 'work in progress');
  page.once('dialog', dialog => dialog.accept());
  await reports.click();
  await page.getByRole('heading', { name: 'Saved reports' }).waitFor();
});

test('page through both histories by keyboard and recover an older pending snapshot', async t => {
  const { page } = await startWorkspace(t);
  const button = name => page.getByRole('button', { name, exact: true });
  const create = async (url, data, headers) => {
    const response = await page.request.post(url, { data, headers });
    assert.equal(response.status(), 201);
    return response.json();
  };
  const { report } = await create('/api/reports', { mode: 'demo', endDate: '2026-09-01' });
  const path = '/api/reports/' + report.id + '/verifications';
  const { verification } = await create(path, { mode: 'demo', candidateVariant: 'incomplete' },
    { 'Idempotency-Key': randomUUID(), 'Verity-Recovery': 'pending' });
  for (let day = 2; day <= 26; day++) {
    await create('/api/reports', { mode: 'demo', endDate: '2026-09-' + String(day).padStart(2, '0') });
    await create(path, { mode: 'demo', candidateVariant: 'correct' });
  }
  await page.goto('/');
  for (const [kind, id] of [['reports', report.id], ['verifications', verification.id]]) {
    const more = button('Load more ' + kind);
    await more.waitFor();
    const links = page.locator(`a[href^="#/${kind}/"]`);
    assert.equal(await links.count(), 25);
    await more.focus();
    await page.keyboard.press('Enter');
    await more.waitFor({ state: 'detached' });
    assert.equal(await links.count(), 26);
    const oldest = page.locator(`a[href="#/${kind}/${id}"]`);
    await oldest.and(page.locator(':focus')).waitFor();
    assert.equal(await page.locator('html').evaluate(root => root.scrollWidth), viewport.width);
    if (kind === 'reports') await oldest.click();
  }
  await button('Pending only').click();
  await button('Show all').waitFor();
  assert.equal(await page.locator('a[href^="#/verifications/"]').count(), 1);
  await button('Confirm save').click();
  await page.getByText('Save confirmed').waitFor();
  await button('Show all').click();
  await button('Pending only').click();
  await page.getByText('No saves awaiting confirmation.').waitFor();
});
