import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  ChartBar,
  CalendarRange,
  ChartBarStacked,
  ChartColumn,
  ChartColumnStacked,
  ChartNoAxesCombined,
  CircleAlert,
  Eye,
  FileSpreadsheet,
  History,
  LineChart as LineChartIcon,
  LoaderCircle,
  Minus,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { GraduationEChart, type GraduationEChartHandle } from '../components/graduation2/GraduationEChart';
import { GraduationReportExport } from '../components/graduation2/GraduationReportExport';
import { GraduationSummaryTable } from '../components/graduation2/GraduationSummaryTable';
import { GraduationSavedPreviewDialog } from '../components/graduation2/GraduationSavedPreviewDialog';
import { GraduationDeletePeriodDialog } from '../components/graduation2/GraduationDeletePeriodDialog';
import {
  GraduationFilterMultiSelect,
  type GraduationFilterOption,
} from '../components/graduation2/GraduationFilterMultiSelect';
import {
  GraduationImportDialog,
  type GraduationImportTarget,
} from '../components/graduation2/GraduationImportDialog';
import { graduationAnalytics2Api } from '../services/graduationAnalytics2Api';
import type {
  GraduationChartType,
  GraduationExploreModeV3,
  GraduationExploreResultV3,
  GraduationImportCommitResultV3,
  GraduationManagedPeriod,
  GraduationRevisionV3,
} from '../types/graduationAnalytics2';
import { formatCohortCode } from '../utils/formatCohortCode';
import '../styles/graduation-analytics.css';
import { formatNumber, formatPercent } from '../utils/formatNumber';

export type GraduationAnalyticsView = 'explore' | 'manage';
type ExploreChartMetric = 'studentTotal' | 'graduated' | 'notGraduated' | 'onTime' | 'workStudy' | 'excellent' | 'veryGood' | 'good' | 'average';
type ExploreChartDimension = 'period' | 'faculty' | 'program' | 'cohort';
type ExploreChartSeries = Exclude<ExploreChartDimension, 'period'> | '';
const PROGRAM_SELECTION_SEPARATOR = '\u001f';
const programSelectionValue = (facultyKey: string | null, programKey: string) =>
  `${facultyKey ?? ''}${PROGRAM_SELECTION_SEPARATOR}${programKey}`;
type ResolvedChartConfig = {
  metric: ExploreChartMetric;
  groupBy: ExploreChartDimension;
  seriesBy: ExploreChartSeries;
  mode: GraduationExploreModeV3;
};
type ExploreRequestState = {
  data: GraduationExploreResultV3 | null;
  facets: GraduationExploreResultV3['facets'] | null;
  resolvedChart: ResolvedChartConfig | null;
  loading: boolean;
  error: string | null;
};
type ExploreRequestAction =
  | { type: 'start' }
  | { type: 'success'; data: GraduationExploreResultV3; chart: ResolvedChartConfig }
  | { type: 'failure'; message: string }
  | { type: 'reset' };

const initialExploreRequestState: ExploreRequestState = {
  data: null,
  facets: null,
  resolvedChart: null,
  loading: false,
  error: null,
};

const exploreRequestReducer = (
  state: ExploreRequestState,
  action: ExploreRequestAction,
): ExploreRequestState => {
  if (action.type === 'start') return { ...state, loading: true, error: null };
  if (action.type === 'success') {
    return {
      data: action.data,
      facets: action.data.facets,
      resolvedChart: action.chart,
      loading: false,
      error: null,
    };
  }
  if (action.type === 'failure') return { ...state, loading: false, error: action.message };
  return initialExploreRequestState;
};

const recommendedChartGroup = (
  mode: GraduationExploreModeV3,
  cohort: string,
  facultyKey: string,
  programKey: string,
): ExploreChartDimension => {
  if (mode === 'cohortCumulative') return 'period';
  if (!cohort) return 'cohort';
  if (!facultyKey) return 'faculty';
  if (!programKey) return 'program';
  return 'cohort';
};

const chartOptions: Array<{ id: GraduationChartType; label: string; icon: typeof ChartBar }> = [
  { id: 'bar', label: 'Thanh ngang', icon: ChartBar },
  { id: 'column', label: 'Cột', icon: ChartColumn },
  { id: 'combo', label: 'Cột + đường', icon: ChartNoAxesCombined },
  { id: 'stacked-bar', label: 'Thanh chồng', icon: ChartBarStacked },
  { id: 'stacked-column', label: 'Cột chồng', icon: ChartColumnStacked },
  { id: 'line', label: 'Đường', icon: LineChartIcon },
];

const chartMetrics: Array<{ id: ExploreChartMetric; label: string }> = [
  { id: 'graduated', label: 'Đã tốt nghiệp' },
  { id: 'onTime', label: 'Tốt nghiệp đúng hạn' },
  { id: 'workStudy', label: 'Hệ VLVH' },
  { id: 'excellent', label: 'Xuất sắc' },
  { id: 'veryGood', label: 'Giỏi' },
  { id: 'good', label: 'Khá' },
  { id: 'average', label: 'Trung bình' },
];

const chartDimensions: Array<{ id: ExploreChartDimension; label: string }> = [
  { id: 'period', label: 'Đợt tốt nghiệp' },
  { id: 'faculty', label: 'Khoa / Viện' },
  { id: 'program', label: 'Chuyên ngành' },
  { id: 'cohort', label: 'Khóa' },
];

const chartSeriesDimensions: Array<{ id: Exclude<ExploreChartDimension, 'period'>; label: string }> = [
  { id: 'faculty', label: 'Khoa / Viện' },
  { id: 'program', label: 'Chuyên ngành' },
  { id: 'cohort', label: 'Khóa' },
];

const chartMetricTitle: Record<ExploreChartMetric, string> = {
  studentTotal: 'sinh viên nhập học',
  graduated: 'sinh viên tốt nghiệp',
  notGraduated: 'sinh viên chưa tốt nghiệp',
  onTime: 'sinh viên tốt nghiệp đúng hạn',
  workStudy: 'sinh viên hệ vừa làm vừa học',
  excellent: 'sinh viên tốt nghiệp loại xuất sắc',
  veryGood: 'sinh viên tốt nghiệp loại giỏi',
  good: 'sinh viên tốt nghiệp loại khá',
  average: 'sinh viên tốt nghiệp loại trung bình',
};

const chartDimensionTitle: Record<ExploreChartDimension, string> = {
  period: 'đợt',
  faculty: 'khoa / viện',
  program: 'chuyên ngành',
  cohort: 'khóa',
};

const graduationChartTitle = (metric: ExploreChartMetric, dimension: ExploreChartDimension) =>
  `Thống kê ${chartMetricTitle[metric]} theo ${chartDimensionTitle[dimension]}`;

const currentAcademicYearStart = () => {
  const now = new Date();
  return now.getMonth() + 1 >= 8 ? now.getFullYear() : now.getFullYear() - 1;
};

/** Tỷ lệ tốt nghiệp cũng ba chữ số thập phân như mọi tỷ lệ khác trong hệ thống. */
const formatRate = (value: number) => formatPercent(value);
const usesGraduatedDenominator = (metric: ExploreChartMetric) =>
  ['excellent', 'veryGood', 'good', 'average'].includes(metric);
const reviewDateLabel = (reviewMonth: number | null, reviewYear: number | null) =>
  reviewMonth !== null && reviewYear !== null
    ? `${String(reviewMonth).padStart(2, '0')}/${reviewYear}`
    : 'Chưa có tháng/năm xét';

