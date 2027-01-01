import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calculator, LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../auth/authContext';
import { isUnrestrictedRole } from '../auth/roles';
import { Modal } from './Modal';
import { apiErrorMessage } from '../services/apiClient';
import { surveyApi, surveyErrorMessage } from '../services/surveyApi';
import {
  publishScoringThresholds,
  useScoringThresholds,
} from '../hooks/useScoringThresholds';
import { useSurveyPublication } from '../hooks/useSurveyPublication';
import type { ScoringThresholds } from '../utils/reportThresholds';
import '../styles/catalogs.css';

const messageFrom = (error: unknown): string =>
  apiErrorMessage(error, surveyErrorMessage);

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    .format(new Date(value));
}

/**
 * Nút Cập nhật điểm, đặt trên thanh chọn Học kỳ / Đợt khảo sát của mọi trang thống
 * kê, báo cáo. Bấm vào chưa tính ngay: mở hộp thoại cấu hình trước, xem/sửa xong mới
 * bấm Cập nhật trong hộp thoại để chạy.
 *
 * Cập nhật điểm ghi đè điểm của MỌI lớp trong đợt, không cắt được theo bộ môn — nên
 * chỉ quản trị toàn hệ thống mới thấy nút. Backend cũng chặn, đây chỉ là để người
 * không có quyền khỏi bấm rồi ăn lỗi.
 *
 * Đợt đã phát hành kết quả thì nút bị khóa: các đơn vị đang đọc đúng bộ điểm này. Thu hồi
 * phát hành thì nút mở lại. Backend cũng từ chối tính lại khi đợt đã phát hành.
 */
