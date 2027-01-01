#!/usr/bin/env node
/**
 * Bộ kiểm tra quy chuẩn ngôn ngữ giao diện tiếng Việt của dự án VMU.
 * Bám theo AGENTS.md và .agents/glossary/vmu-ui.tsv (bỏ qua phần Phân tích điểm học phần).
 *
 * Chạy: node scripts/check-vi-copy.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const FRONTEND_SRC = path.join(REPO_ROOT, 'src', 'Frontend', 'src');

const SKIP_DIRS = new Set(['courseGrades', 'node_modules', 'dist']);
const SKIP_FILE_SUBSTRINGS = ['CourseGrade', 'AuditGrade', 'GradeAnalysis', 'DesignSystem'];
const VI_CHAR = /[àáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ]/i;

const RULES = [
  // 1. Tên đối tượng lệch chuẩn
  {
    code: 'ENTITY_MISMATCH',
    regex: /\b(bài khảo sát|chiến dịch|phiếu đánh giá|cuộc khảo sát)\b/gi,
    hint: 'Thống nhất dùng "đợt khảo sát" hoặc "phiếu khảo sát".',
  },
  {
    code: 'ENTITY_MISMATCH',
    regex: /\b(mẫu phiếu|bộ tiêu chí)\b/gi,
    hint: 'Thống nhất dùng "bộ câu hỏi" hoặc "hình thức phiếu".',
  },
  {
    code: 'ENTITY_MISMATCH',
    regex: /\b(lượt trả lời|phiếu trả lời|phiếu phản hồi|bài làm)\b/gi,
    hint: 'Thống nhất dùng "phiếu", "phiếu đã thu" hoặc "phiếu khảo sát".',
  },
  {
    code: 'ENTITY_MISMATCH',
    regex: /\b(người học|người trả lời)\b/gi,
    hint: 'Nêu rõ "sinh viên" hoặc "giảng viên" (hoặc "người tham gia khảo sát" khi dùng chung).',
  },
  {
    code: 'ENTITY_MISMATCH',
    regex: /\b(lớp HP|nhóm lớp)\b/gi,
    hint: 'Thống nhất dùng "lớp học phần".',
  },
  {
    code: 'ENTITY_MISMATCH',
    regex: /(?<!Tên\s)\bkhoa viện\b/gi,
    hint: 'Thống nhất dùng "khoa / viện" (chỉ giữ nguyên "Tên khoa viện" khi là tên cột Excel).',
  },
  {
    code: 'ENTITY_MISMATCH',
    regex: /\b(tập tin|phát hành kết quả|phát hành điểm|profile)\b/gi,
    hint: 'Thống nhất dùng "tệp", "công bố kết quả", "hồ sơ làm việc".',
  },
  {
    code: 'ENTITY_MISMATCH',
    regex: /Thuộc\s+\$\{[^}]+\}\s+người|thuộc\s+\$\{[^}]+\}\s+người/gi,
    hint: 'Nêu rõ "giảng viên" thay vì "người".',
  },

  // 2. Giọng AI / dịch máy / lộ tên bảng kỹ thuật / ngưỡng mơ hồ không ghi con số
  {
    code: 'AI_PHRASE',
    regex: /(vui lòng thử lại sau|máy chủ gặp lỗi khi xử lý yêu cầu|thao tác thất bại|không thành công|phản ánh mức hài lòng|kém đại diện|cần theo dõi sát|giúp nhận diện|Bảng "[A-Z]\w+"|chấm câu này|hai vòng lọc|quy tắc lọc phiếu đang áp dụng|đều dưới ngưỡng|chênh lệch lớn giữa các)/gi,
    hint: 'Viết lại câu tự nhiên, ghi rõ con số ngưỡng/đơn vị cụ thể và không dùng mẫu câu AI hay tên bảng cơ sở dữ liệu.',
  },

  // 3. Kiểu bỏ dấu thanh cũ (chỉ khớp âm tiết mở, không khớp "hoàn", "thoát")
  {
    code: 'OLD_TONE',
    regex: /(?<![\p{L}])(?:khoá|xoá|huỷ|tuỳ|hoà|hoá)(?![\p{L}])/giu,
    hint: 'Dùng kiểu bỏ dấu thanh mới: khóa, xóa, hủy, tùy, hòa, hóa.',
  },

  // 4. Dấu phẩy kiểu tiếng Anh trước và / hoặc
  {
    code: 'OXFORD_COMMA',
    regex: /,\s+(?:và|hoặc)\s+/gi,
    hint: 'Không đặt dấu phẩy trước "và" hoặc "hoặc" trong câu liệt kê tiếng Việt.',
  },
];

// Các dòng tương thích kỹ thuật bắt buộc giữ nguyên
const ALLOWLIST = [
  // Kiểm tra tương thích lỗi backend cũ có thể trả "Khoá ngành đào tạo"
  /GraduationImportDialog\.tsx:.*Khoá ngành đào tạo/,
  // Khóa ánh xạ tên quyền cũ từ cơ sở dữ liệu sang nhãn hiển thị tiếng Việt
  /RolePermissionEditor\.tsx:.*(?:Danh sách bài khảo sát|Khoá ngành đào tạo)/,
  // Tên cột Excel đầu vào bắt buộc giữ nguyên
  /ImportDialog\.tsx:.*Tên khoa viện/,
];

function stripCommentsPreservingLines(src) {
  let out = '';
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];
    if (!inSingle && !inDouble && !inTemplate) {
      if (ch === '/' && next === '*') {
        const end = src.indexOf('*/', i + 2);
        const block = end === -1 ? src.slice(i) : src.slice(i, end + 2);
        out += block.replace(/[^\n]/g, ' ');
        i = end === -1 ? src.length : end + 2;
        continue;
      }
      if (ch === '/' && next === '/') {
        const end = src.indexOf('\n', i + 2);
        const line = end === -1 ? src.slice(i) : src.slice(i, end);
        out += ' '.repeat(line.length);
        i = end === -1 ? src.length : end;
        continue;
      }
    }
    if (ch === '\\' && (inSingle || inDouble || inTemplate)) {
      out += ch + (next ?? '');
      i += 2;
      continue;
    }
    if (ch === "'" && !inDouble && !inTemplate) inSingle = !inSingle;
    else if (ch === '"' && !inSingle && !inTemplate) inDouble = !inDouble;
    else if (ch === '`' && !inSingle && !inDouble) inTemplate = !inTemplate;
    out += ch;
    i += 1;
  }
  return out;
}

