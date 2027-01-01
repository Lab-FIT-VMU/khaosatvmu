import { graduationErrorMessage } from '../../services/graduationErrorMessages';
import { useEffect, useState } from 'react';
import { AlertTriangle, Eye, FileSpreadsheet, LoaderCircle } from 'lucide-react';
import { Modal } from '../Modal';
import { graduationAnalytics2Api } from '../../services/graduationAnalytics2Api';
import type {
  GraduationImportPreviewV3,
  GraduationManagedPeriod,
} from '../../types/graduationAnalytics2';

const BASE_ACADEMIC_YEAR_START = 2018;
const BASE_COHORT_NUMBER = 59;
const STANDARD_PROGRAM_YEARS = 4;

const isOnTime = (
  cohortCode: string,
  academicYearStart: number,
  month: number | null,
  year: number | null,
) => {
  const digits = (cohortCode ?? '').replace(/\D/g, '');
  if (!digits) return false;
  const cohortYearStart = BASE_ACADEMIC_YEAR_START + (Number(digits) - BASE_COHORT_NUMBER);
  if (month !== null && year !== null) {
    return year * 12 + month <= (cohortYearStart + STANDARD_PROGRAM_YEARS + 1) * 12 + 1;
  }
  return academicYearStart - cohortYearStart === STANDARD_PROGRAM_YEARS - 1;
};

const statusLabel = (
  cohortCode: string,
  academicYearStart: number,
  month: number | null,
  year: number | null,
  isWorkStudy: boolean,
) => `${isOnTime(cohortCode, academicYearStart, month, year) ? 'Đúng hạn' : 'Quá hạn'}${isWorkStudy ? ' · VLVH' : ''}`;

interface GraduationSavedPreviewDialogProps {
  period: GraduationManagedPeriod | null;
  onClose: () => void;
}

const uploadedAtLabel = (value: string) => {
  const date = new Date(value);
  return `${date.toLocaleTimeString('vi-VN')} ngày ${date.toLocaleDateString('vi-VN')}`;
};

export function GraduationSavedPreviewDialog({
  period,
  onClose,
}: GraduationSavedPreviewDialogProps) {
  const [preview, setPreview] = useState<GraduationImportPreviewV3 | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!period) {
      setPreview(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setPreview(null);
    setError(null);
    void graduationAnalytics2Api.activePreview(period.periodId)
      .then((result) => {
        if (!cancelled) setPreview(result);
      })
      .catch(error => {
        if (!cancelled) setError(graduationErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [period]);

  return <Modal
    isOpen={Boolean(period)}
    onClose={onClose}
    title={period ? `Xem dữ liệu đã tải lên · Đợt ${period.roundNumber} · ${period.academicYearLabel}` : ''}
    size="data-preview"
  >
    <div className="graduation-import" aria-busy={loading}>
      {period && <div className="graduation-import__picker graduation-import__picker--readonly has-file">
        <div className="graduation-import__file-icon"><FileSpreadsheet size={24} /></div>
        <div className="graduation-import__file-copy">
          <strong>{period.originalFileName}</strong>
          <span>Tải lên vào {uploadedAtLabel(period.importedAtUtc)} bởi {period.importedByName}</span>
        </div>
        <Eye aria-hidden="true" size={20} />
      </div>}

      {loading && <div className="graduation-state"><LoaderCircle className="spin" /> Đang tải dữ liệu xem trước...</div>}
      {error && <div className="graduation-alert" role="alert">{error}</div>}

      {preview && <>
        <div className="graduation-import__summary">
          <div><strong>{preview.sourceRowCount.toLocaleString('vi-VN')}</strong><span>dòng nguồn</span></div>
          <div><strong>{preview.importedRowCount.toLocaleString('vi-VN')}</strong><span>dòng được tính</span></div>
          <div><strong>{preview.skippedRowCount.toLocaleString('vi-VN')}</strong><span>dòng bị bỏ</span></div>
          <div><strong>{preview.sourceSheetName}</strong><span>trang tính đã đọc</span></div>
        </div>
        {preview.warnings.map((warning) => <div className="graduation-warning" role="status" key={`${warning.code}-${warning.classCode}`}>
          <AlertTriangle size={17} /><div><strong>{warning.message}</strong><span>Trang tính {warning.sourceSheetName}, dòng {warning.sourceRowNumbers.join(', ')}. Dòng này không được tính vào các chỉ số thống kê.</span></div>
        </div>)}
        <div className="graduation-preview"><table><thead><tr><th>Khoa / Viện</th><th>Chuyên ngành</th><th>Khóa</th><th>Trạng thái</th><th>Số lượng</th></tr></thead><tbody>{preview.aggregates.slice(0, 150).map((row, index) => <tr key={`${row.facultyKey}-${row.programKey}-${row.cohortCode}-${row.graduationRank}-${row.isWorkStudy}-${index}`}><td>{row.facultyNameRaw}</td><td>{row.programNameRaw}</td><td>{row.cohortCode}</td><td>{statusLabel(row.cohortCode, period?.academicYearStart ?? 0, period?.reviewMonth ?? null, period?.reviewYear ?? null, row.isWorkStudy)}</td><td style={{ textAlign: 'right' }}>{row.studentCount}</td></tr>)}</tbody></table></div>
        {preview.aggregates.length > 150 && <p className="graduation-note">Hiển thị 150/{preview.aggregates.length} tổ hợp tổng hợp.</p>}
      </>}
    </div>
  </Modal>;
}
