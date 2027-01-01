import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, CircleAlert, LoaderCircle } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useSemester } from '../context/semesterContext';
import { NoteModalButton } from '../components/NoteModalButton';
import { ExportDropdown } from '../components/ExportDropdown';
import { ScoringConfigNote } from '../components/ScoringConfigNote';
import { useSemesterSurveys } from '../hooks/useSemesterSurveys';
import { apiErrorMessage } from '../services/apiClient';
import { surveyApi, surveyErrorMessage } from '../services/surveyApi';
import type {
  DashboardFacultyScore,
  DashboardQuestionScore,
  SemesterSurveyDashboard,
} from '../services/surveyApi';
import '../styles/survey-operations.css';
import '../styles/survey-statistics.css';
import '../styles/catalogs.css';
import '../styles/survey-dashboard.css';
import { formatDecimal, formatDecimalOrDash, formatPercent } from '../utils/formatNumber';
import {
  campaignPlaceholder,
  getActiveSemesterSurveyId,
  selectAvailableSemesterSurveyId,
  setActiveSemesterSurveyId,
} from '../utils/surveySelection';

function messageFrom(error: unknown): string {
  return apiErrorMessage(error, surveyErrorMessage);
}

/*
  Ô chọn đợt khảo sát, viết riêng cho trang này.

  Không dùng <select> vì danh sách xổ xuống do trình duyệt vẽ, luôn giãn theo tên
  đợt dài nhất và tràn ra ngoài ô. Ở đây danh sách tự vẽ nên bám đúng bề rộng ô.

  Kiểu dáng nhúng thẳng trong tệp: trang được nạp lười, phụ thuộc vào tệp .css
  bên ngoài thì lần đầu vào trang ô chọn bung ra không còn hình hài gì.
*/
const campaignSelectCss = `
/* Co lại được: cố định 460px thì khi phóng to trình duyệt, thanh công cụ hết chỗ
   và nút Cập nhật điểm bị đẩy xuống dòng thứ hai. */
.campaign-select { position: relative; flex: 0 1 380px; min-width: 200px; }
.campaign-select__trigger {
  width: 100%; min-height: 34px; display: flex; align-items: center; gap: 8px;
  padding: 6px 10px; border: 1px solid var(--field-border); background: #fff; color: #000000;
  font: inherit; font-size: 13px; text-align: left; cursor: pointer;
}
.campaign-select__trigger:disabled { background: #f4f6f8; color: #8c969f; cursor: not-allowed; }
.campaign-select__trigger:focus-visible { outline: 2px solid rgba(7,136,184,.25); border-color: #0788b8; }
.campaign-select__value { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.campaign-select__caret { flex: 0 0 auto; width: 14px; height: 14px; color: #000000; }
.campaign-select__list {
  position: fixed; z-index: 1000; margin: 0; padding: 4px 0; list-style: none;
  overflow-y: auto; border: 1px solid var(--field-border); background: #fff;
  box-shadow: 0 8px 24px rgba(15,30,45,.16);
}
.campaign-select__option {
  position: relative; overflow: hidden; container-type: inline-size;
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 8px 12px; font-size: 13px; color: #000000; cursor: pointer;
}
.campaign-select__option.is-active { background: #eef7fb; }
.campaign-select__option > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Rê chuột: chữ chạy đúng phần bị thừa. 100% là bề rộng chữ, 100cqw là bề rộng
   dòng — chữ ngắn hơn dòng thì hiệu số dương, min() kẹp về 0 nên đứng yên. */
.campaign-select__option:hover > span {
  flex: 0 0 max-content; overflow: visible; text-overflow: clip;
  animation: campaign-select-scroll 6s linear infinite;
}
@keyframes campaign-select-scroll {
  0%, 12% { transform: translateX(0); }
  88%, 100% { transform: translateX(min(0px, calc(100cqw - 100% - 26px))); }
}
.campaign-select__empty { padding: 10px 12px; color: #000000; font-size: 13px; text-align: center; }
.campaign-select__hint {
  position: fixed; z-index: 1001; padding: 9px 12px; border: 1px solid var(--field-border);
  background: #fff; box-shadow: 0 8px 22px rgba(15,30,45,.2); color: #000000;
  font-size: 16px; line-height: 1.45; overflow-wrap: anywhere; pointer-events: none;
}
`;

interface CampaignOption {
  value: string;
  label: string;
}

