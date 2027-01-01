import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CircleAlert, Info, LoaderCircle } from 'lucide-react';
import { reportApi } from '../../services/reportApi';
import type {
  QuestionRating,
  SchoolSurveyOverview as SchoolSurveyOverviewData,
} from '../../types';
import { ExportDropdown } from '../ExportDropdown';
import { NoteModalButton } from '../NoteModalButton';
import { FacultyScoreChart } from './FacultyScoreChart';
import { FacultyCompletionChart } from './FacultyCompletionChart';
import { WeakestQuestionsPanel } from './WeakestQuestionsPanel';
import { SchoolCriteriaChart } from './SchoolCriteriaChart';
import { formatDecimal, formatNumber, formatPercent } from './theme';
import { getScoreRatingText } from '../../services/exportQuestionAnalysisService';
import type { ReportAnalysisView } from '../../pages/reportRoute';
import {
  COMPLETED_COMPLETION_RATE,
  LAGGING_COMPLETION_RATE,
} from '../../utils/reportThresholds';
import { useScoringThresholds } from '../../hooks/useScoringThresholds';

export interface SchoolOverviewDrillDown {
  facultyId?: number;
  departmentId?: number;
}

interface SchoolSurveyOverviewProps {
  semesterId: number;
  /** Chỉ phân tích một bài khảo sát của kỳ; bỏ trống là gộp cả kỳ. */
  semesterSurveyId?: number;
  analysisView: ReportAnalysisView;
  onAnalysisViewChange: (view: ReportAnalysisView) => void;
  /** Các tab con được mở cho vai trò đang dùng; tab ngoài danh sách không hiện. */
  allowedAnalysisViews: readonly ReportAnalysisView[];
  onDrillDown?: (filter: SchoolOverviewDrillDown) => void;
}

/** Dưới ngưỡng này thì một đơn vị bị coi là chậm tiến độ thu phiếu. */
const laggingThreshold = 20;

/** Số tiêu chí mặc định của bảng xếp hạng câu hỏi. */
const defaultQuestionCount = 5;

/** Trần số tiêu chí, khớp với giới hạn phía API. */
const maxQuestionCount = 50;

