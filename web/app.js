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
  const dialog = document.querySelector('#memo-delete-dialog');
  const cancel = document.querySelector('#memo-delete-cancel');
  const confirm = document.querySelector('#memo-delete-confirm');
  const tip = document.querySelector('#memo-delete-tip');
  let deletion;
  let tipTimer;
  let backdropPress;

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

  function save(candidate, failureStatus = status) {
    try {
      writeMemos(window.localStorage, candidate);
    } catch {
      if (failureStatus) failureStatus.textContent = '保存失败，请重试。';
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

  function closeDeletion() {
    deletion = undefined;
    backdropPress = undefined;
    dialog.close();
  }

  function cancelDeletion() {
    const trigger = deletion.trigger;
    closeDeletion();
    trigger.focus();
  }

  function isBackdrop(event) {
    if (event.target !== dialog) return false;
    const bounds = dialog.getBoundingClientRect();
    return event.clientX < bounds.left || event.clientX >= bounds.right ||
      event.clientY < bounds.top || event.clientY >= bounds.bottom;
  }

  cancel.addEventListener('click', cancelDeletion);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    cancelDeletion();
  });
  dialog.addEventListener('pointerdown', event => {
    backdropPress = isBackdrop(event) ? event.pointerId : undefined;
  });
  dialog.addEventListener('pointercancel', () => { backdropPress = undefined; });
  dialog.addEventListener('pointerup', event => {
    if (backdropPress === event.pointerId && isBackdrop(event)) cancelDeletion();
    backdropPress = undefined;
  });
  confirm.addEventListener('click', () => {
    const { id, trigger, nextId, previousId } = deletion;
    const saved = save(records.filter(memo => memo.id !== id), null);
    closeDeletion();
    if (!saved) {
      trigger.focus();
      clearTimeout(tipTimer);
      tip.hidden = false;
      tip.textContent = '保存失败';
      tipTimer = setTimeout(() => {
        tip.hidden = true;
        tip.textContent = '';
      }, 2000);
      return;
    }
    render();
    const rows = Array.from(list.children);
    const next = rows.find(row => row.dataset.id === nextId);
    const previous = rows.find(row => row.dataset.id === previousId);
    (next?.querySelector('button') ?? previous?.querySelector('button') ?? input).focus();
  });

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
      const currentIndex = records.findIndex(memo => memo.id === record.id);
      deletion = {
        id: record.id,
        trigger: remove,
        nextId: records[currentIndex + 1]?.id,
        previousId: records[currentIndex - 1]?.id,
      };
      dialog.showModal();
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