const periodOptionLabel = (period: GraduationManagedPeriod) =>
  `Đợt ${period.roundNumber} · ${reviewDateLabel(period.reviewMonth, period.reviewYear)}`;

const compatibleChartPoints = (
  result: GraduationExploreResultV3,
  metric: ExploreChartMetric,
  groupBy: ExploreChartDimension,
  seriesBy: ExploreChartSeries,
  mode: GraduationExploreModeV3,
) => {
  if (result.chartPoints?.length) return result.chartPoints;
  if (groupBy === 'period') {
    if (seriesBy) return [];
    return result.timeline.map((point) => {
      const values: Record<ExploreChartMetric, number | undefined> = {
        studentTotal: undefined,
        graduated: mode === 'cohortCumulative' ? point.cumulativeGraduated : point.graduated,
        notGraduated: undefined,
        onTime: mode === 'cohortCumulative' ? point.cumulativeOnTime : point.onTime,
        workStudy: mode === 'cohortCumulative' ? point.cumulativeWorkStudy : point.workStudy,
        excellent: mode === 'cohortCumulative' ? point.cumulativeExcellent : point.excellent,
        veryGood: mode === 'cohortCumulative' ? point.cumulativeVeryGood : point.veryGood,
        good: mode === 'cohortCumulative' ? point.cumulativeGood : point.good,
        average: mode === 'cohortCumulative' ? point.cumulativeAverage : point.average,
      };
      return {
        groupKey: String(point.periodId),
        groupLabel: point.periodLabel,
        seriesKey: null,
        seriesLabel: null,
        value: values[metric] ?? 0,
        count: values[metric] ?? 0,
        total: values[metric] ?? 0,
      };
    });
  }

  const dimension = (row: GraduationExploreResultV3['breakdown'][number], id: Exclude<ExploreChartDimension, 'period'>) => {
    if (id === 'faculty') return { key: row.facultyKey, label: row.facultyName };
    if (id === 'program') return { key: `${row.facultyKey}|${row.programKey}`, label: row.programName };
    return { key: row.cohortCode, label: formatCohortCode(row.cohortCode) };
  };
  const points = new Map<string, GraduationExploreResultV3['chartPoints'][number]>();
  result.breakdown.forEach((row) => {
    const group = dimension(row, groupBy);
    const series = seriesBy ? dimension(row, seriesBy) : null;
    const mapKey = `${group.key}\u001f${series?.key ?? ''}`;
    const current = points.get(mapKey);
    const metricValue = metric === 'studentTotal' ? row.studentCount : row[metric];
    points.set(mapKey, {
      groupKey: group.key,
      groupLabel: group.label,
      seriesKey: series?.key ?? null,
      seriesLabel: series?.label ?? null,
      value: (current?.value ?? 0) + metricValue,
      count: (current?.count ?? 0) + metricValue,
      total: (current?.total ?? 0) + row.studentCount,
    });
  });
  return [...points.values()].map((point) => ({
    ...point,
    value: point.total > 0 ? point.count * 100 / point.total : 0,
  }));
};

const timelineMetricValues = (
  point: GraduationExploreResultV3['timeline'][number],
  metric: ExploreChartMetric,
) => {
  const values: Record<ExploreChartMetric, { period: number; cumulative: number }> = {
    studentTotal: { period: 0, cumulative: 0 },
    graduated: { period: point.graduated, cumulative: point.cumulativeGraduated },
    notGraduated: { period: 0, cumulative: 0 },
    onTime: { period: point.onTime, cumulative: point.cumulativeOnTime },
    workStudy: { period: point.workStudy, cumulative: point.cumulativeWorkStudy },
    excellent: { period: point.excellent, cumulative: point.cumulativeExcellent },
    veryGood: { period: point.veryGood, cumulative: point.cumulativeVeryGood },
    good: { period: point.good, cumulative: point.cumulativeGood },
    average: { period: point.average, cumulative: point.cumulativeAverage },
  };
  return values[metric];
};

