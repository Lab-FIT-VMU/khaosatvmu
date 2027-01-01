import type {
  AcademicYear,
  Course,
  CourseSection,
  CourseType,
  Department,
  Faculty,
  Lecturer,
  Major,
  Position,
  Semester,
} from '../types';
import type { ImportFacultyRow } from '../utils/facultyImportExcel';
import type { ImportDepartmentRow } from '../utils/departmentImportExcel';
import type { ImportMajorRow } from '../utils/majorImportExcel';
import type { ImportCourseRow } from '../utils/courseImportExcel';
import type { ImportLecturerRow } from '../utils/lecturerImportExcel';
import type {
  ImportCourseSectionRow,
  UnidentifiedLecturer,
} from '../utils/courseSectionImportExcel';
import { apiRequest, csrfRequest, commonApiErrorMessage } from './apiClient';

/** Kết quả import trả về từ API, dùng chung cho ba danh mục. */
export interface CatalogImportItem {
  rowNumber: number;
  name: string;
  facultyName: string | null;
  succeeded: boolean;
  errorCode: string | null;
}

export interface CatalogImportResponse {
  totalCount: number;
  createdCount: number;
  skippedCount: number;
  items: CatalogImportItem[];
}

/** Kết quả import lớp học phần, rộng hơn CatalogImportResponse. */
export interface CourseSectionImportResponse extends CatalogImportResponse {
  /** Số học phần được tạo tự động vì chưa có trong danh mục. */
  createdCourseCount: number;
  /** Số giảng viên được tạo tự động từ email trong tệp. */
  createdLecturerCount: number;
  /** Số lớp đã có sẵn và được cập nhật lại mã giảng viên. */
  updatedSectionCount: number;
  assignmentOnlyRowNumbers?: number[];
  unidentifiedLecturers: UnidentifiedLecturer[];
  departmentAssignments?: {
    courseCode: string;
    departmentId: number;
    departmentName: string;
    catalogDepartmentId: number | null;
  }[];
}

export interface CourseSectionImportPreviewResponse {
  result: CourseSectionImportResponse;
  previewToken: string;
}

export interface CourseSemesterUnit {
  courseId: number;
  departmentName: string | null;
  facultyName: string | null;
}

/** Một lớp chưa gắn được giảng viên, dựng lại từ dữ liệu chứ không từ tệp import. */
export interface UnidentifiedSection {
  courseSectionId: number;
  /** Tên đọc từ tệp import, nằm ở cột UnidentifiedLecturerName. */
  lecturerName: string;
  courseCode: string;
  courseName: string;
  sectionName: string;
  classSize: number;
  departmentId: number | null;
  departmentName: string | null;
  facultyName: string | null;
  /** Cột "TCHT" của tệp import, lấy theo học phần sở hữu lớp. */
  credits: number;
}

/**
 * Gom các lớp trên theo tên giảng viên. Đây mới là danh sách cầm đi xin email: một
 * bộ môn có thể thiếu 36 lớp nhưng chỉ do 6 người dạy.
 */
export interface UnidentifiedLecturerGroup {
  lecturerName: string;
  departmentName: string | null;
  sectionCount: number;
  /** Nhãn lớp dạng "13150 / N01", để đối chiếu khi hỏi bộ môn. */
  sectionLabels: string[];
}

export interface UnidentifiedLecturerReport {
  sectionCount: number;
  lecturerCount: number;
  sections: UnidentifiedSection[];
  lecturers: UnidentifiedLecturerGroup[];
}