function CampaignSelect({
  id,
  value,
  options,
  onChange,
  disabled = false,
  placeholder,
}: {
  id: string;
  value: string;
  options: CampaignOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [listStyle, setListStyle] = useState<React.CSSProperties>({});
  const [hint, setHint] = useState<{ label: string; style: React.CSSProperties } | null>(null);

  const rootRef = React.useRef<HTMLDivElement>(null);
  const listRef = React.useRef<HTMLUListElement>(null);

  const selected = options.find((option) => option.value === value) ?? null;

  useEffect(() => {
    if (!isOpen) return;

    const place = () => {
      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect) return;
      const below = window.innerHeight - rect.bottom - 12;
      setListStyle({
        top: rect.bottom + 3,
        left: rect.left,
        width: rect.width,
        maxHeight: Math.max(96, Math.min(264, below)),
      });
    };

    const closeOnOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || listRef.current?.contains(target)) return;
      setIsOpen(false);
      setHint(null);
    };

    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    document.addEventListener('mousedown', closeOnOutside);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      document.removeEventListener('mousedown', closeOnOutside);
    };
  }, [isOpen]);

  // Ô ghi trọn tên bám theo con trỏ: góc trái trên của ô đặt đúng chỗ chuột đang
  // đứng, và chạy theo chuột chừng nào còn rê trong dòng đó. Kẹp lại trong màn
  // hình để ô không thò ra ngoài mép phải hoặc mép dưới.
  const showHintAt = (label: string, clientX: number, clientY: number) => {
    const width = Math.min(520, window.innerWidth * 0.6);
    setHint({
      label,
      style: {
        top: Math.min(clientY, window.innerHeight - 90),
        left: Math.min(clientX, window.innerWidth - width - 8),
        maxWidth: width,
      },
    });
  };

  return (
    <div className="campaign-select" ref={rootRef}>
      <style>{campaignSelectCss}</style>

      <button
        type="button"
        id={id}
        className="campaign-select__trigger"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        disabled={disabled}
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <span className="campaign-select__value">{selected ? selected.label : placeholder}</span>
        <ChevronDown className="campaign-select__caret" aria-hidden="true" />
      </button>

      {isOpen && createPortal(
        <>
          <ul className="campaign-select__list" role="listbox" ref={listRef} style={listStyle}>
            {options.length === 0 ? (
              <li className="campaign-select__empty">{placeholder}</li>
            ) : (
              options.map((option) => (
                <li
                  key={option.value}
                  role="option"
                  aria-selected={option.value === value}
                  className={
                    option.value === value
                      ? 'campaign-select__option is-active'
                      : 'campaign-select__option'
                  }
                  onMouseEnter={(event) => showHintAt(option.label, event.clientX, event.clientY)}
                  onMouseMove={(event) => showHintAt(option.label, event.clientX, event.clientY)}
                  onMouseLeave={() => setHint(null)}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    onChange(option.value);
                    setIsOpen(false);
                    setHint(null);
                  }}
                >
                  <span>{option.label}</span>
                  {option.value === value && <Check aria-hidden="true" size={14} />}
                </li>
              ))
            )}
          </ul>

          {hint && (
            <div className="campaign-select__hint" role="tooltip" style={hint.style}>
              {hint.label}
            </div>
          )}
        </>,
        document.body
      )}
    </div>
  );
}

/** Mốc tô màu biểu đồ. Không phải mốc cảnh báo — mốc đó backend tính theo Z-Score. */
const lowScore = 3.2;

/** Thang màu cột biểu đồ, dùng chung ngưỡng với bảng để hai chỗ không nói ngược nhau. */
function barColor(score: number): string {
  if (score < lowScore) return '#d4544a';
  if (score < 3.5) return '#e0904a';
  if (score < 3.8) return '#d8b442';
  return '#3f9b5c';
}

/**
 * Trục điểm luôn để 0–5. Cắt trục cho "dễ nhìn chênh lệch" là cách nhanh nhất
 * biến chênh 0.2 điểm thành một biểu đồ trông như gấp đôi.
 */
const scoreAxis = { domain: [0, 5] as [number, number], ticks: [0, 1, 2, 3, 4, 5] };