/** Bảng tổng quan toàn trường — executive dashboard đặt đầu trang Thống kê & Báo cáo. */
export const SchoolSurveyOverview: React.FC<SchoolSurveyOverviewProps> = ({
  semesterId,
  semesterSurveyId,
  analysisView,
  onAnalysisViewChange,
  allowedAnalysisViews,
  onDrillDown,
}) => {
  const thresholds = useScoringThresholds();
  const [data, setData] = useState<SchoolSurveyOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Bảng xếp hạng tiêu chí tự gọi API riêng: đổi số lượng hay đổi đầu bảng thì
  // chỉ nạp lại đúng khối đó, không dựng lại cả trang tổng quan.
  const [questionCount, setQuestionCount] = useState(defaultQuestionCount);
  const [questionInput, setQuestionInput] = useState(String(defaultQuestionCount));
  const [questionLowest, setQuestionLowest] = useState(true);
  const [rankedQuestions, setRankedQuestions] = useState<QuestionRating[] | null>(null);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [criteriaQuestions, setCriteriaQuestions] = useState<QuestionRating[] | null>(null);
  const [criteriaLoading, setCriteriaLoading] = useState(false);

  const load = useCallback(async () => {
    if (!semesterId) return;
    setLoading(true);
    setError(null);
    try {
      const overview = await reportApi.schoolOverview(semesterId, undefined, semesterSurveyId);
      setData(overview);
    } catch {
      setError('Không thể tải bảng tổng quan kết quả khảo sát toàn trường.');
    } finally {
      setLoading(false);
    }
  }, [semesterId, semesterSurveyId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Bộ tham số của danh sách đang hiển thị, để không gọi lại API cho đúng thứ đã có.
  const rankingKeyRef = useRef<string | null>(null);

  // Chỉ tải khi tab chất lượng đang mở, và bỏ luôn lần gọi thừa khi người dùng
  // còn đang gõ dở số lượng.
  useEffect(() => {
    if (analysisView !== 'quality' || !semesterId) return;

    const key = `${semesterId}|${semesterSurveyId ?? ''}|${questionCount}|${questionLowest ? 'low' : 'high'}`;

    // Mở lại tab không phải là lý do để gọi API: danh sách đang hiển thị vẫn đúng
    // bộ tham số này. Trước đây mỗi lần bấm vào tab là một lần gọi lại, bảng mờ đi
    // rồi sáng lại đúng bằng dữ liệu cũ.
    if (rankingKeyRef.current === key) return;

    // Mặc định của tab (5 tiêu chí điểm thấp nhất) trùng đúng phần bảng tổng quan
    // đã tải sẵn, nên dùng luôn dữ liệu đó thay vì đi một vòng API cho ra cùng kết quả.
    if (questionCount === defaultQuestionCount && questionLowest) {
      rankingKeyRef.current = key;
      setRankedQuestions(null);
      setQuestionsLoading(false);
      return;
    }

    let cancelled = false;
    setQuestionsLoading(true);
    reportApi
      .questionRanking({
        semesterId,
        semesterSurveyId,
        count: questionCount,
        lowest: questionLowest,
      })
      .then((questions) => {
        if (cancelled) return;
        rankingKeyRef.current = key;
        setRankedQuestions(questions);
      })
      .catch(() => {
        if (!cancelled) setRankedQuestions([]);
      })
      .finally(() => {
        if (!cancelled) setQuestionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [analysisView, semesterId, semesterSurveyId, questionCount, questionLowest]);

  const criteriaKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (analysisView !== 'criteria' || !semesterId) return;

    const key = `${semesterId}|${semesterSurveyId ?? ''}`;
    if (criteriaKeyRef.current === key && criteriaQuestions !== null) return;

    let cancelled = false;
    setCriteriaLoading(true);

    reportApi
      .questionRanking({
        semesterId,
        semesterSurveyId,
        count: maxQuestionCount,
        lowest: false,
      })
      .then((questions) => {
        if (cancelled) return;
        criteriaKeyRef.current = key;
        const sorted = [...(questions || [])].sort((a, b) => a.questionOrder - b.questionOrder);
        setCriteriaQuestions(sorted);
      })
      .catch(() => {
        if (!cancelled) setCriteriaQuestions([]);
      })
      .finally(() => {
        if (!cancelled) setCriteriaLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [analysisView, semesterId, semesterSurveyId, criteriaQuestions]);

  /** Ô số nhận mọi thao tác gõ, nhưng chỉ chốt lại khi giá trị nằm trong khoảng hợp lệ. */
  const changeQuestionCount = (value: string) => {
    setQuestionInput(value);
    const parsed = Number(value);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= maxQuestionCount) {
      setQuestionCount(parsed);
    }
  };

  if (loading) {
    return (
      <section className="reports-exec reports-exec--loading" aria-label="Đang tải bảng tổng quan">
        <LoaderCircle className="operation-icon auth-spin" aria-hidden="true" />
        <strong>Đang tổng hợp số liệu toàn trường...</strong>
      </section>
    );
  }

  if (error) {
    return (
      <section className="reports-exec reports-exec--error" role="alert">
        <CircleAlert className="operation-icon" aria-hidden="true" />
        <span>{error}</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void load()}>
          Thử lại
        </button>
      </section>
    );
  }

  if (!data) {
    return null;
  }

  const hasData = data.totalSections > 0;
  const laggingDepartments = data.departments.filter(
    (department) => department.completionRate < laggingThreshold,
  );

  const exportOverviewPayload = {
    fileName: `bao-cao-tong-quan-khao-sat-toan-truong-${data.semesterName}-${data.academicYearName}`,
    metadata: {
      title: 'BÁO CÁO TỔNG QUAN KẾT QUẢ KHẢO SÁT TOÀN TRƯỜNG',
      subtitle: `${data.academicYearName} · ${data.semesterName}`,
      breadcrumb: ['Thống kê & Báo cáo', 'Tổng quan'],
      info: {
        'Năm học / Học kỳ': `${data.academicYearName} · ${data.semesterName}`,
        'Tổng số phiếu phải thu': `${formatNumber(data.totalTargetResponses)} phiếu`,
        'Số phiếu đã thu': `${formatNumber(data.totalSubmittedResponses)} phiếu`,
        'Số phiếu hợp lệ': `${formatNumber(data.totalResponses)} phiếu`,
        'Tỷ lệ phản hồi': formatPercent(data.responseRate),
        'Điểm trung bình': `${formatDecimal(data.overallAverageScore, 3)} / 5,0`,
        'Lớp đủ điều kiện tính điểm':
          `${formatNumber(data.scoredSectionCount)} / ${formatNumber(data.totalSections)} lớp`,
        'Số phiếu hợp lệ dùng để tính điểm': formatNumber(data.scoredValidResponseCount),
        [`Lớp hoàn thành (≥${COMPLETED_COMPLETION_RATE}%)`]: data.completedSectionCount,
        [`Lớp đang thu (${LAGGING_COMPLETION_RATE}-${COMPLETED_COMPLETION_RATE - 1}%)`]: data.inProgressSectionCount,
      },
      summaryNotes: [
        `Điểm trung bình chỉ gộp phiếu hợp lệ của các lớp học phần đạt tỷ lệ phản hồi ≥ ${thresholds.minimumResponseRate}% và tỷ lệ phiếu hợp lệ ≥ ${thresholds.minimumValidRate}%.`,
        'Lớp học phần chưa đạt hai ngưỡng trên vẫn được đếm vào tổng số lớp nhưng không góp vào điểm trung bình.',
      ],
    },
    sheets: [
      {
        sheetName: 'Tong quan Khoa - Vien',
        title: `1. TIẾN ĐỘ & ĐIỂM SỐ THEO KHOA / VIỆN (${data.faculties.length} ĐƠN VỊ)`,
        columns: [
          { key: 'facultyName', header: 'Khoa / Viện', width: 28 },
          { key: 'departmentCount', header: 'Số bộ môn', width: 12, type: 'number' as const, align: 'right' as const },
          { key: 'sectionCount', header: 'Số lớp học phần', width: 14, type: 'number' as const, align: 'right' as const },
          { key: 'targetResponses', header: 'Chỉ tiêu', width: 12, type: 'number' as const, align: 'right' as const },
          { key: 'responseCount', header: 'Số phiếu đã thu', width: 14, type: 'number' as const, align: 'right' as const },
          {
            key: 'completionRate',
            header: 'Tỷ lệ (%)',
            width: 12,
            type: 'string' as const,
            align: 'right' as const,
            format: (val: any) => formatDecimal(Number(val), 3),
          },
          {
            key: 'averageScore',
            header: 'Điểm trung bình',
            width: 12,
            type: 'number' as const,
            align: 'right' as const,
            format: (val: any) => (Number(val) > 0 ? Number(val).toFixed(3) : '—'),
          },
        ],
        data: data.faculties,
      },
      {
        sheetName: 'Bo mon cham tien do',
        title: `2. DANH SÁCH BỘ MÔN CHẬM TIẾN ĐỘ THU PHIẾU (${laggingDepartments.length} BỘ MÔN)`,
        subtitle: `Các bộ môn có tỷ lệ thu phiếu dưới ${laggingThreshold}% chỉ tiêu`,
        columns: [
          { key: 'departmentName', header: 'Bộ môn', width: 24 },
          { key: 'facultyName', header: 'Khoa / Viện', width: 22 },
          { key: 'sectionCount', header: 'Số lớp học phần', width: 14, type: 'number' as const, align: 'right' as const },
          { key: 'responseCount', header: 'Số phiếu đã thu', width: 14, type: 'number' as const, align: 'right' as const },
          { key: 'targetResponses', header: 'Chỉ tiêu', width: 12, type: 'number' as const, align: 'right' as const },
          {
            key: 'completionRate',
            header: 'Tỷ lệ (%)',
            width: 12,
            type: 'string' as const,
            align: 'right' as const,
            format: (val: any) => formatDecimal(Number(val), 3),
          },
          {
            key: 'averageScore',
            header: 'Điểm trung bình',
            width: 12,
            type: 'number' as const,
            align: 'right' as const,
            format: (val: any) => (Number(val) > 0 ? Number(val).toFixed(3) : '—'),
          },
        ],
        data: laggingDepartments,
        summaryNotes: ['Đề nghị các Khoa chủ quản đôn đốc các bộ môn tăng cường hướng dẫn sinh viên làm khảo sát.'],
      },
      {
        sheetName: 'Tieu chi can cai thien',
        title: '3. DANH SÁCH CÁC TIÊU CHÍ CÂU HỎI CẦN CẢI THIỆN TOÀN TRƯỜNG',
        subtitle: 'Các câu hỏi khảo sát có điểm trung bình đánh giá thấp nhất trong kỳ',
        // Cột khai đúng theo bảng "Xếp hạng tiêu chí" trên màn hình: tiêu chí, thang
        // trả lời, số phiếu hợp lệ, điểm trung bình và xếp loại.
        columns: [
          { key: 'questionText', header: 'Tiêu chí', width: 45 },
          {
            key: 'answerScaleName',
            header: 'Thang trả lời',
            width: 24,
            format: (val: any) => val || '—',
          },
          { key: 'totalAnswers', header: 'Số phiếu hợp lệ', width: 16, type: 'number' as const, align: 'right' as const },
          {
            key: 'averageScore',
            header: 'Điểm trung bình',
            width: 14,
            type: 'number' as const,
            align: 'right' as const,
            format: (val: any) => (Number(val) > 0 ? Number(val).toFixed(3) : '—'),
          },
          {
            key: 'rating',
            header: 'Xếp loại',
            width: 16,
            format: (_val: any, row: QuestionRating) => getScoreRatingText(row.averageScore),
          },
        ],
        data: data.weakestQuestions || [],
      },
    ],
  };

  return (
    <section className="reports-exec" aria-label="Bảng tổng quan kết quả khảo sát toàn trường">
      <header className="reports-exec-header">
        <div className="reports-exec-heading">
          <div>
            <h2>Bảng tổng quan kết quả khảo sát toàn trường</h2>
          </div>
        </div>
        {hasData && (
          <div className="reports-exec-actions">
            <ExportDropdown options={exportOverviewPayload} size="sm" buttonLabel="Xuất báo cáo tổng quan" />
          </div>
        )}
      </header>

      {!hasData ? (
        <div className="reports-exec-empty">
          <AlertTriangle className="operation-icon" aria-hidden="true" />
          <strong>Chưa có dữ liệu cho học kỳ này</strong>
          <span>Học kỳ này chưa có đợt khảo sát nào hoặc đợt đang chọn chưa thu được phiếu nào.</span>
        </div>
      ) : (
        <>
          {/*
            Lưới thẻ KPI tổng quan: phân cấp rõ ràng giữa 2 nhóm chỉ số:
            1. Tiến độ thu thập phiếu (Quy mô khảo sát)
            2. Kết quả đánh giá & Lọc tính điểm
          */}
          <div className="reports-overview-sections">
            <div className="reports-overview-group">
              <div className="reports-overview-group-header">
                <span className="reports-overview-group-title">Tình hình thu phiếu</span>
              </div>
              <div className="reports-overview-kpis" role="region" aria-label="Tình hình thu phiếu">
                <div
                  className="reports-overview-kpi-card"
                  title="Tổng số sinh viên thuộc diện khảo sát của tất cả các lớp học phần trong đợt"
                >
                  <span className="reports-overview-kpi-label">Tổng số phiếu phải thu</span>
                  <div className="reports-overview-kpi-value">
                    <strong className="reports-overview-kpi-num">{formatNumber(data.totalTargetResponses)}</strong>
                    <span className="reports-overview-kpi-unit">phiếu</span>
                  </div>
                  <div className="reports-overview-kpi-meta">
                    <span className="reports-overview-kpi-sub">
                      Tổng sĩ số của {formatNumber(data.totalSections)} lớp học phần
                    </span>
                  </div>
                </div>

                <div
                  className="reports-overview-kpi-card"
                  title="Tổng số phiếu sinh viên đã hoàn thành và gửi về hệ thống"
                >
                  <span className="reports-overview-kpi-label">Số phiếu đã thu</span>
                  <div className="reports-overview-kpi-value">
                    <strong className="reports-overview-kpi-num">{formatNumber(data.totalSubmittedResponses)}</strong>
                    <span className="reports-overview-kpi-unit">phiếu</span>
                  </div>
                  <div className="reports-overview-kpi-meta">
                    {data.totalTargetResponses > 0 && (
                      <span className="reports-overview-kpi-badge">
                        {formatDecimal(data.responseRate, 1)}%
                      </span>
                    )}
                    <span className="reports-overview-kpi-sub">so với tổng số phiếu phải thu</span>
                  </div>
                </div>

                <div
                  className="reports-overview-kpi-card"
                  title="Số phiếu đạt yêu cầu chất lượng sau khi lọc bỏ phiếu điền ẩu, chọn cùng một mức hoặc nộp quá nhanh (dưới 0,75 giây mỗi câu hỏi)"
                >
                  <span className="reports-overview-kpi-label">Số phiếu hợp lệ</span>
                  <div className="reports-overview-kpi-value">
                    <strong className="reports-overview-kpi-num">{formatNumber(data.totalResponses)}</strong>
                    <span className="reports-overview-kpi-unit">phiếu</span>
                  </div>
                  <div className="reports-overview-kpi-meta">
                    {data.totalSubmittedResponses > 0 && (
                      <span className="reports-overview-kpi-badge">
                        {formatDecimal((data.totalResponses / data.totalSubmittedResponses) * 100, 1)}%
                      </span>
                    )}
                    <span className="reports-overview-kpi-sub">trên tổng số phiếu đã thu</span>
                  </div>
                </div>

                <div
                  className="reports-overview-kpi-card"
                  title="Số phiếu không đạt yêu cầu chất lượng (trả lời sai câu kiểm tra chú ý, chọn cùng một mức cho mọi câu hoặc nộp quá nhanh dưới 0,75 giây mỗi câu hỏi)"
                >
                  <span className="reports-overview-kpi-label">Số phiếu không hợp lệ</span>
                  <div className="reports-overview-kpi-value">
                    <strong className="reports-overview-kpi-num">
                      {formatNumber(Math.max(0, data.totalSubmittedResponses - data.totalResponses))}
                    </strong>
                    <span className="reports-overview-kpi-unit">phiếu</span>
                  </div>
                  <div className="reports-overview-kpi-meta">
                    {data.totalSubmittedResponses > 0 && (
                      <span className="reports-overview-kpi-badge reports-overview-kpi-badge--muted">
                        {formatDecimal((Math.max(0, data.totalSubmittedResponses - data.totalResponses) / data.totalSubmittedResponses) * 100, 1)}%
                      </span>
                    )}
                    <span className="reports-overview-kpi-sub">trên tổng số phiếu đã thu</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="reports-overview-group">
              <div className="reports-overview-group-header">
                <span className="reports-overview-group-title">Kết quả đánh giá toàn trường</span>
              </div>
              <div className="reports-overview-kpis" role="region" aria-label="Kết quả đánh giá toàn trường">
                <div
                  className="reports-overview-kpi-card"
                  title={`Điểm trung bình toàn trường chỉ tính từ phiếu hợp lệ của các lớp học phần đạt tỷ lệ phản hồi ≥ ${thresholds.minimumResponseRate}% và tỷ lệ phiếu hợp lệ ≥ ${thresholds.minimumValidRate}%`}
                >
                  <span className="reports-overview-kpi-label">Điểm trung bình toàn trường</span>
                  <div className="reports-overview-kpi-value">
                    <strong className="reports-overview-kpi-num">{formatDecimal(data.overallAverageScore, 3)}</strong>
                    <span className="reports-overview-kpi-scale">/ 5,0 điểm</span>
                  </div>
                  <div className="reports-overview-kpi-meta">
                    <span className="reports-overview-kpi-sub">
                      Tính từ {formatNumber(data.scoredValidResponseCount)} phiếu hợp lệ của {formatNumber(data.scoredSectionCount)} lớp học phần đủ điều kiện tính điểm
                    </span>
                  </div>
                </div>

                <div
                  className="reports-overview-kpi-card"
                  title="Số lớp học phần đạt đủ ngưỡng tỷ lệ phản hồi và tỷ lệ phiếu hợp lệ"
                >
                  <span className="reports-overview-kpi-label">Lớp đủ điều kiện tính điểm</span>
                  <div className="reports-overview-kpi-value">
                    <strong className="reports-overview-kpi-num">
                      {formatNumber(data.scoredSectionCount)}
                      <span className="reports-overview-kpi-denom"> / {formatNumber(data.totalSections)} lớp học phần</span>
                    </strong>
                  </div>
                  <div className="reports-overview-kpi-meta">
                    {data.totalSections > 0 && (
                      <span className="reports-overview-kpi-badge">
                        {formatDecimal((data.scoredSectionCount / data.totalSections) * 100, 1)}%
                      </span>
                    )}
                    <span className="reports-overview-kpi-sub">trên tổng số lớp học phần</span>
                  </div>
                </div>

                <div
                  className="reports-overview-kpi-card"
                  title="Số phiếu hợp lệ thuộc các lớp học phần đủ điều kiện tính điểm"
                >
                  <span className="reports-overview-kpi-label">Phiếu dùng để tính điểm</span>
                  <div className="reports-overview-kpi-value">
                    <strong className="reports-overview-kpi-num">{formatNumber(data.scoredValidResponseCount)}</strong>
                    <span className="reports-overview-kpi-unit">phiếu</span>
                  </div>
                  <div className="reports-overview-kpi-meta">
                    {data.totalResponses > 0 && (
                      <span className="reports-overview-kpi-badge">
                        {formatDecimal((data.scoredValidResponseCount / data.totalResponses) * 100, 1)}%
                      </span>
                    )}
                    <span className="reports-overview-kpi-sub">
                      phiếu hợp lệ của {formatNumber(data.scoredSectionCount)} lớp học phần đủ điều kiện
                    </span>
                  </div>
                </div>

                <div
                  className="reports-overview-kpi-card"
                  title={`Số phiếu hợp lệ thuộc các lớp học phần chưa đạt tỷ lệ phản hồi ≥ ${thresholds.minimumResponseRate}% hoặc tỷ lệ phiếu hợp lệ ≥ ${thresholds.minimumValidRate}% nên chưa đưa vào điểm trung bình`}
                >
                  <span className="reports-overview-kpi-label">Phiếu chưa đưa vào tính điểm</span>
                  <div className="reports-overview-kpi-value">
                    <strong className="reports-overview-kpi-num">
                      {formatNumber(Math.max(0, data.totalResponses - data.scoredValidResponseCount))}
                    </strong>
                    <span className="reports-overview-kpi-unit">phiếu</span>
                  </div>
                  <div className="reports-overview-kpi-meta">
                    {data.totalResponses > 0 && (
                      <span className="reports-overview-kpi-badge reports-overview-kpi-badge--muted">
                        {formatDecimal((Math.max(0, data.totalResponses - data.scoredValidResponseCount) / data.totalResponses) * 100, 1)}%
                      </span>
                    )}
                    <span className="reports-overview-kpi-sub">
                      phiếu hợp lệ của {formatNumber(Math.max(0, data.totalSections - data.scoredSectionCount))} lớp học phần chưa đủ điều kiện (cần phản hồi ≥ {thresholds.minimumResponseRate}% và hợp lệ ≥ {thresholds.minimumValidRate}%)
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/*
            Hộp ghi chú định nghĩa các khái niệm mấu chốt, đóng khung gọn gàng, có icon và cấu trúc mạch lạc
          */}
          <div className="reports-exec-note">
            <Info className="operation-icon" aria-hidden="true" />
            <div className="reports-exec-note-content">
              <span>
                <strong>Phiếu hợp lệ:</strong> Hệ thống tự loại phiếu nếu sinh viên trả lời sai câu kiểm tra chú ý, chọn cùng một mức điểm cho mọi câu hỏi hoặc nộp phiếu quá nhanh (dưới 0,75 giây mỗi câu hỏi).
              </span>
              <span className="reports-exec-note-sep" aria-hidden="true">•</span>
              <span>
                <strong>Cách đưa phiếu vào điểm trung bình:</strong> Chỉ phiếu hợp lệ của các lớp học phần đạt tỷ lệ phản hồi từ <strong>{thresholds.minimumResponseRate}%</strong> trở lên và tỷ lệ phiếu hợp lệ từ <strong>{thresholds.minimumValidRate}%</strong> trở lên mới được tính vào điểm trung bình toàn trường. Phiếu hợp lệ của các lớp chưa đủ điều kiện được tách riêng ở ô Phiếu chưa đưa vào tính điểm.
              </span>
            </div>
          </div>

          {/* Không tab con nào được mở thì bỏ luôn thanh tab trống. */}
          {allowedAnalysisViews.length > 0 && (
            <div className="reports-analysis-tabs" role="tablist" aria-label="Chọn nhóm phân tích">
              {allowedAnalysisViews.includes('faculties') && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={analysisView === 'faculties'}
                  className={analysisView === 'faculties' ? 'is-active' : ''}
                  onClick={() => onAnalysisViewChange('faculties')}
                >
                  So sánh theo khoa / viện
                </button>
              )}
              {allowedAnalysisViews.includes('quality') && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={analysisView === 'quality'}
                  className={analysisView === 'quality' ? 'is-active' : ''}
                  onClick={() => onAnalysisViewChange('quality')}
                >
                  Chất lượng phản hồi
                </button>
              )}
              {allowedAnalysisViews.includes('criteria') && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={analysisView === 'criteria'}
                  className={analysisView === 'criteria' ? 'is-active' : ''}
                  onClick={() => onAnalysisViewChange('criteria')}
                >
                  Điểm theo tiêu chí
                </button>
              )}
            </div>
          )}

          {/* Hàng biểu đồ: điểm TB + tiến độ theo Khoa */}
          {analysisView === 'faculties' && allowedAnalysisViews.includes('faculties') && (
          <div className="reports-exec-grid reports-analysis-panel" role="tabpanel">
            <div className="reports-exec-card">
              <header className="reports-exec-card-head">
                <h3>Điểm trung bình theo khoa / viện (thang 5,0 điểm)</h3>
                <span className="reports-exec-card-note">Đường nét đứt là điểm trung bình toàn trường. Bấm vào cột để xem chi tiết từng khoa / viện.</span>
              </header>
              <FacultyScoreChart
                faculties={data.faculties}
                schoolAverage={data.schoolAverageScore}
                onSelect={onDrillDown ? (facultyId) => onDrillDown({ facultyId }) : undefined}
              />
            </div>

            <div className="reports-exec-card">
              <header className="reports-exec-card-head">
                <h3>Tỷ lệ phiếu hợp lệ trên sĩ số theo khoa / viện</h3>
                <span className="reports-exec-card-note">Tính bằng số phiếu hợp lệ chia cho tổng số phiếu phải thu của từng khoa / viện. Bấm vào cột để xem chi tiết.</span>
              </header>
              <FacultyCompletionChart
                faculties={data.faculties}
                onSelect={onDrillDown ? (facultyId) => onDrillDown({ facultyId }) : undefined}
              />
            </div>
          </div>
          )}

          {/* Hàng thứ 2: xếp hạng tiêu chí, số lượng và đầu bảng do người dùng chọn */}
          {analysisView === 'quality' && allowedAnalysisViews.includes('quality') && (
          <div className="reports-exec-card reports-analysis-panel reports-quality-card" role="tabpanel">
            <header className="reports-exec-card-head">
              <h3>{questionLowest ? 'Tiêu chí cần cải tiến' : 'Tiêu chí được đánh giá cao'}</h3>
              <div className="reports-question-controls">
                <label htmlFor="reports-question-count">Hiển thị</label>
                <input
                  id="reports-question-count"
                  type="number"
                  min={1}
                  max={maxQuestionCount}
                  value={questionInput}
                  onChange={(event) => changeQuestionCount(event.target.value)}
                  onBlur={() => setQuestionInput(String(questionCount))}
                />
                <label className="catalog-sr-only" htmlFor="reports-question-order">
                  Đầu bảng điểm
                </label>
                <select
                  id="reports-question-order"
                  value={questionLowest ? 'lowest' : 'highest'}
                  onChange={(event) => setQuestionLowest(event.target.value === 'lowest')}
                >
                  <option value="lowest">tiêu chí điểm thấp nhất</option>
                  <option value="highest">tiêu chí điểm cao nhất</option>
                </select>
              </div>
            </header>
            {/* Giữ nguyên danh sách đang xem trong lúc nạp, chỉ làm mờ đi cho biết. */}
            <div
              className={questionsLoading ? 'reports-question-body is-loading' : 'reports-question-body'}
              aria-busy={questionsLoading}
            >
              <WeakestQuestionsPanel
                questions={rankedQuestions ?? data.weakestQuestions}
                validResponseCount={data.scoredValidResponseCount}
                lowestFirst={questionLowest}
              />
            </div>
          </div>
          )}

          {/* Hàng thứ 3: Biểu đồ điểm trung bình các tiêu chí câu hỏi toàn trường */}
          {analysisView === 'criteria' && allowedAnalysisViews.includes('criteria') && (
          <div className="reports-exec-card reports-analysis-panel" role="tabpanel">
            <header className="reports-exec-card-head">
              <div>
                <h3>
                  Điểm trung bình {criteriaQuestions && criteriaQuestions.length > 0
                    ? `${criteriaQuestions.length} tiêu chí của toàn trường`
                    : 'các tiêu chí của toàn trường'}
                </h3>
                <span className="reports-exec-card-note">
                  Đường nét đứt thể hiện điểm trung bình toàn trường ({formatDecimal(data.overallAverageScore, 3)} / 5,0 điểm)
                </span>
              </div>
              <div className="reports-exec-actions">
                <NoteModalButton title="Cách đọc biểu đồ này">
                  <ul className="dashboard-notes" style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.6 }}>
                    <li>Mỗi cột là điểm trung bình (thang 5,0 điểm) của một câu hỏi khảo sát từ C1 đến C{criteriaQuestions?.length || 24}, tính trên các phiếu hợp lệ của những lớp học phần đủ điều kiện tính điểm.</li>
                    <li>Đường nét đứt ngang là điểm trung bình toàn trường ({formatDecimal(data.overallAverageScore, 3)} / 5,0 điểm) giúp nhận nhanh các câu cao hơn hoặc thấp hơn mặt bằng chung.</li>
                    <li>Màu sắc cột phân mức điểm: Xanh lá (từ 3,80 điểm trở lên), Vàng (3,50 đến 3,79 điểm), Cam (3,20 đến 3,49 điểm), Đỏ (dưới 3,20 điểm).</li>
                  </ul>
                </NoteModalButton>
              </div>
            </header>
            <SchoolCriteriaChart
              questions={criteriaQuestions ?? []}
              schoolAverage={data.overallAverageScore}
              loading={criteriaLoading}
            />
          </div>
          )}
        </>
      )}
    </section>
  );
};