function extractUiStrings(src) {
  const clean = stripCommentsPreservingLines(src);
  const lines = clean.split('\n');
  const results = [];
  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    const lineNo = idx + 1;
    // Chuỗi trong dấu nháy
    const strRegex = /(['"`])((?:\\.|(?!\1).){2,320})\1/g;
    let m;
    while ((m = strRegex.exec(line)) !== null) {
      const text = m[2].trim();
      if (VI_CHAR.test(text)) results.push({ lineNo, text });
    }
    // Văn bản JSX giữa > và <
    const jsxRegex = />([^<>{}]{3,320})</g;
    while ((m = jsxRegex.exec(line)) !== null) {
      const text = m[1].replace(/\s+/g, ' ').trim();
      if (VI_CHAR.test(text)) results.push({ lineNo, text });
    }
  }
  return results;
}

function walk(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), files);
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      if (SKIP_FILE_SUBSTRINGS.some((sub) => entry.name.includes(sub))) continue;
      files.push(path.join(dir, entry.name));
    }
  }
  return files;
}

const files = walk(FRONTEND_SRC);
const findings = [];

for (const filePath of files) {
  const rel = path.relative(REPO_ROOT, filePath).replace(/\\/g, '/');
  const src = fs.readFileSync(filePath, 'utf8');
  const strings = extractUiStrings(src);

  for (const { lineNo, text } of strings) {
    // Bỏ biểu thức ${...} bên trong chuỗi template để tránh báo nhầm tên biến JS (như ${profile.name})
    const visibleText = text.replace(/\$\{[^}]*\}/g, ' ');
    const signature = `${rel}:${lineNo}: ${text}`;
    if (ALLOWLIST.some((pattern) => pattern.test(signature))) continue;

    for (const rule of RULES) {
      rule.regex.lastIndex = 0;
      const match = rule.regex.exec(visibleText);
      if (match) {
        findings.push({
          file: rel,
          line: lineNo,
          code: rule.code,
          matched: match[0],
          hint: rule.hint,
          text,
        });
      }
    }
  }
}

console.log(`Đã quét ${files.length} tệp Frontend (ngoài Phân tích điểm học phần).`);
console.log(`Tổng cảnh báo: ${findings.length}`);

if (findings.length > 0) {
  const byCode = {};
  for (const f of findings) byCode[f.code] = (byCode[f.code] ?? 0) + 1;
  console.log('Phân loại:', byCode);
  console.log('');
  for (const f of findings) {
    console.log(`[${f.code}] ${f.file}:L${f.line} | khớp "${f.matched}" | ${f.text}`);
  }
  process.exit(1);
}

console.log('Không còn lỗi quy chuẩn ngôn ngữ nào.');
