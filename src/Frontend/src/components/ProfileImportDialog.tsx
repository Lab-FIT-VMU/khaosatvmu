import { useId, useRef, useState } from 'react';
import { CircleAlert, Download, FileSpreadsheet, LoaderCircle, Upload } from 'lucide-react';
import {
  downloadProfileFailedRows,
  downloadProfileImportTemplate,
  parseProfileImportFile,
  ProfileImportFileError,
  type ImportProfileRow,
  type InvalidRoleRow,
  type ProfileImportFileErrorCode,
  type ProfileRoleOption,
} from '../utils/profileImportExcel';
import { ExportFailedRowsButton } from './ExportFailedRowsButton';
import { Modal } from './Modal';
import { ImportConfirmation } from './ImportConfirmation';
import '../styles/auth-admin.css';

interface ProfileImportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** Các vai trò đang có, đọc từ bảng "Roles". */
  roleOptions: ProfileRoleOption[];
  /** Gửi các dòng lên API. Trả về thông báo lỗi, null nếu thành công. */
  onImport: (rows: ImportProfileRow[]) => Promise<string | null>;
}

const fileErrorMessages: Record<ProfileImportFileErrorCode, string> = {
  FILE_TYPE: 'Hệ thống chỉ nhận tệp Excel có định dạng .xlsx.',
  FILE_SIZE: 'Dung lượng tệp Excel không được vượt quá 5 MB.',
  FILE_EMPTY: 'Tệp Excel không có dữ liệu nào để nhập.',
  EMAIL_HEADER_MISSING: 'Hàng tiêu đề của tệp Excel đang thiếu cột "Email giảng viên".',
  ROLE_HEADER_MISSING: 'Hàng tiêu đề của tệp Excel đang thiếu cột "Vai trò".',
  NO_DATA_ROWS: 'Tệp Excel chưa có dòng dữ liệu nào có email.',
  READ_FAILED: 'Hệ thống không đọc được tệp Excel. Hãy kiểm tra xem tệp có bị hỏng hoặc đặt mật khẩu không.',
};

