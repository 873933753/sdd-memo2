import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const storageKey = 'personal-memo-v1';
const browserPath = process.env.MEMO_BROWSER ?? [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find(existsSync);

let server;
let browser;
let profile;
let origin;
let debuggerUrl;
let page;
let targetId;

async function eventually(read, description) {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    const result = await read();
    if (result) return result;
    await delay(50);
  }
  throw new Error('Timed out waiting for ' + description);
}

function start(command, args) {
  const proc = spawn(command, args, {
    cwd: root,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.output = '';
  for (const stream of [proc.stdout, proc.stderr]) {
    stream.on('data', chunk => { proc.output += chunk; });
  }
  proc.on('error', error => { proc.output += String(error); });
  return proc;
}

async function stop(proc) {
  if (!proc?.pid || proc.exitCode !== null || proc.signalCode !== null) return;
  const exited = once(proc, 'exit');
  proc.kill();
  await exited;
}

async function connect(url) {
  const socket = new WebSocket(url);
  await once(socket, 'open', { signal: AbortSignal.timeout(5000) });
  let sequence = 0;
  const pending = new Map();
  const events = new Map();
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    const request = pending.get(message.id);
    if (request) {
      pending.delete(message.id);
      clearTimeout(request.timeout);
      if (message.error) request.reject(new Error(message.error.message));
      else request.resolve(message.result);
    }
    events.get(message.method)?.(message.params);
  });
  return {
    send(method, params) {
      return new Promise((resolve, reject) => {
        const id = ++sequence;
        const timeout = setTimeout(() => {
          pending.delete(id);
          reject(new Error('Timed out in ' + method));
        }, 3000);
        pending.set(id, { resolve, reject, timeout });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
    nextEvent(method) {
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          events.delete(method);
          reject(new Error('Timed out waiting for ' + method));
        }, 3000);
        events.set(method, params => {
          events.delete(method);
          clearTimeout(timeout);
          resolve(params);
        });
      });
    },
    close() { socket.close(); },
  };
}

async function openTab() {
  const response = await fetch(debuggerUrl + '/json/new?about:blank', { method: 'PUT' });
  assert.equal(response.ok, true);
  const tab = await response.json();
  targetId = tab.id;
  page = await connect(tab.webSocketDebuggerUrl);
  await page.send('Page.enable');
  await navigate();
}

async function navigate() {
  const loaded = page.nextEvent('Page.loadEventFired');
  const result = await page.send('Page.navigate', { url: origin });
  assert.equal(result.errorText, undefined);
  await loaded;
}

async function evaluate(expression) {
  const { result, exceptionDetails } = await page.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
  });
  assert.equal(exceptionDetails, undefined, result.description);
  return result.value;
}

async function key(key, windowsVirtualKeyCode) {
  const code = key === ' ' ? 'Space' : key;
  const text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : '';
  await page.send('Input.dispatchKeyEvent', {
    type: text ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode, text,
  });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode });
}

async function enterText(text) {
  await evaluate('document.querySelector("#memo-text").focus()');
  await page.send('Input.insertText', { text });
  await key('Tab', 9);
  assert.equal(await evaluate('document.activeElement.id'), 'memo-add');
  await key('Enter', 13);
}

async function openDeletion() {
  await key('Enter', 13);
  assert.equal(await evaluate('document.querySelector("#memo-delete-dialog").open'), true);
  assert.equal(await evaluate('document.activeElement.id'), 'memo-delete-cancel');
}

async function confirmDeletion() {
  await key('Tab', 9);
  assert.equal(await evaluate('document.activeElement.id'), 'memo-delete-confirm');
  await key('Enter', 13);
  await assertDialogClosed();
}

async function assertDialogClosed() {
  assert.equal(await evaluate('document.querySelector("#memo-delete-dialog").open'), false);
}

async function clickAt(x, y) {
  for (const type of ['mousePressed', 'mouseReleased']) {
    await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }
}

async function entries() {
  return evaluate(
    'Array.from(document.querySelectorAll("#memo-list li"), li => ({' +
    'id: li.dataset.id, text: li.querySelector(".memo-text").textContent,' +
    'completed: li.querySelector("input[type=checkbox]").checked,' +
    'color: getComputedStyle(li.querySelector(".memo-text")).color}))',
  );
}