export const catalogApi = {
  faculties: () => apiRequest<Faculty[]>('/api/catalog/faculties'),
  createFaculty: (facultyName: string) =>
    csrfRequest<Faculty>('/api/catalog/faculties', 'POST', { facultyName }),
  updateFaculty: (facultyId: number, facultyName: string) =>
    csrfRequest<Faculty>(`/api/catalog/faculties/${facultyId}`, 'PUT', { facultyName }),
  deleteFaculty: (facultyId: number) =>
    csrfRequest<boolean>(`/api/catalog/faculties/${facultyId}`, 'DELETE'),
  importFaculties: (rows: ImportFacultyRow[]) =>
    csrfRequest<CatalogImportResponse>('/api/catalog/faculties/import', 'POST', { rows }),

  departments: () => apiRequest<Department[]>('/api/catalog/departments'),
  /** departmentId phải tự nhập vì "Departments"."DepartmentId" không tự tăng. */
  createDepartment: (departmentId: number, departmentName: string, facultyId: number | null) =>
    csrfRequest<Department>('/api/catalog/departments', 'POST', {
      departmentId,
      departmentName,
      facultyId,
    }),
  updateDepartment: (departmentId: number, departmentName: string, facultyId: number | null) =>
    csrfRequest<Department>(`/api/catalog/departments/${departmentId}`, 'PUT', {
      departmentName,
      facultyId,
    }),
  deleteDepartment: (departmentId: number) =>
    csrfRequest<boolean>(`/api/catalog/departments/${departmentId}`, 'DELETE'),
  importDepartments: (rows: ImportDepartmentRow[]) =>
    csrfRequest<CatalogImportResponse>('/api/catalog/departments/import', 'POST', { rows }),

  positions: () => apiRequest<Position[]>('/api/catalog/positions'),
  createPosition: (positionName: string) =>
    csrfRequest<Position>('/api/catalog/positions', 'POST', { positionName }),
  updatePosition: (positionId: number, positionName: string) =>
    csrfRequest<Position>(`/api/catalog/positions/${positionId}`, 'PUT', { positionName }),
  deletePosition: (positionId: number) =>
    csrfRequest<boolean>(`/api/catalog/positions/${positionId}`, 'DELETE'),

  majors: () => apiRequest<Major[]>('/api/catalog/majors'),
  createMajor: (majorCode: string, majorName: string, facultyId: number) =>
    csrfRequest<Major>('/api/catalog/majors', 'POST', { majorCode, majorName, facultyId }),
  updateMajor: (majorId: number, majorCode: string, majorName: string, facultyId: number) =>
    csrfRequest<Major>(`/api/catalog/majors/${majorId}`, 'PUT', { majorCode, majorName, facultyId }),
  deleteMajor: (majorId: number) =>
    csrfRequest<boolean>(`/api/catalog/majors/${majorId}`, 'DELETE'),
  importMajors: (rows: ImportMajorRow[]) =>
    csrfRequest<CatalogImportResponse>('/api/catalog/majors/import', 'POST', { rows }),

  academicYears: () => apiRequest<AcademicYear[]>('/api/catalog/academic-years'),
  createAcademicYear: (year: SaveAcademicYearPayload) =>
    csrfRequest<AcademicYear>('/api/catalog/academic-years', 'POST', year),
  updateAcademicYear: (academicYearId: number, year: SaveAcademicYearPayload) =>
    csrfRequest<AcademicYear>(`/api/catalog/academic-years/${academicYearId}`, 'PUT', year),
  createSemester: (semesterName: string, academicYearId: number) =>
    csrfRequest<Semester>('/api/catalog/semesters', 'POST', { semesterName, academicYearId }),
  updateSemester: (semesterId: number, semesterName: string, academicYearId: number) =>
    csrfRequest<Semester>(`/api/catalog/semesters/${semesterId}`, 'PUT', {
      semesterName,
      academicYearId,
    }),
  deleteSemester: (semesterId: number) =>
    csrfRequest<boolean>(`/api/catalog/semesters/${semesterId}`, 'DELETE'),

  /** Bỏ trống semesterId để lấy toàn bộ lớp học phần. */
  courseSections: (semesterId?: number) =>
    apiRequest<CourseSection[]>(
      semesterId === undefined
        ? '/api/catalog/course-sections'
        : `/api/catalog/course-sections?semesterId=${semesterId}`,
    ),
  createCourseSection: (section: SaveCourseSectionPayload) =>
    csrfRequest<CourseSection>('/api/catalog/course-sections', 'POST', section),
  updateCourseSection: (courseSectionId: number, section: SaveCourseSectionPayload) =>
    csrfRequest<CourseSection>(`/api/catalog/course-sections/${courseSectionId}`, 'PUT', section),
  deleteCourseSection: (courseSectionId: number) =>
    csrfRequest<boolean>(`/api/catalog/course-sections/${courseSectionId}`, 'DELETE'),
  previewCourseSections: (semesterId: number, rows: ImportCourseSectionRow[]) =>
    csrfRequest<CourseSectionImportPreviewResponse>('/api/catalog/course-sections/import/preview', 'POST', {
      semesterId,
      rows,
    }),
  importCourseSections: (semesterId: number, rows: ImportCourseSectionRow[], previewToken: string) =>
    csrfRequest<CourseSectionImportResponse>('/api/catalog/course-sections/import/commit', 'POST', {
      semesterId,
      rows,
      previewToken,
    }),

  /**
   * Các lớp chưa gắn được giảng viên, backend đã lọc sẵn theo phạm vi người đang
   * đăng nhập. Trưởng bộ môn gọi thì ra bộ môn mình, quản trị gọi thì ra tất cả.
   */
  unidentifiedLecturers: (semesterId?: number | null) =>
    apiRequest<UnidentifiedLecturerReport>(
      semesterId == null
        ? '/api/catalog/course-sections/unidentified-lecturers'
        : `/api/catalog/course-sections/unidentified-lecturers?semesterId=${semesterId}`,
    ),

  /**
   * Bổ sung email (kèm bộ môn, khoa viện) cho giảng viên chưa xác định của MỘT lớp.
   * Chỉ lớp này được gắn mã; các lớp khác đang treo cùng tên có thể là người khác
   * nên không đụng tới.
   */
  resolveUnidentifiedLecturer: (
    courseSectionId: number,
    payload: ResolveUnidentifiedLecturerPayload,
  ) =>
    csrfRequest<ResolveUnidentifiedLecturerResponse>(
      `/api/catalog/course-sections/${courseSectionId}/resolve-lecturer`,
      'POST',
      payload,
    ),

  lecturers: () => apiRequest<Lecturer[]>('/api/catalog/lecturers'),
  restoreLecturerByEmail: (email: string) =>
    csrfRequest<Lecturer>('/api/catalog/lecturers/restore-by-email', 'POST', { email }),
  createLecturer: (lecturer: SaveLecturerPayload) =>
    csrfRequest<Lecturer>('/api/catalog/lecturers', 'POST', lecturer),
  updateLecturer: (lecturerId: number, lecturer: SaveLecturerPayload) =>
    csrfRequest<Lecturer>(`/api/catalog/lecturers/${lecturerId}`, 'PUT', lecturer),
  deleteLecturer: (lecturerId: number) =>
    csrfRequest<boolean>(`/api/catalog/lecturers/${lecturerId}`, 'DELETE'),
  importLecturers: (rows: ImportLecturerRow[]) =>
    csrfRequest<CatalogImportResponse>('/api/catalog/lecturers/import', 'POST', { rows }),

  courses: () => apiRequest<Course[]>('/api/catalog/courses'),
  courseSemesterUnits: (semesterId: number, signal?: AbortSignal) =>
    apiRequest<CourseSemesterUnit[]>(`/api/catalog/courses/semester-units?semesterId=${semesterId}`, { signal }),
  createCourse: (course: SaveCoursePayload) =>
    csrfRequest<Course>('/api/catalog/courses', 'POST', course),
  updateCourse: (courseId: number, course: SaveCoursePayload) =>
    csrfRequest<Course>(`/api/catalog/courses/${courseId}`, 'PUT', course),
  deleteCourse: (courseId: number) =>
    csrfRequest<boolean>(`/api/catalog/courses/${courseId}`, 'DELETE'),
  importCourses: (rows: ImportCourseRow[]) =>
    csrfRequest<CatalogImportResponse>('/api/catalog/courses/import', 'POST', { rows }),
};

