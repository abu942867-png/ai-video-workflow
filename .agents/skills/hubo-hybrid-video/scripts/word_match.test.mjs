import test from 'node:test';
import assert from 'node:assert/strict';
import { findMatchesInTokens } from '../templates/wordMatch.mjs';

function spans(text, phrase) {
  const tokens = text.map((t, i) => ({ t, sf: i * 4, ef: i * 4 + 4 }));
  return findMatchesInTokens(tokens, phrase).map(({ first, last }) => [first.sf, last.ef]);
}

test('preserve both ends and occurrence order across Chinese and numeric words', () => {
  const words = ['三', '百', '斤', '，', '300', '斤'];
  assert.deepEqual(spans(words, '300斤'), [
    [0, 12],
    [16, 24],
  ]);
  assert.deepEqual(spans(words, '三百斤'), [
    [0, 12],
    [16, 24],
  ]);
  assert.deepEqual(spans(['第', '一', '步'], '第1步'), [[0, 12]]);
  assert.deepEqual(spans(['三', '百', '零', '五'], '305'), [[0, 16]]);
  assert.deepEqual(spans(['三', '百', '五'], '305'), []);
});

test('a complete ASR token remains usable without inventing a match inside one number', () => {
  assert.deepEqual(spans(['12', '8', '个'], '12'), [[0, 4]]);
  assert.deepEqual(spans(['15', '00', '次'], '1500次'), [[0, 12]]);
  assert.deepEqual(spans(['300', '斤'], '30'), []);
  assert.deepEqual(spans(['三', '百', '斤'], '30'), []);
  assert.deepEqual(spans(['3.5', '秒'], '35'), []);
});
