const assert = require('node:assert/strict');
const { randomInt, randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ExcelJS = require('exceljs');
const ts = require('typescript');

const testModules = new Map();
function loadTypeScript(file) {
  if (testModules.has(file)) return testModules.get(file).exports;
  const module = { exports: {} };
  testModules.set(file, module);
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const requireDependency = specifier => specifier.startsWith('.')
    ? loadTypeScript(path.resolve(path.dirname(file), specifier + '.ts'))
    : require(specifier);
  new Function('module', 'exports', 'require', outputText)(module, module.exports, requireDependency);
  return module.exports;
}
const { parseCourseSectionImportFile } = loadTypeScript(path.resolve(__dirname, '../src/utils/courseSectionImportExcel.ts'));

async function makeWorkbook(headers, rows) {
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet('Ghi chú').addRow(['Dữ liệu kiểm thử']);
  const sheet = workbook.addWorksheet('Lớp học phần');
  sheet.addRow(headers);
  rows.forEach(row => sheet.addRow(row));
  return new File([await workbook.xlsx.writeBuffer()], 'lop-hoc-phan.xlsx');
}

const headers = ['Mã HP', 'Học phần', 'Nhóm', 'TCHT', 'Sĩ số', 'Mã BM', 'Giảng viên'];

test('a real Excel workbook retains blank, malformed and valid email rows', async () => {
  const file = await makeWorkbook([...headers, 'Email'], [
    ['11101', 'Kiểm thử', 'N01', 3, 20, 111, 'Nguyễn Văn A', 'bad-email'],
    ['11101', 'Kiểm thử', 'N02', 3, 20, 111, 'Nguyễn Văn B'],
    ['11101', 'Kiểm thử', 'N03', 3, 20, 111, 'Nguyễn Văn C', ' valid@example.com '],
  ]);
  const parsed = await parseCourseSectionImportFile(file);
  assert.equal(parsed.sheetName, 'Lớp học phần');
  assert.deepEqual(parsed.rows.map(({ rowNumber, lecturerEmail }) => [rowNumber, lecturerEmail]),
    [[2, 'bad-email'], [3, ''], [4, 'valid@example.com']]);
});

test('a real Excel workbook can omit the entire email column', async () => {
  const file = await makeWorkbook(headers, [
    ['11101', 'Kiểm thử', 'N01', 3, 20, 111, 'Nguyễn Văn A'],
  ]);
  const { rows } = await parseCourseSectionImportFile(file);
  assert.deepEqual(rows.map(({ lecturerFullName, lecturerEmail }) => [lecturerFullName, lecturerEmail]),
    [['Nguyễn Văn A', '']]);
});

const apiUrl = process.env.COURSE_SECTION_IMPORT_TEST_API;

test('Excel to authenticated API preview, commit and read-back', {
  skip: !apiUrl && 'Set COURSE_SECTION_IMPORT_TEST_API to a local Development API with a disposable database.',
}, async () => {
  const base = new URL(apiUrl);
  assert.equal(base.protocol, 'http:');
  assert.equal(base.hostname, '127.0.0.1');

  const cookies = new Map();
  async function request(path, { body, csrf, status = 200 } = {}) {
    const requestHeaders = { Cookie: [...cookies.values()].join('; ') };
    if (csrf) requestHeaders['X-CSRF-TOKEN'] = csrf;
    if (body) requestHeaders['Content-Type'] = 'application/json';
    const response = await fetch(new URL(path, base), {
      method: body ? 'POST' : 'GET',
      body: body && JSON.stringify(body),
      headers: requestHeaders,
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      cookies.set(pair.split('=', 1)[0], pair);
    }
    assert.equal(response.status, status, path);
    const content = await response.text();
    return content ? JSON.parse(content) : undefined;
  }

  const catalog = '/api/catalog';
  const endpoint = catalog + '/course-sections';
  const previewPath = endpoint + '/import/preview';
  const commitPath = endpoint + '/import/commit';
  await request(previewPath, { body: {}, status: 401 });
  const login = await request('/api/auth/dev/login?email=abc%40vmu.edu.vn');
  assert.equal(login.profileSelectionRequired, true);
  const pending = await request('/api/auth/pending-profiles');
  const adminProfile = pending.availableProfiles.find(profile => profile.code === 'ADMIN_SYSTEM');
  assert.ok(adminProfile);
  const pendingCsrf = await request('/api/auth/csrf');
  await request('/api/auth/select-profile', { body: { profileId: adminProfile.id }, csrf: pendingCsrf.token });
  const { token: csrf } = await request('/api/auth/csrf');

  const [academicYear] = await request(catalog + '/academic-years');
  const [department] = await request(catalog + '/departments');
  assert.ok(academicYear?.semesters[0], 'Test database needs a semester');
  assert.ok(department, 'Test database needs a department');
  const { semesterId } = academicYear.semesters[0];
  const courseCode = department.departmentId + String(randomInt(10_000, 100_000));
  const unique = randomUUID();
  const names = ['BAD', 'EMPTY', 'GOOD', 'TOO-LONG', 'ZERO', 'BAD-DOMAIN'].map(kind => kind + '-' + unique);
  const validEmail = unique + '@example.com';
  const values = ['bad-email', null, validEmail, 'a'.repeat(321) + '@example.com', 0, 'lecturer@.example.com'];
  const file = await makeWorkbook([...headers, 'Email'], names.map((name, index) =>
    [courseCode, 'Kiểm thử import', name, 3, 20, department.departmentId, 'Giảng viên kiểm thử', values[index]]));
  const { rows } = await parseCourseSectionImportFile(file);
  const body = { semesterId, rows };
  const sectionsPath = endpoint + '?semesterId=' + semesterId;
  await request(previewPath, { body, status: 400 });
  const { previewToken, result } = await request(previewPath, { body, csrf });
  assert.equal(result.createdCount, names.length);
  assert.equal(result.skippedCount, 0);
  assert.equal(result.createdLecturerCount, 1);
  assert.deepEqual(result.unidentifiedLecturers.map(row => row.rowNumber), [2, 3, 5, 6, 7]);
  assert.ok((await request(sectionsPath)).every(section => !names.includes(section.sectionName)));

  const changedRows = rows.map(row => ({ ...row, classSize: '21' }));
  await request(commitPath, { body: { semesterId, rows: changedRows, previewToken }, csrf, status: 409 });
  assert.ok((await request(sectionsPath)).every(section => !names.includes(section.sectionName)));

  const commit = await request(commitPath, { body: { ...body, previewToken }, csrf });
  assert.deepEqual(commit, result);
  const sections = (await request(sectionsPath)).filter(section => names.includes(section.sectionName));
  assert.equal(sections.length, names.length);
  const valid = sections.find(section => section.sectionName === names[2]);
  assert.ok(valid?.lecturerId);
  assert.equal(valid.lecturerEmail, validEmail);
  for (const section of sections.filter(row => row !== valid)) {
    assert.equal(section.lecturerId, null);
    assert.equal(section.lecturerEmail, null);
    assert.equal(section.unidentifiedLecturerName, 'Giảng viên kiểm thử');
  }
  await request(commitPath, { body: { ...body, previewToken }, csrf, status: 409 });
});
