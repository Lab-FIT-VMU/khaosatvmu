import { useId, useRef, useState } from 'react';
import {
  CheckCircle2,
  CircleAlert,
  Download,
  FileSpreadsheet,
  LoaderCircle,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { EXCEL_IMPORT_ERRORS, missingExcelHeaderMessage } from '../utils/excelImportMessages';
import {
  downloadMajorFailedRows,
  downloadMajorImportTemplate,
  parseMajorImportFile,
  MajorImportFileError,
  type MajorImportFileErrorCode,
  type ImportMajorRow,
} from '../utils/majorImportExcel';
import { apiErrorMessage } from '../services/apiClient';
import { catalogErrorMessage, type CatalogImportResponse } from '../services/catalogApi';
import type { Faculty } from '../types';
import { majorImportReason } from '../utils/catalogImportRowReasons';
import type { ImportSheetChoice } from '../utils/importSheets';
import { ExportFailedRowsButton } from './ExportFailedRowsButton';
import { ImportSheetPicker } from './ImportSheetPicker';
import { Modal } from './Modal';
import { ImportConfirmation } from './ImportConfirmation';

interface MajorImportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** Đưa vào sheet tra cứu của tệp mẫu để người điền chép đúng tên khoa / viện. */
  faculties: Faculty[];
  /** Gửi danh sách lên API và trả về kết quả từng dòng. */
  onImport: (rows: ImportMajorRow[]) => Promise<CatalogImportResponse>;
}

const fileErrorMessages: Record<MajorImportFileErrorCode, string> = {
  FILE_TYPE: EXCEL_IMPORT_ERRORS.FILE_TYPE,
  FILE_SIZE: EXCEL_IMPORT_ERRORS.FILE_SIZE,
  FILE_EMPTY: EXCEL_IMPORT_ERRORS.FILE_EMPTY,
  CODE_HEADER_MISSING: missingExcelHeaderMessage('Mã ngành'),
  NAME_HEADER_MISSING: missingExcelHeaderMessage('Tên ngành đào tạo'),
  FACULTY_HEADER_MISSING: missingExcelHeaderMessage('Tên khoa viện'),
  NO_DATA_ROWS: 'Tệp Excel chưa có dòng ngành đào tạo nào.',
  READ_FAILED: EXCEL_IMPORT_ERRORS.READ_FAILED,
};

