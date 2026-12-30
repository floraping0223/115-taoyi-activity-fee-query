const assert = require('node:assert/strict');
const { chromium } = require('C:/Users/USER/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');

async function nextRequest(queue) {
  for (let i = 0; i < 200; i++) {
    if (queue.length) return queue.shift();
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw new Error('No snapshot request');
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe' });
  try {
    for (const mode of ['admin', 'checkin']) {
      const page = await browser.newPage();
      const queue = [];
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('https://script.google.com/**', route => {
        const url = new URL(route.request().url());
        assert.equal(url.searchParams.get('action'), 'snapshot', 'Switching months must only read data');
        queue.push({ route, url });
      });
      const suffix = mode === 'admin' ? '' : 'checkin/';
      await page.goto(`file:///C:/Users/USER/Documents/528/attendance/${suffix}index.html`, { waitUntil: 'domcontentloaded' });
      const initial = await nextRequest(queue);
      assert.equal(initial.url.searchParams.get('eventId'), mode === 'admin' ? '01' : null);
      const fixture = await page.evaluate(() => ({ members: state.members, events: state.events.map(event => ({ ...event, onsiteOpen: true })) }));
      const child = fixture.members.find(member => member.role === '孩子' && member.group === '小蟻');
      async function reply(request, eventId, status) {
        const payload = { ok: true, scope: 'current', currentEventId: eventId, ...fixture,
          familyReplies: [{ eventId, memberId: child.id, familyId: child.familyId, expected: '全天出席' }],
          workAssignments: [], checkinReplies: [{ eventId, memberId: child.id, familyId: child.familyId, group: '小蟻', squad: child.squad, status, am: status === '出席', pm: status === '出席', period: '全場', recorder: '測試', submittedAt: '2026-01-01T00:00:00Z' }] };
        await request.route.fulfill({ contentType: 'application/javascript', body: `${request.url.searchParams.get('callback')}(${JSON.stringify(payload)});` });
      }
      const initialEvent = mode === 'admin' ? '01' : '05';
      await reply(initial, initialEvent, '出席');
      await page.waitForFunction(id => backendSnapshotLoaded && state.currentEventId === id, initialEvent);
      const selector = mode === 'admin' ? '#eventSelect' : '#publicEventSelect';
      await page.selectOption(selector, '01');
      const august = await nextRequest(queue);
      assert.equal(august.url.searchParams.get('eventId'), '01');
      assert.equal(await page.evaluate(() => backendSnapshotLoaded), false);
      await page.selectOption(selector, '02');
      const september = await nextRequest(queue);
      assert.equal(september.url.searchParams.get('eventId'), '02');
      await reply(september, '02', '出席');
      await page.waitForFunction(() => backendSnapshotLoaded && state.currentEventId === '02');
      await reply(august, '01', '未到');
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => state.currentEventId), '02', 'Late response must not change selected event');
      assert.equal(await page.evaluate(id => getRecord(id, '02').status, child.id), '出席');
      await page.evaluate(() => { window.refreshTest = loadBackendSnapshotFromGoogle({ refresh: true }); });
      const refresh = await nextRequest(queue);
      assert.equal(refresh.url.searchParams.get('eventId'), '02');
      await reply(refresh, '02', '未到');
      await page.evaluate(() => window.refreshTest);
      assert.equal(await page.evaluate(id => getRecord(id, '02').status, child.id), '未到');
      await page.evaluate(() => {
        currentEvent().onsiteOpen = false;
        activeView = 'checkin';
        activeEntrance = '小蟻';
        activeSquad = '全部';
        render();
      });
      assert.match(await page.locator('#checkinRecorderPanel').innerText(), /僅供查閱/);
      assert.ok(await page.locator('#checkinList .person-card').count() > 0, 'Closed event records remain visible');
      assert.equal(await page.locator('#checkinList .status-actions button:enabled').count(), 0);
      assert.equal(await page.locator('#checkinSubmitPanel button').count(), 0);
      assert.equal(await page.locator('#guestForm').isVisible(), false);
      assert.deepEqual(errors, []);
      console.log(`${mode}: initial event, selected-month loading, late-response protection, refreshed records, closed-event read-only passed`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