const usageNotes = [
  'Màn hình này tổng hợp nhanh kết quả chung toàn trường của đợt khảo sát đang chọn. Để xem từng khoa / viện, bộ môn hoặc từng lớp học phần cụ thể, bạn mở mục Thống kê & Báo cáo hoặc Phân tích chuyên sâu.',
  'Điểm trung bình tính theo thang 5,0 điểm trên các phiếu hợp lệ của những lớp học phần đủ điều kiện tính điểm (đạt cả hai ngưỡng tỷ lệ phản hồi và tỷ lệ phiếu hợp lệ).',
  'Lớp học phần cảnh báo ở một tiêu chí là lớp có điểm trung bình câu hỏi đó thấp hơn rõ rệt so với mức trung bình toàn trường (thấp hơn từ 1 độ lệch chuẩn trở lên).',
  'Kết quả khảo sát thể hiện mức độ hài lòng của sinh viên và không dùng để xếp hạng giảng viên. Khi đánh giá từng lớp học phần, bạn nên đọc điểm trung bình kèm với tỷ lệ phản hồi.',
];

export const SurveyDashboardPage: React.FC = () => {
  const { academicYears, activeSemesterId } = useSemester();

  const [semesterId, setSemesterId] = useState<string>(() =>
    activeSemesterId ? String(activeSemesterId) : ''
  );
  useEffect(() => {
    if (activeSemesterId) setSemesterId(String(activeSemesterId));
  }, [activeSemesterId]);

  const {
    semesterSurveys,
    loading: campaignsLoading,
    error: campaignsError,
  } = useSemesterSurveys(semesterId);
  const [semesterSurveyId, setSemesterSurveyId] = useState<string>(getActiveSemesterSurveyId);
  const [data, setData] = useState<SemesterSurveyDashboard | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Bộ lọc của bảng tiêu chí nằm ở trang chứ không nằm trong component bảng, vì nút
  // Xuất báo cáo ở thanh công cụ phải xuất đúng những dòng đang hiển thị.
  const [weakestClassCount, setWeakestClassCount] = useState('');
  const [weakestDirection, setWeakestDirection] = useState<'gte' | 'lte'>('gte');
  const weakestThreshold = weakestClassCount === ''
    ? null
    : Math.max(0, Number(weakestClassCount) || 0);
  const weakestRows = useMemo(
    () => (data ? weakestQuestionRows(data.questions, weakestThreshold, weakestDirection) : []),
    [data, weakestDirection, weakestThreshold],
  );

  useEffect(() => {
    setSemesterSurveyId((current) => selectAvailableSemesterSurveyId(semesterSurveys, current));
  }, [semesterSurveys]);

  useEffect(() => {
    if (campaignsError) setLoadError(messageFrom(campaignsError));
  }, [campaignsError]);

  // Chỉ nhận kết quả của lần tải mới nhất: kết quả của đợt đã bỏ chọn về muộn thì bỏ.
  const latestRequest = useRef(0);
  const loadData = useCallback(async () => {
    const request = ++latestRequest.current;
    if (!semesterSurveyId) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const next = await surveyApi.semesterSurveyDashboard(Number(semesterSurveyId));
      if (request !== latestRequest.current) return;
      setData(next);
      setLoadError(null);
    } catch (error) {
      if (request !== latestRequest.current) return;
      setLoadError(messageFrom(error));
      setData(null);
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, [semesterSurveyId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const semesterOptions = useMemo(
    () =>
      academicYears.flatMap((year) =>
        year.semesters.map((semester) => ({
          value: String(semester.semesterId),
          label: `${semester.semesterName} · ${year.academicYearName}`,
        }))
      ),
    [academicYears]
  );

  return (
    <div className="survey-operations-page survey-statistics-page">
      <section className="statistics-toolbar">
        <label className="form-group">
          <span>Học kỳ</span>
          <select value={semesterId} onChange={(event) => setSemesterId(event.target.value)}>
            <option value="">Chọn học kỳ</option>
            {semesterOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        {/* Danh sách xổ xuống của <select> do trình duyệt tự vẽ, luôn giãn theo tên
            đợt dài nhất. Danh sách tự vẽ mới bám đúng bề rộng ô chọn. */}
        <div className="form-group">
          <span>Đợt khảo sát</span>
          <CampaignSelect
            id="dashboard-campaign-select"
            value={semesterSurveyId}
            onChange={(value) => {
              setSemesterSurveyId(value);
              setActiveSemesterSurveyId(value);
            }}
            disabled={semesterSurveys.length === 0}
            placeholder={campaignPlaceholder(campaignsLoading, semesterSurveys.length)}
            options={semesterSurveys.map((survey) => ({
              value: String(survey.semesterSurveyId),
              label: `${survey.surveyName} · ${survey.sectionSurveyCount} lớp học phần`,
            }))}
          />
        </div>

        <div className="statistics-toolbar-actions">
          {data && (
            <ExportDropdown
              buttonLabel="Xuất báo cáo"
              size="sm"
              options={{
                fileName: `bao-cao-tong-quan-dot-khao-sat-${
                  semesterSurveys.find((item) => String(item.semesterSurveyId) === semesterSurveyId)
                    ?.surveyName || 'hoc-phan'
                }-${data.semesterName}-${data.academicYearName}`,
                metadata: {
                  title: 'BÁO CÁO TỔNG QUAN ĐỢT KHẢO SÁT HỌC PHẦN',
                  subtitle: `${data.templateName} (${data.semesterName}, năm học ${data.academicYearName})`,
                  breadcrumb: ['Tổng quan khảo sát'],
                  info: {
                    'Bộ câu hỏi': data.templateName,
                    'Học kỳ': `${data.semesterName} · ${data.academicYearName}`,
                    'Số lớp học phần': data.sectionCount,
                    'Tổng số phiếu phải thu': data.totalClassSize,
                    'Số phiếu đã thu': data.totalResponseCount,
                    'Số phiếu hợp lệ': data.validResponseCount,
                    'Tỷ lệ phản hồi': `${formatPercent(data.responseRate, 3)}`,
                    'Điểm trung bình toàn trường': formatDecimalOrDash(data.overallScore, 3),
                  },
                  summaryNotes: [
                    'Số liệu tính toán từ kết quả các phiếu khảo sát hợp lệ qua bộ lọc.',
                  ],
                },
                // Mỗi bảng trên màn hình là một sheet, cột và thứ tự y như đang hiển thị.
                sheets: [
                  {
                    sheetName: 'Theo khoa vien',
                    title: 'ĐIỂM TRUNG BÌNH THEO KHOA / VIỆN',
                    // Biểu đồ "Điểm tổng hợp theo khoa / viện" chỉ có tên khoa, số lớp
                    // có phiếu hợp lệ và điểm — tệp xuất theo đúng ba thông tin đó.
                    columns: [
                      { key: 'facultyName', header: 'Khoa / Viện', width: 28 },
                      { key: 'sectionCount', header: 'Số lớp học phần', width: 14, type: 'number' as const, align: 'right' as const },
                      {
                        key: 'averageScore',
                        header: 'Điểm trung bình',
                        width: 14,
                        type: 'number' as const,
                        align: 'right' as const,
                        numberFormat: '0.000',
                      },
                    ],
                    data: data.faculties,
                  },
                  {
                    sheetName: 'Tieu chi',
                    title: weakestQuestionsTitle(weakestThreshold, weakestDirection).toLocaleUpperCase('vi-VN'),
                    // Cột khớp bảng "Tiêu chí theo số lớp cảnh báo" trên màn hình.
                    columns: [
                      { key: 'questionOrder', header: 'Câu', width: 8, align: 'left' as const, format: (v: any) => `C${v}` },
                      { key: 'questionText', header: 'Nội dung', width: 80 },
                      {
                        key: 'averageScore',
                        header: 'Điểm trung bình',
                        width: 16,
                        type: 'number' as const,
                        align: 'right' as const,
                        numberFormat: '0.000',
                      },
                      { key: 'sectionsBelowThreshold', header: 'Số lớp học phần cảnh báo', width: 18, type: 'number' as const, align: 'right' as const },
                    ],
                    data: weakestRows,
                  },
                ],
              }}
            />
          )}
        </div>
      </section>

      <ScoringConfigNote semesterSurveyId={semesterSurveyId} />

      {loadError && (
        <div className="admin-alert" role="alert">
          <CircleAlert aria-hidden="true" />
          <span>{loadError}</span>
        </div>
      )}

      {loading ? (
        <div className="operations-empty" role="status">
          <LoaderCircle className="operation-icon auth-spin" aria-hidden="true" />
          <strong>Đang tổng hợp số liệu...</strong>
        </div>
      ) : !semesterSurveyId ? (
        <div className="operations-empty">
          <strong>Chọn học kỳ và đợt khảo sát để xem tổng quan.</strong>
        </div>
      ) : data === null ? (
        <div className="operations-empty">
          <strong>Đợt này chưa có số liệu.</strong>
        </div>
      ) : (
        <DashboardReport
          data={data}
          weakestClassCount={weakestClassCount}
          onWeakestClassCountChange={setWeakestClassCount}
          weakestDirection={weakestDirection}
          onWeakestDirectionChange={setWeakestDirection}
        />
      )}
    </div>
  );
};

interface DashboardReportProps {
  data: SemesterSurveyDashboard;
  weakestClassCount: string;
  onWeakestClassCountChange: (value: string) => void;
  weakestDirection: 'gte' | 'lte';
  onWeakestDirectionChange: (value: 'gte' | 'lte') => void;
}

const DashboardReport: React.FC<DashboardReportProps> = ({
  data,
  weakestClassCount,
  onWeakestClassCountChange,
  weakestDirection,
  onWeakestDirectionChange,
}) => (
  <div className="dashboard-report" tabIndex={0} aria-label="Tổng quan đợt khảo sát">
    <section className="statistics-summary">
      <span className="summary-title">
        Tổng quan khảo sát ({data.semesterName}, năm học {data.academicYearName})
      </span>
      <span>{data.templateName}</span>
      <NoteModalButton title="Hướng dẫn đọc màn hình này">
        <ul className="dashboard-notes">
          {usageNotes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
        <p className="dashboard-report-note">
          Đợt khảo sát này có <strong>{data.sectionCount.toLocaleString('vi-VN')} lớp học phần</strong> được phát phiếu,
          trong đó <strong>{data.scoredSectionCount.toLocaleString('vi-VN')} lớp học phần</strong> đủ điều kiện tính điểm.
        </p>
      </NoteModalButton>
    </section>

    <div className="dashboard-report-grid">
      <MainIndicators data={data} />
      <QuestionChart questions={data.questions} overallScore={data.overallScore} />
    </div>

    <WeakestQuestions
      rows={data.questions}
      classCount={weakestClassCount}
      onClassCountChange={onWeakestClassCountChange}
      direction={weakestDirection}
      onDirectionChange={onWeakestDirectionChange}
    />

    <div className="dashboard-report-grid">
      <CourseReview data={data} />
      <FacultyChart faculties={data.faculties} overallScore={data.overallScore} />
    </div>
  </div>
);

// -------------------------------------------------------- Khối chỉ số chính

/*
  Sáu chỉ số, dùng đúng bộ từ vựng của các trang còn lại: "Số phiếu đã thu" tách hẳn
  khỏi "Số phiếu hợp lệ", và tỷ lệ là TỶ LỆ PHẢN HỒI (đã thu / tổng số phiếu phải thu) — cùng công
  thức với vế thứ nhất của ngưỡng tính điểm. "Tỷ lệ hoàn thành" cũ lấy phiếu hợp lệ
  chia tổng số phiếu phải thu nên đứng cạnh hai dòng phiếu ở trên là đọc ra một con số thứ ba không
  suy được từ đâu.
*/
const MainIndicators: React.FC<{ data: SemesterSurveyDashboard }> = ({ data }) => (
  <section className="dashboard-report-block">
    <h3 className="dashboard-report-title">Chỉ số chính toàn trường</h3>
    <p className="dashboard-report-note">
      Tổng hợp tiến độ thu phiếu của toàn bộ {data.sectionCount.toLocaleString('vi-VN')} lớp học phần trong đợt. Điểm trung bình toàn trường được tính từ {data.scoredSectionCount.toLocaleString('vi-VN')} lớp học phần đủ điều kiện tính điểm.
    </p>
    <dl className="dashboard-kpi-list">
      <div className="dashboard-kpi">
        <dt>Số lớp học phần được khảo sát</dt>
        <dd>{data.sectionCount.toLocaleString('vi-VN')} lớp học phần</dd>
      </div>
      <div className="dashboard-kpi">
        <dt>Tổng số phiếu phải thu</dt>
        <dd>{data.totalClassSize.toLocaleString('vi-VN')} phiếu</dd>
      </div>
      <div className="dashboard-kpi">
        <dt>Số phiếu đã thu</dt>
        <dd>{data.totalResponseCount.toLocaleString('vi-VN')} phiếu</dd>
      </div>
      <div className="dashboard-kpi">
        <dt>Số phiếu hợp lệ</dt>
        <dd>{data.validResponseCount.toLocaleString('vi-VN')} phiếu</dd>
      </div>
      <div className="dashboard-kpi">
        <dt>Tỷ lệ phản hồi (số phiếu đã thu / tổng số phiếu phải thu)</dt>
        <dd>{formatPercent(data.responseRate, 1)}</dd>
      </div>
      <div className="dashboard-kpi">
        <dt>Điểm trung bình toàn trường</dt>
        <dd>
          {data.overallScore !== null
            ? `${formatDecimalOrDash(data.overallScore, 3)} / 5,0 điểm`
            : '—'}
        </dd>
      </div>
    </dl>
  </section>
);

// --------------------------------------------- Biểu đồ điểm từng tiêu chí

interface ChartTooltipItem {
  payload: DashboardQuestionScore;
}

const QuestionTooltip: React.FC<{ active?: boolean; payload?: ChartTooltipItem[] }> = ({
  active,
  payload,
}) => {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  return (
    <div className="dashboard-chart-tooltip">
      <strong>C{item.questionOrder}</strong>
      <span>{item.questionText}</span>
      <span style={{ color: barColor(item.averageScore) }}>
        Điểm trung bình: {formatDecimal(item.averageScore, 3)} / 5,0 điểm
      </span>
      <span>
        Có {item.sectionsBelowThreshold.toLocaleString('vi-VN')} lớp học phần có điểm câu này thấp hơn rõ rệt so với mặt bằng toàn trường (cảnh báo).
      </span>
    </div>
  );
};

const QuestionChart: React.FC<{
  questions: DashboardQuestionScore[];
  overallScore: number | null;
}> = ({ questions, overallScore }) => (
  <section className="dashboard-report-block">
    <h3 className="dashboard-report-title">
      Điểm trung bình {questions.length} tiêu chí của toàn trường (thang 5,0 điểm)
    </h3>
    <p className="dashboard-report-note">
      Đường nét đứt là điểm trung bình chung toàn trường. Di chuột vào từng cột để xem nội dung câu hỏi và số lớp học phần bị cảnh báo.
    </p>
    {questions.length === 0 ? (
      <p className="dashboard-report-note">Chưa có phiếu hợp lệ nào để dựng biểu đồ.</p>
    ) : (
      <div className="dashboard-chart-frame">
      <ResponsiveContainer width="100%" height={300}>
        <BarChart
          data={questions.map((x) => ({ ...x, label: `C${x.questionOrder}` }))}
          margin={{ top: 16, right: 92, left: 0, bottom: 4 }}
        >
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f6" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={{ stroke: '#cbd5e1' }}
            tick={{ fontSize: 13, fill: '#68737d' }}
            interval={0}
          />
          <YAxis
            domain={scoreAxis.domain}
            ticks={scoreAxis.ticks}
            tickLine={false}
            axisLine={{ stroke: '#cbd5e1' }}
            tick={{ fontSize: 13, fill: '#68737d' }}
          />
          <Tooltip content={<QuestionTooltip />} cursor={{ fill: 'rgba(7,136,184,0.06)' }} />
          {overallScore !== null && (
            <ReferenceLine
              y={overallScore}
              stroke="#68737d"
              strokeDasharray="4 4"
              label={{
                value: `TB: ${formatDecimal(overallScore, 3)}`,
                position: 'right',
                fill: '#475569',
                fontSize: 12,
                fontWeight: 600,
              }}
            />
          )}
          <Bar dataKey="averageScore" isAnimationActive={false} radius={[2, 2, 0, 0]}>
            {questions.map((item) => (
              <Cell key={item.questionOrder} fill={barColor(item.averageScore)} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      </div>
    )}
  </section>
);

// ----------------------------------------------- Tiêu chí theo số lớp cảnh báo

/**
 * Dòng của bảng tiêu chí, sau bộ lọc số lớp cảnh báo.
 *
 * Tách khỏi component để nút Xuất báo cáo ở thanh công cụ dùng lại đúng phép lọc này:
 * tệp xuất phải chứa đúng những dòng đang nhìn thấy, không phải cả bộ đề.
 */
const weakestQuestionRows = (
  rows: DashboardQuestionScore[],
  threshold: number | null,
  direction: 'gte' | 'lte',
): DashboardQuestionScore[] => {
  if (threshold === null) {
    return [...rows].sort((left, right) => left.averageScore - right.averageScore).slice(0, 5);
  }
  return rows
    .filter((row) => direction === 'gte'
      ? row.sectionsBelowThreshold >= threshold
      : row.sectionsBelowThreshold <= threshold)
    .sort((left, right) => direction === 'gte'
      ? right.sectionsBelowThreshold - left.sectionsBelowThreshold || left.averageScore - right.averageScore
      : left.sectionsBelowThreshold - right.sectionsBelowThreshold || left.averageScore - right.averageScore);
};

const weakestQuestionsTitle = (threshold: number | null, direction: 'gte' | 'lte'): string =>
  threshold === null
    ? '5 tiêu chí có điểm trung bình thấp nhất toàn trường'
    : direction === 'gte'
      ? `Tiêu chí có từ ${threshold} lớp học phần cảnh báo trở lên`
      : `Tiêu chí có tối đa ${threshold} lớp học phần cảnh báo`;

interface WeakestQuestionsProps {
  rows: DashboardQuestionScore[];
  classCount: string;
  onClassCountChange: (value: string) => void;
  direction: 'gte' | 'lte';
  onDirectionChange: (value: 'gte' | 'lte') => void;
}

// Bảng dùng đúng theme .catalog-table, giống bảng phân bố ở màn phân tích.
const WeakestQuestions: React.FC<WeakestQuestionsProps> = ({
  rows,
  classCount,
  onClassCountChange,
  direction,
  onDirectionChange,
}) => {
  const threshold = classCount === '' ? null : Math.max(0, Number(classCount) || 0);
  const visibleRows = useMemo(
    () => weakestQuestionRows(rows, threshold, direction),
    [direction, rows, threshold],
  );

  return (
  <section className="dashboard-report-block">
    <div className="dashboard-report-heading">
      <div>
        <h3 className="dashboard-report-title">{weakestQuestionsTitle(threshold, direction)}</h3>
        <p className="dashboard-report-note">
          Mặc định bảng hiển thị 5 câu hỏi có điểm thấp nhất toàn trường. Nhập số vào ô bên cạnh để lọc các câu có nhiều lớp học phần bị điểm thấp hơn rõ rệt so với mặt bằng chung (lớp cảnh báo).
        </p>
      </div>
      <div className="dashboard-warning-filter" aria-label="Lọc theo số lớp học phần cảnh báo">
        <label>
          <span>Số lớp học phần cảnh báo</span>
          <input
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            placeholder="VD: 5"
            value={classCount}
            onChange={(event) => onClassCountChange(event.target.value.replace(/[^0-9]/g, ''))}
          />
        </label>
        <label>
          <span>Cách lọc</span>
          <select value={direction} onChange={(event) => onDirectionChange(event.target.value as 'gte' | 'lte')}>
            <option value="gte">Từ số lớp này trở lên</option>
            <option value="lte">Từ số lớp này trở xuống</option>
          </select>
        </label>
      </div>
    </div>
    {visibleRows.length === 0 ? (
      <p className="dashboard-report-note">Không có tiêu chí nào khớp với điều kiện lọc hoặc đợt khảo sát chưa có phiếu hợp lệ.</p>
    ) : (
      <div className="catalog-table-scroll" tabIndex={0} aria-label="Tiêu chí có điểm thấp nhất">
        <table className="catalog-table dashboard-weakest-table">
          <thead>
            <tr>
              <th scope="col" style={{ width: '8%' }}>Câu</th>
              <th scope="col" style={{ width: '60%' }}>Nội dung câu hỏi</th>
              <th scope="col" style={{ width: '16%' }}>Điểm trung bình (/ 5,0)</th>
              <th
                scope="col"
                style={{ width: '16%' }}
                title="Số lớp học phần có điểm trung bình của câu này thấp hơn rõ rệt so với mức trung bình toàn trường (từ 1 độ lệch chuẩn trở lên)"
              >
                Số lớp học phần cảnh báo
              </th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr key={row.questionOrder}>
                <td className="catalog-table__index" style={{ textAlign: 'left' }}>C{row.questionOrder}</td>
                <td>
                  <span className="catalog-cell-primary">{row.questionText}</span>
                </td>
                <td className="num" style={{ textAlign: 'right' }}>{formatDecimal(row.averageScore, 3)}</td>
                <td className={row.sectionsBelowThreshold > 0 ? 'num is-flagged' : 'num'} style={{ textAlign: 'right' }}>
                  {row.sectionsBelowThreshold.toLocaleString('vi-VN')} lớp học phần
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </section>
  );
};

// -------------------------------------- Học phần cần rà soát ở cấp học phần

const CourseReview: React.FC<{ data: SemesterSurveyDashboard }> = ({ data }) => {
  const cutoffLabel = data.warningScoreCutoff != null
    ? `${formatDecimal(data.warningScoreCutoff, 3)} điểm`
    : 'mốc cảnh báo của đợt';
  const spreadLabel = `${formatDecimal(data.wideSpreadThreshold ?? 0.8, 2)} điểm`;

  return (
    <section className="dashboard-report-block">
      <h3 className="dashboard-report-title">Học phần cần rà soát</h3>
      <p className="dashboard-report-note">
        Thống kê nhanh hai nhóm học phần cần bộ môn kiểm tra. Để xem tên từng học phần, bạn mở mục Phân tích chuyên sâu → Phân tích theo học phần.
      </p>
      <dl className="dashboard-kpi-list dashboard-kpi-list--warning">
        <div className="dashboard-kpi">
          <dt>
            <strong>Học phần có tất cả lớp học phần ≤ {cutoffLabel}</strong>
            <span className="dashboard-kpi-sub">
              Mốc {cutoffLabel} bằng điểm trung bình toàn đợt trừ 1 độ lệch chuẩn (Z-Score ≤ -1). Tất cả các lớp của học phần đều thấp nên cần rà lại nội dung, đề cương.
            </span>
          </dt>
          <dd>{data.courseIssueCount.toLocaleString('vi-VN')} học phần</dd>
        </div>
        <div className="dashboard-kpi">
          <dt>
            <strong>Học phần có các lớp chênh nhau từ {spreadLabel} trở lên</strong>
            <span className="dashboard-kpi-sub">
              Hiệu số giữa lớp cao điểm nhất và thấp điểm nhất ≥ {spreadLabel} (khi lớp thấp nhất dưới 4,00 điểm), cần kiểm tra sự khác biệt khi giảng dạy.
            </span>
          </dt>
          <dd>{data.lecturerVarianceCount.toLocaleString('vi-VN')} học phần</dd>
        </div>
      </dl>
    </section>
  );
};

// ------------------------------------------- Biểu đồ điểm theo khoa / viện

interface FacultyTooltipItem {
  payload: DashboardFacultyScore;
}

const FacultyTooltip: React.FC<{ active?: boolean; payload?: FacultyTooltipItem[] }> = ({
  active,
  payload,
}) => {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  return (
    <div className="dashboard-chart-tooltip">
      <strong>{item.facultyName}</strong>
      <span style={{ color: barColor(item.averageScore) }}>
        Điểm trung bình: {formatDecimal(item.averageScore, 3)} / 5,0 điểm
      </span>
      <span>{item.sectionCount.toLocaleString('vi-VN')} lớp học phần đủ điều kiện tính điểm</span>
    </div>
  );
};

const FacultyChart: React.FC<{
  faculties: DashboardFacultyScore[];
  overallScore: number | null;
}> = ({ faculties, overallScore }) => (
  <section className="dashboard-report-block">
    <h3 className="dashboard-report-title">Điểm trung bình theo khoa / viện (thang 5,0 điểm)</h3>
    <p className="dashboard-report-note">
      Chỉ thống kê các khoa / viện có lớp học phần đủ điều kiện tính điểm. Đường nét đứt là điểm trung bình toàn trường.
    </p>
    {faculties.length === 0 ? (
      <p className="dashboard-report-note">Chưa có khoa / viện nào có lớp học phần đủ điều kiện tính điểm.</p>
    ) : (
      <div className="dashboard-chart-frame">
      <ResponsiveContainer width="100%" height={Math.max(220, faculties.length * 34 + 40)}>
        <BarChart
          data={faculties}
          layout="vertical"
          margin={{ top: 8, right: 32, left: 0, bottom: 4 }}
        >
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#eef2f6" />
          <XAxis
            type="number"
            domain={scoreAxis.domain}
            ticks={scoreAxis.ticks}
            tickLine={false}
            axisLine={{ stroke: '#cbd5e1' }}
            tick={{ fontSize: 13, fill: '#68737d' }}
          />
          <YAxis
            type="category"
            dataKey="facultyName"
            width={170}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 13, fill: '#40505a' }}
          />
          <Tooltip content={<FacultyTooltip />} cursor={{ fill: 'rgba(7,136,184,0.06)' }} />
          {overallScore !== null && (
            <ReferenceLine x={overallScore} stroke="#68737d" strokeDasharray="4 4" />
          )}
          <Bar dataKey="averageScore" isAnimationActive={false} radius={[0, 2, 2, 0]}>
            {faculties.map((item) => (
              <Cell key={item.facultyName} fill={barColor(item.averageScore)} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      </div>
    )}
  </section>
);
