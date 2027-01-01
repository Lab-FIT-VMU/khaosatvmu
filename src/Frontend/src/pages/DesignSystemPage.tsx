import { RotateCcw } from 'lucide-react';
import { DesignSystemView } from '../components/designSystem/DesignSystemView';
import { PageHead } from '../components/courseGrades/courseGradeUi';
import { resetDesignTokens, useDesignTokens, designTokens, isDesignTokenCustom } from '../utils/designTokens';
import '../styles/course-grade-reports.css';
import '../styles/survey-operations.css';
import '../styles/design-system.css';

/*
  Mục "Cài đặt hệ thống" (trước là Design System) trên thanh điều hướng: bộ màu chung của hệ thống (bảng thống kê khảo sát
  và Phân tích điểm học phần), quy tắc màu và các thành phần dùng chung. Trước đây trang này nằm
  trong nhóm Phân tích điểm và chỉ để xem; giờ là mục riêng và đổi được màu.
*/
export function DesignSystemPage() {
  useDesignTokens();
  const anyCustom = designTokens.some((token) => isDesignTokenCustom(token.key));

  return (
    <div className="cga-page">
      <PageHead
        crumb="Giao diện và màu sắc"
        title="Giao diện và màu sắc"
        description="Tùy chỉnh bảng màu hiển thị cho các bảng thống kê khảo sát. Thay đổi chỉ lưu trên trình duyệt hiện tại và không ảnh hưởng tới tài khoản khác."
        actions={(
          <button type="button" className="btn btn-secondary" disabled={!anyCustom} onClick={() => resetDesignTokens()}>
            <RotateCcw size={16} aria-hidden="true" /> Khôi phục mặc định
          </button>
        )}
      />
      <DesignSystemView />
    </div>
  );
}