export function MajorImportDialog({
  isOpen,
  onClose,
  faculties,
  onImport,
}: MajorImportDialogProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  // Giữ tệp để đọc lại khi người dùng đổi sheet.
  const [file, setFile] = useState<File | null>(null);
  const [sheetChoice, setSheetChoice] = useState<ImportSheetChoice | null>(null);
  const [rows, setRows] = useState<ImportMajorRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [result, setResult] = useState<CatalogImportResponse | null>(null);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [templateError, setTemplateError] = useState<string | null>(null);

  const reset = () => {
    if (inputRef.current) inputRef.current.value = '';
    setFileName('');
    setFile(null);
    setSheetChoice(null);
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

  /** Đọc tệp; `sheetName` bỏ trống thì tự chọn sheet đủ cột bắt buộc. */
  const readFile = async (source: File, sheetName?: string) => {
    setParsing(true);
    setParseError(null);
    setRows([]);
    try {
      const parsed = await parseMajorImportFile(source, sheetName);
      setRows(parsed.rows);
      setSheetChoice(parsed);
    } catch (error) {
      setParseError(
        error instanceof MajorImportFileError
          ? fileErrorMessages[error.code]
          : fileErrorMessages.READ_FAILED
      );
      if (sheetName) setSheetChoice((previous) => (previous ? { ...previous, sheetName } : previous));
    } finally {
      setParsing(false);
    }
  };

  const handleFileChange = async (selected?: File) => {
    reset();
    if (!selected) return;

    setFileName(selected.name);
    setFile(selected);
    await readFile(selected);
  };

  const handleImport = async () => {
    if (rows.length === 0) return;
    setImporting(true);
    setRequestError(null);
    try {
      setResult(await onImport(rows));
    } catch (error) {
      setRequestError(
        apiErrorMessage(error, catalogErrorMessage)
      );
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true);
    setTemplateError(null);
    try {
      await downloadMajorImportTemplate(faculties);
    } catch {
      setTemplateError(EXCEL_IMPORT_ERRORS.TEMPLATE_DOWNLOAD_FAILED);
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const failedItems = result?.items.filter((item) => !item.succeeded) ?? [];

  // Lý do cụ thể của từng dòng bị bỏ qua: nêu giá trị gây lỗi, gợi ý giá trị đúng, dòng trùng trước đó.
  const rowByNumber = new Map(rows.map((row) => [row.rowNumber, row]));
  const reasonOf = (item: { rowNumber: number; errorCode?: string | null }) =>
    majorImportReason(item.errorCode, rowByNumber.get(item.rowNumber), rows, faculties);

  const exportFailedItems = () => {
    const rowByNumber = new Map(rows.map((row) => [row.rowNumber, row]));

    return downloadMajorFailedRows(
      failedItems.map((item) => {
        const row = rowByNumber.get(item.rowNumber);
        return {
          rowNumber: item.rowNumber,
          values: [
            row?.majorCode ?? '',
            row?.majorName ?? item.name ?? '',
            row?.facultyName ?? item.facultyName ?? '',
          ],
          reason: reasonOf(item),
        };
      })
    );
  };

  return (
    <Modal stepFlow isOpen={isOpen} onClose={handleClose} title="Nhập ngành đào tạo từ Excel">
      <div className="admin-import-dialog" aria-busy={parsing}>
        <div className="admin-form-intro">
          <FileSpreadsheet aria-hidden="true" />
          <p>
            Hàng đầu tiên cần có các cột <strong>Mã ngành</strong>, <strong>Tên ngành đào tạo</strong>{' '}
            và <strong>Tên khoa viện</strong>. Điền tên hoặc mã khoa / viện trong cột này.
          </p>
        </div>

        {!result && (
          <>
            <div className="import-template-row">
              <span>
                Tải tệp mẫu để điền đúng định dạng. Trang tính{' '}
                <strong>Danh sách khoa / viện</strong> có sẵn tên để đối chiếu.
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void handleDownloadTemplate()}
                disabled={downloadingTemplate}
              >
                {downloadingTemplate ? (
                  <LoaderCircle className="auth-spin" aria-hidden="true" />
                ) : (
                  <Download aria-hidden="true" />
                )}
                {downloadingTemplate ? 'Đang tạo tệp...' : 'Tải tệp mẫu'}
              </button>
            </div>

            {templateError && (
              <div className="admin-alert" role="alert">
                <CircleAlert aria-hidden="true" />
                <span>{templateError}</span>
              </div>
            )}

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

            <ImportSheetPicker
              choice={sheetChoice}
              disabled={parsing || importing}
              requiredColumnsLabel="Mã ngành / Tên ngành / Tên khoa viện"
              onChange={(name) => file && void readFile(file, name)}
            />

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

            {requestError && (
              <div className="admin-alert" role="alert">
                <CircleAlert aria-hidden="true" />
                <span>{requestError}</span>
              </div>
            )}

            {rows.length > 0 && (
              <section className="admin-import-preview" aria-label="Xem trước dữ liệu sẽ nhập">
                <header>
                  <strong>{rows.length} ngành đào tạo sẵn sàng để nhập</strong>
                  <span>Hiển thị toàn bộ danh sách</span>
                </header>
                <div className="admin-import-table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Dòng</th>
                        <th>Mã ngành</th>
                        <th>Tên ngành đào tạo</th>
                        <th>Tên khoa viện</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.rowNumber}>
                          <td style={{ textAlign: 'right' }}>{row.rowNumber}</td>
                          <td>
                            {row.majorCode || (
                              <span className="admin-import-invalid">Thiếu mã ngành</span>
                            )}
                          </td>
                          <td>
                            {row.majorName || (
                              <span className="admin-import-invalid">Thiếu tên ngành đào tạo</span>
                            )}
                          </td>
                          <td>
                            {row.facultyName || (
                              <span className="admin-import-invalid">Thiếu tên khoa / viện</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}

        {result && (
          <section className="admin-import-result" aria-live="polite">
            <div className={`admin-import-summary ${result.skippedCount > 0 ? 'has-warnings' : ''}`}>
              {result.skippedCount > 0 ? (
                <CircleAlert aria-hidden="true" />
              ) : (
                <CheckCircle2 aria-hidden="true" />
              )}
              <div>
                <strong>Hệ thống đã xử lý {result.totalCount} dòng dữ liệu</strong>
                <span>
                  Đã thêm {result.createdCount} ngành đào tạo và bỏ qua {result.skippedCount} dòng không hợp lệ.
                </span>
              </div>
            </div>

            <ExportFailedRowsButton count={failedItems.length} onExport={exportFailedItems} />

            {failedItems.length > 0 && (
              <div className="admin-import-table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Dòng</th>
                      <th>Tên ngành đào tạo</th>
                      <th>Khoa / Viện</th>
                      <th>Lý do bỏ qua</th>
                    </tr>
                  </thead>
                  <tbody>
                    {failedItems.map((item) => (
                      <tr key={`${item.rowNumber}-${item.name}`}>
                        <td style={{ textAlign: 'right' }}>{item.rowNumber}</td>
                        <td>{item.name || 'Không có'}</td>
                        <td>{item.facultyName || 'Không có'}</td>
                        <td>{reasonOf(item)}</td>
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
              <button type="button" className="btn btn-primary" onClick={handleClose}>
                Đóng
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleClose}
                disabled={parsing || importing}
              >
                Hủy
              </button>
              <ImportConfirmation
                rows={rows}
                fileName={fileName}
                sheetName={sheetChoice?.sheetName}
                destination="Danh mục ngành đào tạo"
                columns={[
                  { key: 'majorCode', label: 'Mã ngành' },
                  { key: 'majorName', label: 'Ngành đào tạo' },
                  { key: 'facultyName', label: 'Khoa / viện' },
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
