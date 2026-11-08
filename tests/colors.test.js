import assert from 'node:assert/strict';
import test from 'node:test';

import { colorLabel, normalizeColor } from '../public/js/colors.js';


test('normalizeColor accepts HTML names, aliases and hex values', () => {
  assert.equal(normalizeColor('orange'), '#FFA500');
  assert.equal(normalizeColor('LightBlue'), '#ADD8E6');
  assert.equal(normalizeColor('light blue'), '#ADD8E6');
  assert.equal(normalizeColor('grey'), '#808080');
  assert.equal(normalizeColor('aqua'), '#00FFFF');
  assert.equal(normalizeColor('#abc'), '#AABBCC');
  assert.equal(normalizeColor('#2e5b4c'), '#2E5B4C');
});


test('normalizeColor rejects unknown values and honors a fallback', () => {
  assert.equal(normalizeColor('not-a-color'), null);
  assert.equal(normalizeColor('not-a-color', '#123456'), '#123456');
  assert.equal(normalizeColor(''), null);
});


test('colorLabel adds a friendly HTML name when available', () => {
  assert.equal(colorLabel('lightblue'), 'lightblue · #ADD8E6');
  assert.equal(colorLabel('#E15632'), '#E15632');
});