const rawStorage = 'localStorage.getItem(' + JSON.stringify(storageKey) + ')';
const status = 'document.querySelector("#memo-status").textContent';
const input = 'document.querySelector("#memo-text").value';
const focus = 'document.activeElement';
const focusedRow = focus + '.closest("li").dataset.id';
const tip = 'document.querySelector("#memo-delete-tip")';

async function assertNoDeletionTip() {
  assert.deepEqual(await evaluate('[' + tip + '.hidden, ' + tip + '.textContent]'), [true, '']);
}

async function reset() {
  await evaluate('localStorage.removeItem(' + JSON.stringify(storageKey) + ')');
  await navigate();
}

before(async () => {
  assert.ok(browserPath, 'Set MEMO_BROWSER to the path to a Chromium-based browser.');
  server = start(process.env.MEMO_PYTHON ?? 'python', [
    '-u', '-m', 'http.server', '0', '--bind', '127.0.0.1', '--directory', 'web',
  ]);
  const port = await eventually(
    () => /serving http on .* port (\d+)/i.exec(server.output)?.[1],
    'Python HTTP server',
  );
  origin = 'http://127.0.0.1:' + port + '/';

  profile = await mkdtemp(join(await realpath(tmpdir()), 'memo-browser-'));
  browser = start(browserPath, [
    '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank',
  ]);
  const devToolsPort = await eventually(async () => {
    const path = join(profile, 'DevToolsActivePort');
    if (existsSync(path)) return (await readFile(path, 'utf8')).split(/\r?\n/)[0];
    if (browser.exitCode !== null || !browser.pid) throw new Error(browser.output);
  }, 'browser DevTools port');
  debuggerUrl = 'http://127.0.0.1:' + devToolsPort;
  await openTab();
});

after(async () => {
  try {
    if (page) {
      const closed = await fetch(debuggerUrl + '/json/version');
      const metadata = await closed.json();
      const connection = await connect(metadata.webSocketDebuggerUrl);
      try {
        const exited = once(browser, 'exit');
        await Promise.race([connection.send('Browser.close'), exited]);
      } finally {
        connection.close();
        page.close();
      }
    }
  } finally {
    await stop(browser);
    await stop(server);
    if (profile) {
      const resolved = await realpath(profile);
      assert.equal(dirname(resolved), await realpath(tmpdir()));
      assert.match(basename(resolved), /^memo-browser-/);
      await rm(resolved, { recursive: true, force: true, maxRetries: 5 });
    }
  }
});

test('HTTP integration serves HTML, CSS and JavaScript and exposes native controls', { timeout: 10000 }, async () => {
  for (const [path, type] of [['', /text\/html/], ['styles.css', /text\/css/], ['app.js', /javascript/]]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), type);
    assert.ok((await response.text()).length);
  }
  assert.deepEqual(await evaluate(
    '(() => { const field = document.querySelector("#memo-text"); ' +
    'const button = document.querySelector("#memo-add"); ' +
    'return [field.tagName, field.labels.length, button.type, button.form.id,' +
    'document.querySelector("#memo-list").tagName, Boolean(document.querySelector("#memo-status"))]; })()',
  ), ['TEXTAREA', 1, 'submit', 'memo-form', 'UL', true]);
});

test('SC-001: keyboard creation preserves literal multiline text and rejects all blank forms', { timeout: 10000 }, async () => {
  await reset();
  assert.deepEqual(await entries(), []);
  const text = '  <b>逐字显示</b>\n第二行  ';
  await enterText(text);
  await enterText(text);
  const before = await entries();
  assert.deepEqual(before.map(item => item.text), [text, text]);
  assert.equal(new Set(before.map(item => item.id)).size, 2);
  assert.ok(before.every(item => item.id && !item.completed));
  assert.equal(await evaluate(input), '');
  assert.equal(await evaluate('document.querySelector(".memo-text b")'), null);
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".memo-text")).whiteSpace'), 'break-spaces');
  const saved = JSON.parse(await evaluate(rawStorage));
  assert.deepEqual(saved.map(item => item.id), before.map(item => item.id));
  assert.deepEqual(saved.map(item => item.text), [text, text]);
  for (const blank of ['', '  ', '\n']) {
    await evaluate(input + ' = ""');
    await enterText(blank);
    assert.match(await evaluate(status), /请输入备忘录内容/);
    assert.equal(await evaluate(input), blank);
    assert.deepEqual(await entries(), before);
    assert.deepEqual(JSON.parse(await evaluate(rawStorage)), saved);
  }
});

