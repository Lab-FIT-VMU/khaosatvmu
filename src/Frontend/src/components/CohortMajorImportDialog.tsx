import { useEffect, useId, useRef, useState } from 'react';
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
  downloadCohortMajorFailedRows,
  downloadCohortMajorImportTemplate,
  detectCohortCode,
  parseCohortMajorImportFile,
  CohortMajorImportFileError,
  type CohortMajorImportFileErrorCode,
  type ImportCohortMajorRow,
} from '../utils/cohortMajorImportExcel';
import { apiErrorMessage } from '../services/apiClient';
import {
  cohortErrorMessage,
  type Cohort,
  type CohortImportResponse,
} from '../services/cohortApi';
import type { Major } from '../types';
import { cohortMajorImportReason } from '../utils/catalogImportRowReasons';
import type { ImportSheetChoice } from '../utils/importSheets';
import { ExportFailedRowsButton } from './ExportFailedRowsButton';
import { ImportSheetPicker } from './ImportSheetPicker';
import { Modal } from './Modal';
import { ImportConfirmation } from './ImportConfirmation';
import { SearchableSelect } from './SearchableSelect';

interface CohortMajorImportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  cohorts: Cohort[];
  /** Khóa đang chọn ở cột trái, dùng làm mặc định. */
  defaultCohortId: number | null;
  /** Đưa vào sheet tra cứu của tệp mẫu để người điền chép đúng tên ngành. */
  majors: Major[];
  onImport: (cohortId: number, rows: ImportCohortMajorRow[]) => Promise<CohortImportResponse>;
}

const fileErrorMessages: Record<CohortMajorImportFileErrorCode, string> = {
  FILE_TYPE: EXCEL_IMPORT_ERRORS.FILE_TYPE,
  FILE_SIZE: EXCEL_IMPORT_ERRORS.FILE_SIZE,
  FILE_EMPTY: EXCEL_IMPORT_ERRORS.FILE_EMPTY,
  CODE_HEADER_MISSING: missingExcelHeaderMessage('Khóa ngành đào tạo'),
  NAME_HEADER_MISSING: missingExcelHeaderMessage('Ngành đào tạo'),
  STUDENT_COUNT_HEADER_MISSING: missingExcelHeaderMessage('Số lượng sinh viên đầu vào'),
  MULTIPLE_COHORTS: 'Tệp Excel đang chứa mã lớp của từ hai khóa học trở lên. Mỗi tệp chỉ được nhập cho một khóa học.',
  NO_DATA_ROWS: 'Tệp Excel chưa có dòng khóa ngành nào.',
  READ_FAILED: EXCEL_IMPORT_ERRORS.READ_FAILED,
};

