import React, { type ReactNode } from 'react';
import { CheckCircle2, Info } from 'lucide-react';
import { useAuth } from '../auth/authContext';
import { isUnrestrictedRole, seesAllData } from '../auth/roles';
import { useScoringThresholds } from '../hooks/useScoringThresholds';
import { useSurveyPublication } from '../hooks/useSurveyPublication';
import '../styles/scoring-config-note.css';

function formatPublishedAt(value: string): string {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

/**
 * Dòng thông báo cấu hình tính điểm đang áp (hai ngưỡng lọc lớp) và trạng thái công bố
 * kết quả của đợt khảo sát. Đặt ngay dưới thanh chọn Học kỳ / Đợt khảo sát của mọi trang
 * thống kê, báo cáo.
 *
 * Khi đợt đã công bố kết quả, nút Tính lại điểm khảo sát được ẩn đi và dải hướng dẫn màu
 * xanh sẽ giải thích rõ ý nghĩa trạng thái đã công bố cũng như cách hủy công bố nếu cán bộ
 * quản lý cần tính lại điểm.
 */
type ScoringConfigNoteProps = {
  children?: ReactNode;
  /** Đối tượng thống kê hiển thị trong câu thông báo (mặc định: các lớp học phần). */
  unitLabel?: string;
  /** Khi đang ở chính trang Bảng dữ liệu khảo sát thì chỉ trực tiếp tới nút trên trang. */
  onStatisticsPage?: boolean;
  /** Mã đợt khảo sát hiện tại để hiển thị hướng dẫn khi kết quả đã được công bố. */
  semesterSurveyId?: number | string | null;
};

export const ScoringConfigNote: React.FC<ScoringConfigNoteProps> = ({
  children,
  unitLabel = 'các lớp học phần',
  onStatisticsPage = false,
  semesterSurveyId,
}) => {
  const { activeProfile } = useAuth();
  const thresholds = useScoringThresholds();
  const showsWhereToChange = seesAllData(activeProfile?.roleCode);
  const canManagePublication = isUnrestrictedRole(activeProfile?.roleCode);
  const campaignId = Number(semesterSurveyId) || null;
  const publication = useSurveyPublication(campaignId);
  const isPublished = publication?.isPublished === true;

  return (
    <>
      <p className="scoring-config-note">
        <Info aria-hidden="true" />
        <span>
          {children ?? (
            <>
              Số liệu trên trang này chỉ tính {unitLabel} có tỷ lệ phản hồi từ{' '}
              <strong>{thresholds.minimumResponseRate}%</strong> trở lên và tỷ lệ phiếu hợp lệ từ{' '}
              <strong>{thresholds.minimumValidRate}%</strong> trở lên.
              {showsWhereToChange && !isPublished && (
                onStatisticsPage
                  ? ' Bạn có thể đổi hai ngưỡng này bằng nút Tính lại điểm khảo sát ở góc trên bên phải.'
                  : ' Bạn có thể đổi hai ngưỡng này tại mục Bảng dữ liệu khảo sát.'
              )}
            </>
          )}
        </span>
      </p>

      {isPublished && (
        <p className="scoring-config-note scoring-config-note--published" role="status">
          <CheckCircle2 aria-hidden="true" />
          <span>
            {canManagePublication ? (
              <>
                <strong>Kết quả đợt khảo sát đã công bố</strong>
                {publication.changedAt && (
                  <> lúc <strong>{formatPublishedAt(publication.changedAt)}</strong></>
                )}
                {publication.changedByName && (
                  <> (người công bố: <strong>{publication.changedByName}</strong>)</>
                )}
                . Các khoa / viện, bộ môn và giảng viên đã xem được số liệu này nên nút{' '}
                <strong>Tính lại điểm khảo sát</strong> tạm ẩn. Nếu cần điều chỉnh ngưỡng hoặc tính
                lại điểm, chọn <strong>Hủy công bố kết quả</strong>
                {onStatisticsPage ? ' ở góc trên bên phải' : ' tại mục Bảng dữ liệu khảo sát'} trước
                rồi công bố lại sau khi tính xong.
              </>
            ) : (
              <>
                <strong>Kết quả đợt khảo sát đã được Nhà trường công bố</strong>
                {publication.changedAt && (
                  <> lúc <strong>{formatPublishedAt(publication.changedAt)}</strong></>
                )}
                . Đây là số liệu đã chốt trong phạm vi đơn vị.
              </>
            )}
          </span>
        </p>
      )}
    </>
  );
};
