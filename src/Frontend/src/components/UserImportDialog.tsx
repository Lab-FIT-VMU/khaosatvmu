import { useId, useRef, useState } from 'react';
import {
  CheckCircle2,
  CircleAlert,
  FileSpreadsheet,
  LoaderCircle,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { adminApi } from '../services/adminApi';
import { apiErrorMessage } from '../services/apiClient';
import { adminErrorMessage, adminErrorMessages as importErrorMessages } from '../services/adminErrorMessages';
import type { AdminUserImportResult, ImportAdminUserRow } from '../types';
import {
  parseUserImportFile,
  UserImportFileError,
  type UserImportFileErrorCode,
} from '../utils/userImportExcel';
import { Modal } from './Modal';
import { ImportConfirmation } from './ImportConfirmation';

interface UserImportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (result: AdminUserImportResult) => void | Promise<void>;
}

const fileErrorMessages: Record<UserImportFileErrorCode, string> = {
  FILE_TYPE: 'Hệ thống chỉ nhận tệp Excel có định dạng .xlsx.',
  FILE_SIZE: 'Dung lượng tệp Excel không được vượt quá 5 MB.',
  FILE_EMPTY: 'Tệp Excel không có dữ liệu nào để nhập.',
  EMAIL_HEADER_MISSING: 'Hàng tiêu đề của tệp Excel đang thiếu cột "Email".',
  NO_DATA_ROWS: 'Tệp Excel chưa có dòng tài khoản nào.',
  READ_FAILED: 'Hệ thống không đọc được tệp Excel. Hãy kiểm tra xem tệp có bị hỏng hoặc đặt mật khẩu không.',
};

function requestErrorMessage(error: unknown): string {
  return apiErrorMessage(error, adminErrorMessage);
}

export function UserImportDialog({ isOpen, onClose, onImported }: UserImportDialogProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<ImportAdminUserRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [result, setResult] = useState<AdminUserImportResult | null>(null);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);

  const reset = () => {
    if (inputRef.current) inputRef.current.value = '';
    setFileName('');
    setRows([]);
    setParseError(null);
    setRequestError(null);
    setResult(null);
  };

  const handleClose = () => {
    if (parsing || importing) return;
    reset();
    onClose();
  };

  const handleFileChange = async (file?: File) => {
    reset();
    if (!file) return;

    setFileName(file.name);
    setParsing(true);
    try {
      setRows(await parseUserImportFile(file));
    } catch (error) {
      setParseError(error instanceof UserImportFileError
        ? fileErrorMessages[error.code]
        : fileErrorMessages.READ_FAILED);
    } finally {
      setParsing(false);
    }
  };

  const handleImport = async () => {
    if (rows.length === 0) return;

    setImporting(true);
    setRequestError(null);
    try {
      const response = await adminApi.importUsers(rows);
      setResult(response);
      await onImported(response);
    } catch (error) {
      setRequestError(requestErrorMessage(error));
    } finally {
      setImporting(false);
    }
  };

  const failedItems = result?.items.filter((item) => !item.succeeded) ?? [];

  return (
    <Modal stepFlow isOpen={isOpen} onClose={handleClose} title="Nhập tài khoản từ Excel">
      <div className="admin-import-dialog" aria-busy={parsing || importing}>
        <div className="admin-form-intro">
          <FileSpreadsheet aria-hidden="true" />
          <p>Hàng đầu tiên cần có cột <strong>Email</strong>, cột <strong>Họ và tên</strong> là tùy chọn.</p>
        </div>

        {!result && (
          <>
            <label className="admin-import-picker" htmlFor={inputId}>
              <Upload aria-hidden="true" />
              <span>
                <strong>{fileName || 'Chọn tệp Excel'}</strong>
                <small>Định dạng .xlsx, dung lượng tối đa 5 MB</small>
              </span>
              <span className="btn btn-secondary">Chọn tệp Excel</span>
              <input
                ref={inputRef}
                id={inputId}
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                disabled={parsing || importing}
                onChange={(event) => void handleFileChange(event.target.files?.[0])}
              />
            </label>

            {parsing && (
              <div className="admin-import-state" role="status">
                <LoaderCircle className="auth-spin" aria-hidden="true" />
                Đang đọc tệp Excel...
              </div>
            )}

            {parseError && (
              <div className="admin-alert" role="alert">
                <CircleAlert aria-hidden="true" />
                <span>{parseError}</span>
              </div>
            )}

            {rows.length > 0 && (
              <section className="admin-import-preview" aria-label="Xem trước dữ liệu sẽ nhập">
                <header>
                  <strong>{rows.length} tài khoản sẵn sàng nhập</strong>
                  <span>Hiển thị toàn bộ danh sách</span>
                </header>
                <div className="admin-import-table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Dòng</th>
                        <th>Email</th>
                        <th>Họ và tên</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.rowNumber}>
                          <td style={{ textAlign: 'right' }}>{row.rowNumber}</td>
                          <td>{row.email || <span className="admin-import-invalid">Thiếu địa chỉ email</span>}</td>
                          <td>{row.displayName || 'Để trống'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {requestError && (
              <div className="admin-alert" role="alert">
                <CircleAlert aria-hidden="true" />
                <span>{requestError}</span>
              </div>
            )}
          </>
        )}

        {result && (
          <section className="admin-import-result" aria-live="polite">
            <div className={`admin-import-summary ${result.skippedCount > 0 ? 'has-warnings' : ''}`}>
              {result.skippedCount > 0
                ? <CircleAlert aria-hidden="true" />
                : <CheckCircle2 aria-hidden="true" />}
              <div>
                <strong>Hệ thống đã xử lý {result.totalCount} dòng dữ liệu</strong>
                <span>Đã tạo {result.createdCount} tài khoản và bỏ qua {result.skippedCount} dòng không hợp lệ.</span>
              </div>
            </div>

            {failedItems.length > 0 && (
              <div className="admin-import-table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Dòng</th>
                      <th>Email</th>
                      <th>Lý do bỏ qua</th>
                    </tr>
                  </thead>
                  <tbody>
                    {failedItems.map((item) => (
                      <tr key={`${item.rowNumber}-${item.email}`}>
                        <td style={{ textAlign: 'right' }}>{item.rowNumber}</td>
                        <td>{item.email || 'Không có'}</td>
                        <td>{importErrorMessages[item.errorCode ?? ''] ?? 'Dữ liệu không hợp lệ'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        <div className="modal-footer admin-inline-footer">
          {result ? (
            <>
              <button type="button" className="btn btn-secondary" onClick={reset}>
                <RotateCcw aria-hidden="true" />
                Nhập tệp khác
              </button>
              <button type="button" className="btn btn-primary" onClick={handleClose}>Đóng</button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-secondary" onClick={handleClose} disabled={parsing || importing}>Hủy</button>
              <ImportConfirmation
                rows={rows}
                fileName={fileName}
                destination="Danh sách tài khoản"
                columns={[
                  { key: 'email', label: 'Email' },
                  { key: 'displayName', label: 'Họ và tên' },
                ]}
                disabled={rows.length === 0 || parsing || importing}
                onConfirm={handleImport}
              />
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