export function CohortMajorImportDialog({
  isOpen,
  onClose,
  cohorts,
  defaultCohortId,
  majors,
  onImport,
}: CohortMajorImportDialogProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  // Giữ tệp để đọc lại khi người dùng đổi sheet.
  const [file, setFile] = useState<File | null>(null);
  const [sheetChoice, setSheetChoice] = useState<ImportSheetChoice | null>(null);
  const [rows, setRows] = useState<ImportCohortMajorRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [result, setResult] = useState<CohortImportResponse | null>(null);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [cohortId, setCohortId] = useState('');
  const selectedCohort = cohorts.find((cohort) => String(cohort.cohortId) === cohortId) ?? null;
  const detectedFileCohort = [...new Set(
    rows.map((row) => detectCohortCode(row.cohortMajorCode)).filter((value): value is string => value !== null)
  )][0] ?? null;
  const cohortMismatch = detectedFileCohort !== null
    && selectedCohort !== null
    && detectedFileCohort !== selectedCohort.cohortCode.replace(/\D/g, '');

  // Tệp không có cột khóa học, nên chọn một lần cho cả lần import.
  useEffect(() => {
    if (!isOpen) return;
    setCohortId(String(defaultCohortId ?? cohorts[0]?.cohortId ?? ''));
  }, [isOpen, defaultCohortId, cohorts]);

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
      const parsed = await parseCohortMajorImportFile(source, sheetName);
      setRows(parsed.rows);
      setSheetChoice(parsed);
    } catch (error) {
      setParseError(
        error instanceof CohortMajorImportFileError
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
    if (!cohortId) {
      setRequestError('Bạn hãy chọn khóa học cần nhập dữ liệu trước khi tiếp tục.');
      return;
    }
    if (cohortMismatch) {
      setRequestError(`Tệp thuộc K${detectedFileCohort} nhưng khóa đang chọn là ${selectedCohort?.cohortName}. Chọn đúng khóa học hoặc dùng tệp khác.`);
      return;
    }
    setImporting(true);
    setRequestError(null);
    try {
      setResult(await onImport(Number(cohortId), rows));
    } catch (error) {
      setRequestError(
        apiErrorMessage(error, cohortErrorMessage)
      );
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true);
    setTemplateError(null);
    try {
      await downloadCohortMajorImportTemplate(majors, selectedCohort);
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
    cohortMajorImportReason(item.errorCode, cohortErrorMessage(item.errorCode), rowByNumber.get(item.rowNumber), rows, majors);

  const exportFailedItems = () => {
    const rowByNumber = new Map(rows.map((row) => [row.rowNumber, row]));

    return downloadCohortMajorFailedRows(
      failedItems.map((item) => {
        const row = rowByNumber.get(item.rowNumber);
        return {
          rowNumber: item.rowNumber,
          values: [
            row?.cohortMajorCode ?? item.cohortMajorCode ?? '',
            row?.majorName ?? '',
            row?.studentCount === null || row?.studentCount === undefined
              ? ''
              : String(row.studentCount),
          ],
          reason: reasonOf(item),
        };
      })
    );
  };

  return (
    <Modal stepFlow isOpen={isOpen} onClose={handleClose} title="Nhập khóa ngành đào tạo từ Excel">
      <div className="admin-import-dialog" aria-busy={parsing}>
        <div className="admin-form-intro">
          <FileSpreadsheet aria-hidden="true" />
          <p>
            Hàng đầu tiên cần có các cột <strong>Khóa ngành đào tạo</strong>,{' '}
            <strong>Ngành đào tạo</strong> và <strong>Số lượng sinh viên đầu vào</strong>. Mỗi tệp
            chỉ chứa <strong>một khóa học</strong>, ngành đào tạo tra theo tên trong danh mục.
          </p>
        </div>

        {!result && (
          <>
            <div className="form-group">
              <label htmlFor={`${inputId}-cohort`}>Khóa học nhận dữ liệu</label>
              <SearchableSelect
                id={`${inputId}-cohort`}
                value={cohortId}
                onChange={setCohortId}
                required
                placeholder="Chọn khóa học"
                options={cohorts.map((cohort) => ({
                  value: String(cohort.cohortId),
                  label: `${cohort.cohortName} (${cohort.academicYearName})`,
                }))}
              />
            </div>

            <div className="import-template-row">
              <span>
                Tải tệp mẫu để điền đúng định dạng. Trang tính{' '}
                <strong>Danh sách ngành</strong> có sẵn tên ngành để đối chiếu.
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
              requiredColumnsLabel="Khóa ngành / Ngành / Số sinh viên"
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

            {cohortMismatch && !requestError && (
              <div className="admin-alert" role="alert">
                <CircleAlert aria-hidden="true" />
                <span>
                  Tệp thuộc <strong>K{detectedFileCohort}</strong> nhưng khóa đang chọn là{' '}
                  <strong>{selectedCohort?.cohortName}</strong>. Hệ thống sẽ không cho nhập dữ liệu sai khóa.
                </span>
              </div>
            )}

            {rows.length > 0 && (
              <section className="admin-import-preview" aria-label="Xem trước dữ liệu sẽ nhập">
                <header>
                  <strong>{rows.length} khóa ngành đào tạo sẵn sàng để nhập</strong>
                  <span>Hiển thị toàn bộ danh sách</span>
                </header>
                <div className="admin-import-table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Dòng</th>
                        <th>Khóa ngành đào tạo</th>
                        <th>Ngành đào tạo</th>
                        <th>Số lượng sinh viên đầu vào</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.rowNumber}>
                          <td style={{ textAlign: 'right' }}>{row.rowNumber}</td>
                          <td>
                            {row.cohortMajorCode || (
                              <span className="admin-import-invalid">Thiếu mã khóa ngành</span>
                            )}
                          </td>
                          <td>
                            {row.majorName || (
                              <span className="admin-import-invalid">Thiếu tên ngành</span>
                            )}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {row.studentCount === null ? (
                              <span className="admin-import-invalid">Thiếu số lượng</span>
                            ) : (
                              row.studentCount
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
                  Đã thêm {result.createdCount} khóa ngành, cập nhật {result.updatedCount} khóa ngành và bỏ qua {result.skippedCount} dòng không hợp lệ.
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
                      <th>Khóa ngành đào tạo</th>
                      <th>Lý do bỏ qua</th>
                    </tr>
                  </thead>
                  <tbody>
                    {failedItems.map((item) => (
                      <tr key={`${item.rowNumber}-${item.cohortMajorCode}`}>
                        <td style={{ textAlign: 'right' }}>{item.rowNumber}</td>
                        <td>{item.cohortMajorCode || 'Không có'}</td>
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
                destination={selectedCohort?.cohortName ?? cohortId}
                key={cohortId}
                description="Khóa ngành đã có sẽ được cập nhật ngành đào tạo và số sinh viên đầu vào theo tệp."
                columns={[
                  { key: 'cohortMajorCode', label: 'Khóa ngành đào tạo' },
                  { key: 'majorName', label: 'Ngành đào tạo' },
                  { key: 'studentCount', label: 'Sinh viên đầu vào' },
                ]}
                disabled={rows.length === 0 || parsing || importing || !cohortId || cohortMismatch}
                onConfirm={handleImport}
              />
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
