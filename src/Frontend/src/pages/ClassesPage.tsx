import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  Layers,
  MailPlus,
  Pencil,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { toast } from 'sonner';
import { DataTable } from '../components/DataTable';
import type { Column } from '../components/DataTable';
import { ConfirmDialog, Modal } from '../components/Modal';
import { SearchableSelect } from '../components/SearchableSelect';
import { CourseSectionImportDialog } from '../components/CourseSectionImportDialog';
import type { ImportCourseSectionRow } from '../utils/courseSectionImportExcel';
import { downloadUnidentifiedLecturerFile } from '../utils/courseSectionImportExcel';
import { ApiError } from '../services/apiClient';
import {
  catalogApi,
  catalogErrorMessage,
  type UnidentifiedLecturerReport,
} from '../services/catalogApi';
import type {
  Course,
  CourseSection,
  Department,
  Faculty,
  Lecturer,
} from '../types';
import { useSemester } from '../context/semesterContext';
import { useAuth } from '../auth/authContext';
import { canCreateOrDeleteCatalog, isUnitManagerRole, isUnrestrictedRole } from '../auth/roles';
import { createVietnameseSearch } from '../utils/vietnamese';

interface ClassesPageProps {
  courses: Course[];
  lecturers: Lecturer[];
  /** Cho hộp thoại bổ sung thông tin giảng viên chưa xác định. */
  departments: Department[];
  faculties: Faculty[];
  /**
   * Gọi sau khi import lớp học phần, vì bước đó có thể tạo thêm học phần và
   * giảng viên mà hai danh mục ở App chưa biết.
   */
  onCatalogChanged: () => Promise<void>;
}

interface SectionForm {
  courseId: string;
  lecturerId: string;
  sectionName: string;
  classSize: string;
}

const emptySectionForm: SectionForm = {
  courseId: '',
  lecturerId: '',
  sectionName: '',
  classSize: '40',
};

/** Hộp thoại "Cập nhật giảng viên" của lớp chưa xác định. */
interface ResolveLecturerForm {
  fullName: string;
  email: string;
  departmentId: string;
  facultyId: string;
}

const errorCodeOf = (error: unknown): string =>
  error instanceof ApiError ? error.errorCode : 'API_REQUEST_FAILED';