export function GraduationAnalytics2Page({ view }: { view: GraduationAnalyticsView }) {
  const [periods, setPeriods] = useState<GraduationManagedPeriod[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startPeriodId, setStartPeriodId] = useState<number | null>(null);
  const [cutoffPeriodId, setCutoffPeriodId] = useState<number | null>(null);
  const [mode, setMode] = useState<GraduationExploreModeV3>('cohortCumulative');
  const [chartMetric, setChartMetric] = useState<ExploreChartMetric>('graduated');
  const [chartGroupBy, setChartGroupBy] = useState<ExploreChartDimension>('period');
  const [chartSeriesBy, setChartSeriesBy] = useState<ExploreChartSeries>('cohort');
  const [chartType, setChartType] = useState<GraduationChartType>('bar');
  const [showChartLabels, setShowChartLabels] = useState(true);
  const [chartZoomPercent, setChartZoomPercent] = useState(100);
  const graduationChartRef = useRef<GraduationEChartHandle>(null);
  const chartZoomAvailable = chartType !== 'pie' && chartType !== 'donut';
  const [selectedCohorts, setSelectedCohorts] = useState<string[]>([]);
  const [selectedFacultyKeys, setSelectedFacultyKeys] = useState<string[]>([]);
  const [selectedProgramKeys, setSelectedProgramKeys] = useState<string[]>([]);
  const [exploreRequest, dispatchExploreRequest] = useReducer(
    exploreRequestReducer,
    initialExploreRequestState,
  );
  const explore = exploreRequest.data;
  const facets = exploreRequest.facets;
  const exploreLoading = exploreRequest.loading;
  const exploreError = exploreRequest.error;
  const [academicYearStart, setAcademicYearStart] = useState(currentAcademicYearStart());
  // Chỉ liệt kê năm học đã có khóa học, không sinh dải năm theo đồng hồ hệ thống.
  const [academicYears, setAcademicYears] = useState<number[]>([]);
  const [importTarget, setImportTarget] = useState<GraduationImportTarget | null>(null);
  const [previewPeriod, setPreviewPeriod] = useState<GraduationManagedPeriod | null>(null);
  const [deletePeriod, setDeletePeriod] = useState<GraduationManagedPeriod | null>(null);
  const [historyPeriodId, setHistoryPeriodId] = useState<number | null>(null);
  const [revisions, setRevisions] = useState<GraduationRevisionV3[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [visibleRoundsByYear, setVisibleRoundsByYear] = useState<Record<number, number>>({});
  const chartHelpRef = useRef<HTMLDetailsElement>(null);

  const loadPeriods = useCallback(async (preferredPeriodId?: number) => {
    setLoading(true);
    setError(null);
    try {
      const next = await graduationAnalytics2Api.managedPeriods();
      setPeriods(next);
      const earliest = [...next].sort((a, b) =>
        a.academicYearStart - b.academicYearStart || a.roundNumber - b.roundNumber)[0];
      const latest = [...next].sort((a, b) =>
        b.academicYearStart - a.academicYearStart || b.roundNumber - a.roundNumber)[0];
      setStartPeriodId((current) => current && next.some((period) => period.periodId === current)
        ? current
        : earliest?.periodId ?? null);
      setCutoffPeriodId((current) => preferredPeriodId
        ?? (current && next.some((period) => period.periodId === current) ? current : latest?.periodId ?? null));
    } catch {
      setError('Hệ thống không tải được dữ liệu thống kê tốt nghiệp. Hãy tải lại trang rồi thử lại.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadPeriods(); }, [loadPeriods]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const years = await graduationAnalytics2Api.academicYearStarts();
        if (cancelled) return;
        setAcademicYears(years);
        setAcademicYearStart((current) =>
          years.includes(current) ? current : years[0] ?? current);
      } catch {
        if (!cancelled) setError('Hệ thống không tải được danh sách năm học.');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const closeHelpWhenClickingOutside = (event: PointerEvent) => {
      const help = chartHelpRef.current;
      if (help?.open && event.target instanceof Node && !help.contains(event.target)) {
        help.open = false;
      }
    };
    document.addEventListener('pointerdown', closeHelpWhenClickingOutside);
    return () => document.removeEventListener('pointerdown', closeHelpWhenClickingOutside);
  }, []);

  useEffect(() => {
    if (!cutoffPeriodId || (mode === 'cohortCumulative' && !startPeriodId)) {
      dispatchExploreRequest({ type: 'reset' });
      return;
    }
    let cancelled = false;
    dispatchExploreRequest({ type: 'start' });
    const requestedChart: ResolvedChartConfig = {
      metric: chartMetric,
      groupBy: chartGroupBy,
      seriesBy: chartSeriesBy,
      mode,
    };
    graduationAnalytics2Api.exploreV3({
      mode,
      startPeriodId: mode === 'cohortCumulative' ? startPeriodId : null,
      cutoffPeriodId,
      cohorts: selectedCohorts,
      facultyKeys: selectedFacultyKeys,
      programKeys: selectedProgramKeys,
      metricId: chartMetric,
      groupBy: chartGroupBy,
      seriesBy: chartSeriesBy || null,
    }).then((result) => {
      if (cancelled) return;
      dispatchExploreRequest({ type: 'success', data: result, chart: requestedChart });
    }).catch(() => {
      if (!cancelled) {
        dispatchExploreRequest({
          type: 'failure',
          message: 'Hệ thống không tải được số liệu cho phạm vi đang chọn.',
        });
      }
    });
    return () => { cancelled = true; };
  }, [chartGroupBy, chartMetric, chartSeriesBy, cutoffPeriodId, mode, selectedCohorts, selectedFacultyKeys, selectedProgramKeys, startPeriodId]);


  const chronologicalPeriods = useMemo(() => [...periods].sort((a, b) =>
    a.academicYearStart - b.academicYearStart || a.roundNumber - b.roundNumber), [periods]);
  const periodsByAcademicYear = useMemo(() => {
    const groups = new Map<string, GraduationManagedPeriod[]>();
    chronologicalPeriods.forEach((period) => {
      const group = groups.get(period.academicYearLabel);
      if (group) group.push(period);
      else groups.set(period.academicYearLabel, [period]);
    });
    return [...groups.entries()];
  }, [chronologicalPeriods]);
  const managedPeriods = useMemo(() => periods
    .filter((period) => period.academicYearStart === academicYearStart)
    .sort((a, b) => a.roundNumber - b.roundNumber), [academicYearStart, periods]);
  const managedByRound = useMemo(() => new Map(managedPeriods.map((period) =>
    [period.roundNumber, period])), [managedPeriods]);
  const highestImportedRound = useMemo(() => Math.max(
    0,
    ...managedPeriods.map((period) => period.roundNumber),
  ), [managedPeriods]);
  const visibleRoundCount = Math.max(1, highestImportedRound, visibleRoundsByYear[academicYearStart] ?? 0);
  const rounds = useMemo(() => Array.from(
    { length: visibleRoundCount },
    (_, index) => index + 1), [visibleRoundCount]);
  const managedStudentCount = useMemo(() => managedPeriods.reduce(
    (total, period) => total + period.studentCount,
    0,
  ), [managedPeriods]);
  const facultyOptions = useMemo<GraduationFilterOption[]>(() =>
    facets?.faculties.map((item) => ({ value: item.value, label: item.label })) ?? [],
  [facets?.faculties]);
  const facultyLabelByKey = useMemo(() => new Map(
    facets?.faculties.map((item) => [item.value, item.label]) ?? [],
  ), [facets?.faculties]);
  const availablePrograms = useMemo(() => facets?.programs.filter((program) =>
    selectedFacultyKeys.length === 0
    || Boolean(program.parentValue && selectedFacultyKeys.includes(program.parentValue))) ?? [],
  [facets?.programs, selectedFacultyKeys]);
  const programOptions = useMemo<GraduationFilterOption[]>(() => availablePrograms.map((item) => ({
    value: programSelectionValue(item.parentValue, item.value),
    label: selectedFacultyKeys.length === 1
      ? item.label
      : `${item.label} · ${facultyLabelByKey.get(item.parentValue ?? '') ?? 'Chưa xác định khoa / viện'}`,
  })), [availablePrograms, facultyLabelByKey, selectedFacultyKeys.length]);
  const singleSelectedCohort = selectedCohorts.length === 1 ? selectedCohorts[0] : '';
  const singleSelectedFaculty = selectedFacultyKeys.length === 1 ? selectedFacultyKeys[0] : '';
  const singleSelectedProgram = selectedProgramKeys.length === 1 ? selectedProgramKeys[0] : '';

  useEffect(() => {
    if (!facets) return;
    const available = new Set(facets.cohorts);
    setSelectedCohorts((current) => {
      const next = current.filter((item) => available.has(item));
      return next.length === current.length ? current : next;
    });
  }, [facets]);

  useEffect(() => {
    if (!facets) return;
    const available = new Set(facets.faculties.map((item) => item.value));
    setSelectedFacultyKeys((current) => {
      const next = current.filter((item) => available.has(item));
      return next.length === current.length ? current : next;
    });
  }, [facets]);

  useEffect(() => {
    const available = new Set(programOptions.map((item) => item.value));
    setSelectedProgramKeys((current) => {
      const next = current.filter((item) => available.has(item));
      return next.length === current.length ? current : next;
    });
  }, [programOptions]);

  const fixedChartDimensions = new Set<ExploreChartDimension>([
    ...(mode === 'period' ? ['period' as const] : []),
    ...(singleSelectedFaculty ? ['faculty' as const] : []),
    ...(singleSelectedProgram ? ['program' as const] : []),
    ...(singleSelectedCohort ? ['cohort' as const] : []),
  ]);
  const meaningfulChartGroups = chartDimensions
    .map((item) => item.id)
    .filter((dimension) => !fixedChartDimensions.has(dimension));
  const allChartDimensionsFixed = meaningfulChartGroups.length === 0;
  const availableChartGroups = new Set<ExploreChartDimension>(
    meaningfulChartGroups.length > 0 ? meaningfulChartGroups : ['cohort'],
  );
  const isChartSeriesAvailable = (dimension: Exclude<ExploreChartDimension, 'period'>) =>
    dimension !== chartGroupBy
    && !fixedChartDimensions.has(dimension)
    && !(chartGroupBy === 'program' && dimension === 'faculty');
  const displayedChartMetric = exploreRequest.resolvedChart?.metric ?? chartMetric;
  const displayedChartGroup = exploreRequest.resolvedChart?.groupBy ?? chartGroupBy;
  const displayedChartSeries = exploreRequest.resolvedChart?.seriesBy ?? chartSeriesBy;
  const displayedChartMode = exploreRequest.resolvedChart?.mode ?? mode;
  const displayedCohorts = explore?.scope.cohorts ?? selectedCohorts;
  const selectedChartMetric = chartMetrics.find((item) => item.id === displayedChartMetric) ?? chartMetrics[0];
  const selectedChartDimension = chartDimensions.find((item) => item.id === displayedChartGroup) ?? chartDimensions[0];
  const selectedGraduationChartTitle = graduationChartTitle(displayedChartMetric, displayedChartGroup);
  const isDisplayedCumulativeTimeline = displayedChartMode === 'cohortCumulative' && displayedChartGroup === 'period';
  const isDisplayedCumulativeCombo = isDisplayedCumulativeTimeline
    && !displayedChartSeries
    && displayedChartMetric !== 'studentTotal'
    && displayedChartMetric !== 'notGraduated';
  const chartModel = useMemo(() => {
    if (explore && isDisplayedCumulativeCombo) {
      const pointByPeriod = new Map(explore.chartPoints.map((point) => [point.groupKey, point]));
      return {
        data: explore.timeline.filter((point) => pointByPeriod.has(String(point.periodId))).map((point) => {
          const values = timelineMetricValues(point, displayedChartMetric);
          const chartPoint = pointByPeriod.get(String(point.periodId));
          const total = chartPoint?.total ?? 0;
          const periodTotal = total;
          return {
            name: point.periodLabel,
            periodValue: periodTotal > 0 ? values.period * 100 / periodTotal : 0,
            periodCount: values.period,
            periodTotal,
            cumulativeValue: chartPoint?.value ?? 0,
            cumulativeCount: chartPoint?.count ?? values.cumulative,
            cumulativeTotal: total,
            total: chartPoint?.value ?? 0,
          };
        }),
        series: [
          { key: 'periodValue', label: 'Riêng đợt', chartType: 'bar' as const, tooltipCountKey: 'periodCount', tooltipTotalKey: 'periodTotal' },
          { key: 'cumulativeValue', label: 'Tổng tích lũy', chartType: 'line' as const, tooltipCountKey: 'cumulativeCount', tooltipTotalKey: 'cumulativeTotal' },
        ],
      };
    }
    const points = explore
      ? compatibleChartPoints(
        explore,
        displayedChartMetric,
        displayedChartGroup,
        displayedChartSeries,
        displayedChartMode,
      )
      : [];
    const displayPointLabel = (label: string, dimension: ExploreChartDimension | ExploreChartSeries) =>
      dimension === 'cohort' ? formatCohortCode(label) : label;
    const seriesOptions = [...new Map(points
      .filter((point) => point.seriesKey && point.seriesLabel)
      .map((point) => [point.seriesKey!, displayPointLabel(point.seriesLabel!, displayedChartSeries)])).entries()]
      .sort((a, b) => a[1].localeCompare(b[1], 'vi'));
    const seriesKeyById = new Map(seriesOptions.map(([id], index) => [id, `series_${index}`]));
    const series = displayedChartSeries
      ? seriesOptions.map(([id, label]) => {
        const key = seriesKeyById.get(id)!;
        return { key, label, tooltipCountKey: `${key}_count`, tooltipTotalKey: `${key}_total` };
      })
      : [{ key: 'value', label: selectedChartMetric.label, tooltipCountKey: 'value_count', tooltipTotalKey: 'value_total' }];
    const groups = new Map<string, { name: string; total: number; values: Map<string, number>; counts: Map<string, number>; totals: Map<string, number> }>();
    points.forEach((point) => {
      const group = groups.get(point.groupKey) ?? {
        name: displayPointLabel(point.groupLabel, displayedChartGroup),
        total: 0,
        values: new Map<string, number>(),
        counts: new Map<string, number>(),
        totals: new Map<string, number>(),
      };
      const valueKey = displayedChartSeries && point.seriesKey
        ? seriesKeyById.get(point.seriesKey) ?? 'value'
        : 'value';
      group.values.set(valueKey, (group.values.get(valueKey) ?? 0) + point.value);
      group.counts.set(valueKey, (group.counts.get(valueKey) ?? 0) + point.count);
      group.totals.set(valueKey, (group.totals.get(valueKey) ?? 0) + point.total);
      group.total += point.value;
      groups.set(point.groupKey, group);
    });
    const data = [...groups.values()].map((group) => {
      const row: Record<string, string | number | null> = { name: group.name, total: group.total };
      series.forEach((item) => {
        const hasValue = group.values.has(item.key);
        row[item.key] = hasValue ? group.values.get(item.key)! : isDisplayedCumulativeTimeline ? null : 0;
        row[item.tooltipCountKey] = hasValue ? group.counts.get(item.key)! : null;
        row[item.tooltipTotalKey] = hasValue ? group.totals.get(item.key)! : null;
      });
      return row;
    });
    if (!isDisplayedCumulativeTimeline) {
      data.sort((a, b) => String(a.name).localeCompare(String(b.name), 'vi'));
    }
    return {
      data,
      series,
    };
  }, [displayedChartGroup, displayedChartMetric, displayedChartMode, displayedChartSeries, explore, isDisplayedCumulativeCombo, isDisplayedCumulativeTimeline, selectedChartMetric.label]);
  const availableChartTypes = useMemo(() => {
    if (isDisplayedCumulativeCombo) return ['combo' as GraduationChartType];
    if (isDisplayedCumulativeTimeline) return ['line' as GraduationChartType];
    return chartOptions
      .map((item) => item.id)
      .filter((type) => {
        if (type === 'combo') return false;
        // Tỷ lệ của từng nhóm có mẫu số riêng, không phải các thành phần của một tổng.
        if (type === 'pie' || type === 'donut') return false;
        if (type === 'line' || type === 'area') return displayedChartGroup === 'period';
        if (type === 'stacked-bar' || type === 'stacked-column') return false;
        return true;
      });
  }, [displayedChartGroup, displayedChartSeries, isDisplayedCumulativeCombo, isDisplayedCumulativeTimeline]);

  useEffect(() => {
    if (!availableChartTypes.includes(chartType)) {
      setChartType(isDisplayedCumulativeCombo ? 'combo' : isDisplayedCumulativeTimeline ? 'line' : 'bar');
    }
  }, [availableChartTypes, chartType, isDisplayedCumulativeCombo, isDisplayedCumulativeTimeline]);

  const getGraduationReportOptions = () => {
    if (!explore) return null;
    const chartDataUrl = graduationChartRef.current?.getPngDataUrl();
    if (!chartDataUrl) {
      toast.error('Biểu đồ đang được vẽ nên chưa xuất được. Bạn hãy chờ vài giây rồi thử lại.');
      return null;
    }
    const cohortLabel = displayedCohorts.length > 0
      ? displayedCohorts.map(formatCohortCode).join(', ')
      : 'Tất cả khóa';
    const facultyLabel = selectedFacultyKeys.length > 0
      ? selectedFacultyKeys.map((key) => facultyLabelByKey.get(key) ?? key).join(', ')
      : 'Tất cả khoa / viện';
    const programLabelByValue = new Map(programOptions.map((option) => [option.value, option.label]));
    const programLabel = selectedProgramKeys.length > 0
      ? selectedProgramKeys.map((key) => programLabelByValue.get(key) ?? key).join(', ')
      : 'Tất cả chuyên ngành';
    const periodLabel = explore.scope.startPeriodId === explore.scope.cutoffPeriodId
      ? explore.scope.cutoffPeriodLabel
      : `${explore.scope.startPeriodLabel} → ${explore.scope.cutoffPeriodLabel}`;
    const chartDescription = `${isDisplayedCumulativeCombo
      ? 'Cột thể hiện số liệu riêng từng đợt, đường thể hiện tổng tích lũy qua các đợt.'
      : displayedChartSeries
        ? `Nhóm phụ theo ${chartSeriesDimensions.find((item) => item.id === displayedChartSeries)?.label.toLocaleLowerCase('vi-VN')}`
        : 'Không chia nhóm phụ'} · Tỷ lệ trên ${usesGraduatedDenominator(displayedChartMetric) ? 'số sinh viên đã tốt nghiệp' : 'số sinh viên đầu vào'}`;
    const kpiInfo = Object.fromEntries(explore.kpis.map((kpi) => [
      kpi.label,
      `${formatNumber(kpi.count)} (${formatRate(kpi.rate)})`,
    ]));
    const hasSeriesColumn = Boolean(displayedChartSeries) || chartModel.series.length > 1;
    const tableColumns = [
      { key: 'group', header: selectedChartDimension.label },
      ...(hasSeriesColumn ? [{ key: 'series', header: 'Nhóm phụ' }] : []),
      { key: 'rate', header: 'Tỷ lệ (%)', numeric: true },
      { key: 'count', header: 'Số lượng', numeric: true },
      {
        key: 'denominator',
        header: usesGraduatedDenominator(displayedChartMetric) ? 'Số sinh viên đã tốt nghiệp' : 'Số sinh viên đầu vào',
        numeric: true,
      },
    ];
    const tableRows = chartModel.data.flatMap((row) => {
      const values = row as Record<string, string | number | null>;
      return chartModel.series.flatMap((series) => typeof values[series.key] !== 'number' ? [] : [{
        group: String(values.name ?? ''),
        ...(hasSeriesColumn ? { series: series.label } : {}),
        rate: Math.round(Number(values[series.key] ?? 0) * 100) / 100,
        count: Number(values[series.tooltipCountKey] ?? 0),
        denominator: Number(values[series.tooltipTotalKey] ?? 0),
      }]);
    });
    return {
      fileName: `thong-ke-tot-nghiep-${new Date().toISOString().slice(0, 10)}`,
      title: 'Báo cáo thống kê tốt nghiệp',
      subtitle: 'Kết quả tốt nghiệp, cơ cấu xếp loại và số liệu tổng hợp',
      chartTitle: selectedGraduationChartTitle,
      chartDescription,
      chartDataUrl,
      tableTitle: `Dữ liệu ${selectedGraduationChartTitle.toLocaleLowerCase('vi-VN')}`,
      tableColumns,
      tableRows,
      info: {
        'Phạm vi': explore.scope.mode === 'cohortCumulative' ? 'Tích lũy qua các đợt' : 'Riêng một đợt',
        'Mốc dữ liệu': periodLabel,
        'Khóa': cohortLabel,
        'Khoa / Viện': facultyLabel,
        'Chuyên ngành': programLabel,
        'Số nhóm dữ liệu': chartModel.data.length,
        ...kpiInfo,
      },
    };
  };

  const handleModeChange = (next: GraduationExploreModeV3) => {
    setMode(next);
    if (next === 'cohortCumulative') {
      const earliestPeriod = chronologicalPeriods[0];
      const latestPeriod = chronologicalPeriods.at(-1);
      if (earliestPeriod) setStartPeriodId(earliestPeriod.periodId);
      if (latestPeriod) setCutoffPeriodId(latestPeriod.periodId);
    }
    setChartGroupBy(recommendedChartGroup(next, singleSelectedCohort, singleSelectedFaculty, singleSelectedProgram));
    setChartSeriesBy(next === 'cohortCumulative' && !singleSelectedCohort ? 'cohort' : '');
  };

  const handleStartPeriodChange = (nextPeriodId: number) => {
    setStartPeriodId(nextPeriodId);
    const nextIndex = chronologicalPeriods.findIndex((period) => period.periodId === nextPeriodId);
    const cutoffIndex = chronologicalPeriods.findIndex((period) => period.periodId === cutoffPeriodId);
    if (cutoffIndex >= 0 && nextIndex > cutoffIndex) setCutoffPeriodId(nextPeriodId);
  };

  const handleCutoffPeriodChange = (nextPeriodId: number) => {
    setCutoffPeriodId(nextPeriodId);
    const startIndex = chronologicalPeriods.findIndex((period) => period.periodId === startPeriodId);
    const nextIndex = chronologicalPeriods.findIndex((period) => period.periodId === nextPeriodId);
    if (startIndex >= 0 && nextIndex < startIndex) setStartPeriodId(nextPeriodId);
  };

  const handleCohortChange = (next: string[]) => {
    setSelectedCohorts(next);
    const fixedCohort = next.length === 1 ? next[0] : '';
    if (fixedCohort && chartGroupBy === 'cohort') {
      setChartGroupBy(recommendedChartGroup(mode, fixedCohort, singleSelectedFaculty, singleSelectedProgram));
    }
    if (fixedCohort && chartSeriesBy === 'cohort') setChartSeriesBy('');
    if (!fixedCohort && mode === 'cohortCumulative' && chartGroupBy === 'period' && !chartSeriesBy) {
      setChartSeriesBy('cohort');
    }
  };

  const handleFacultyChange = (next: string[]) => {
    setSelectedFacultyKeys(next);
    const fixedFaculty = next.length === 1 ? next[0] : '';
    const allowedPrograms = new Set((facets?.programs ?? [])
      .filter((program) => next.length === 0 || Boolean(program.parentValue && next.includes(program.parentValue)))
      .map((program) => programSelectionValue(program.parentValue, program.value)));
    const nextPrograms = selectedProgramKeys.filter((item) => allowedPrograms.has(item));
    setSelectedProgramKeys(nextPrograms);
    const fixedProgram = nextPrograms.length === 1 ? nextPrograms[0] : '';
    if (fixedFaculty && chartGroupBy === 'faculty') {
      setChartGroupBy(recommendedChartGroup(mode, singleSelectedCohort, fixedFaculty, fixedProgram));
    }
    if (fixedFaculty && chartSeriesBy === 'faculty') setChartSeriesBy('');
  };

  const handleProgramChange = (next: string[]) => {
    setSelectedProgramKeys(next);
    const fixedProgram = next.length === 1 ? next[0] : '';
    if (fixedProgram && chartGroupBy === 'program') {
      setChartGroupBy(recommendedChartGroup(mode, singleSelectedCohort, singleSelectedFaculty, fixedProgram));
    }
    if (fixedProgram && chartSeriesBy === 'program') setChartSeriesBy('');
  };

  const resetFilters = () => {
    setSelectedFacultyKeys([]);
    setSelectedProgramKeys([]);
    setSelectedCohorts([]);
    setChartGroupBy(recommendedChartGroup(mode, '', '', ''));
    setChartSeriesBy(mode === 'cohortCumulative' ? 'cohort' : '');
  };

  const handleCommitted = async (result: GraduationImportCommitResultV3) => {
    await loadPeriods(result.period.periodId);
    setCutoffPeriodId(result.period.periodId);
    setAcademicYearStart(result.period.academicYearStart);
    toast.success(result.unchanged
      ? 'Nội dung không thay đổi, hệ thống giữ nguyên lần cập nhật hiện tại.'
      : `Đã lưu Đợt ${result.period.roundNumber} với ${formatNumber(result.period.studentCount)} sinh viên.`);
    if (result.revision.skippedRowCount > 0) {
      toast.warning(`Đã bỏ ${result.revision.skippedRowCount} dòng không xác định được khóa.`);
    }
  };

  const handlePeriodDeleted = async (period: GraduationManagedPeriod) => {
    setVisibleRoundsByYear((current) => ({
      ...current,
      [period.academicYearStart]: Math.max(current[period.academicYearStart] ?? 0, period.roundNumber),
    }));
    if (historyPeriodId === period.periodId) {
      setHistoryPeriodId(null);
      setRevisions([]);
    }
    if (previewPeriod?.periodId === period.periodId) setPreviewPeriod(null);
    await loadPeriods();
    toast.success(`Đã xóa toàn bộ dữ liệu đã nhập của Đợt ${period.roundNumber}.`);
  };

  const addRound = () => {
    setVisibleRoundsByYear((current) => ({
      ...current,
      [academicYearStart]: visibleRoundCount + 1,
    }));
  };

  const removeLatestEmptyRound = () => {
    setVisibleRoundsByYear((current) => ({
      ...current,
      [academicYearStart]: Math.max(1, highestImportedRound, visibleRoundCount - 1),
    }));
  };

  const toggleHistory = async (periodId: number) => {
    if (historyPeriodId === periodId) {
      setHistoryPeriodId(null);
      setRevisions([]);
      return;
    }
    setHistoryPeriodId(periodId);
    setHistoryLoading(true);
    try {
      setRevisions(await graduationAnalytics2Api.revisions(periodId));
    } catch {
      toast.error('Hệ thống không tải được lịch sử tải lên dữ liệu.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const renderExploreControls = () => <div className={`graduation-v3-controls${mode === 'cohortCumulative' ? ' is-range' : ''}`}>
    <label>Phạm vi<select value={mode} onChange={(event) => handleModeChange(event.target.value as GraduationExploreModeV3)}><option value="period">Riêng một đợt</option><option value="cohortCumulative">Tích lũy qua các đợt</option></select></label>
    {mode === 'cohortCumulative' ? <>
      <label>Từ đợt<select value={startPeriodId ?? ''} onChange={(event) => handleStartPeriodChange(Number(event.target.value))}>{periodsByAcademicYear.map(([academicYearLabel, yearPeriods]) => <optgroup key={academicYearLabel} label={academicYearLabel}>{yearPeriods.map((period) => <option key={period.periodId} value={period.periodId}>{periodOptionLabel(period)}</option>)}</optgroup>)}</select></label>
      <label>Đến đợt<select value={cutoffPeriodId ?? ''} onChange={(event) => handleCutoffPeriodChange(Number(event.target.value))}>{periodsByAcademicYear.map(([academicYearLabel, yearPeriods]) => <optgroup key={academicYearLabel} label={academicYearLabel}>{yearPeriods.map((period) => <option key={period.periodId} value={period.periodId}>{periodOptionLabel(period)}</option>)}</optgroup>)}</select></label>
    </> : <label>Mốc dữ liệu<select value={cutoffPeriodId ?? ''} onChange={(event) => { setCutoffPeriodId(Number(event.target.value)); setSelectedFacultyKeys([]); setSelectedProgramKeys([]); setSelectedCohorts([]); setChartGroupBy(recommendedChartGroup(mode, '', '', '')); setChartSeriesBy(''); }}>{periodsByAcademicYear.map(([academicYearLabel, yearPeriods]) => <optgroup key={academicYearLabel} label={academicYearLabel}>{yearPeriods.map((period) => <option key={period.periodId} value={period.periodId}>{periodOptionLabel(period)}</option>)}</optgroup>)}</select></label>}
    <div className="graduation-filter-field"><span>Khóa</span><GraduationFilterMultiSelect options={(facets?.cohorts ?? []).map((item) => ({ value: item, label: formatCohortCode(item) }))} value={selectedCohorts} onChange={handleCohortChange} allLabel="Tất cả khóa" selectedLabel={(count) => `${count} khóa đã chọn`} searchPlaceholder="Tìm khóa..." searchAriaLabel="Tìm khóa" dialogAriaLabel="Chọn các khóa cần thống kê" emptyMessage="Không tìm thấy khóa phù hợp." /></div>
    <div className="graduation-filter-field"><span>Khoa / Viện</span><GraduationFilterMultiSelect options={facultyOptions} value={selectedFacultyKeys} onChange={handleFacultyChange} allLabel="Tất cả khoa / viện" selectedLabel={(count) => `${count} khoa / viện đã chọn`} searchPlaceholder="Tìm khoa / viện..." searchAriaLabel="Tìm khoa / viện" dialogAriaLabel="Chọn các khoa / viện cần thống kê" emptyMessage="Không có khoa / viện nào khớp với từ khóa." /></div>
    <div className="graduation-filter-field"><span>Chuyên ngành</span><GraduationFilterMultiSelect options={programOptions} value={selectedProgramKeys} onChange={handleProgramChange} allLabel="Tất cả chuyên ngành" selectedLabel={(count) => `${count} chuyên ngành đã chọn`} searchPlaceholder="Tìm chuyên ngành..." searchAriaLabel="Tìm chuyên ngành" dialogAriaLabel="Chọn các chuyên ngành cần thống kê" emptyMessage="Không tìm thấy chuyên ngành phù hợp." /></div>
    <button type="button" className="btn graduation-filter-reset" onClick={resetFilters}><RotateCcw aria-hidden="true" />Đặt lại</button>
  </div>;

  if (loading) return <div className="graduation-page"><div className="graduation-state"><LoaderCircle className="spin" /> Đang tải dữ liệu...</div></div>;

  return <div className="graduation-page">
    {error && <div className="graduation-alert" role="alert">{error}</div>}

    {view === 'explore' && <section className="graduation-tab-panel">
      {periods.length === 0 ? <div className="graduation-empty"><FileSpreadsheet size={42} /><h2>Chưa có dữ liệu tốt nghiệp nào</h2><p>Bạn hãy mở mục Tải lên dữ liệu trong nhóm Thống kê tốt nghiệp để nhập danh sách sinh viên tốt nghiệp đầu tiên.</p></div> : <>
        {exploreError && <div className="graduation-alert" role="alert">{exploreError}</div>}
        {!explore && <>{renderExploreControls()}{exploreLoading && <div className="graduation-overview-status"><LoaderCircle className="spin" /> Đang tính số liệu...</div>}</>}
        {explore && <>
          <article className="graduation-result-summary">
            <header>
              <div>
                <span>TỔNG QUAN KẾT QUẢ</span>
                <h2>Kết quả tốt nghiệp và cơ cấu xếp loại</h2>
              </div>
              <p>{displayedCohorts.length === 0 ? 'Tất cả khóa' : displayedCohorts.length === 1 ? `Khóa ${formatCohortCode(displayedCohorts[0])}` : `${displayedCohorts.length} khóa đã chọn`}</p>
            </header>
            <section className="graduation-result-summary__kpis" aria-label="Các chỉ số tốt nghiệp chính">
              {explore.kpis.map((kpi) => <div key={kpi.id} data-kpi={kpi.id}>
                <span>{kpi.label}</span>
                <strong>{formatNumber(kpi.count)}</strong>
                <small>{`${formatRate(kpi.rate)} số sinh viên đầu vào`}</small>
              </div>)}
            </section>
            <section className="graduation-result-summary__ranks" aria-labelledby="graduation-rank-heading">
              <div className="graduation-result-summary__section-heading">
                <h3 id="graduation-rank-heading">Xếp loại tốt nghiệp</h3>
                <span>Tỷ trọng trên số sinh viên đã tốt nghiệp</span>
              </div>
              <div className="graduation-result-summary__distribution" role="img" aria-label="Tỷ trọng các mức xếp loại trong số sinh viên đã tốt nghiệp">
                {explore.ranks.map((rank) => <span key={rank.rank} style={{ width: `${rank.rate}%` }} title={`${rank.label}: ${formatRate(rank.rate)}`} />)}
              </div>
              <div className="graduation-result-summary__rank-grid">
                {explore.ranks.map((rank) => <div key={rank.rank}>
                  <span><i aria-hidden="true" />{rank.label}</span>
                  <strong>{formatNumber(rank.count)}</strong>
                  <small>{formatRate(rank.rate)}</small>
                </div>)}
              </div>
            </section>
          </article>
          {renderExploreControls()}
          <div className="graduation-scope-toolbar">
            <div className="graduation-scope-note"><strong>{explore.scope.mode === 'cohortCumulative' ? (displayedCohorts.length > 0 ? `Tích lũy ${displayedCohorts.map(formatCohortCode).join(', ')}` : 'Tích lũy tất cả khóa') : 'Riêng đợt được chọn'}</strong><span>{explore.scope.startPeriodLabel}{explore.scope.startPeriodId !== explore.scope.cutoffPeriodId ? ` → ${explore.scope.cutoffPeriodLabel}` : ''} · {explore.scope.includedPeriodCount} đợt</span></div>
            <div className="graduation-scope-export"><GraduationReportExport getOptions={getGraduationReportOptions} disabled={exploreLoading || chartModel.data.length === 0} /></div>
          </div>
          <div className="graduation-workspace graduation-explore-chart-workspace">
            <aside className="graduation-builder">
              <div className="graduation-builder__heading">
                <h2>Cấu hình biểu đồ</h2>
                <details ref={chartHelpRef} className="graduation-builder__help">
                  <summary title="Hướng dẫn sử dụng biểu đồ" aria-label="Mở hướng dẫn sử dụng biểu đồ"><CircleAlert aria-hidden="true" /></summary>
                  <div className="graduation-builder__help-panel">
                    <strong>Cách cấu hình biểu đồ</strong>
                    <ul>
                      <li>Bộ lọc phía trên giới hạn tập sinh viên được thống kê.</li>
                      <li>Trong phạm vi tích lũy, <b>Từ đợt</b> và <b>Đến đợt</b> xác định khoảng tính, số tích lũy bắt đầu lại từ đợt đầu khoảng.</li>
                      <li><b>Tiêu chí</b> là số liệu cần xem.</li>
                      <li><b>So sánh theo</b> tạo các nhóm trên biểu đồ.</li>
                      <li><b>Nhóm phụ</b> chia mỗi nhóm chính theo một tiêu chí bổ sung.</li>
                      <li>Để xem tổng quan tích lũy, chọn <b>Đợt tốt nghiệp</b> và nhóm phụ theo <b>Khóa</b>.</li>
                      <li>Biểu đồ chồng cần nhóm phụ. Biểu đồ tròn chỉ dùng khi không chia nhóm phụ và có tối đa 12 nhóm.</li>
                      <li>Trong phạm vi tích lũy, đường thể hiện tổng tích lũy, cột (khi không chia nhóm phụ) thể hiện riêng từng đợt.</li>
                    </ul>
                  </div>
                </details>
              </div>
              <label>Tiêu chí<select value={chartMetric} onChange={(event) => setChartMetric(event.target.value as ExploreChartMetric)}>{chartMetrics.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
              <label>So sánh theo<select value={chartGroupBy} onChange={(event) => { const next = event.target.value as ExploreChartDimension; setChartGroupBy(next); if (chartSeriesBy === next || (next === 'program' && chartSeriesBy === 'faculty')) setChartSeriesBy(''); }}>{chartDimensions.map((item) => <option key={item.id} value={item.id} disabled={!availableChartGroups.has(item.id)}>{item.label}</option>)}</select></label>
              <label>Nhóm phụ<select value={chartSeriesBy} onChange={(event) => setChartSeriesBy(event.target.value as ExploreChartSeries)}><option value="">Không chia nhóm phụ</option>{chartSeriesDimensions.map((item) => <option key={item.id} value={item.id} disabled={!isChartSeriesAvailable(item.id)}>{item.label}</option>)}</select></label>
              {allChartDimensionsFixed && <p className="graduation-builder__error">Tất cả chiều so sánh đã bị cố định. Bỏ bớt bộ lọc để biểu đồ có nhiều nhóm hơn.</p>}
              <fieldset>
                <legend>Loại biểu đồ</legend>
                <div className="graduation-chart-types">
                  {chartOptions.map((item) => {
                    const Icon = item.icon;
                    const enabled = availableChartTypes.includes(item.id);
                    const reason = item.id === 'stacked-bar' || item.id === 'stacked-column'
                      ? 'Mỗi nhóm có mẫu số riêng nên không thể cộng chồng các tỷ lệ.'
                      : item.id === 'pie' || item.id === 'donut'
                      ? 'Tỷ lệ của từng nhóm có mẫu số riêng, không thể biểu diễn thành các phần của một tổng 100%.'
                      : (item.id === 'line' || item.id === 'area') && displayedChartGroup !== 'period'
                        ? 'Biểu đồ đường và miền chỉ dùng để so sánh theo đợt tốt nghiệp.'
                        : 'Loại biểu đồ không phù hợp với cấu hình hiện tại.';
                    return (
                      <button key={item.id} type="button" disabled={!enabled}
                        title={enabled ? item.label : reason}
                        className={enabled && chartType === item.id ? 'is-selected' : ''}
                        onClick={() => setChartType(item.id)} aria-pressed={enabled && chartType === item.id}>
                        <Icon aria-hidden="true" /><span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <label className="graduation-builder__check"><input type="checkbox" checked={showChartLabels} onChange={(event) => setShowChartLabels(event.target.checked)} /> Hiển thị nhãn giá trị</label>
            </aside>
            <article className="graduation-chart-panel">
              <header><div><h2>{selectedGraduationChartTitle}</h2><p>{isDisplayedCumulativeCombo ? 'Cột thể hiện số liệu riêng từng đợt, đường thể hiện tổng tích lũy qua các đợt.' : displayedChartSeries ? `Nhóm phụ theo ${chartSeriesDimensions.find((item) => item.id === displayedChartSeries)?.label.toLocaleLowerCase('vi-VN')}` : 'Không chia nhóm phụ'} · Tỷ lệ trên {usesGraduatedDenominator(displayedChartMetric) ? 'số sinh viên đã tốt nghiệp' : 'số sinh viên đầu vào'} (di chuột vào từng cột để xem số lượng sinh viên cụ thể)</p></div><div className="graduation-panel-actions"><span className={exploreLoading ? 'is-updating' : ''}>{exploreLoading ? <><LoaderCircle className="spin" /> Đang cập nhật</> : `${chartModel.data.length} ${isDisplayedCumulativeTimeline ? 'mốc thời gian' : 'nhóm dữ liệu'}`}</span>{chartModel.data.length > 0 && <div className="graduation-chart-zoom-controls"><button type="button" onClick={() => graduationChartRef.current?.zoomOut()} disabled={!chartZoomAvailable || chartZoomPercent <= 100} title="Thu nhỏ biểu đồ" aria-label="Thu nhỏ biểu đồ"><Minus aria-hidden="true" /></button><span className="graduation-chart-zoom" aria-live="polite">Thu phóng {chartZoomPercent}%</span><button type="button" onClick={() => graduationChartRef.current?.zoomIn()} disabled={!chartZoomAvailable || chartZoomPercent >= 2000} title="Phóng to biểu đồ" aria-label="Phóng to biểu đồ"><Plus aria-hidden="true" /></button></div>}</div></header>
              {chartModel.data.length > 0 ? <div className="graduation-chart"><GraduationEChart ref={graduationChartRef} type={chartType} data={chartModel.data} series={chartModel.series} unit="percent" showLabels={showChartLabels} onZoomChange={setChartZoomPercent} /></div> : <div className="graduation-chart-empty">{Array.isArray(explore.chartPoints) ? 'Không có dữ liệu phù hợp với cấu hình hiện tại.' : 'API đang chạy phiên bản cũ. Khởi động lại API để dùng cấu hình này.'}</div>}
            </article>
          </div>
          <GraduationSummaryTable
            rows={explore.breakdown}
            fileName={`thong-ke-tot-nghiep-${displayedCohorts.join('-') || 'theo-dot'}`}
            subtitle={explore.scope.startPeriodId === explore.scope.cutoffPeriodId
              ? explore.scope.cutoffPeriodLabel
              : `${explore.scope.startPeriodLabel} → ${explore.scope.cutoffPeriodLabel}`}
          />
        </>}
      </>}
    </section>}

    {view === 'manage' && <section className="graduation-tab-panel">
      <header className="graduation-import-heading">
        <div className="graduation-import-heading__title"><CalendarRange size={20} /><h2>Tải lên dữ liệu tốt nghiệp</h2></div>
        <div className="graduation-import-heading__summary" aria-label="Tóm tắt năm học đang chọn"><span><strong>{managedPeriods.length}</strong> đợt đã tải lên</span><span><strong>{formatNumber(managedStudentCount)}</strong> sinh viên</span></div>
      </header>
      <div className="graduation-import-toolbar">
        <label>Năm học<select value={academicYearStart} onChange={(event) => { setAcademicYearStart(Number(event.target.value)); setHistoryPeriodId(null); setRevisions([]); }}>{academicYears.map((year) => <option key={year} value={year}>{year}-{year + 1}</option>)}</select></label>
      </div>
      <div className="graduation-period-manager">
        <table>
          <thead><tr><th>Đợt</th><th>Trạng thái</th><th>Tháng/năm xét</th><th>Tệp dữ liệu đang dùng</th><th>Người tải lên</th><th>Số sinh viên</th><th>Lần cập nhật</th><th>Số dòng bị bỏ qua</th><th>Thao tác</th></tr></thead>
          <tbody>{rounds.map((round) => {
            const period = managedByRound.get(round);
            const canRemove = !period && round === visibleRoundCount && visibleRoundCount > Math.max(1, highestImportedRound);
            return <tr key={round}>
              <td><strong>Đợt {round}</strong></td>
              <td><span className={`graduation-period-status ${period ? 'is-ready' : 'is-empty'}`}><i />{period ? 'Đã có dữ liệu' : 'Chờ tải lên'}</span></td>
              <td>{period ? reviewDateLabel(period.reviewMonth, period.reviewYear) : <span className="graduation-muted">Chọn khi tải lên</span>}</td>
              <td title={period?.originalFileName}>{period ? <><strong className="graduation-file-name">{period.originalFileName}</strong><small>Tải lên vào {new Date(period.importedAtUtc).toLocaleTimeString('vi-VN')} ngày {new Date(period.importedAtUtc).toLocaleDateString('vi-VN')}</small></> : <span className="graduation-muted">Chưa chọn tệp Excel</span>}</td>
              <td title={period?.importedByName}>{period?.importedByName || '—'}</td>
              <td>{period ? formatNumber(period.studentCount) : '—'}</td>
              <td style={{ textAlign: 'left' }}>{period ? `Lần ${period.activeRevisionNumber}` : '—'}</td>
              <td className={period?.skippedRowCount ? 'has-warning' : ''}>{period ? period.skippedRowCount : '—'}</td>
              <td><div className="graduation-row-actions">
                <button type="button" className="btn btn-secondary graduation-icon-button" onClick={() => setImportTarget({ academicYearStart, roundNumber: round, period })} title={period ? `Tải lên lại đợt ${round}` : `Tải tệp lên cho đợt ${round}`} aria-label={period ? `Tải lên lại đợt ${round}` : `Tải tệp lên cho đợt ${round}`}><Upload aria-hidden="true" /></button>
                {period && <button type="button" className="btn btn-secondary graduation-icon-button" onClick={() => setPreviewPeriod(period)} title={`Xem dữ liệu đã tải lên của đợt ${round}`} aria-label={`Xem dữ liệu đã tải lên của đợt ${round}`}><Eye aria-hidden="true" /></button>}
                {period && <button type="button" className="btn btn-secondary graduation-icon-button" onClick={() => void toggleHistory(period.periodId)} aria-expanded={historyPeriodId === period.periodId} title={`${historyPeriodId === period.periodId ? 'Ẩn' : 'Xem'} lịch sử cập nhật đợt ${round}`} aria-label={`${historyPeriodId === period.periodId ? 'Ẩn' : 'Xem'} lịch sử cập nhật đợt ${round}`}><History aria-hidden="true" /></button>}
                {period && <button type="button" className="btn btn-secondary graduation-icon-button graduation-icon-button--danger" onClick={() => setDeletePeriod(period)} title={`Xóa dữ liệu đợt ${round}`} aria-label={`Xóa dữ liệu đợt ${round}`}><Trash2 aria-hidden="true" /></button>}
                {canRemove && <button type="button" className="btn btn-secondary graduation-icon-button graduation-icon-button--danger" onClick={removeLatestEmptyRound} title={`Xóa đợt ${round}`} aria-label={`Xóa đợt ${round}`}><Trash2 aria-hidden="true" /></button>}
              </div></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <div className="graduation-add-round"><button type="button" onClick={addRound}><Plus size={16} /> Thêm đợt {visibleRoundCount + 1}</button></div>
      {historyPeriodId && <div className="graduation-history"><h3>Lịch sử cập nhật</h3>{historyLoading ? <div className="graduation-state"><LoaderCircle className="spin" /> Đang tải...</div> : <table><thead><tr><th>Lần cập nhật</th><th>Tệp dữ liệu</th><th>Thời gian</th><th>Người tải lên</th><th>Số sinh viên</th><th>Số dòng bị bỏ qua</th><th>Lý do thay thế</th></tr></thead><tbody>{revisions.map((revision) => <tr key={revision.revisionId}><td>Lần {revision.revisionNumber}</td><td>{revision.originalFileName}</td><td>{new Date(revision.importedAtUtc).toLocaleString('vi-VN')}</td><td>{revision.importedByName}</td><td>{formatNumber(revision.importedRowCount)}</td><td>{revision.skippedRowCount}</td><td style={{ textAlign: 'left' }}>{revision.replaceReason ?? 'Tải lên lần đầu'}</td></tr>)}</tbody></table>}</div>}
    </section>}

    <GraduationImportDialog isOpen={Boolean(importTarget)} target={importTarget} onClose={() => setImportTarget(null)} onCommitted={handleCommitted} />
    <GraduationSavedPreviewDialog period={previewPeriod} onClose={() => setPreviewPeriod(null)} />
    <GraduationDeletePeriodDialog period={deletePeriod} onClose={() => setDeletePeriod(null)} onDeleted={handlePeriodDeleted} />
  </div>;
}
