import { ApiError, apiErrorMessage, commonApiErrorMessage } from './apiClient';

const messages: Record<string, string> = {
  GRADUATION_IMPORT_INVALID: 'Tệp Excel hoặc thông tin nhập dữ liệu tốt nghiệp chưa hợp lệ. Hãy kiểm tra lại tệp rồi tải lên lại.',
  GRADUATION_IMPORT_TOO_LARGE: 'Dung lượng tệp Excel vượt quá giới hạn cho phép của hệ thống.',
  GRADUATION_QUERY_INVALID: 'Điều kiện lọc thống kê tốt nghiệp chưa hợp lệ. Hãy kiểm tra lại các mục đã chọn.',
  GRADUATION_OUT_OF_SCOPE: 'Hồ sơ làm việc hiện tại không có quyền thao tác với dữ liệu thống kê tốt nghiệp này.',
  GRADUATION_V3_PERIOD_NOT_FOUND: 'Đợt tốt nghiệp này không còn tồn tại hoặc đã bị xóa trước đó. Hãy tải lại trang.',
  GRADUATION_V3_CONCURRENT_REPLACE: 'Đợt tốt nghiệp này vừa được tài khoản khác cập nhật. Hãy tải lại dữ liệu trước khi tiếp tục.',
  GRADUATION_V3_REPLACE_REASON_REQUIRED: 'Bạn chưa nhập lý do thay thế dữ liệu của đợt tốt nghiệp này.',
  LEGACY_STRUCTURE_UNSUPPORTED: 'Cấu trúc tệp Excel cũ không còn được hỗ trợ. Bạn hãy dùng tệp mẫu hiện hành để nhập lại.',
};

export function graduationErrorMessage(error: unknown, overrides: Record<string, string> = {}): string {
  return apiErrorMessage(error, code => {
    // Only domain errors may provide a user-facing explanation about the file.
    if (error instanceof ApiError && error.status < 500 && code?.startsWith('GRADUATION_')) {
      const detail = typeof error.body.message === 'string' ? error.body.message.trim() : '';
      if (detail) return detail;
    }
    return overrides[code ?? ''] ?? messages[code ?? ''] ?? commonApiErrorMessage(code);
  });
}
