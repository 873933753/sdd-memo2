import assert from 'node:assert/strict';
import test from 'node:test';
import { readMemos, writeMemos, memoKey } from '../web/app.js';

const memo = { id: 'one', text: '  <b>\n待办  ', completed: true };

test('missing data is an empty list, while valid data preserves order and whitespace', () => {
  assert.deepEqual(readMemos({ getItem: () => null }), []);
  const records = [memo, { ...memo, id: 'two', completed: false }];
  assert.deepEqual(readMemos({ getItem(key) {
    assert.equal(key, memoKey);
    return JSON.stringify(records);
  } }), records);
});

test('invalid data and storage access errors propagate to the caller', () => {
  const invalidValues = ['{', 'null', '{}', '[null]',
    ...[[{ ...memo, text: ' \n' }], [{ ...memo, completed: 'true' }],
      [{ ...memo, id: '' }], [memo, memo]].map(value => JSON.stringify(value))];
  for (const value of invalidValues) {
    assert.throws(() => readMemos({ getItem: () => value }));
  }
  assert.throws(() => readMemos({ getItem() { throw new Error('denied'); } }), /denied/);
});

test('writes only the specified key and lets the caller handle failures', () => {
  let calls = 0;
  writeMemos({ setItem(key, value) {
    calls++;
    assert.equal(key, memoKey);
    assert.deepEqual(JSON.parse(value), [memo]);
  } }, [memo]);
  assert.equal(calls, 1);
  assert.throws(() => writeMemos({ setItem() { throw new Error('quota'); } }, []), /quota/);
});