export const ClassesPage: React.FC<ClassesPageProps> = ({
  courses,
  lecturers,
  departments,
  faculties,
  onCatalogChanged,
}) => {
  // Năm học và học kỳ tạo ở mục riêng "Năm học & học kỳ"; ở đây cây chỉ để chọn học kỳ.
  const { academicYears, activeSemesterId } = useSemester();
  const [loadError] = useState<string | null>(null);
  const [selectedSemesterId, setSelectedSemesterId] = useState<number | null>(() => activeSemesterId);
  const [expandedYearIds, setExpandedYearIds] = useState<number[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<number | null>(null);

  const [sections, setSections] = useState<CourseSection[]>([]);
  const [search, setSearch] = useState('');
  const [isImportOpen, setIsImportOpen] = useState(false);

  const [isSectionModalOpen, setIsSectionModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<CourseSection | null>(null);
  const [sectionToDelete, setSectionToDelete] = useState<CourseSection | null>(null);
  const [surveyDeleteConfirmed, setSurveyDeleteConfirmed] = useState(false);
  const [selectedSectionIds, setSelectedSectionIds] = useState<Set<string>>(new Set());
  const [bulkDeleteSections, setBulkDeleteSections] = useState<CourseSection[] | null>(null);
  const [bulkDeleteContext, setBulkDeleteContext] = useState('');
  const [bulkDeleteErrors, setBulkDeleteErrors] = useState<Map<number, string>>(new Map());
  const [deletingSections, setDeletingSections] = useState(false);
  const bulkDeleteInFlight = useRef(false);
  const [sectionForm, setSectionForm] = useState<SectionForm>(emptySectionForm);
  const [sectionError, setSectionError] = useState('');
  const [savingSection, setSavingSection] = useState(false);

  // Lớp đang được bổ sung thông tin giảng viên. Chỉ lớp chưa xác định mới vào đây.
  const [resolvingSection, setResolvingSection] = useState<CourseSection | null>(null);
  const [resolveForm, setResolveForm] = useState<ResolveLecturerForm>({
    fullName: '',
    email: '',
    departmentId: '',
    facultyId: '',
  });
  const [resolveError, setResolveError] = useState('');
  const [savingResolve, setSavingResolve] = useState(false);

  useEffect(() => {
    if (activeSemesterId !== null) setSelectedSemesterId(activeSemesterId);
  }, [activeSemesterId]);

  // Tự động mở nhánh và chọn năm học tương ứng với học kỳ đang xem
  useEffect(() => {
    if (selectedSemesterId !== null && academicYears.length > 0) {
      const year = academicYears.find((y) =>
        y.semesters.some((s) => s.semesterId === selectedSemesterId)
      );
      if (year) {
        setSelectedYearId(year.academicYearId);
        setExpandedYearIds((prev) =>
          prev.includes(year.academicYearId) ? prev : [...prev, year.academicYearId]
        );
      }
    }
  }, [selectedSemesterId, academicYears]);

  const selectedYear = academicYears.find((year) => year.academicYearId === selectedYearId) ?? null;

  const selectedSemester =
    academicYears
      .flatMap((year) => year.semesters)
      .find((semester) => semester.semesterId === selectedSemesterId) ?? null;

  const courseOf = (courseId: number) => courses.find((course) => course.courseId === courseId);
  const lecturerOf = (lecturerId: number) =>
    lecturers.find((lecturer) => lecturer.lecturerId === lecturerId);

  // Lớp học phần không giữ bộ môn / khoa của riêng nó: suy ra từ học phần, thiếu thì
  // lấy của giảng viên. Giữ đúng thứ tự ưu tiên mà trang Thống kê & Báo cáo đang dùng
  // để hai nơi không ra hai con số khác nhau.
  const departmentOfSection = (section: CourseSection): Department | undefined => {
    const departmentId =
      section.departmentId !== undefined
        ? section.departmentId
        : courseOf(section.courseId)?.departmentId ??
          (section.lecturerId === null ? null : lecturerOf(section.lecturerId)?.departmentId ?? null);
    return departmentId === null
      ? undefined
      : departments.find((department) => department.departmentId === departmentId)
        ?? (section.departmentName
          ? { departmentId, departmentName: section.departmentName, facultyId: section.facultyId ?? null }
          : undefined);
  };

  const facultyOfSection = (section: CourseSection): Faculty | undefined => {
    const facultyId =
      section.facultyId !== undefined
        ? section.facultyId
        : courseOf(section.courseId)?.facultyId ??
          departmentOfSection(section)?.facultyId ??
          (section.lecturerId === null ? null : lecturerOf(section.lecturerId)?.facultyId ?? null);
    return facultyId === null
      ? undefined
      : faculties.find((faculty) => faculty.facultyId === facultyId);
  };

  // Import lấy bộ môn từ tệp nên chỉ quản trị mới được dùng; ẩn nút cho gọn.
  const { activeProfile } = useAuth();
  const canManageAll = isUnrestrictedRole(activeProfile?.roleCode);
  // Thêm, sửa và xoá lớp là việc của quản trị.
  const canManageCatalog = canCreateOrDeleteCatalog(activeProfile?.roleCode);
  // Trưởng đơn vị chỉ được bổ sung email cho lớp chưa xác định trong phạm vi mình:
  // trưởng bộ môn là bộ môn mình, trưởng khoa / viện là cả khoa.
  const canUpdateLecturerEmail = canManageAll || isUnitManagerRole(activeProfile?.roleCode);
  const isUnitManager = isUnitManagerRole(activeProfile?.roleCode);

  // ----- Giảng viên chưa xác định -------------------------------------------
  // Backend đã lọc sẵn theo phạm vi, nên trưởng bộ môn chỉ thấy bộ môn mình mà
  // trang này không phải biết gì về chuyện phân quyền.
  const [unidentified, setUnidentified] = useState<UnidentifiedLecturerReport | null>(null);
  const [showOnlyUnidentified, setShowOnlyUnidentified] = useState(false);
  const [isUnidentifiedOpen, setIsUnidentifiedOpen] = useState(false);
  const [downloadingUnidentified, setDownloadingUnidentified] = useState(false);

  useEffect(() => {
    if (selectedSemesterId === null) {
      setUnidentified(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const report = await catalogApi.unidentifiedLecturers(selectedSemesterId);
        if (!cancelled) setUnidentified(report);
      } catch {
        // Không chặn cả trang chỉ vì băng cảnh báo không nạp được.
        if (!cancelled) setUnidentified(null);
      }
    })();
    return () => {
      cancelled = true;
    };
    // sections đổi thì gán giảng viên xong con số phải giảm theo.
  }, [selectedSemesterId, sections]);

  const handleDownloadUnidentified = async () => {
    if (!unidentified || unidentified.sections.length === 0) return;
    setDownloadingUnidentified(true);
    try {
      await downloadUnidentifiedLecturerFile(
        unidentified.sections.map((section) => ({
          fullName: section.lecturerName,
          departmentId: section.departmentId,
          departmentName: section.departmentName,
          facultyName: section.facultyName,
          courseCode: section.courseCode,
          courseName: section.courseName,
          sectionName: section.sectionName,
          credits: section.credits,
          classSize: section.classSize,
        })),
      );
    } catch {
      toast.error('Hệ thống chưa tạo được tệp danh sách giảng viên thiếu email. Hãy thử tải lại.');
    } finally {
      setDownloadingUnidentified(false);
    }
  };

  // ----- Nạp dữ liệu --------------------------------------------------------

  const currentSemester = useRef(selectedSemesterId);
  useEffect(() => {
    currentSemester.current = selectedSemesterId;
    let cancelled = false;

    setSections([]);
    setSelectedSectionIds(new Set());
    setIsSectionModalOpen(false);
    setIsImportOpen(false);
    setSectionToDelete(null);
    setBulkDeleteSections(null);
    setSurveyDeleteConfirmed(false);
    setResolvingSection(null);
    const load = async () => {
      if (selectedSemesterId === null) {
        setSections([]);
        return;
      }
      try {
        const next = await catalogApi.courseSections(selectedSemesterId);
        if (!cancelled) setSections(next);
      } catch {
        if (!cancelled) {
          setSections([]);
          toast.error('Không thể tải danh sách lớp học phần');
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [selectedSemesterId]);

  const reloadSections = async () => {
    if (selectedSemesterId === null) return;
    const next = await catalogApi.courseSections(selectedSemesterId);
    if (currentSemester.current === selectedSemesterId) setSections(next);
  };

  // ----- Năm học ------------------------------------------------------------

  const toggleYear = (academicYearId: number) => {
    setExpandedYearIds((current) =>
      current.includes(academicYearId)
        ? current.filter((id) => id !== academicYearId)
        : [...current, academicYearId]
    );
    setSelectedYearId(academicYearId);
  };

  // ----- Lớp học phần -------------------------------------------------------

  const openCreateSection = () => {
    setEditingSection(null);
    setSectionForm(emptySectionForm);
    setSectionError('');
    setIsSectionModalOpen(true);
  };

  const openEditSection = (section: CourseSection) => {
    setEditingSection(section);
    setSectionForm({
      courseId: String(section.courseId),
      lecturerId: section.lecturerId === null ? '' : String(section.lecturerId),
      sectionName: section.sectionName,
      classSize: String(section.classSize),
    });
    setSectionError('');
    setIsSectionModalOpen(true);
  };

  const handleSectionSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const sectionName = sectionForm.sectionName.trim();
    const classSize = Number(sectionForm.classSize);

    if (selectedSemesterId === null) {
      setSectionError('Vui lòng chọn một học kỳ trước.');
      return;
    }
    if (!sectionForm.courseId || !sectionName) {
      setSectionError('Vui lòng chọn học phần và nhập tên lớp.');
      return;
    }
    if (!Number.isFinite(classSize) || classSize < 0) {
      setSectionError('Sĩ số không hợp lệ.');
      return;
    }

    // Để trống giảng viên là hợp lệ: lớp import từ tệp thiếu email vẫn phải sửa được.
    // Chọn được giảng viên thì tên chưa xác định bị xoá đi.
    const lecturerId = sectionForm.lecturerId ? Number(sectionForm.lecturerId) : null;
    const payload = {
      courseId: Number(sectionForm.courseId),
      semesterId: selectedSemesterId,
      lecturerId,
      sectionName,
      classSize,
      unidentifiedLecturerName:
        lecturerId === null ? (editingSection?.unidentifiedLecturerName ?? null) : null,
    };

    setSavingSection(true);
    try {
      if (editingSection) {
        await catalogApi.updateCourseSection(editingSection.courseSectionId, payload);
      } else {
        await catalogApi.createCourseSection(payload);
      }
      await reloadSections();
      toast.success(editingSection ? 'Đã cập nhật lớp học phần' : 'Đã thêm lớp học phần', {
        description: sectionName,
      });
      setIsSectionModalOpen(false);
      setEditingSection(null);
      setSectionForm(emptySectionForm);
      setSectionError('');
    } catch (error) {
      setSectionError(catalogErrorMessage(errorCodeOf(error)));
    } finally {
      setSavingSection(false);
    }
  };

  const handleSectionDelete = async () => {
    if (!sectionToDelete) return;
    try {
      await catalogApi.deleteCourseSection(sectionToDelete.courseSectionId);
      await reloadSections();
      toast.success('Đã xóa lớp học phần', { description: sectionToDelete.sectionName });
    } catch (error) {
      toast.error('Không thể xóa lớp học phần', {
        description: catalogErrorMessage(errorCodeOf(error)),
      });
    }
    setSectionToDelete(null);
  };

  const openBulkDelete = () => {
    const selected = sections.filter(section => selectedSectionIds.has(String(section.courseSectionId)));
    if (!canManageCatalog || selected.length === 0 || deletingSections) return;
    setSurveyDeleteConfirmed(false);
    setBulkDeleteContext(`${selectedSemester?.semesterName ?? ''} · ${selectedYear?.academicYearName ?? ''}`);
    setBulkDeleteErrors(new Map());
    setBulkDeleteSections(selected);
  };

  const handleBulkDelete = async () => {
    if (!canManageCatalog || !bulkDeleteSections?.length || bulkDeleteInFlight.current) return;
    bulkDeleteInFlight.current = true;
    setDeletingSections(true);
    const succeeded = new Set<string>();
    const failed: CourseSection[] = [];
    const errors = new Map<number, string>();
    try {
      // Use the existing delete endpoint so every row retains its permission checks
      // and the same soft-delete behavior. Bound concurrency for large imports.
      for (let offset = 0; offset < bulkDeleteSections.length; offset += 4) {
        const batch = bulkDeleteSections.slice(offset, offset + 4);
        const results = await Promise.allSettled(batch.map(section => catalogApi.deleteCourseSection(section.courseSectionId)));
        results.forEach((result, index) => {
          const section = batch[index];
          if (result.status === 'fulfilled') succeeded.add(String(section.courseSectionId));
          else {
            failed.push(section);
            errors.set(section.courseSectionId, catalogErrorMessage(errorCodeOf(result.reason)));
          }
        });
      }
      setSections(current => current.filter(section => !succeeded.has(String(section.courseSectionId))));
      setSelectedSectionIds(current => new Set([...current].filter(id => !succeeded.has(id))));
      setBulkDeleteErrors(errors);
      setBulkDeleteSections(failed.length ? failed : null);
      if (succeeded.size > 0) toast.success(`Đã xóa ${succeeded.size} lớp học phần`);
      if (failed.length > 0) toast.error(`Hệ thống không xóa được ${failed.length} lớp học phần. Hãy xem lý do chi tiết trong danh sách xác nhận.`);
    } finally {
      bulkDeleteInFlight.current = false;
      setDeletingSections(false);
    }
  };

  // ----- Bổ sung giảng viên cho lớp chưa xác định ----------------------------
  // Điền sẵn theo học phần sở hữu lớp: tệp import cũng lấy bộ môn và khoa viện từ
  // chính dòng đó, nên mặc định này khớp với đường import lại.

  const openResolveSection = (section: CourseSection) => {
    const departmentId = departmentOfSection(section)?.departmentId;
    const facultyId = facultyOfSection(section)?.facultyId;
    setResolvingSection(section);
    setResolveForm({
      fullName: section.unidentifiedLecturerName ?? '',
      email: '',
      departmentId: departmentId == null ? '' : String(departmentId),
      facultyId: facultyId == null ? '' : String(facultyId),
    });
    setResolveError('');
  };

  const handleResolveSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!resolvingSection) return;

    const fullName = resolveForm.fullName.trim();
    const email = resolveForm.email.trim();
    if (!fullName) {
      setResolveError('Vui lòng nhập họ và tên giảng viên.');
      return;
    }
    if (!email) {
      setResolveError('Vui lòng nhập email giảng viên.');
      return;
    }

    setSavingResolve(true);
    try {
      const result = await catalogApi.resolveUnidentifiedLecturer(resolvingSection.courseSectionId, {
        fullName,
        email,
        departmentId: resolveForm.departmentId ? Number(resolveForm.departmentId) : null,
        facultyId: resolveForm.facultyId ? Number(resolveForm.facultyId) : null,
      });
      // Danh mục giảng viên có thể vừa có thêm người, nạp trước rồi mới vẽ lại bảng.
      await onCatalogChanged();
      await reloadSections();
      toast.success('Đã cập nhật giảng viên', {
        description: `${fullName} · lớp ${resolvingSection.sectionName}${
          result.lecturerCreated ? ' · đã tạo hồ sơ giảng viên mới' : ''
        }`,
      });
      setResolvingSection(null);
      setResolveError('');
    } catch (error) {
      setResolveError(catalogErrorMessage(errorCodeOf(error)));
    } finally {
      setSavingResolve(false);
    }
  };

  const handleImportSections = async (rows: ImportCourseSectionRow[], previewToken: string) => {
    if (selectedSemesterId === null) {
      throw new ApiError(400, 'CATALOG_SEMESTER_NOT_FOUND');
    }
    const result = await catalogApi.importCourseSections(selectedSemesterId, rows, previewToken);
    // Nạp học phần và giảng viên TRƯỚC, vì import vừa rồi có thể đã tự tạo thêm.
    // Nạp lớp học phần trước thì bảng vẽ ra khi hai danh mục kia còn thiếu,
    // cột Học phần và Giảng viên sẽ tra không ra tên.
    await onCatalogChanged();
    await reloadSections();
    if (result.createdCount > 0) {
      toast.success(`Đã nhập ${result.createdCount} lớp học phần`, {
        description: result.skippedCount > 0 ? `${result.skippedCount} dòng bị bỏ qua` : undefined,
      });
    } else {
      toast.error('Không có dòng nào được thêm', {
        description: `${result.skippedCount} dòng bị bỏ qua`,
      });
    }
    return result;
  };

  // ----- Bảng lớp học phần --------------------------------------------------

  const matchesSearch = createVietnameseSearch(search);
  const filteredSections = sections
    .filter((section) => !showOnlyUnidentified || section.lecturerId === null)
    .filter((section) => {
      const course = courseOf(section.courseId);
      return matchesSearch(section.sectionName, course?.courseName, course?.courseCode);
    })
    // Lớp chưa xác định giảng viên nằm đầu danh sách để dễ nhặt ra mà bổ sung
    // email. Sort ổn định nên các lớp còn lại giữ nguyên thứ tự cũ.
    .sort((left, right) =>
      Number(left.lecturerId !== null) - Number(right.lecturerId !== null));

  const selectedSectionCount = sections.filter(section => selectedSectionIds.has(String(section.courseSectionId))).length;

  const columns: Column<CourseSection>[] = [
    {
      key: 'courseId',
      header: 'Học phần',
      width: '19%',
      filterValue: (item) => courseOf(item.courseId)?.courseName ?? '—',
      render: (item) => (
        <span className="catalog-cell-primary">{courseOf(item.courseId)?.courseName ?? '—'}</span>
      ),
    },
    {
      // Mã tách khỏi tên thành cột riêng, giống bảng Học phần: xếp và lọc được
      // theo mã, và khi xuất tệp thì mã nằm ở ô riêng chứ không dính vào tên.
      key: 'courseCode',
      header: 'Mã học phần',
      width: '7%',
      filterValue: (item) => courseOf(item.courseId)?.courseCode ?? '—',
      render: (item) => (
        <span className="catalog-code">{courseOf(item.courseId)?.courseCode ?? '—'}</span>
      ),
    },
    {
      key: 'sectionName',
      header: 'Tên lớp học phần',
      width: '7%',
      filterValue: (item) => item.sectionName,
      render: (item) => <span className="catalog-cell-primary">{item.sectionName}</span>,
    },
    {
      key: 'departmentId',
      header: 'Bộ môn',
      width: '15%',
      filterValue: (item) => departmentOfSection(item)?.departmentName ?? 'Chưa thuộc bộ môn',
      render: (item) => {
        const department = departmentOfSection(item);
        return department ? (
          <span className="catalog-cell-primary">{department.departmentName}</span>
        ) : (
          <span className="catalog-cell-meta">Chưa thuộc bộ môn</span>
        );
      },
    },
    {
      key: 'facultyId',
      header: 'Khoa / Viện',
      width: '15%',
      filterValue: (item) => facultyOfSection(item)?.facultyName ?? 'Chưa thuộc khoa',
      render: (item) => {
        const faculty = facultyOfSection(item);
        return faculty ? (
          <span className="catalog-cell-primary">{faculty.facultyName}</span>
        ) : (
          <span className="catalog-cell-meta">Chưa thuộc khoa</span>
        );
      },
    },
    {
      key: 'classSize',
      header: 'Sĩ số',
      width: '6%',
      filterValue: (item) => String(item.classSize),
      numeric: true,
      render: (item) => item.classSize,
    },
    {
      key: 'lecturerId',
      header: 'Giảng viên',
      width: '21%',
      // Lọc gộp cả giảng viên có mã lẫn tên chưa xác định, để admin lọc riêng
      // ra các lớp còn thiếu email.
      filterValue: (item) =>
        item.lecturerId === null
          ? `⚠ ${item.unidentifiedLecturerName || 'Chưa có giảng viên'}`
          : (item.lecturerName ?? lecturerOf(item.lecturerId)?.fullName ?? '—'),
      /*
        Tệp xuất mô phỏng đúng hai dòng của ô trên màn hình — tên rồi email — và
        không mang theo ký tự ⚠ của bộ lọc: ký hiệu đó chỉ có nghĩa trong menu lọc,
        nằm trong ô dữ liệu thì thành rác.
      */
      exportFormat: (item) => {
        if (item.lecturerId === null) {
          return `${item.unidentifiedLecturerName || 'Chưa có giảng viên'} (chưa xác định do thiếu email)`;
        }
        const lecturer = lecturerOf(item.lecturerId);
        const name = item.lecturerName ?? lecturer?.fullName ?? '—';
        const email = item.lecturerEmail ?? lecturer?.email ?? '—';
        return `${name} · ${email}`;
      },
      render: (item) => {
        // Lớp chưa xác định được giảng viên: hiện tên đọc từ tệp import kèm
        // cảnh báo để quản trị hoặc trưởng bộ môn biết cần bổ sung email.
        if (item.lecturerId === null) {
          return (
            <div className="catalog-cell-unidentified">
              <div className="catalog-cell-primary">
                <TriangleAlert aria-hidden="true" size={14} />
                {item.unidentifiedLecturerName || 'Chưa có giảng viên'}
              </div>
              <div className="catalog-cell-meta">Chưa xác định giảng viên (thiếu email)</div>
            </div>
          );
        }

        // Tên lấy thẳng từ API. Danh sách giảng viên tải về đã bị lọc theo phạm vi
        // nên không tra ra người của bộ môn khác dạy hộ; chỉ dùng nó làm dự phòng.
        const lecturer = lecturerOf(item.lecturerId);
        return (
          <div>
            <div className="catalog-cell-primary">
              {item.lecturerName ?? lecturer?.fullName ?? '—'}
            </div>
            <div className="catalog-cell-meta">
              {item.lecturerEmail ?? lecturer?.email ?? '—'}
            </div>
          </div>
        );
      },
    },
  ];

  // Bỏ hẳn cả cột chứ không ẩn từng nút: ẩn hết nút thì còn lại một cột trống 92px.
  if (canManageAll || canUpdateLecturerEmail) {
    columns.push({
      key: 'actions',
      header: 'Thao tác',
      width: '10%',
      render: (item) => (
        <div className="catalog-actions">
          {/* Trưởng bộ môn luôn nhìn thấy nút để cột hành động không bị trống; lớp đã
              xác định giảng viên thì nút bị khóa vì không còn email cần bổ sung. */}
          {canUpdateLecturerEmail && (isUnitManager || item.lecturerId === null) && (
            <button
              type="button"
              className="catalog-icon-button catalog-icon-button--accent"
              onClick={() => openResolveSection(item)}
              disabled={item.lecturerId !== null}
              aria-label={`Cập nhật giảng viên lớp ${item.sectionName}`}
              title={item.lecturerId === null ? 'Cập nhật giảng viên' : 'Lớp học phần đã có email giảng viên'}
            >
              <MailPlus aria-hidden="true" size={15} />
            </button>
          )}
          {canManageAll && (
            <button
              type="button"
              className="catalog-icon-button"
              onClick={() => openEditSection(item)}
              aria-label={`Sửa lớp ${item.sectionName}`}
              title="Sửa"
            >
              <Pencil aria-hidden="true" size={15} />
            </button>
          )}
          {canManageCatalog && (
            <button
              type="button"
              className="catalog-icon-button catalog-icon-button--danger"
              onClick={() => {
                setSurveyDeleteConfirmed(false);
                setSectionToDelete(item);
              }}
              aria-label={`Xóa lớp ${item.sectionName}`}
              title="Xóa"
            >
              <Trash2 aria-hidden="true" size={15} />
            </button>
          )}
        </div>
      ),
    });
  }

  const semesterCount = selectedYear?.semesters.length ?? 0;
  const linkedBulkDeleteCount = bulkDeleteSections?.filter(section => section.surveyLinked).length ?? 0;
  const showSurveyDeleteWarning = !surveyDeleteConfirmed &&
    (sectionToDelete?.surveyLinked === true || linkedBulkDeleteCount > 0);

  return (
    <div className="catalog-page term-page">
      <div className="term-layout">
        {/* Cột trái: cây năm học -> học kỳ */}
        <aside className="term-tree" aria-label="Năm học và học kỳ">
          <header className="term-tree__header">
            <span className="term-tree__title">
              <CalendarDays aria-hidden="true" size={16} />
              Năm học
            </span>
          </header>

          {loadError && <p className="term-tree__error">{loadError}</p>}

          {academicYears.length === 0 ? (
            <p className="term-tree__empty">
              Chưa có năm học nào. Tạo năm học ở mục Danh mục đào tạo → Năm học &amp; học kỳ.
            </p>
          ) : (
            <ul className="term-tree__list">
              {academicYears.map((year) => {
                const isExpanded = expandedYearIds.includes(year.academicYearId);
                return (
                  <li key={year.academicYearId}>
                    <div
                      className={`term-tree__year ${
                        selectedYearId === year.academicYearId ? 'is-selected' : ''
                      }`}
                    >
                      <button
                        type="button"
                        className="term-tree__year-button"
                        onClick={() => toggleYear(year.academicYearId)}
                        aria-expanded={isExpanded}
                      >
                        {isExpanded ? (
                          <ChevronDown aria-hidden="true" size={14} />
                        ) : (
                          <ChevronRight aria-hidden="true" size={14} />
                        )}
                        <span className="term-tree__year-name">{year.academicYearName}</span>
                        <span className="term-tree__count">{year.semesters.length} học kỳ</span>
                      </button>
                    </div>

                    {isExpanded && (
                      <ul className="term-tree__semesters">
                        {year.semesters.length === 0 ? (
                          <li className="term-tree__empty term-tree__empty--nested">
                            Chưa có học kỳ
                          </li>
                        ) : (
                          year.semesters.map((semester) => (
                            <li key={semester.semesterId}>
                              <div
                                className={`term-tree__semester ${
                                  selectedSemesterId === semester.semesterId ? 'is-selected' : ''
                                }`}
                              >
                                <button
                                  type="button"
                                  className="term-tree__semester-button"
                                  onClick={() => {
                                    setSelectedYearId(year.academicYearId);
                                    setSelectedSemesterId(semester.semesterId);
                                  }}
                                >
                                  <Layers aria-hidden="true" size={13} />
                                  {semester.semesterName}
                                </button>
                              </div>
                            </li>
                          ))
                        )}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* Cột phải */}
        <section className="term-detail" aria-label="Nội dung học kỳ">
          <header className="term-detail__header">
            <span className="term-detail__title">
              <Layers aria-hidden="true" size={16} />
              {selectedSemester ? (
                <>
                  Lớp học phần
                  <span className="term-detail__badge">{sections.length} lớp</span>
                  <span className="term-detail__context">
                    {selectedSemester.semesterName} · {selectedYear?.academicYearName}
                  </span>
                </>
              ) : (
                <>
                  Học kỳ
                  <span className="term-detail__badge">{semesterCount} học kỳ</span>
                </>
              )}
            </span>
          </header>

          {selectedSemester && unidentified !== null && unidentified.sectionCount > 0 && (
            <div className="unidentified-banner" role="status">
              <TriangleAlert aria-hidden="true" size={18} />
              <div className="unidentified-banner__text">
                <strong>
                  {unidentified.sectionCount} lớp học phần chưa xác định giảng viên
                  {unidentified.lecturerCount > 0 && ` (liên quan ${unidentified.lecturerCount} giảng viên)`}
                </strong>
                <span>
                  Bạn hãy bấm <strong>Cập nhật giảng viên</strong> ở cột Thao tác để điền email, bộ môn và
                  khoa / viện cho từng lớp học phần. Nếu cần bổ sung hàng loạt, hãy tải tệp Excel bên dưới,
                  điền cột Email rồi nhập lại.
                </span>
              </div>
              <div className="unidentified-banner__actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  aria-pressed={showOnlyUnidentified}
                  onClick={() => {
                    setSelectedSectionIds(new Set());
                    setShowOnlyUnidentified((current) => !current);
                  }}
                >
                  {showOnlyUnidentified ? 'Hiện tất cả lớp học phần' : 'Chỉ hiện lớp học phần chưa xác định giảng viên'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setIsUnidentifiedOpen(true)}
                >
                  Xem theo giảng viên
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void handleDownloadUnidentified()}
                  disabled={downloadingUnidentified}
                >
                  <FileSpreadsheet aria-hidden="true" size={16} />
                  <span>{downloadingUnidentified ? 'Đang tạo tệp...' : 'Xuất Excel'}</span>
                </button>
              </div>
            </div>
          )}

          {selectedSemester ? (
            <DataTable
              key={selectedSemesterId}
              columns={columns}
              data={filteredSections}
              searchValue={search}
              onSearchChange={value => {
                setSelectedSectionIds(new Set());
                setSearch(value);
              }}
              selection={canManageCatalog ? {
                selectedKeys: selectedSectionIds,
                onChange: setSelectedSectionIds,
                labelFor: section => `lớp ${courseOf(section.courseId)?.courseCode ?? ''} · ${section.sectionName}`,
                disabled: deletingSections,
              } : undefined}
              searchPlaceholder="Tìm tên lớp hoặc học phần..."
              exportConfig={{
                title: `DANH SÁCH LỚP HỌC PHẦN - ${selectedSemester.semesterName} (${selectedYear?.academicYearName || ''})`,
                fileName: `danh-sach-lop-hoc-phan-${selectedSemester.semesterName}-${selectedYear?.academicYearName || ''}`,
                subtitle: `${selectedYear?.academicYearName || ''}`,
                breadcrumb: ['Lớp học phần'],
              }}
              onAddNew={canManageCatalog ? openCreateSection : undefined}
              addNewLabel="Thêm lớp học phần"
              toolbarActions={canManageAll ? (
                <>
                {selectedSectionCount > 0 && (
                  <>
                    <button type="button" className="btn btn-secondary btn-sm"
                      disabled={deletingSections} onClick={() => setSelectedSectionIds(new Set())}>
                      Bỏ chọn ({selectedSectionCount})
                    </button>
                    <button type="button" className="btn btn-danger btn-sm"
                      disabled={deletingSections} onClick={openBulkDelete}>
                      <Trash2 aria-hidden="true" size={16} />
                      Xóa {selectedSectionCount} lớp đã chọn
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm catalog-add-button"
                  onClick={() => setIsImportOpen(true)}
                >
                  <FileSpreadsheet aria-hidden="true" size={16} />
                  <span>Nhập từ Excel</span>
                </button>
                </>
              ) : undefined}
              emptyMessage="Học kỳ này chưa có lớp học phần nào."
              itemLabel="lớp học phần"
              keyExtractor={(item) => String(item.courseSectionId)}
              pageSize={20}
            />
          ) : selectedYear ? (
            <div className="term-detail__semesters">
              {selectedYear.semesters.length === 0 ? (
                <p className="term-detail__hint">Năm học này chưa có học kỳ nào.</p>
              ) : (
                selectedYear.semesters.map((semester) => (
                  <button
                    type="button"
                    key={semester.semesterId}
                    className="term-detail__semester-card"
                    onClick={() => setSelectedSemesterId(semester.semesterId)}
                  >
                    <Layers aria-hidden="true" size={15} />
                    <span>{semester.semesterName}</span>
                  </button>
                ))
              )}
            </div>
          ) : (
            <p className="term-detail__hint">Chọn một năm học để xem học kỳ</p>
          )}
        </section>
      </div>

      {/* Modal lớp học phần */}
      <Modal
        isOpen={isSectionModalOpen}
        onClose={() => setIsSectionModalOpen(false)}
        title={editingSection ? 'Sửa lớp học phần' : 'Thêm lớp học phần'}
      >
        <form className="catalog-form" onSubmit={(event) => void handleSectionSubmit(event)}>
          {sectionError && (
            <div className="catalog-validation-error" role="alert">{sectionError}</div>
          )}
          <div className="catalog-context-band">
            Học kỳ: <strong>{selectedSemester?.semesterName ?? '—'}</strong> ·{' '}
            {selectedYear?.academicYearName ?? '—'}
          </div>
          {courses.length === 0 && (
            <div className="catalog-validation-error" role="alert">
              Chưa có học phần nào trong danh mục.
            </div>
          )}
          {lecturers.length === 0 && (
            <div className="catalog-validation-error" role="alert">
              Chưa có giảng viên nào trong danh mục.
            </div>
          )}

          <div className="form-group">
            <label htmlFor="section-course">Học phần</label>
            <SearchableSelect
              id="section-course"
              value={sectionForm.courseId}
              onChange={(value) => setSectionForm((prev) => ({ ...prev, courseId: value }))}
              disabled={editingSection?.surveyLinked}
              required
              placeholder="Chọn học phần"
              options={courses.map((course) => ({
                value: String(course.courseId),
                label: `[${course.courseCode}] ${course.courseName}`,
              }))}
            />
            {editingSection?.surveyLinked && <small>Lớp đã gắn với đợt khảo sát.</small>}
          </div>

          <div className="form-group">
            <label htmlFor="section-lecturer">Giảng viên</label>
            <SearchableSelect
              id="section-lecturer"
              value={sectionForm.lecturerId}
              onChange={(value) => setSectionForm((prev) => ({ ...prev, lecturerId: value }))}
              emptyLabel="Chưa xác định"
              options={lecturers.map((lecturer) => ({
                value: String(lecturer.lecturerId),
                label: lecturer.email
                  ? `${lecturer.fullName} · ${lecturer.email}`
                  : lecturer.fullName,
              }))}
            />
            {!sectionForm.lecturerId && editingSection?.unidentifiedLecturerName && (
              <small className="catalog-field-warning">
                <TriangleAlert aria-hidden="true" size={13} />
                Tên đọc từ tệp nhập dữ liệu: <strong>
                  {editingSection.unidentifiedLecturerName}
                </strong>. Chọn đúng giảng viên để gắn mã và xóa cảnh báo này.
              </small>
            )}
          </div>

          <div className="catalog-form-grid catalog-form-grid--2">
            <div className="form-group">
              <label htmlFor="section-name">Tên lớp</label>
              <input
                id="section-name"
                type="text"
                placeholder="IT201.01"
                value={sectionForm.sectionName}
                onChange={(event) =>
                  setSectionForm((prev) => ({ ...prev, sectionName: event.target.value }))
                }
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="section-size">Sĩ số</label>
              <input
                id="section-size"
                type="number"
                min="0"
                value={sectionForm.classSize}
                onChange={(event) =>
                  setSectionForm((prev) => ({ ...prev, classSize: event.target.value }))
                }
                required
              />
            </div>
          </div>

          <div className="modal-footer catalog-form-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setIsSectionModalOpen(false)}
            >
              Hủy
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={savingSection || courses.length === 0 || lecturers.length === 0}
            >
              {savingSection ? 'Đang lưu...' : 'Lưu'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Bổ sung thông tin cho giảng viên chưa xác định. Lưu xong server chạy đúng
          nhánh của lần nhập lại: tra theo email, chưa có thì tạo giảng viên kèm
          tài khoản, rồi gắn mã cho mọi lớp cùng người đó trong học kỳ. */}
      <Modal
        isOpen={resolvingSection !== null}
        onClose={() => setResolvingSection(null)}
        title="Cập nhật giảng viên"
      >
        <form className="catalog-form" onSubmit={(event) => void handleResolveSubmit(event)}>
          {resolveError && (
            <div className="catalog-validation-error" role="alert">{resolveError}</div>
          )}
          <div className="catalog-context-band">
            Lớp: <strong>{resolvingSection?.sectionName ?? '—'}</strong> ·{' '}
            {resolvingSection ? courseOf(resolvingSection.courseId)?.courseName ?? '—' : '—'} ·{' '}
            {selectedSemester?.semesterName ?? '—'}
          </div>

          <div className="form-group">
            <label htmlFor="resolve-name">Họ và tên</label>
            <input
              id="resolve-name"
              type="text"
              value={resolveForm.fullName}
              onChange={(event) =>
                setResolveForm((prev) => ({ ...prev, fullName: event.target.value }))
              }
              disabled={isUnitManager}
              required
            />
            <small className="catalog-field-hint">
              Tên đọc từ tệp nhập dữ liệu. Sửa lại nếu tệp ghi sai chính tả.
            </small>
          </div>

          <div className="form-group">
            <label htmlFor="resolve-email">Email</label>
            <input
              id="resolve-email"
              type="email"
              placeholder="ten.giangvien@vimaru.edu.vn"
              value={resolveForm.email}
              onChange={(event) =>
                setResolveForm((prev) => ({ ...prev, email: event.target.value }))
              }
              required
            />
            <small className="catalog-field-hint">
              Email là khóa định danh giảng viên. Đã có người mang email này thì lớp được gắn
              vào chính người đó, không tạo hồ sơ trùng.
            </small>
          </div>

          <div className="catalog-form-grid catalog-form-grid--2">
            <div className="form-group">
              <label htmlFor="resolve-department">Bộ môn</label>
              <SearchableSelect
                id="resolve-department"
                value={resolveForm.departmentId}
                onChange={(value) => setResolveForm((prev) => ({ ...prev, departmentId: value }))}
                disabled={isUnitManager}
                emptyLabel="Chưa xác định"
                options={departments.map((department) => ({
                  value: String(department.departmentId),
                  label: `[${department.departmentId}] ${department.departmentName}`,
                }))}
              />
            </div>
            <div className="form-group">
              <label htmlFor="resolve-faculty">Khoa / Viện</label>
              <SearchableSelect
                id="resolve-faculty"
                value={resolveForm.facultyId}
                onChange={(value) => setResolveForm((prev) => ({ ...prev, facultyId: value }))}
                disabled={isUnitManager}
                emptyLabel="Chưa xác định"
                options={faculties.map((faculty) => ({
                  value: String(faculty.facultyId),
                  label: faculty.facultyName,
                }))}
              />
            </div>
          </div>

          <div className="catalog-context-band">
            Lưu xong chỉ <strong>lớp {resolvingSection?.sectionName ?? '—'}</strong> được gắn mã
            giảng viên. Các lớp khác còn treo tên{' '}
            <strong>{resolvingSection?.unidentifiedLecturerName || '—'}</strong> giữ nguyên, vì có
            thể là giảng viên khác trùng tên. Sửa từng lớp hoặc nhập lại tệp Excel đã điền đủ Email.
          </div>

          <div className="modal-footer catalog-form-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setResolvingSection(null)}
            >
              Hủy
            </button>
            <button type="submit" className="btn btn-primary" disabled={savingResolve}>
              {savingResolve ? 'Đang cập nhật...' : 'Cập nhật thông tin giảng viên'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Gom theo người thay vì theo lớp. Đây mới là danh sách cầm đi xin email:
          36 lớp thiếu của một bộ môn có khi chỉ do 6 người dạy. */}
      <Modal
        isOpen={isUnidentifiedOpen}
        onClose={() => setIsUnidentifiedOpen(false)}
        title="Giảng viên chưa xác định"
      >
        <div className="unidentified-dialog">
          <p className="unidentified-dialog__hint">
            {unidentified?.lecturerCount ?? 0} người, tổng {unidentified?.sectionCount ?? 0} lớp
            trong học kỳ <strong>{selectedSemester?.semesterName ?? '—'}</strong>. Xin email của
            từng người, rồi điền ngay bằng nút Cập nhật giảng viên ở cột Thao tác của từng lớp —
            không phải sang trang Giảng viên nữa.
          </p>

          <div className="admin-import-table-scroll">
            <table className="unidentified-table">
              <thead>
                <tr>
                  <th scope="col">STT</th>
                  <th scope="col">Họ và tên</th>
                  <th scope="col">Bộ môn</th>
                  <th scope="col">Số lớp</th>
                  <th scope="col">Các lớp</th>
                </tr>
              </thead>
              <tbody>
                {(unidentified?.lecturers ?? []).map((lecturer, index) => (
                  <tr key={`${lecturer.lecturerName}-${lecturer.departmentName ?? ''}`}>
                    <td style={{ textAlign: 'right' }}>{index + 1}</td>
                    <td><strong>{lecturer.lecturerName}</strong></td>
                    <td>{lecturer.departmentName ?? '—'}</td>
                    <td className="unidentified-table__count">{lecturer.sectionCount}</td>
                    <td className="unidentified-table__classes">
                      {lecturer.sectionLabels.join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="modal-footer catalog-form-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void handleDownloadUnidentified()}
              disabled={downloadingUnidentified}
            >
              <FileSpreadsheet aria-hidden="true" size={16} />
              <span>Xuất Excel</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setIsUnidentifiedOpen(false)}
            >
              Đóng
            </button>
          </div>
        </div>
      </Modal>

      <CourseSectionImportDialog
        key={selectedSemesterId}
        semesterId={selectedSemesterId}
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        semesterLabel={`${selectedSemester?.semesterName ?? ''} · ${
          selectedYear?.academicYearName ?? ''
        }`}
        lecturers={lecturers}
        departments={departments}
        faculties={faculties}
        onImport={handleImportSections}
      />

      <ConfirmDialog
        isOpen={showSurveyDeleteWarning}
        onClose={() => {
          setSectionToDelete(null);
          setBulkDeleteSections(null);
        }}
        onConfirm={() => setSurveyDeleteConfirmed(true)}
        title="Xóa lớp đã có lịch khảo sát?"
        recordName={sectionToDelete?.sectionName ?? ''}
        message={
          <>
            {sectionToDelete
              ? <>Lớp <strong>{sectionToDelete.sectionName}</strong> đã được đưa vào lịch khảo sát.</>
              : <>Có <strong>{linkedBulkDeleteCount} lớp đã được đưa vào lịch khảo sát</strong> trong danh sách đã chọn.</>}
            {' Bạn có muốn tiếp tục xóa không?'}
          </>
        }
        confirmText="Tiếp tục"
        confirmVariant="primary"
      />

      <ConfirmDialog
        isOpen={sectionToDelete !== null && !showSurveyDeleteWarning}
        onClose={() => setSectionToDelete(null)}
        onConfirm={() => void handleSectionDelete()}
        title="Bạn có chắc chắn muốn xóa lớp học phần này không?"
        recordName={sectionToDelete?.sectionName ?? ''}
        message={<>Bạn sắp xóa lớp <strong>{sectionToDelete?.sectionName}</strong> khỏi danh mục.</>}
        warning={sectionToDelete?.surveyLinked && 'Đường dẫn khảo sát đang dùng của lớp sẽ ngừng hoạt động.'}
        confirmText="Xóa"
      />

      <Modal
        isOpen={bulkDeleteSections !== null && !showSurveyDeleteWarning}
        onClose={() => { if (!deletingSections) setBulkDeleteSections(null); }}
        title="Bạn có chắc chắn muốn xóa các lớp đã chọn không?"
        closeOnBackdropClick={false}
      >
        <div className="admin-import-dialog" aria-busy={deletingSections}>
          <p><strong>{bulkDeleteSections?.length ?? 0} lớp học phần</strong> · {bulkDeleteContext}</p>
          <div className="admin-alert" role="note">
            <TriangleAlert aria-hidden="true" />
            <span>Các lớp học phần và phiếu khảo sát gắn với lớp sẽ bị xóa mềm. Đường dẫn khảo sát của các lớp này sẽ ngừng tiếp nhận phản hồi và số liệu báo cáo có thể thay đổi. Kiểm tra kỹ danh sách trước khi xác nhận.</span>
          </div>
          <div className="admin-import-table-scroll">
            <table>
              <thead><tr><th>Mã học phần</th><th>Học phần</th><th>Nhóm</th><th>Giảng viên</th>{bulkDeleteErrors.size > 0 && <th>Lý do chưa xóa được</th>}</tr></thead>
              <tbody>
                {(bulkDeleteSections ?? []).map(section => (
                  <tr key={section.courseSectionId}>
                    <td>{courseOf(section.courseId)?.courseCode ?? '—'}</td>
                    <td>{courseOf(section.courseId)?.courseName ?? '—'}</td>
                    <td>{section.sectionName}</td>
                    <td>{section.lecturerName ?? section.unidentifiedLecturerName ?? 'Chưa xác định'}</td>
                    {bulkDeleteErrors.size > 0 && <td>{bulkDeleteErrors.get(section.courseSectionId)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="modal-footer admin-inline-footer">
            <button type="button" className="btn btn-secondary" disabled={deletingSections} onClick={() => setBulkDeleteSections(null)}>Hủy</button>
            <button type="button" className="btn btn-danger" disabled={deletingSections || !bulkDeleteSections?.length}
              onClick={() => void handleBulkDelete()}>
              {deletingSections ? 'Đang xóa...' : bulkDeleteErrors.size > 0 ? `Thử xóa lại ${bulkDeleteSections?.length ?? 0} lớp` : `Xác nhận xóa ${bulkDeleteSections?.length ?? 0} lớp`}
            </button>
          </div>
        </div>
      </Modal>

    </div>
  );
};
