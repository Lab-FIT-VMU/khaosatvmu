interface ApiErrorBody extends Record<string, unknown> {
  errorCode?: string;
  title?: string;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly errorCode: string;
  public readonly traceId: string | null;
  /**
   * Thân của lời báo lỗi, ngoài `errorCode`. Hầu hết lỗi không có gì thêm nên để rỗng;
   * phiếu khảo sát công khai dùng chỗ này để gửi kèm hình thức phiếu cho màn chặn.
   */
  public readonly body: Record<string, unknown>;

  constructor(status: number, errorCode: string, body: Record<string, unknown> = {}) {
    // Bộ chặn ghi tập trung ở backend trả cùng một mã cho mọi trang; cho nó câu chữ sẵn để
    // trang nào hiện error.message cũng đọc được.
    super(errorCode === 'PROFILE_READ_ONLY'
      ? 'Hồ sơ làm việc hiện tại chỉ có quyền xem nên không lưu được thay đổi.'
      : errorCode);
    this.status = status;
    this.errorCode = errorCode;
    this.body = body;
    this.traceId = typeof body.traceId === 'string' && body.traceId.length > 0 ? body.traceId : null;
  }
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...init?.headers,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'API_NETWORK_ERROR');
  }

  if (!response.ok) {
    const raw: unknown = await response.json().catch((error: unknown) => {
      if (error instanceof Error && error.name === 'AbortError') throw error;
      return {};
    });
    const body: ApiErrorBody = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw as ApiErrorBody : {};
    if (typeof body.traceId !== 'string') body.traceId = response.headers.get('X-Trace-Id');
    const fallback = response.status >= 500 ? 'API_SERVER_ERROR'
      : response.status === 401 ? 'API_UNAUTHORIZED'
        : response.status === 403 ? 'API_FORBIDDEN'
          : response.status === 404 ? 'API_NOT_FOUND'
            : response.status === 409 ? 'DATA_CONFLICT'
            : response.status === 400 ? 'API_INVALID_REQUEST'
              : response.status === 413 ? 'API_PAYLOAD_TOO_LARGE'
                : response.status === 429 ? 'API_RATE_LIMITED'
              : 'API_REQUEST_FAILED';
    throw new ApiError(response.status, typeof body.errorCode === 'string' && body.errorCode ? body.errorCode : fallback, body);
  }

  // 204/empty bodies (e.g. NoContent) have nothing to parse
  if (response.status === 204) {
    return undefined as T;
  }
  let text: string;
  const metadata = { traceId: response.headers.get('X-Trace-Id') };
  try {
    text = await response.text();
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    throw new ApiError(response.status, 'API_RESPONSE_READ_ERROR', metadata);
  }
  try {
    return (text ? JSON.parse(text) : undefined) as T;
  } catch {
    throw new ApiError(response.status, 'API_INVALID_RESPONSE', metadata);
  }
}

export function commonApiErrorMessage(errorCode: string | null | undefined): string {
  switch (errorCode) {
    case 'API_NETWORK_ERROR': return 'Hệ thống không kết nối được tới máy chủ. Hãy kiểm tra đường truyền mạng rồi thử lại.';
    case 'API_SERVER_ERROR': return 'Máy chủ đang gặp sự cố nên chưa xử lý được yêu cầu. Hãy thử lại sau ít phút hoặc báo Phòng Khảo thí và Đảm bảo chất lượng.';
    case 'API_UNAUTHORIZED': return 'Phiên đăng nhập của bạn đã hết hạn. Hãy đăng nhập lại để tiếp tục.';
    case 'API_FORBIDDEN': return 'Hồ sơ làm việc hiện tại không có quyền thực hiện thao tác này.';
    case 'API_NOT_FOUND': return 'Bản ghi bạn đang mở không còn tồn tại trên hệ thống. Hãy tải lại trang để cập nhật danh sách mới nhất.';
    case 'API_INVALID_REQUEST': return 'Thông tin gửi lên chưa đúng định dạng yêu cầu. Hãy kiểm tra lại các trường vừa nhập.';
    case 'API_PAYLOAD_TOO_LARGE': return 'Dữ liệu hoặc tệp tải lên vượt quá dung lượng cho phép. Hãy giảm dung lượng tệp rồi gửi lại.';
    case 'API_RATE_LIMITED': return 'Tài khoản của bạn gửi quá nhiều yêu cầu trong thời gian ngắn. Hãy chờ khoảng một phút rồi thử lại.';
    case 'API_INVALID_RESPONSE': return 'Máy chủ trả về dữ liệu không đúng định dạng nên hệ thống chưa hiển thị được. Hãy tải lại trang.';
    case 'API_RESPONSE_READ_ERROR': return 'Đường truyền bị gián đoạn trước khi hệ thống nhận đủ dữ liệu từ máy chủ. Hãy tải lại trang trước khi thao tác tiếp.';
    case 'DATA_CONFLICT': return 'Dữ liệu vừa nhập bị trùng hoặc đã có người khác cập nhật trước đó. Hãy tải lại trang để kiểm tra.';
    case 'DATA_REFERENCE_CONFLICT': return 'Bản ghi này đang gắn với dữ liệu khác trong hệ thống nên chưa thể thay đổi. Hãy tải lại trang để kiểm tra các mục liên quan.';
    default: return 'Hệ thống chưa xử lý được yêu cầu vừa gửi. Hãy tải lại trang rồi thử lại.';
  }
}

/** Domain messages share one fallback and never infer a network failure from an unknown exception. */
export function apiErrorMessage(
  error: unknown,
  resolveCode: (code: string | null | undefined) => string = commonApiErrorMessage,
): string {
  if (!(error instanceof ApiError)) return commonApiErrorMessage(null);
  const message = resolveCode(error.errorCode);
  return error.traceId ? `${message} Mã tra cứu: ${error.traceId}.` : message;
}

let cachedCsrfToken: string | null = null;
let csrfTokenPromise: Promise<string> | null = null;

export async function getCsrfToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedCsrfToken) {
    return cachedCsrfToken;
  }

  if (!csrfTokenPromise || forceRefresh) {
    csrfTokenPromise = apiRequest<{ token: string }>('/api/auth/csrf')
      .then((res) => {
        cachedCsrfToken = res.token;
        return res.token;
      })
      .finally(() => {
        csrfTokenPromise = null;
      });
  }

  return csrfTokenPromise;
}

export async function csrfRequest<T>(
  path: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  body?: unknown,
): Promise<T> {
  const token = await getCsrfToken();
  try {
    return await apiRequest<T>(path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-TOKEN': token,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error instanceof ApiError && error.errorCode === 'AUTH_CSRF_INVALID') {
      const freshToken = await getCsrfToken(true);
      return apiRequest<T>(path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-TOKEN': freshToken,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    }
    throw error;
  }
}