export const UpdateScoresButton: React.FC<{
  semesterSurveyId: number | string | null | undefined;
  /** Chạy sau khi tính xong, để trang nạp lại số liệu mới. */
  onUpdated?: () => void | Promise<void>;
}> = ({ semesterSurveyId, onUpdated }) => {
  const { activeProfile } = useAuth();
  const thresholds = useScoringThresholds();
  const [isOpen, setIsOpen] = useState(false);
  const [updating, setUpdating] = useState(false);
  const canUpdate = isUnrestrictedRole(activeProfile?.roleCode);
  const campaignId = Number(semesterSurveyId) || null;
  const publication = useSurveyPublication(canUpdate ? campaignId : null);
  const locked = publication?.isPublished === true;

  if (!canUpdate || locked) return null;

  /** Trả true khi tính xong, để hộp thoại biết mà tự đóng. */
  const handleUpdate = async (): Promise<boolean> => {
    if (!campaignId || updating) return false;
    setUpdating(true);
    try {
      const result = await surveyApi.recalculateScores(campaignId);
      toast.success(`Đã tính lại điểm khảo sát cho ${result.updatedSectionCount.toLocaleString('vi-VN')} lớp học phần`, {
        description: `Thời điểm tính: ${formatDateTime(result.calculatedAt)}`,
      });
      await onUpdated?.();
      return true;
    } catch (error) {
      toast.error('Không thể tính lại điểm khảo sát', { description: messageFrom(error) });
      return false;
    } finally {
      setUpdating(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="btn btn-primary btn-sm"
        onClick={() => setIsOpen(true)}
        disabled={!campaignId || updating || locked}
        title={locked
          ? 'Đợt khảo sát này đã công bố kết quả nên không thể tính lại điểm. Vui lòng hủy công bố trước khi tính lại.'
          : undefined}
      >
        {updating ? (
          <LoaderCircle className="auth-spin" aria-hidden="true" size={16} />
        ) : (
          <Calculator aria-hidden="true" size={16} />
        )}
        {updating ? 'Đang tính lại...' : 'Tính lại điểm khảo sát'}
      </button>

      {/* Nút nằm trong thanh chọn Học kỳ / Đợt khảo sát, mà thanh đó có luật
          `.statistics-toolbar .form-group` dàn mọi ô thành hàng ngang. Vẽ hộp thoại
          thẳng vào body để không dính luật đó — không thì nhãn, ô nhập và ghi chú
          bị bóp thành từng cột hẹp. */}
      {createPortal(
        <ScoringThresholdDialog
          isOpen={isOpen}
          current={thresholds}
          onClose={() => setIsOpen(false)}
          onUpdate={handleUpdate}
          updating={updating}
        />,
        document.body,
      )}
    </>
  );
};

/**
 * Hộp thoại cấu hình tính điểm của nút Tính lại điểm khảo sát. Bấm Cập nhật thì lưu hai ngưỡng
 * (nếu có đổi) rồi tính điểm luôn theo đúng cấu hình vừa lưu.
 */
const ScoringThresholdDialog: React.FC<{
  isOpen: boolean;
  current: ScoringThresholds;
  onClose: () => void;
  /** Chạy cập nhật điểm; trả true khi tính xong. */
  onUpdate: () => Promise<boolean>;
  updating: boolean;
}> = ({ isOpen, current, onClose, onUpdate, updating }) => {
  const [responseRate, setResponseRate] = useState(String(current.minimumResponseRate));
  const [validRate, setValidRate] = useState(String(current.minimumValidRate));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Mở lại hộp thoại thì đọc lại giá trị đang áp, không giữ bản nháp lần trước.
  useEffect(() => {
    if (!isOpen) return;
    setResponseRate(String(current.minimumResponseRate));
    setValidRate(String(current.minimumValidRate));
    setError(null);
  }, [isOpen, current]);

  const hasChanges =
    responseRate !== String(current.minimumResponseRate)
    || validRate !== String(current.minimumValidRate);
  const busy = saving || updating;

  // Tính điểm đọc cấu hình ĐÃ LƯU trên máy chủ, nên phải lưu xong mới tính. Lưu lỗi
  // thì dừng luôn, không tính theo cấu hình cũ.
  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;

    const next = {
      minimumResponseRate: Number(responseRate),
      minimumValidRate: Number(validRate),
    };
    const outOfRange = [next.minimumResponseRate, next.minimumValidRate].some(
      (value) => !Number.isFinite(value) || value < 0 || value > 100
    );
    if (outOfRange) {
      setError('Cả hai ngưỡng phải là số trong khoảng 0 đến 100.');
      return;
    }
    setError(null);

    if (hasChanges) {
      setSaving(true);
      try {
        const saved = await surveyApi.updateScoringThresholds(next);
        publishScoringThresholds(saved);
      } catch (caught) {
        setError(messageFrom(caught));
        return;
      } finally {
        setSaving(false);
      }
    }

    if (await onUpdate()) onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Ngưỡng lọc lớp được tính điểm">
      <form className="catalog-form" onSubmit={(event) => void handleSubmit(event)}>
        {error && <div className="catalog-validation-error" role="alert">{error}</div>}

        <div className="catalog-context-band">
          Lớp học phần phải đạt đủ hai tiêu chí dưới đây thì điểm mới được đưa vào thống kê và báo cáo. Chỉnh ngưỡng nếu cần rồi bấm <strong>Tính lại điểm khảo sát</strong> để lưu và tính lại toàn đợt.
        </div>

        <div className="catalog-form-grid catalog-form-grid--2">
          <div className="form-group">
            <label htmlFor="threshold-response-rate">
              Tiêu chí 1: Tỷ lệ phản hồi tối thiểu (%)
            </label>
            <input
              id="threshold-response-rate"
              type="number"
              min={0}
              max={100}
              step={1}
              value={responseRate}
              disabled={busy}
              onChange={(event) => setResponseRate(event.target.value)}
              required
            />
            <p className="answer-scale-hint">Tỷ lệ này bằng Số phiếu đã thu chia cho Tổng số phiếu phải thu (mặc định 50%).</p>
          </div>
          <div className="form-group">
            <label htmlFor="threshold-valid-rate">
              Tiêu chí 2: Tỷ lệ phiếu hợp lệ tối thiểu (%)
            </label>
            <input
              id="threshold-valid-rate"
              type="number"
              min={0}
              max={100}
              step={1}
              value={validRate}
              disabled={busy}
              onChange={(event) => setValidRate(event.target.value)}
              required
            />
            <p className="answer-scale-hint">
              Tỷ lệ này bằng Số phiếu hợp lệ chia cho Số phiếu đã thu (mặc định 80%).
            </p>
          </div>
        </div>

        <div className="modal-footer catalog-form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Hủy
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? (
              <LoaderCircle className="auth-spin" aria-hidden="true" size={16} />
            ) : (
              <Calculator aria-hidden="true" size={16} />
            )}
            {saving ? 'Đang lưu cấu hình...' : updating ? 'Đang tính lại...' : 'Tính lại điểm khảo sát'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
