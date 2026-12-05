import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const edgePaths = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
];
const executablePath = edgePaths.find((candidate) => existsSync(candidate));
if (!executablePath) throw new Error('未找到本机 Edge 或 Chrome，无法运行端到端测试。');

const port = 4173;
const base = `http://127.0.0.1:${port}`;
const shots = path.join(root, '.shots');
const artifacts = path.join(root, 'test-results');
mkdirSync(shots, { recursive: true });
mkdirSync(artifacts, { recursive: true });

const server = spawn(
  process.execPath,
  [path.join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(port)],
  { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] },
);
let serverLog = '';
server.stdout.on('data', (chunk) => (serverLog += chunk.toString()));
server.stderr.on('data', (chunk) => (serverLog += chunk.toString()));

async function waitForServer() {
  for (let i = 0; i < 80; i += 1) {
    try {
      const response = await fetch(base);
      if (response.ok) return;
    } catch {
      /* server is still starting */
    }
    await sleep(150);
  }
  throw new Error(`预览服务器未能启动。\n${serverLog}`);
}

async function waitForCondition(check, message, timeout = 6000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await check()) return;
    await sleep(80);
  }
  throw new Error(`等待超时：${message}`);
}

async function newPage(browser, options = {}) {
  const context = await browser.newContext({
    viewport: options.viewport ?? { width: 1440, height: 900 },
    colorScheme: options.colorScheme ?? 'light',
    locale: 'zh-CN',
    acceptDownloads: true,
  });
  if (options.clockOffsetMs) {
    // 把页面内的 Date 整体平移，使依赖日期/午夜边界的用例不随真实运行时刻变化。
    await context.addInitScript((offset) => {
      const RealDate = Date;
      const shiftedNow = () => RealDate.now() + offset;
      class ShiftedDate extends RealDate {
        constructor(...args) {
          if (args.length === 0) super(shiftedNow());
          else super(...args);
        }
        static now() {
          return shiftedNow();
        }
      }
      window.Date = ShiftedDate;
    }, options.clockOffsetMs);
  }
  const page = await context.newPage();
  const consoleErrors = [];
  const failedResponses = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`);
  });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.locator('.shell').waitFor({ timeout: 12000 });
  return { context, page, consoleErrors, failedResponses };
}

async function readData(page) {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('focusflow', 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('app', 'readonly');
          const get = tx.objectStore('app').get('data');
          get.onerror = () => reject(get.error);
          get.onsuccess = () => resolve(get.result ?? null);
        };
      }),
  );
}

async function installClockControl(page) {
  await page.evaluate(() => {
    if (window.__focusflowAdvanceClock) return;
    const realNow = Date.now.bind(Date);
    let offset = 0;
    window.__focusflowAdvanceClock = (milliseconds) => {
      offset += milliseconds;
    };
    Date.now = () => realNow() + offset;
  });
}

async function advanceClock(page, milliseconds) {
  await installClockControl(page);
  await page.evaluate((value) => window.__focusflowAdvanceClock(value), milliseconds);
}

async function waitForPhase(page, title) {
  await waitForCondition(
    async () => (await page.locator('.timer-head h2').textContent())?.includes(title),
    `计时阶段变为「${title}」`,
  );
}

async function sideNav(page, label) {
  await page.locator('.nav').filter({ hasText: label }).click();
}

function localDateKey(offsetDays = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

async function addTask(page, title, estimate = 2) {
  await sideNav(page, '日历');
  await page.getByRole('button', { name: /添加任务/ }).click();
  await page.getByLabel('任务名称').fill(title);
  await page.getByLabel('预计番茄').fill(String(estimate));
  await page.getByRole('dialog').getByLabel('优先级').selectOption('high');
  assert.equal(
    await page.getByLabel('截止日期').inputValue(),
    localDateKey(),
    '新增任务默认截止到日历选中的今天',
  );
  await page.getByRole('button', { name: '保存任务' }).click();
  await page.locator('.task-row').filter({ hasText: title }).waitFor();
}

async function completeCurrentFocus(page, minutes = 25) {
  await page.locator('.controls .btn.primary').click();
  await waitForCondition(
    async () => (await page.locator('.pill').textContent())?.includes('正在专注'),
    '计时器进入运行状态',
  );
  await sleep(120);
  await advanceClock(page, (minutes * 60 + 3) * 1000);
}

const results = [];
async function test(name, fn) {
  const started = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - started });
    console.log(`PASS  ${name} (${Date.now() - started}ms)`);
  } catch (error) {
    results.push({ name, ok: false, ms: Date.now() - started, error });
    console.error(`FAIL  ${name}`);
    console.error(error);
  }
}

let browser;
try {
  await waitForServer();
  browser = await chromium.launch({ executablePath, headless: true });

  await test('首次加载无控制台错误，存储职责正确', async () => {
    const { context, page, consoleErrors, failedResponses } = await newPage(browser);
    try {
      await sleep(650);
      assert.equal(await page.locator('.loading-screen').count(), 0);
      assert.equal(await page.locator('.shell').count(), 1);
      assert.match(await page.locator('.digits b').textContent(), /25:00/);
      const storage = await page.evaluate(() => ({
        keys: Object.keys(localStorage),
        hasDb: typeof indexedDB !== 'undefined',
      }));
      assert.ok(storage.hasDb);
      assert.ok(storage.keys.includes('focusflow:settings:v2'), '应缓存轻量设置');
      assert.ok(!storage.keys.includes('focusflow:data:v2'), '完整数据不应镜像到 localStorage');
      assert.ok(await readData(page), 'IndexedDB 应保存核心数据');
      assert.deepEqual(consoleErrors, []);
      assert.deepEqual(failedResponses, []);
      await page.screenshot({ path: path.join(shots, 'e2e-home-desktop-light.png'), fullPage: true });
    } finally {
      await context.close();
    }
  });

  await test('开始、刷新恢复、暂停、继续、重置与跳过', async () => {
    const { context, page } = await newPage(browser);
    try {
      await page.locator('.controls .btn.primary').click();
      await waitForCondition(
        async () => (await page.locator('.pill').textContent())?.includes('正在专注'),
        '开始专注',
      );
      await sleep(1200);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('.shell').waitFor({ timeout: 12000 });
      assert.match(await page.locator('.pill').textContent(), /正在专注/);
      const runningText = (await page.locator('.digits b').textContent()) ?? '';
      assert.notEqual(runningText.trim(), '25:00', '刷新后应继续按绝对时间倒计时');

      await page.locator('.controls .btn.primary').click();
      assert.match(await page.locator('.pill').textContent(), /已暂停/);
      await page.locator('.controls .btn.primary').click();
      assert.match(await page.locator('.pill').textContent(), /正在专注/);

      await page.getByRole('button', { name: '重置本轮' }).click();
      assert.match(await page.locator('.pill').textContent(), /准备开始/);
      assert.match(await page.locator('.digits b').textContent(), /25:00/);

      await page.getByRole('button', { name: /跳过/ }).click();
      await waitForPhase(page, '短暂休息');
      assert.match(await page.locator('.digits b').textContent(), /05:00/);
    } finally {
      await context.close();
    }
  });

  await test('自然完成计时、记录专注并四轮后进入长休息', async () => {
    // 固定到当天中午启动：四轮共 100 分钟的模拟计时不会跨过午夜，避免轮次按设计清零。
    const noon = new Date();
    noon.setHours(12, 0, 0, 0);
    const { context, page } = await newPage(browser, {
      clockOffsetMs: noon.getTime() - Date.now(),
    });
    try {
      for (let round = 1; round <= 4; round += 1) {
        if (round > 1) {
          await page.getByRole('button', { name: /跳过/ }).click();
          await waitForPhase(page, '专注时刻');
        }
        await completeCurrentFocus(page);
        await waitForPhase(page, round === 4 ? '好好放松' : '短暂休息');
        if (round < 4) {
          assert.match(await page.locator('.rounds span').textContent(), new RegExp(`已完成 ${round}/4`));
        }
      }
      await sleep(450);
      const data = await readData(page);
      assert.equal(data.sessions.length, 4);
      assert.equal(data.timer.phase, 'long');
      assert.equal(data.timer.round, 4);
      assert.equal(data.sessions.reduce((sum, item) => sum + item.minutes, 0), 100);

      await page.locator('.controls .btn.primary').click();
      await sleep(100);
      await advanceClock(page, (15 * 60 + 3) * 1000);
      await waitForPhase(page, '专注时刻');
      await sleep(450);
      const afterLong = await readData(page);
      assert.equal(afterLong.timer.round, 0);
    } finally {
      await context.close();
    }
  });

  await test('任务新增、编辑、关联番茄、完成与确认删除', async () => {
    const { context, page } = await newPage(browser);
    try {
      await addTask(page, '线性代数复习', 2);
      await page.getByRole('button', { name: '编辑任务' }).click();
      await page.getByLabel('任务名称').fill('线性代数复习（修订）');
      await page.getByRole('button', { name: '保存任务' }).click();
      await page.locator('.task-row').filter({ hasText: '线性代数复习（修订）' }).waitFor();
      await page.screenshot({ path: path.join(shots, 'e2e-tasks.png'), fullPage: true });

      await page.getByRole('button', { name: '设为当前专注任务' }).click();
      await page.locator('.welcome').waitFor();
      await completeCurrentFocus(page);
      await waitForPhase(page, '短暂休息');
      await sleep(450);
      const data = await readData(page);
      const task = data.tasks.find((item) => item.title === '线性代数复习（修订）');
      assert.ok(task);
      assert.equal(task.completed, 1);
      assert.equal(task.minutes, 25);
      assert.equal(data.sessions[0].taskId, task.id);

      await sideNav(page, '日历');
      const row = page.locator('.task-row').filter({ hasText: '线性代数复习（修订）' });
      assert.match(await row.locator('.task-pom span').textContent(), /1\/2/);

      // 完成第二个番茄后，首页应进入「任务已完成」状态，而不是继续允许开始新的番茄
      await sideNav(page, '首页');
      await page.locator('.controls .btn.ghost').click();
      await sleep(250);
      await completeCurrentFocus(page);
      await waitForPhase(page, '短暂休息');
      await page.locator('.controls .btn.ghost').click();
      await waitForCondition(
        async () => ((await page.locator('.pill').innerText()) ?? '').includes('任务已完成'),
        '关联任务番茄完成后进入「任务已完成」状态',
      );
      assert.match(await page.locator('.timer-head h2').innerText(), /任务已完成/);
      assert.match(await page.locator('.controls .btn.primary').innerText(), /完成任务/);
      await page.screenshot({ path: path.join(shots, 'e2e-task-done.png'), fullPage: true });

      await page.locator('.controls .btn.primary').click();
      await waitForCondition(
        async () => (await page.getByLabel('将番茄关联到任务').inputValue()) === '',
        '任务完成后解除与计时器的关联',
      );
      const options = await page.getByLabel('将番茄关联到任务').locator('option').allInnerTexts();
      assert.ok(!options.includes('线性代数复习（修订）'), '已完成任务不应出现在关联下拉中');

      await sideNav(page, '日历');
      assert.ok((await row.getAttribute('class'))?.includes('done'));
      assert.equal(await row.getByRole('button', { name: '设为当前专注任务' }).isDisabled(), true);

      // 取消完成后应重新允许关联计时
      await row.getByRole('button', { name: /标记 线性代数复习/ }).click();
      await sleep(250);
      assert.equal(await row.getByRole('button', { name: '设为当前专注任务' }).isDisabled(), false);

      await row.getByRole('button', { name: '删除任务' }).click();
      const confirmDialog = page.getByRole('dialog', { name: '删除任务' });
      await confirmDialog.getByRole('button', { name: '删除任务' }).click();
      await waitForCondition(async () => (await page.locator('.task-row').count()) === 0, '任务被删除');
    } finally {
      await context.close();
    }
  });

  await test('重置清除当前任务的番茄进度', async () => {
    const { context, page } = await newPage(browser);
    try {
      await addTask(page, '重置测试', 2);
      await page.getByRole('button', { name: '设为当前专注任务' }).click();
      await sleep(300);
      await completeCurrentFocus(page);
      await sleep(450);

      assert.match(await page.locator('.rounds span').innerText(), /第 2 个番茄 · 共 2 个/);
      assert.equal(await page.locator('.rounds i.filled').count(), 1);

      await page.getByRole('button', { name: '重置本轮' }).click();
      const dialog = page.getByRole('dialog', { name: '重置本轮专注' });
      await dialog.getByRole('button', { name: '重置' }).click();
      await sleep(450);

      const after = await readData(page);
      assert.equal(after.tasks.find((task) => task.title === '重置测试')?.completed, 0, '任务番茄进度清零');
      assert.equal(after.sessions.length, 1, '专注历史仍保留');
      assert.equal(after.timer.round, 0);
      assert.match(await page.locator('.rounds span').innerText(), /第 1 个番茄 · 共 2 个/);
      assert.equal(await page.locator('.rounds i.filled').count(), 0);
    } finally {
      await context.close();
    }
  });

  await test('专注归属在计时中不会被切换任务搬走', async () => {
    const { context, page } = await newPage(browser);
    try {
      await addTask(page, '背单词', 5);
      await addTask(page, '数学', 2);
      await sideNav(page, '首页');
      await sleep(450);
      const start = await readData(page);
      const words = start.tasks.find((item) => item.title === '背单词');
      const math = start.tasks.find((item) => item.title === '数学');
      assert.ok(words && math);

      await page.getByLabel('将番茄关联到任务').selectOption(words.id);
      await sleep(200);
      await completeCurrentFocus(page, 1);
      await sleep(500);

      const select = page.getByLabel('将番茄关联到任务');
      assert.equal(await select.isDisabled(), true, '专注进行中不允许中途换任务');
      const running = await readData(page);
      assert.equal(running.timer.focusTaskId, words.id, '开始时应锁定归属任务');
      assert.match(await page.locator('.associate-meta').innerText(), /本次已锁定/);

      // 日历右侧任务面板的 ▶ 在专注中应被拒绝，不能把已过去的分钟改记到别的任务
      await sideNav(page, '日历');
      await page
        .locator('.task-row')
        .filter({ hasText: '数学' })
        .getByRole('button', { name: '设为当前专注任务' })
        .click();
      await page.getByText(/专注进行中，本次时长已计入「背单词」/).waitFor({ timeout: 4000 });
      const blocked = await readData(page);
      assert.equal(blocked.timer.activeTaskId, words.id, '专注中切换任务应被拒绝');

      // 跑满整个番茄后，session 与 task.minutes 都应记在背单词上
      await sideNav(page, '首页');
      await sleep(200);
      await advanceClock(page, 25 * 60 * 1000);
      await waitForPhase(page, '短暂休息');
      await sleep(450);
      const done = await readData(page);
      const wordsAfter = done.tasks.find((item) => item.id === words.id);
      const mathAfter = done.tasks.find((item) => item.id === math.id);
      assert.equal(done.sessions[0].taskId, words.id);
      assert.equal(wordsAfter.minutes, 25);
      assert.equal(mathAfter.minutes, 0);
      assert.equal(done.timer.focusTaskId, null, '番茄结束后解除锁定');

      // 休息阶段允许先选好下一轮的任务，下一轮再锁定新的归属
      assert.equal(await page.getByLabel('将番茄关联到任务').isDisabled(), false);
      await page.getByLabel('将番茄关联到任务').selectOption(math.id);
      await sleep(250);
      assert.equal((await readData(page)).timer.activeTaskId, math.id);
    } finally {
      await context.close();
    }
  });

  await test('日历月视图与日程完整 CRUD', async () => {
    const { context, page } = await newPage(browser);
    try {
      await sideNav(page, '日历');
      const now = new Date();
      const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      assert.equal(
        await page.locator('.cal-day[data-date]').count(),
        daysInMonth,
        '月视图只渲染当月日期',
      );
      assert.equal(
        (daysInMonth + (await page.locator('.cal-day.blank').count())) % 7,
        0,
        '空白占位补齐整行',
      );

      // 只保留月视图：周/日视图入口彻底移除
      assert.equal(await page.locator('.view-tab').count(), 0, '不应再有视图切换按钮');
      assert.equal(await page.getByRole('button', { name: '周视图' }).count(), 0);
      assert.equal(await page.getByRole('button', { name: '日视图' }).count(), 0);

      await page.getByRole('button', { name: /新建日程/ }).click();
      await page.getByLabel('日程名称').fill('高等数学复习');
      await page.getByLabel('备注').fill('第三章与习题');
      await page.getByRole('button', { name: '保存日程' }).click();
      const chip = page.locator('.event-chip').filter({ hasText: '高等数学复习' });
      await chip.waitFor();

      await chip.click();
      await page.getByLabel('日程名称').fill('高等数学复习（完成）');
      await page.getByRole('button', { name: '保存日程' }).click();
      const renamed = page.locator('.event-chip').filter({ hasText: '高等数学复习（完成）' });
      await renamed.waitFor();

      // 月视图里通过右侧「当天」面板完成日程
      await page.locator('.day-panel .upcoming').getByRole('button', { name: '标记为已完成' }).click();
      await sleep(250);
      const markedDone = await readData(page);
      assert.equal(markedDone.events[0].done, true);

      await renamed.click();
      await page.getByRole('button', { name: '删除日程' }).click();
      await page
        .getByRole('dialog', { name: '删除日程' })
        .getByRole('button', { name: '删除日程' })
        .click();
      await waitForCondition(async () => (await page.locator('.event-chip').count()) === 0, '日程被删除');
    } finally {
      await context.close();
    }
  });

  await test('日历按天查看任务：点选日期只看当天任务', async () => {
    const { context, page } = await newPage(browser);
    try {
      await sideNav(page, '日历');
      const today = localDateKey();
      const tomorrow = localDateKey(1);

      await page.locator(`.cal-day[data-date="${today}"]`).click();
      await page.getByRole('button', { name: /添加任务/ }).click();
      await page.getByLabel('任务名称').fill('今天的计划');
      assert.equal(await page.getByLabel('截止日期').inputValue(), today);
      await page.getByRole('button', { name: '保存任务' }).click();
      await page.locator('.task-row').filter({ hasText: '今天的计划' }).waitFor();

      // 换到明天：右侧只显示明天，今天的任务不应该出现
      await page.locator(`.cal-day[data-date="${tomorrow}"]`).click();
      await page.getByText('这一天还没有任务。').waitFor();
      assert.equal(await page.locator('.task-row').filter({ hasText: '今天的计划' }).count(), 0);

      await page.getByRole('button', { name: /添加任务/ }).click();
      await page.getByLabel('任务名称').fill('明天的计划');
      await page.getByRole('button', { name: '保存任务' }).click();
      await page.locator('.task-row').filter({ hasText: '明天的计划' }).waitFor();

      // 回到今天：只看到今天的任务，月格上显示任务数
      await page.locator(`.cal-day[data-date="${today}"]`).click();
      await page.locator('.task-row').filter({ hasText: '今天的计划' }).waitFor();
      assert.equal(await page.locator('.task-row').filter({ hasText: '明天的计划' }).count(), 0);
      assert.match(await page.locator(`.cal-day[data-date="${today}"] .cal-task-count`).innerText(), /1/);

      // 未安排日期的任务进入收件箱，可一键安排到选中日期
      await page.getByRole('button', { name: /添加任务/ }).click();
      await page.getByLabel('任务名称').fill('还没排期');
      await page.getByLabel('截止日期').fill('');
      await page.getByRole('button', { name: '保存任务' }).click();
      const inbox = page.locator('.inbox-row').filter({ hasText: '还没排期' });
      await inbox.waitFor();
      await inbox.getByRole('button', { name: '安排到这一天' }).click();
      await page.locator('.task-row').filter({ hasText: '还没排期' }).waitFor();
      await sleep(400);
      const arranged = await readData(page);
      assert.equal(arranged.tasks.find((task) => task.title === '还没排期')?.due, today);

      const calendarBadge = page.locator('.nav').filter({ hasText: '日历' }).locator('i');
      assert.equal(await calendarBadge.innerText(), '2', '日历角标只统计当天未完成任务');

      // 首页「接下来要做」只列当天任务，明天的任务不应出现
      await sideNav(page, '首页');
      await page.locator('.preview-row').first().waitFor();
      const previewTitles = await page.locator('.preview-title').allInnerTexts();
      assert.ok(previewTitles.includes('今天的计划'), '首页应显示今天任务');
      assert.ok(previewTitles.includes('还没排期'), '已安排到今天的任务应显示');
      assert.ok(!previewTitles.includes('明天的计划'), '首页不应显示其他日期的任务');

      const associateOptions = await page.getByLabel('将番茄关联到任务').locator('option').allInnerTexts();
      assert.ok(associateOptions.includes('今天的计划'), '关联下拉应显示今天任务');
      assert.ok(associateOptions.includes('还没排期'), '已安排到今天的任务应出现在关联下拉');
      assert.ok(!associateOptions.includes('明天的计划'), '关联下拉不应显示其他日期的任务');
    } finally {
      await context.close();
    }
  });

  await test('逾期任务不能关联为当前专注任务', async () => {
    const { context, page } = await newPage(browser);
    try {
      await sideNav(page, '日历');
      const yesterdayDate = new Date();
      yesterdayDate.setDate(yesterdayDate.getDate() - 1);
      if (yesterdayDate.getMonth() !== new Date().getMonth()) {
        await page.getByRole('button', { name: '上一段' }).click();
      }
      const yesterday = localDateKey(-1);
      await page.locator(`.cal-day[data-date="${yesterday}"]`).click();
      await page.getByRole('button', { name: /添加任务/ }).click();
      await page.getByLabel('任务名称').fill('高数补做');
      assert.equal(await page.getByLabel('截止日期').inputValue(), yesterday);
      await page.getByRole('button', { name: '保存任务' }).click();

      const row = page.locator('.task-row').filter({ hasText: '高数补做' });
      await row.waitFor();
      assert.equal(
        await row.getByRole('button', { name: '完成 高数补做' }).isDisabled(),
        true,
        '逾期任务不能手动修改完成状态',
      );
      assert.equal(
        await page.locator('.nav').filter({ hasText: '日历' }).locator('i').count(),
        0,
        '日历角标不统计逾期任务',
      );
      await row.getByRole('button', { name: '设为当前专注任务' }).click();
      await page.getByText('不能关联已逾期任务。').waitFor();

      const afterClick = await readData(page);
      assert.equal(afterClick.timer.activeTaskId, '', '逾期任务不应被关联到计时器');
      assert.ok(await page.locator('.cal-toolbar').isVisible(), '仍停留在日历页');
    } finally {
      await context.close();
    }
  });

  await test('统计页按月查看每日专注', async () => {
    const { context, page } = await newPage(browser);
    try {
      await addTask(page, '月度专注', 1);
      await sideNav(page, '首页');
      await sleep(300);
      await completeCurrentFocus(page, 1);
      await sleep(500);
      await sideNav(page, '统计');
      await sleep(300);

      const now = new Date();
      const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      assert.equal(await page.locator('.chart').count(), 1, '只保留一张日专注图');
      assert.match(
        await page.locator('.chart-month b').innerText(),
        new RegExp(`${now.getFullYear()}年${now.getMonth() + 1}月`),
        '默认显示当前月份',
      );
      assert.equal(await page.locator('.chart .bar-col').count(), days, '当前月每天一列');

      await page.getByRole('button', { name: '上一个月' }).click();
      const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const prevDays = new Date(prev.getFullYear(), prev.getMonth() + 1, 0).getDate();
      assert.match(
        await page.locator('.chart-month b').innerText(),
        new RegExp(`${prev.getFullYear()}年${prev.getMonth() + 1}月`),
      );
      assert.equal(await page.locator('.chart .bar-col').count(), prevDays, '切换后按该月天数渲染');

      await page.getByRole('button', { name: '下一个月' }).click();
      assert.equal(await page.locator('.chart .bar-col').count(), days);
    } finally {
      await context.close();
    }
  });

  await test('JSON 备份恢复，CSV / ICS 入口已彻底移除', async () => {
    const { context, page } = await newPage(browser);
    try {
      await addTask(page, '备份测试任务', 1);
      await page.getByRole('button', { name: '设为当前专注任务' }).click();
      await completeCurrentFocus(page);
      await waitForPhase(page, '短暂休息');
      await sleep(400);

      await sideNav(page, '日历');
      await page.getByRole('button', { name: /新建日程/ }).click();
      await page.getByLabel('日程名称').fill('备份测试日程');
      await page.getByRole('button', { name: '保存日程' }).click();
      await page.screenshot({ path: path.join(shots, 'e2e-calendar.png'), fullPage: true });
      assert.equal(await page.getByRole('button', { name: /导出 ICS|导入 ICS/ }).count(), 0);
      assert.equal(await page.locator('input[accept*=".ics"]').count(), 0);

      await sideNav(page, '统计');
      await page.screenshot({ path: path.join(shots, 'e2e-stats.png'), fullPage: true });
      assert.equal(await page.getByRole('button', { name: /导出 CSV/ }).count(), 0);

      await sideNav(page, '设置');
      await page.screenshot({ path: path.join(shots, 'e2e-settings.png'), fullPage: true });
      assert.equal(await page.getByRole('button', { name: /导出 CSV|导出 ICS/ }).count(), 0);
      const jsonDownloadPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: /导出 JSON 备份/ }).click();
      const jsonDownload = await jsonDownloadPromise;
      const jsonPath = path.join(artifacts, 'backup.json');
      await jsonDownload.saveAs(jsonPath);
      const backup = JSON.parse(readFileSync(jsonPath, 'utf8'));
      assert.equal(backup.tasks.length, 1);
      assert.equal(backup.events.length, 1);
      assert.equal(backup.sessions.length, 1);

      await addTask(page, '恢复时应被移除', 1);
      await sideNav(page, '设置');
      await page.locator('input[type="file"][accept*=".json"]').setInputFiles(jsonPath);
      await page
        .getByRole('dialog', { name: '恢复备份' })
        .getByRole('button', { name: '恢复备份' })
        .click();
      await sideNav(page, '日历');
      await page.locator('.task-row').filter({ hasText: '备份测试任务' }).waitFor();
      assert.equal(await page.locator('.task-row').filter({ hasText: '恢复时应被移除' }).count(), 0);
    } finally {
      await context.close();
    }
  });

  await test('主题持久化、专注模式与移动端布局', async () => {
    const { context, page } = await newPage(browser);
    try {
      await page.getByRole('button', { name: '切换到深色主题' }).click();
      await waitForCondition(
        async () => (await page.locator('html').getAttribute('data-theme')) === 'dark',
        '切换深色主题',
      );
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('.shell').waitFor({ timeout: 12000 });
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
      await page.screenshot({ path: path.join(shots, 'e2e-home-desktop-dark.png'), fullPage: true });

      await page.getByRole('button', { name: /专注模式/ }).click();
      await page.locator('.shell.focus-mode').waitFor();
      assert.equal(await page.locator('.sidebar').count(), 0);
      await page.screenshot({ path: path.join(shots, 'e2e-focus-mode.png') });
      await page.getByRole('button', { name: '退出专注模式' }).click();
      await page.locator('.shell.focus-mode').waitFor({ state: 'detached' });

      await page.setViewportSize({ width: 390, height: 844 });
      await sleep(250);
      await sideNav(page, '首页');
      await page.screenshot({ path: path.join(shots, 'e2e-home-mobile.png'), fullPage: true });
      assert.equal(await page.locator('nav .nav').count(), 4);

      await sideNav(page, '设置');
      await page.getByRole('switch', { name: '桌面通知' }).click();
      await waitForCondition(
        async () => (await page.locator('.toast').count()) > 0,
        '通知权限结果提示',
        5000,
      );
      await page.screenshot({ path: path.join(shots, 'e2e-settings-mobile-dark.png'), fullPage: true });
      const permission = await page.evaluate(() =>
        'Notification' in window ? Notification.permission : 'unsupported',
      );
      await sleep(350);
      const settingsData = await readData(page);
      if (permission === 'granted') {
        assert.equal(settingsData.settings.notifications, true);
      } else {
        assert.equal(settingsData.settings.notifications, false);
      }
    } finally {
      await context.close();
    }
  });

  await test('生产构建首次访问后可断网重载', async () => {
    const { context, page } = await newPage(browser);
    try {
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      await waitForCondition(
        async () => (await page.evaluate(() => Boolean(navigator.serviceWorker.controller))),
        '服务工作线程接管页面',
        8000,
      );
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('.shell').waitFor({ timeout: 12000 });
      assert.match(await page.title(), /FocusFlow/);
      assert.equal(await page.locator('.loading-screen').count(), 0);
    } finally {
      await context.close();
    }
  });

  await test('跨天后「今日」数据自动归零', async () => {
    const { context, page } = await newPage(browser);
    try {
      await addTask(page, '昨天的任务', 1);
      await page.getByRole('button', { name: '设为当前专注任务' }).click();
      await page.locator('.welcome').waitFor();

      // 只把页面里的 Date.now 拨回昨天：这一轮番茄与任务完成时间都落在昨天。
      await advanceClock(page, -24 * 60 * 60 * 1000);
      // 通知计时器把内部 now 同步到拨回后的时间，否则它会以为这一轮已经结束。
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await sleep(150);
      await completeCurrentFocus(page);
      await waitForPhase(page, '短暂休息');

      await sideNav(page, '日历');
      const row = page.locator('.task-row').filter({ hasText: '昨天的任务' });
      await row.getByRole('button', { name: '完成 昨天的任务' }).click();
      await sleep(500);

      const yesterday = await readData(page);
      assert.equal(yesterday.sessions.length, 1);
      assert.equal(yesterday.tasks.find((item) => item.title === '昨天的任务')?.done, true);
      assert.equal(yesterday.timer.round, 1);

      // 刷新后时钟回到真实今天，载入时应把「今日」数据归零，但历史记录保留。
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('.shell').waitFor({ timeout: 12000 });
      await sleep(500);

      const metrics = await page.locator('.metrics b').allInnerTexts();
      assert.deepEqual(metrics, ['0 分钟', '0 个', '0 个']);
      assert.match(await page.locator('.rounds span').innerText(), /已完成 0\/4/);

      await sideNav(page, '统计');
      const rate = page.locator('.stat').filter({ hasText: '任务完成率' });
      assert.equal((await rate.locator('b').innerText()).trim(), '—');
      assert.match(await rate.locator('span').innerText(), /今天还没有任务/);

      const today = await page.evaluate(() => {
        const date = new Date();
        const pad = (value) => String(value).padStart(2, '0');
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
      });
      const recovered = await readData(page);
      assert.equal(recovered.timer.round, 0);
      assert.equal(recovered.timer.roundDate, today);
      assert.equal(recovered.sessions.length, 1, '昨天的专注历史仍应保留');
    } finally {
      await context.close();
    }
  });

  const failed = results.filter((item) => !item.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 项端到端测试通过。`);
  if (failed.length) process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill();
  await sleep(150);
}




