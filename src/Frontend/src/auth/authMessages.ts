import { apiErrorMessage, commonApiErrorMessage } from '../services/apiClient';

const messages: Record<string, string> = {
  AUTH_USER_NOT_REGISTERED: 'Tài khoản Google này chưa được cấp quyền truy cập hệ thống.',
  AUTH_ACCOUNT_DISABLED: 'Tài khoản này đang bị vô hiệu hóa. Hãy liên hệ Phòng Khảo thí và Đảm bảo chất lượng nếu cần mở lại.',
  AUTH_EMAIL_NOT_VERIFIED: 'Địa chỉ email Google của bạn chưa được xác minh.',
  AUTH_NO_PROFILE: 'Tài khoản của bạn chưa có hồ sơ làm việc đang hoạt động.',
  AUTH_PROFILE_DISABLED: 'Hồ sơ làm việc bạn vừa chọn đang bị vô hiệu hóa.',
  AUTH_SESSION_EXPIRED: 'Phiên đăng nhập của bạn đã hết hạn. Hãy đăng nhập lại để tiếp tục.',
  AUTH_ACCOUNT_LINK_CONFLICT: 'Tài khoản Google này không khớp với thông tin tài khoản đã đăng ký trên hệ thống.',
  AUTH_GOOGLE_REMOTE_FAILURE: 'Dịch vụ đăng nhập Google tạm thời không phản hồi. Bạn hãy thử đăng nhập lại sau ít phút.',
  AUTH_GOOGLE_NOT_CONFIGURED: 'Chức năng đăng nhập bằng Google hiện chưa được cấu hình trên máy chủ.',
  AUTH_CSRF_INVALID: 'Phiên bảo mật của trang đã hết hạn. Hãy tải lại trang rồi đăng nhập lại.',
  AUTH_API_UNAVAILABLE: 'Hệ thống không kết nối được tới máy chủ xác thực. Hãy kiểm tra đường truyền mạng rồi thử lại.',
  AUTH_REQUEST_FAILED: 'Hệ thống chưa xác thực được yêu cầu đăng nhập của bạn. Hãy thử lại.',
  AUTH_INVALID_GOOGLE_IDENTITY: 'Hệ thống không xác minh được tài khoản Google vừa chọn. Bạn hãy đăng nhập lại.',
  AUTH_PROFILE_NOT_FOUND: 'Hồ sơ làm việc bạn chọn không còn tồn tại. Hãy tải lại danh sách hồ sơ làm việc.',
  AUTH_PROFILE_SELECTION_REQUIRED: 'Bạn hãy chọn một hồ sơ làm việc để vào hệ thống.',
};

export function authMessage(errorCode: string | null, traceId?: string | null): string | null {
  if (!errorCode) {
    return null;
  }

  const message = messages[errorCode] ?? commonApiErrorMessage(errorCode);
  return traceId ? `${message} Mã tra cứu: ${traceId}.` : message;
}

export const authRequestErrorMessage = (error: unknown): string =>
  apiErrorMessage(error, code => authMessage(code ?? null) ?? commonApiErrorMessage(code));
