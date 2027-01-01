/** Thông báo chuẩn dùng chung cho các hộp thoại nhập danh mục từ tệp Excel (.xlsx). */
export const EXCEL_IMPORT_ERRORS = {
  FILE_TYPE: 'Hệ thống chỉ nhận tệp Excel có định dạng .xlsx.',
  FILE_SIZE: 'Dung lượng tệp Excel không được vượt quá 5 MB.',
  FILE_EMPTY: 'Tệp Excel không có dữ liệu nào để nhập.',
  READ_FAILED:
    'Hệ thống không đọc được tệp Excel. Hãy kiểm tra xem tệp có bị hỏng hoặc đặt mật khẩu không.',
  TEMPLATE_DOWNLOAD_FAILED: 'Hệ thống chưa tạo được tệp Excel mẫu. Hãy thử tải lại.',
} as const;

export const missingExcelHeaderMessage = (columnName: string): string =>
  `Hàng tiêu đề của tệp Excel đang thiếu cột "${columnName}".`;
