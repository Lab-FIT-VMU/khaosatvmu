const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync(path.resolve(__dirname, '../src/utils/vietnamese.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const loaded = { exports: {} };
new Function('exports', compiled.outputText)(loaded.exports);
const { createVietnameseSearch } = loaded.exports;

test('searches accented names with or without accents, casing and outer spaces', () => {
  const labels = ['Đồ án hàng hải', 'Kỹ thuật điện', 'Vận tải biển'];
  for (const query of ['ĐỒ ÁN', 'do an', '  Đồ án  ', 'Đồ án'.normalize('NFD')]) {
    const matches = createVietnameseSearch(query);
    assert.deepEqual(labels.filter((label) => matches(label)), ['Đồ án hàng hải']);
  }
});

test('matches alternate tone placement and decomposed text in stored data', () => {
  assert.equal(createVietnameseSearch('hòa bình')('Hoà Bình'.normalize('NFD')), true);
  assert.equal(createVietnameseSearch('sức khỏe')('Đánh giá sức khoẻ'), true);
});

test('matches searchable fields independently and preserves identifier punctuation', () => {
  assert.equal(createVietnameseSearch('đề nghị')(undefined, null, 'Có đề nghị mới'), true);
  assert.equal(createVietnameseSearch('hp-24')('HP-24', 'Hàng hải'), true);
  assert.equal(createVietnameseSearch('ngành hàng')('Ngành', 'Hàng hải'), false);
  assert.equal(createVietnameseSearch('hp-24')('HP24', null), false);
  assert.equal(createVietnameseSearch('  ')(null), true);
});
