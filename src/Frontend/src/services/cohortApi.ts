import type { ImportCohortMajorRow } from '../utils/cohortMajorImportExcel';
import { apiRequest, csrfRequest, commonApiErrorMessage } from './apiClient';

export interface Cohort {
  cohortId: number;
  cohortCode: string;
  cohortName: string;
  academicYearId: number;
  academicYearName: string;
  cohortMajorCount: number;
}

export interface CohortMajor {
  cohortMajorId: number;
  cohortMajorCode: string;
  cohortId: number;
  cohortCode: string;
  majorId: number;
  majorCode: string;
  majorName: string;
  facultyName: string;
  studentCount: number;
  graduatedCount: number;
  notGraduatedCount: number;
  onTimeGraduatedCount: number;
  excellentCount: number;
  veryGoodCount: number;
  goodCount: number;
  averageCount: number;
  workStudyCount: number;
}

export interface CohortImportItem {
  rowNumber: number;
  cohortMajorCode: string;
  succeeded: boolean;
  errorCode: string | null;
}

export interface CohortImportResponse {
  totalCount: number;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  items: CohortImportItem[];
}

export const cohortApi = {
  cohorts: () => apiRequest<Cohort[]>('/api/catalog/cohorts'),

  // Không có createCohort: khóa học tự tạo khi thêm năm học (catalogApi.createAcademicYear).

  updateCohort: (cohortId: number, academicYearId: number, cohortCode: string, cohortName: string) =>
    csrfRequest<Cohort>(`/api/catalog/cohorts/${cohortId}`, 'PUT', {
      academicYearId,
      cohortCode,
      cohortName,
    }),

  deleteCohort: (cohortId: number) =>
    csrfRequest<boolean>(`/api/catalog/cohorts/${cohortId}`, 'DELETE'),

  cohortMajors: (cohortId?: number | null) =>
    apiRequest<CohortMajor[]>(
      cohortId ? `/api/catalog/cohort-majors?cohortId=${cohortId}` : '/api/catalog/cohort-majors'
    ),

  createCohortMajor: (
    cohortId: number,
    cohortMajorCode: string,
    majorId: number,
    studentCount: number
  ) =>
    csrfRequest<CohortMajor>('/api/catalog/cohort-majors', 'POST', {
      cohortId,
      cohortMajorCode,
      majorId,
      studentCount,
    }),

  updateCohortMajor: (
    cohortMajorId: number,
    cohortId: number,
    cohortMajorCode: string,
    majorId: number,
    studentCount: number
  ) =>
    csrfRequest<CohortMajor>(`/api/catalog/cohort-majors/${cohortMajorId}`, 'PUT', {
      cohortId,
      cohortMajorCode,
      majorId,
      studentCount,
    }),

  deleteCohortMajor: (cohortMajorId: number) =>
    csrfRequest<boolean>(`/api/catalog/cohort-majors/${cohortMajorId}`, 'DELETE'),

  importCohortMajors: (cohortId: number, rows: ImportCohortMajorRow[]) =>
    csrfRequest<CohortImportResponse>('/api/catalog/cohort-majors/import', 'POST', {
      cohortId,
      rows,
    }),
};

export const cohortErrorMessages: Record<string, string> = {
  COHORT_ACADEMIC_YEAR_REQUIRED: 'Bạn chưa chọn năm học.',
  COHORT_ACADEMIC_YEAR_NOT_FOUND: 'Năm học này không còn tồn tại trong danh mục.',
  COHORT_ACADEMIC_YEAR_USED: 'Năm học này đã có khóa học tương ứng.',
  COHORT_NOT_FOUND: 'Khóa học này không còn tồn tại trong danh mục.',
  COHORT_CODE_REQUIRED: 'Bạn chưa nhập mã khóa học.',
  COHORT_CODE_EXISTS: 'Mã khóa học này đã tồn tại trên hệ thống.',
  COHORT_IN_USE: 'Khóa học này đang có khóa ngành trực thuộc nên không thể xóa.',
  COHORT_MAJOR_NOT_FOUND: 'Khóa ngành này không còn tồn tại trong danh mục.',
  COHORT_MAJOR_CODE_REQUIRED: 'Bạn chưa nhập mã lớp hoặc tên khóa ngành.',
  COHORT_MAJOR_CODE_EXISTS: 'Khóa ngành này đã tồn tại trong khóa học đang chọn.',
  COHORT_MAJOR_EXISTS: 'Khóa học này đã có ngành đào tạo tương ứng.',
  COHORT_MAJOR_IN_USE: 'Khóa ngành này đang gắn với số liệu thống kê tốt nghiệp nên không thể xóa.',
  COHORT_MAJOR_MAJOR_REQUIRED: 'Bạn chưa chọn ngành đào tạo.',
  COHORT_MAJOR_MAJOR_NOT_FOUND:
    'Hệ thống không tìm thấy ngành đào tạo khớp với cột "Ngành đào tạo".',
  COHORT_MAJOR_STUDENT_COUNT_INVALID: 'Số lượng sinh viên đầu vào phải là số nguyên không âm.',
  COHORT_MAJOR_IMPORT_MULTIPLE_COHORTS:
    'Tệp Excel đang chứa dữ liệu của từ hai khóa học trở lên. Mỗi tệp chỉ được nhập cho một khóa học.',
  COHORT_MAJOR_IMPORT_COHORT_MISMATCH:
    'Mã lớp trong tệp Excel không thuộc khóa học đang chọn. Bạn hãy chọn đúng khóa học hoặc tải tệp khác.',
};

export function cohortErrorMessage(errorCode: string | null | undefined): string {
  return cohortErrorMessages[errorCode ?? ''] ?? commonApiErrorMessage(errorCode);
}
