import { commonApiErrorMessage } from './apiClient';

export const adminErrorMessages: Record<string, string> = {
  ADMIN_INVALID_REQUEST: 'Thông tin vừa nhập chưa hợp lệ. Hãy kiểm tra lại các trường bắt buộc.',
  ADMIN_USER_NOT_FOUND: 'Tài khoản này không còn tồn tại trên hệ thống. Hãy tải lại danh sách.',
  ADMIN_USER_EMAIL_EXISTS: 'Địa chỉ email này đã có tài khoản trên hệ thống.',
  ADMIN_IMPORT_EMAIL_REQUIRED: 'Dòng dữ liệu đang thiếu địa chỉ email.',
  ADMIN_IMPORT_EMAIL_INVALID: 'Địa chỉ email không đúng định dạng.',
  ADMIN_IMPORT_DISPLAY_NAME_INVALID: 'Họ và tên không được vượt quá 200 ký tự.',
  ADMIN_IMPORT_DUPLICATE_EMAIL: 'Địa chỉ email này bị lặp lại trong tệp Excel.',
  ADMIN_CANNOT_DISABLE_SELF: 'Bạn không thể vô hiệu hóa chính tài khoản đang đăng nhập.',
  ADMIN_PROFILE_NOT_FOUND: 'Hồ sơ làm việc này không còn tồn tại. Hãy tải lại danh sách.',
  ADMIN_PROFILE_CODE_EXISTS: 'Mã hồ sơ làm việc này đã tồn tại trên hệ thống.',
  ADMIN_PROFILE_ASSIGNMENT_EXISTS: 'Tài khoản này đã có hồ sơ làm việc với cùng vai trò và phạm vi đơn vị.',
  ADMIN_ROLE_NOT_FOUND: 'Vai trò này không còn tồn tại. Hãy tải lại trang.',
  ADMIN_ROLE_LIMIT_REACHED: 'Hệ thống đã đạt số lượng vai trò tối đa. Bạn cần xóa bớt một vai trò trước khi thêm mới.',
  ADMIN_ROLE_NAME_REQUIRED: 'Bạn chưa nhập tên vai trò.',
  ADMIN_ROLE_NAME_EXISTS: 'Tên vai trò này đã tồn tại trên hệ thống.',
  ADMIN_ROLE_SUFFIX_INVALID: 'Ký hiệu cuối mã hồ sơ làm việc phải gồm từ 2 đến 4 chữ cái hoặc chữ số.',
  ADMIN_ROLE_SUFFIX_EXISTS: 'Ký hiệu cuối mã hồ sơ làm việc này đã được vai trò khác sử dụng.',
  ADMIN_ROLE_SCOPE_INVALID: 'Phạm vi dữ liệu đã chọn không hợp lệ.',
  ADMIN_ROLE_OWN_SCOPE_CANNOT_WRITE: 'Phạm vi Chỉ lớp mình dạy luôn ở chế độ chỉ xem.',
  ADMIN_ROLE_SYSTEM_LOCKED: 'Hai vai trò mặc định Quản trị hệ thống và Giảng viên không thể xóa.',
  ADMIN_ROLE_ADMIN_SCOPE_LOCKED: 'Vai trò Quản trị hệ thống luôn có quyền xem và chỉnh sửa toàn trường.',
  ADMIN_CANNOT_DELETE_OWN_ROLE: 'Bạn không thể xóa vai trò gắn với hồ sơ làm việc đang đăng nhập.',
  ADMIN_IMPORT_ROLE_INVALID: 'Tên vai trò trong tệp không khớp với danh sách vai trò của hệ thống.',
  ADMIN_IMPORT_PROFILE_EXISTS: 'Tài khoản này đã có hồ sơ làm việc thuộc vai trò tương ứng.',
  ADMIN_NO_PROFILES_TO_CREATE: 'Tất cả tài khoản giảng viên đủ điều kiện đều đã có hồ sơ làm việc.',
  ADMIN_CANNOT_MODIFY_ACTIVE_PROFILE: 'Bạn không thể đổi vai trò hoặc vô hiệu hóa hồ sơ làm việc đang đăng nhập.',
  ADMIN_CANNOT_REVOKE_REQUIRED_PERMISSION: 'Không thể tắt quyền quản trị bắt buộc của vai trò Quản trị hệ thống.',
  AUTH_CSRF_INVALID: 'Phiên bảo mật của trang đã hết hạn. Hãy tải lại trang rồi thao tác lại.',
};

export const adminErrorMessage = (code: string | null | undefined): string =>
  adminErrorMessages[code ?? ''] ?? commonApiErrorMessage(code);