test('SC-002/003/005: keyboard toggle, color, focus, deletion, and same-origin reopening', { timeout: 10000 }, async () => {
  await reset();
  await enterText('相同正文');
  await enterText('相同正文');
  await enterText('保留第二条');
  const before = await entries();
  await key('Tab', 9);
  await key('Tab', 9);
  assert.equal(await evaluate(focus + '.type'), 'checkbox');
  assert.ok(await evaluate(focus + '.labels.length || ' + focus + '.getAttribute("aria-label") || ' + focus + '.getAttribute("aria-labelledby")'));
  await key('Tab', 9);
  await key('Tab', 9);
  assert.equal(await evaluate(focus + '.closest("li").dataset.id'), before[1].id);
  await key(' ', 32);
  const completed = await entries();
  assert.deepEqual(completed.map(item => item.id), before.map(item => item.id));
  assert.deepEqual(completed.map(item => item.completed), [false, true, false]);
  assert.notEqual(completed[1].color, before[1].color);
  assert.equal(await evaluate(focus + '.type'), 'checkbox');
  await key(' ', 32);
  assert.deepEqual(await entries(), before);
  await key(' ', 32);
  await key('Tab', 9);
  assert.equal(await evaluate(focus + '.tagName'), 'BUTTON');
  assert.ok(await evaluate(focus + '.textContent.trim() || ' + focus + '.getAttribute("aria-label")'));
  await key('Tab', 9);
  await key('Tab', 9);
  assert.equal(await evaluate(focus + '.closest("li").dataset.id'), before[2].id);
  const saved = await evaluate(rawStorage);
  await evaluate(`(() => {
    const write = Storage.prototype.setItem;
    window.memoWriteCount = 0;
    Storage.prototype.setItem = function (key, value) {
      if (key === ${JSON.stringify(storageKey)}) window.memoWriteCount++;
      return write.call(this, key, value);
    };
  })()`);
  await openDeletion();
  assert.deepEqual(await evaluate(`(() => {
    const dialog = document.querySelector('#memo-delete-dialog');
    return [
      document.getElementById(dialog.getAttribute('aria-labelledby')).textContent,
      ...Array.from(dialog.querySelectorAll('button'), button => button.textContent),
    ];
  })()`), ['确定删除这条备忘录吗？', '取消', '确认']);
  for (const cancel of [
    async () => {
      const [x, y] = await evaluate(`(() => {
        const bounds = document.querySelector('#memo-delete-cancel').getBoundingClientRect();
        return [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2];
      })()`);
      await clickAt(x, y);
    },
    () => key('Escape', 27),
    () => clickAt(5, 5),
    () => key('Enter', 13),
  ]) {
    await cancel();
    await assertDialogClosed();
    assert.equal(await evaluate(focusedRow), before[2].id);
    assert.equal(await evaluate('window.memoWriteCount'), 0);
    assert.equal(await evaluate(rawStorage), saved);
    assert.deepEqual(await entries(), completed);
    await assertNoDeletionTip();
    await openDeletion();
  }
  await confirmDeletion();
  assert.equal(await evaluate('window.memoWriteCount'), 1);
  await assertNoDeletionTip();
  assert.deepEqual(await entries(), completed.slice(0, 2));
  assert.equal(await evaluate(focus + '.closest("li").dataset.id'), before[1].id);
  page.close();
  assert.equal((await fetch(debuggerUrl + '/json/close/' + targetId)).ok, true);
  await openTab();
  assert.deepEqual(await entries(), completed.slice(0, 2));
  await evaluate('document.querySelector("#memo-list button").focus()');
  await openDeletion();
  await confirmDeletion();
  assert.equal(await evaluate(focusedRow), before[1].id);
  await assertNoDeletionTip();
  await openDeletion();
  await confirmDeletion();
  assert.equal(await evaluate(focus + '.id'), 'memo-text');
  assert.equal(await evaluate(rawStorage), '[]');
  await assertNoDeletionTip();
});