export interface SaveAcademicYearPayload {
  academicYearName: string;
  /** ISO yyyy-MM-dd. Ngày kết thúc do máy chủ tự tính, không gửi lên. */
  startDate: string;
}

export interface SaveCourseSectionPayload {
  courseId: number;
  semesterId: number;
  /** Null khi lớp chưa xác định được giảng viên. */
  lecturerId: number | null;
  sectionName: string;
  classSize: number;
  /** Chỉ điền khi lecturerId là null. */
  unidentifiedLecturerName: string | null;
}

/** Đúng những gì tệp import mang theo cho một dòng thiếu email. */
export interface ResolveUnidentifiedLecturerPayload {
  fullName: string;
  email: string;
  departmentId: number | null;
  facultyId: number | null;
}

export interface ResolveUnidentifiedLecturerResponse {
  lecturer: Lecturer;
  /** Giảng viên vừa được tạo mới, hay đã có sẵn theo email. */
  lecturerCreated: boolean;
}

export interface SaveLecturerPayload {
  fullName: string;
  departmentId: number | null;
  facultyId: number | null;
  email: string | null;
  phoneNumber: string | null;
  positionId: number | null;
}

export interface SaveCoursePayload {
  courseCode: string;
  courseName: string;
  credits: number;
  /** Null khi chưa xác định bắt buộc hay tự chọn. */
  courseType: CourseType | null;
  departmentId: number | null;
  facultyId: number | null;
  prerequisiteCourseId: number | null;
}