export function ProfileImportDialog({ isOpen, onClose, roleOptions, onImport }: ProfileImportDialogProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<ImportProfileRow[]>([]);
  const [invalidRoleRows, setInvalidRoleRows] = useState<InvalidRoleRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);

  const resetFile = () => {
    if (inputRef.current) inputRef.current.value = '';
    setFileName('');
    setRows([]);
    setInvalidRoleRows([]);
    setParseError(null);
    setFormError(null);
  };

  const exportInvalidRoleRows = () =>
    downloadProfileFailedRows(
      invalidRoleRows.map((row) => ({
        rowNumber: row.rowNumber,
        // Tệp đọc lên không giữ họ tên của dòng sai vai trò, nên để trống cột đó.
        values: ['', row.email, row.rawRole],
        reason: row.rawRole
          ? 'Vai trò không nằm trong danh sách vai trò điền được'
          : 'Chưa điền vai trò',
      }))
    );

  const handleClose = () => {
    if (parsing || saving) return;
    resetFile();
    onClose();
  };

  const handleFileChange = async (file?: File) => {
    resetFile();
    if (!file) return;

    setFileName(file.name);
    setParsing(true);
    try {
      const result = await parseProfileImportFile(file, roleOptions);
      setRows(result.rows);
      setInvalidRoleRows(result.invalidRoleRows);
    } catch (error) {
      setParseError(
        error instanceof ProfileImportFileError
          ? fileErrorMessages[error.code]
          : fileErrorMessages.READ_FAILED
      );
    } finally {
      setParsing(false);
    }
  };

  const handleImport = async () => {
    if (rows.length === 0) return;
    // Bỏ qua dòng sai thì cấp thiếu người mà không ai biết; bắt sửa tệp rồi tải lại.
    if (invalidRoleRows.length > 0) {
      setFormError(`Tệp đang có ${invalidRoleRows.length} dòng sai tên vai trò. Bạn hãy sửa lại tệp Excel rồi tải lên lại.`);
      return;
    }

    setSaving(true);
    const message = await onImport(rows);
    setSaving(false);

    if (message) {
      setFormError(message);
      return;
    }
    handleClose();
  };

  return (
    <Modal stepFlow isOpen={isOpen} onClose={handleClose} title="Cấp hồ sơ làm việc từ Excel">
      <div className="admin-import-dialog" aria-busy={parsing || saving}>
        <div className="admin-form-intro">
          <FileSpreadsheet aria-hidden="true" />
          <p>
            Hàng đầu tiên cần có cột <strong>Email giảng viên</strong> và cột{' '}
            <strong>Vai trò</strong>. Hệ thống đối chiếu tài khoản theo email, cột Họ tên chỉ dùng để
            kiểm tra lại thông tin. Tên và mã hồ sơ làm việc sẽ được tạo tự động theo vai trò nên không cần điền.
          </p>
        </div>

        <div className="import-template-row">
          <span>Tệp mẫu có sẵn bảng tra tên vai trò cần điền.</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void downloadProfileImportTemplate(roleOptions)}
          >
            <Download aria-hidden="true" />
            Tải tệp mẫu
          </button>
        </div>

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
            disabled={parsing || saving}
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

        {formError && (
          <div className="admin-alert" role="alert">
            <CircleAlert aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        {invalidRoleRows.length > 0 && (
          <section className="admin-import-preview" aria-label="Dòng có vai trò sai">
            <header>
              <strong>{invalidRoleRows.length} dòng có tên vai trò không hợp lệ</strong>
              <span>Hãy sửa các dòng lỗi trong tệp Excel rồi tải lại</span>
            </header>
            <ExportFailedRowsButton count={invalidRoleRows.length} onExport={exportInvalidRoleRows} />
            <div className="admin-import-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Dòng</th>
                    <th>Email</th>
                    <th>Vai trò đã điền</th>
                  </tr>
                </thead>
                <tbody>
                  {invalidRoleRows.map((row) => (
                    <tr key={row.rowNumber}>
                      <td style={{ textAlign: 'right' }}>{row.rowNumber}</td>
                      <td>{row.email}</td>
                      <td>{row.rawRole || '(trống)'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {rows.length > 0 && (
          <section className="admin-import-preview" aria-label="Xem trước hồ sơ làm việc">
            <header>
              <strong>{rows.length} hồ sơ làm việc sẵn sàng cấp</strong>
              <span>Hiển thị toàn bộ danh sách</span>
            </header>
            <div className="admin-import-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Dòng</th>
                    <th>Họ tên</th>
                    <th>Email</th>
                    <th>Vai trò</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.rowNumber}>
                      <td style={{ textAlign: 'right' }}>{row.rowNumber}</td>
                      <td>{row.fullName || '—'}</td>
                      <td>{row.email}</td>
                      <td>{row.roleLabel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <div className="modal-footer admin-inline-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleClose}
            disabled={parsing || saving}
          >
            Hủy
          </button>
          <ImportConfirmation
            rows={rows}
            fileName={fileName}
            destination="Danh sách hồ sơ làm việc"
            description="Mỗi dòng sẽ cấp một hồ sơ làm việc theo vai trò cho tài khoản có email tương ứng. Cột Họ và tên trong tệp chỉ dùng để đối chiếu."
            columns={[
              { key: 'fullName', label: 'Họ và tên' },
              { key: 'email', label: 'Email' },
              { key: 'roleLabel', label: 'Vai trò' },
              { key: 'roleCode', label: 'Mã vai trò' },
            ]}
            disabled={rows.length === 0 || invalidRoleRows.length > 0 || parsing || saving}
            onConfirm={handleImport}
          />
        </div>
      </div>
    </Modal>
  );
}
