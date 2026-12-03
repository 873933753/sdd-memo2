export const memoKey = 'personal-memo-v1';

export function readMemos(storage) {
  const value = storage.getItem(memoKey);
  if (value === null) return [];

  const records = JSON.parse(value);
  if (!Array.isArray(records)) throw new TypeError('Invalid memo list');

  const ids = new Set();
  for (const record of records) {
    if (!record || typeof record.id !== 'string' || !record.id ||
        typeof record.text !== 'string' || !record.text.trim() ||
        typeof record.completed !== 'boolean' || ids.has(record.id)) {
      throw new TypeError('Invalid memo record');
    }
    ids.add(record.id);
  }
  return records;
}

export function writeMemos(storage, records) {
  storage.setItem(memoKey, JSON.stringify(records));
}

function start() {
  const form = document.querySelector('#memo-form');
  const input = document.querySelector('#memo-text');
  const add = document.querySelector('#memo-add');
  const list = document.querySelector('#memo-list');
  const empty = document.querySelector('#memo-empty');
  const status = document.querySelector('#memo-status');

  let records;
  try {
    records = readMemos(window.localStorage);
  } catch {
    form.addEventListener('submit', event => event.preventDefault());
    empty.hidden = true;
    input.disabled = true;
    status.textContent = '读取备忘录失败，请重新加载页面后重试。';
    return;
  }

  function save(candidate) {
    try {
      writeMemos(window.localStorage, candidate);
    } catch {
      status.textContent = '保存失败，请重试。';
      return false;
    }
    records = candidate;
    status.textContent = '';
    return true;
  }

  function render() {
    list.replaceChildren(...records.map(makeRow));
    empty.hidden = records.length > 0;
  }

  function makeRow(record, index) {
    const row = document.createElement('li');
    row.dataset.id = record.id;
    row.classList.toggle('is-complete', record.completed);

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = record.completed;
    checkbox.setAttribute('aria-label', '第 ' + (index + 1) + ' 条备忘录完成状态');

    const body = document.createElement('span');
    body.className = 'memo-text';
    body.textContent = record.text;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '删除';
    remove.setAttribute('aria-label', '删除第 ' + (index + 1) + ' 条备忘录');

    checkbox.addEventListener('change', () => {
      const completed = checkbox.checked;
      const candidate = records.map(memo =>
        memo.id === record.id ? { ...memo, completed } : memo);
      if (!save(candidate)) {
        checkbox.checked = !completed;
        return;
      }
      row.classList.toggle('is-complete', completed);
    });

    remove.addEventListener('click', () => {
      if (!window.confirm('确定删除这条备忘录吗？')) {
        remove.focus();
        return;
      }
      const currentIndex = records.findIndex(memo => memo.id === record.id);
      if (!save(records.filter(memo => memo.id !== record.id))) {
        remove.focus();
        return;
      }
      render();
      const neighbor = list.children[Math.min(currentIndex, records.length - 1)];
      (neighbor?.querySelector('button') ?? input).focus();
    });

    row.append(checkbox, body, remove);
    return row;
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!input.value.trim()) {
      status.textContent = '请输入备忘录内容';
      input.focus();
      return;
    }

    let id;
    do {
      id = window.crypto.randomUUID();
    } while (records.some(memo => memo.id === id));

    if (!save([{ id, text: input.value, completed: false }, ...records])) return;
    render();
    input.value = '';
    input.focus();
  });

  render();
  add.disabled = false;
}

if (typeof document !== 'undefined') start();