/** Thông báo tiếng Việt cho mã lỗi của API danh mục. */
export const catalogErrorMessages: Record<string, string> = {
  CATALOG_COURSE_SECTION_PREVIEW_CHANGED:
    'Dữ liệu hoặc danh mục đã thay đổi sau lần kiểm tra trước nên hệ thống chưa lưu. Bạn hãy kiểm tra lại danh sách trước khi lưu.',
  CATALOG_OUT_OF_SCOPE: 'Hồ sơ làm việc hiện tại không có quyền thực hiện thao tác này.',
  CATALOG_INVALID_REQUEST: 'Thông tin gửi lên chưa hợp lệ. Hãy kiểm tra lại các trường vừa nhập.',
  CATALOG_RESTORE_PARENT_DELETED: 'Bạn cần khôi phục đợt khảo sát liên quan trước khi khôi phục lớp học phần này.',
  CATALOG_FACULTY_NOT_FOUND: 'Khoa / viện này không còn tồn tại trong danh mục.',
  CATALOG_FACULTY_NAME_REQUIRED: 'Bạn chưa nhập tên khoa / viện.',
  CATALOG_FACULTY_NAME_EXISTS: 'Tên khoa / viện này đã tồn tại trong danh mục.',
  CATALOG_FACULTY_DUPLICATE_IN_FILE: 'Tên khoa / viện này bị lặp lại trong tệp Excel.',
  CATALOG_FACULTY_IN_USE: 'Khoa / viện này đang có bộ môn, giảng viên, học phần hoặc khóa ngành trực thuộc. Bạn cần xử lý dữ liệu liên quan trước khi xóa.',
  CATALOG_DEPARTMENT_NOT_FOUND: 'Bộ môn này không còn tồn tại trong danh mục.',
  CATALOG_DEPARTMENT_FACULTY_MISMATCH: 'Bộ môn và khoa / viện trong dòng này không khớp với danh mục hiện có.',
  CATALOG_DEPARTMENT_NAME_REQUIRED: 'Bạn chưa nhập tên bộ môn.',
  CATALOG_DEPARTMENT_ID_REQUIRED: 'Mã bộ môn đang bị trống hoặc không phải số nguyên dương.',
  CATALOG_DEPARTMENT_ID_EXISTS: 'Mã bộ môn này đã tồn tại trên hệ thống.',
  CATALOG_DEPARTMENT_ID_DUPLICATE_IN_FILE: 'Mã bộ môn này bị lặp lại trong tệp Excel.',
  CATALOG_DEPARTMENT_IN_USE: 'Bộ môn này đang gắn với giảng viên hoặc học phần nên chưa thể xóa.',
  CATALOG_DEPARTMENT_CODE_INVALID: 'Giá trị ở cột "Mã BM" phải là số nguyên dương.',
  CATALOG_COURSE_NAME_REQUIRED_FOR_AUTO_CREATE:
    'Học phần này chưa có trong danh mục nên tệp cần có tên ở cột "Học phần" để hệ thống tạo mới.',
  CATALOG_POSITION_NOT_FOUND: 'Chức vụ này không còn tồn tại trong danh mục.',
  CATALOG_POSITION_IN_USE: 'Chức vụ này đang gắn với giảng viên. Bạn cần đổi chức vụ của các giảng viên đó trước khi xóa.',
  CATALOG_POSITION_NAME_REQUIRED: 'Bạn chưa nhập tên chức vụ.',
  CATALOG_POSITION_NAME_EXISTS: 'Tên chức vụ này đã tồn tại trong danh mục.',
  CATALOG_ACADEMIC_YEAR_START_DATE_REQUIRED: 'Bạn chưa chọn ngày bắt đầu năm học.',
  CATALOG_MAJOR_NOT_FOUND: 'Ngành đào tạo này không còn tồn tại trong danh mục.',
  CATALOG_MAJOR_IN_USE: 'Ngành đào tạo này đang có khóa ngành trực thuộc. Bạn cần xử lý các khóa ngành liên quan trước khi xóa.',
  CATALOG_MAJOR_CODE_REQUIRED: 'Bạn chưa nhập mã ngành đào tạo.',
  CATALOG_MAJOR_CODE_EXISTS: 'Mã ngành đào tạo này đã tồn tại trên hệ thống.',
  CATALOG_MAJOR_NAME_REQUIRED: 'Bạn chưa nhập tên ngành đào tạo.',
  CATALOG_MAJOR_FACULTY_REQUIRED: 'Bạn chưa chọn khoa / viện quản lý ngành đào tạo.',
  CATALOG_MAJOR_EXISTS: 'Ngành đào tạo này đã tồn tại trong khoa / viện đã chọn.',
  CATALOG_ACADEMIC_YEAR_NOT_FOUND: 'Năm học này không còn tồn tại trong danh mục.',
  CATALOG_ACADEMIC_YEAR_NAME_REQUIRED: 'Bạn chưa nhập tên năm học.',
  CATALOG_ACADEMIC_YEAR_NAME_EXISTS: 'Tên năm học này đã tồn tại trong danh mục.',
  CATALOG_ACADEMIC_YEAR_COHORT_CODE_EXISTS:
    'Mã khóa học của năm học này đã trùng với một khóa học khác. Bạn hãy đổi mã khóa đó ở mục Khóa ngành đào tạo rồi thử lại.',
  CATALOG_ACADEMIC_YEAR_NAME_INVALID:
    'Tên năm học phải gồm hai năm liền nhau, ví dụ 2025-2026.',
  CATALOG_SEMESTER_NOT_FOUND: 'Học kỳ này không còn tồn tại trong danh mục.',
  CATALOG_SEMESTER_NAME_REQUIRED: 'Bạn chưa nhập tên học kỳ.',
  CATALOG_SEMESTER_NAME_EXISTS: 'Năm học này đã có học kỳ trùng tên.',
  CATALOG_COURSE_SECTION_NOT_FOUND: 'Lớp học phần này không còn tồn tại trong danh mục.',
  CATALOG_COURSE_SECTION_NAME_REQUIRED: 'Bạn chưa nhập tên lớp học phần.',
  CATALOG_COURSE_SECTION_EXISTS: 'Học phần này đã có lớp học phần trùng tên trong học kỳ đang chọn.',
  CATALOG_COURSE_SECTION_SEMESTER_LOCKED: 'Lớp học phần này đã gắn với đợt khảo sát nên không thể chuyển sang học kỳ khác.',
  CATALOG_COURSE_SECTION_COURSE_LOCKED: 'Lớp học phần này đã gắn với đợt khảo sát nên không thể đổi sang học phần khác.',
  CATALOG_COURSE_SECTION_SIZE_INVALID: 'Sĩ số lớp học phần phải là số nguyên không âm.',
  CATALOG_COURSE_SECTION_DUPLICATE_IN_FILE: 'Lớp học phần này bị lặp lại trong tệp Excel.',
  CATALOG_SECTION_LECTURER_REQUIRED: 'Dòng dữ liệu đang thiếu thông tin giảng viên (cần có email hoặc họ tên).',
  CATALOG_SECTION_LECTURER_ALREADY_SET: 'Lớp học phần này đã có giảng viên phụ trách. Bạn hãy dùng nút Sửa để thay đổi.',
  CATALOG_LECTURER_AMBIGUOUS:
    'Hệ thống tìm thấy nhiều giảng viên trùng họ tên. Bạn hãy bổ sung thêm email, bộ môn hoặc khoa / viện để xác định chính xác.',
  CATALOG_LECTURER_NOT_FOUND: 'Giảng viên này không còn tồn tại trong danh mục.',
  CATALOG_LECTURER_NAME_REQUIRED: 'Bạn chưa nhập họ và tên giảng viên.',
  CATALOG_LECTURER_NAME_TOO_LONG: 'Họ và tên giảng viên không được vượt quá 200 ký tự.',
  CATALOG_LECTURER_EMAIL_INVALID: 'Email giảng viên không đúng định dạng hoặc vượt quá 320 ký tự.',
  CATALOG_LECTURER_EMAIL_REQUIRED:
    'Giảng viên chưa có địa chỉ email nên hệ thống chưa tạo được tài khoản đăng nhập.',
  CATALOG_LECTURER_EMAIL_EXISTS: 'Địa chỉ email này đã thuộc về một giảng viên trong danh mục.',
  CATALOG_LECTURER_EMAIL_DELETED:
    'Địa chỉ email này thuộc về giảng viên đã xóa. Bạn hãy khôi phục giảng viên cũ để giữ nguyên lịch sử và tài khoản đăng nhập.',
  CATALOG_ACADEMIC_YEAR_IN_USE:
    'Năm học này đang gắn với đợt khảo sát, khóa ngành hoặc đợt thống kê tốt nghiệp. Bạn cần xử lý dữ liệu liên quan trước khi xóa.',
  CATALOG_SEMESTER_IN_USE:
    'Học kỳ này đang có đợt khảo sát liên quan. Bạn cần xử lý các đợt khảo sát đó trước khi xóa.',
  CATALOG_LECTURER_EMAIL_DUPLICATE_IN_FILE: 'Địa chỉ email giảng viên bị lặp lại trong tệp Excel.',
  CATALOG_LECTURER_IN_USE: 'Giảng viên này đang phụ trách lớp học phần nên chưa thể xóa.',
  CATALOG_COURSE_NOT_FOUND: 'Học phần này không còn tồn tại trong danh mục.',
  CATALOG_COURSE_CODE_REQUIRED: 'Bạn chưa nhập mã học phần.',
  CATALOG_COURSE_NAME_REQUIRED: 'Bạn chưa nhập tên học phần.',
  CATALOG_COURSE_CODE_EXISTS: 'Mã học phần này đã tồn tại trong danh mục.',
  CATALOG_COURSE_DUPLICATE_IN_FILE: 'Mã học phần này bị lặp lại trong tệp Excel.',
  CATALOG_COURSE_CREDITS_INVALID: 'Số tín chỉ học phần phải là số nguyên không âm.',
  CATALOG_COURSE_TYPE_INVALID: 'Loại học phần chỉ nhận giá trị Bắt buộc hoặc Tự chọn.',
  CATALOG_PREREQUISITE_NOT_FOUND: 'Hệ thống không tìm thấy học phần tiên quyết trùng mã.',
  CATALOG_COURSE_IN_USE: 'Học phần này đang được học phần khác dùng làm học phần tiên quyết nên chưa thể xóa.',
  AUTH_CSRF_INVALID: 'Phiên bảo mật của trang đã hết hạn. Hãy tải lại trang rồi thao tác lại.',
};

export function catalogErrorMessage(errorCode: string | null | undefined): string {
  return catalogErrorMessages[errorCode ?? ''] ?? commonApiErrorMessage(errorCode);
}