test('SC-004: corrupt reads preserve storage and prevent writes until recovered', { timeout: 10000 }, async () => {
  await reset();
  await enterText('保留数据');
  const before = await entries();
  const valid = await evaluate(rawStorage);
  await evaluate('localStorage.setItem(' + JSON.stringify(storageKey) + ', "{broken")');
  await navigate();
  assert.match(await evaluate(status), /读取/);
  assert.equal(await evaluate('document.querySelector("#memo-add").disabled'), true);
  await evaluate('document.querySelector("#memo-text").value = "不应覆盖"; document.querySelector("#memo-form").requestSubmit()');
  assert.equal(await evaluate(rawStorage), '{broken');
  await evaluate('localStorage.setItem(' + JSON.stringify(storageKey) + ', ' + JSON.stringify(valid) + ')');
  await navigate();
  assert.deepEqual(await entries(), before);
  assert.equal(await evaluate('document.querySelector("#memo-add").disabled'), false);
});

test('SC-004: failed add and toggle retain their original feedback and state', { timeout: 10000 }, async () => {
  await reset();
  await enterText('已保存');
  const before = await entries();
  const saved = await evaluate(rawStorage);
  await evaluate('Storage.prototype.setItem = () => { throw new DOMException("test", "QuotaExceededError"); }');
  await enterText('重试的内容');
  assert.match(await evaluate(status), /保存失败|无法保存/);
  assert.equal(await evaluate(input), '重试的内容');
  assert.deepEqual(await entries(), before);
  await assertNoDeletionTip();
  await evaluate('document.querySelector("#memo-status").textContent = ""');
  await evaluate('document.querySelector("#memo-list input[type=checkbox]").focus()');
  await key(' ', 32);
  assert.match(await evaluate(status), /保存失败|无法保存/);
  assert.deepEqual(await entries(), before);
  assert.equal(await evaluate(focus + '.type'), 'checkbox');
  await assertNoDeletionTip();
  assert.equal(await evaluate(rawStorage), saved);
  await navigate();
  assert.deepEqual(await entries(), before);
  await enterText('故障解除');
  assert.equal((await entries())[0].text, '故障解除');
});

test('SC-004/113/114: failed deletion preserves data and restarts one two-second tip', { timeout: 15000 }, async () => {
  await reset();
  await enterText('保留第一条');
  await enterText('保留第二条');
  const before = await entries();
  const saved = await evaluate(rawStorage);
  await evaluate(`(() => {
    window.tipNode = ${tip};
    window.tipShownAt = [];
    window.tipHiddenAt = [];
    new MutationObserver(records => {
      for (const record of records) {
        if (record.attributeName === 'hidden') {
          (window.tipNode.hidden ? window.tipHiddenAt : window.tipShownAt).push(performance.now());
        }
      }
    }).observe(window.tipNode, { attributes: true, attributeFilter: ['hidden'] });
    window.failedWrites = [];
    Storage.prototype.setItem = () => {
      window.failedWrites.push(performance.now());
      throw new DOMException('test', 'QuotaExceededError');
    };
    document.querySelector('#memo-list button').focus();
  })()`);
  const failDeletion = async () => {
    await openDeletion();
    await confirmDeletion();
    assert.equal(await evaluate(focusedRow), before[0].id);
    assert.deepEqual(await entries(), before);
    assert.equal(await evaluate(rawStorage), saved);
    assert.equal(await evaluate(status), '');
    assert.deepEqual(await evaluate(`[
      document.querySelectorAll('#memo-delete-tip').length,
      ${tip} === window.tipNode,
      ${tip}.hidden,
      ${tip}.textContent,
      ${tip}.getClientRects().length > 0,
    ]`), [1, true, false, '保存失败', true]);
  };
  const assertExpired = async (hideIndex, writeIndex) => {
    const elapsed = await eventually(() => evaluate(`window.tipHiddenAt[${hideIndex}] === undefined
      ? null : window.tipHiddenAt[${hideIndex}] - window.failedWrites[${writeIndex}]`), 'tip to expire');
    assert.ok(elapsed >= 1950 && elapsed <= 2750, `Tip expired after ${elapsed} ms`);
    await assertNoDeletionTip();
  };

  await failDeletion();
  await assertExpired(0, 0);
  await failDeletion();
  await delay(800);
  await failDeletion();
  const [gap, shownCount, hiddenCount] = await evaluate(`[
    window.failedWrites[2] - window.failedWrites[1],
    window.tipShownAt.length,
    window.tipHiddenAt.length,
  ]`);
  assert.ok(gap >= 750 && gap < 1950, `Repeated failure came after ${gap} ms`);
  assert.equal(shownCount, 2);
  assert.equal(hiddenCount, 1);
  await assertExpired(1, 2);
  await navigate();
  assert.deepEqual(await entries(), before);
});
