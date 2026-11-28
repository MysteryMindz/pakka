import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { freshCase, extractNote, extractAnswer, checkReadiness, timeRemaining } from '../public/core.mjs';

const rules = JSON.parse(await readFile(new URL('../public/rules/angioplasty.json', import.meta.url)));

test('only dictated note sentences become clinical fields', () => {
  const fields = extractNote('Patient underwent angioplasty. One stent was placed.');
  assert.equal(fields.procedure.source, 'Patient underwent angioplasty.');
  assert.equal(fields.stentCount.source, 'One stent was placed.');
  assert.equal(extractNote('Continue same treatment.').procedure, null);
});

test('doctor answer stays amber until explicit confirmation', () => {
  const record = freshCase();
  record.answer = 'Brand Xience, size 3 by 18 millimetres.';
  const before = checkReadiness(rules, record);
  assert.equal(before.items.find(item => item.id === 'stentBrand').status, 'amber');
  assert.equal(before.items.find(item => item.id === 'stentSize').status, 'amber');
  record.answerConfirmed = true;
  const after = checkReadiness(rules, record);
  assert.equal(after.items.find(item => item.id === 'stentBrand').status, 'green');
  assert.equal(after.items.find(item => item.id === 'stentSize').status, 'green');
  assert.equal(after.items.find(item => item.id === 'stentSize').evidence.source, record.answer);
});

test('a spoken claim of an attachment never satisfies document rule', () => {
  const record = freshCase();
  record.answer = 'Brand Xience, size 3 by 18 millimetres. Sticker attached.';
  record.answerConfirmed = true;
  const noFile = checkReadiness(rules, record);
  assert.equal(noFile.complete, false);
  assert.equal(noFile.items.find(item => item.id === 'stentSticker').status, 'red');
  const withFile = checkReadiness(rules, record, { stentSticker: { name: 'synthetic-sticker.pdf' } });
  assert.equal(withFile.complete, true);
});

test('misheard or missing numerical size never becomes green', () => {
  const record = freshCase();
  record.answer = 'Brand Xience, size unclear.';
  record.answerConfirmed = true;
  assert.equal(extractAnswer(record.answer).stentSize, null);
  assert.equal(checkReadiness(rules, record).items.find(item => item.id === 'stentSize').status, 'red');
});

test('passed deadline is informational, not automatic rejection', () => {
  const remaining = timeRemaining('2026-11-01T10:00:00+05:30', new Date('2026-11-27T10:00:00+05:30'));
  assert.equal(remaining.overdue, true);
  assert.match(remaining.text, /check applicable rules/i);
});
