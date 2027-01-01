import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Pencil, Plus, RefreshCw, Save, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ROLE_DATA_SCOPE_LABELS, roleDisplayName } from '../auth/roles';
import { Modal } from './Modal';
import { RoleFormDialog } from './RoleFormDialog';
import { adminApi } from '../services/adminApi';
import { ApiError, apiErrorMessage } from '../services/apiClient';
import { adminErrorMessage } from '../services/adminErrorMessages';
import { createVietnameseSearch } from '../utils/vietnamese';
import type { AdminRole, RolePermissionMatrix, SaveAdminRole } from '../types';
import '../styles/auth-admin.css';

/** Phải trùng RoleRules.MaximumRoles bên backend. */
const MAXIMUM_ROLES = 8;

interface RolePermissionEditorProps {
  roles: AdminRole[];
  /** Tải lại danh sách vai trò sau khi thêm, sửa, xóa. */
  onRolesChanged: () => Promise<void>;
}

const ROLE_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  ADMIN_CANNOT_REVOKE_REQUIRED_PERMISSION:
    'Quyền Người dùng & phân quyền và mục Phân quyền chức năng là bắt buộc với vai trò Quản trị hệ thống nên không thể tắt.',
  ADMIN_ROLE_LIMIT_REACHED: `Hệ thống đã đạt tối đa ${MAXIMUM_ROLES} vai trò. Bạn cần xóa bớt một vai trò trước khi thêm mới.`,
  ADMIN_ROLE_NAME_REQUIRED: 'Bạn chưa nhập tên vai trò.',
  ADMIN_ROLE_NAME_EXISTS: 'Tên vai trò này đã tồn tại trên hệ thống.',
  ADMIN_ROLE_SUFFIX_INVALID: 'Ký hiệu cuối mã hồ sơ làm việc phải gồm từ 2 đến 4 chữ cái hoặc chữ số.',
  ADMIN_ROLE_SUFFIX_EXISTS: 'Ký hiệu cuối mã hồ sơ làm việc này đã được vai trò khác sử dụng.',
  ADMIN_ROLE_SCOPE_INVALID: 'Phạm vi dữ liệu đã chọn không hợp lệ.',
  ADMIN_ROLE_OWN_SCOPE_CANNOT_WRITE: 'Phạm vi Chỉ lớp mình dạy luôn ở chế độ chỉ xem.',
  ADMIN_ROLE_SYSTEM_LOCKED: 'Hai vai trò mặc định Quản trị hệ thống và Giảng viên không thể xóa.',
  ADMIN_ROLE_ADMIN_SCOPE_LOCKED: 'Vai trò Quản trị hệ thống luôn có quyền xem và chỉnh sửa dữ liệu toàn trường.',
  ADMIN_CANNOT_DELETE_OWN_ROLE: 'Bạn không thể xóa vai trò gắn với hồ sơ làm việc đang đăng nhập.',
  ADMIN_ROLE_NOT_FOUND: 'Vai trò này không còn tồn tại trên hệ thống. Hãy tải lại trang.',
  PROFILE_READ_ONLY: 'Hồ sơ làm việc hiện tại chỉ có quyền xem nên không lưu được thay đổi.',
};

function messageFromError(error: unknown): string {
  // Mã lỗi riêng của thao tác vai trò trước, còn lại theo bảng lỗi chung của trang quản trị.
  if (error instanceof ApiError && ROLE_ERROR_MESSAGES[error.errorCode]) {
    return ROLE_ERROR_MESSAGES[error.errorCode];
  }
  return apiErrorMessage(error, adminErrorMessage);
}

/** Chuẩn hóa tên quyền hiển thị sang tiếng Việt tự nhiên, bỏ từ kỹ thuật còn lưu trong DB. */
const PERMISSION_LABEL_OVERRIDES: Readonly<Record<string, string>> = {
  'Bảng điều khiển': 'Trang chủ',
  'Danh sách bài khảo sát': 'Danh sách đợt khảo sát',
  'Cài đặt hệ thống': 'Giao diện và màu sắc',
  'Phân quyền Module': 'Phân quyền chức năng',
  'Quản trị model cảm xúc': 'Quản trị mô hình phân loại ý kiến',
  'So sánh theo Khoa': 'So sánh theo khoa / viện',
  'Theo Khoa/Viện': 'Theo khoa / viện',
  'Phân tích theo khoa/viện': 'Phân tích theo khoa / viện',
  'Khoá ngành đào tạo': 'Khóa ngành đào tạo',
  'Tài khoản và hồ sơ': 'Tài khoản và hồ sơ làm việc',
  'Phân tích điểm (bản audit)': 'Phân tích điểm học phần (bản kiểm tra)',
  'Nạp & quản lý học kỳ (bản audit)': 'Nạp và quản lý học kỳ (bản kiểm tra)',
  'Tham số ngưỡng (bản audit)': 'Tham số ngưỡng (bản kiểm tra)',
};

const displayPermissionName = (name: string) =>
  (PERMISSION_LABEL_OVERRIDES[name] ?? name).replace(/\(bản audit\)/gi, '(bản kiểm tra)');

/** Một dòng mô tả ngắn phạm vi và quyền ghi của vai trò. */
const roleSummary = (role: AdminRole) =>
  `${ROLE_DATA_SCOPE_LABELS[role.dataScope]} · ${role.canWrite ? 'Cho phép chỉnh sửa' : 'Chỉ xem'}`;

/** Tắt đi thì Quản trị hệ thống mất màn hình duy nhất cấp lại quyền. */
const ADMIN_REQUIRED_PERMISSIONS = new Set(['USER_ADMIN_ACCESS', 'USER_ADMIN_TAB_PERMISSIONS']);

/**
 * Mục "Chung": công tắc tổng của từng quyền cho mọi vai trò. Dùng lại khung soạn của một vai
 * trò, chỉ khác là bật / tắt đọc và ghi vào isEnabled thay vì isGranted.
 */
const GLOBAL_ID = '__chung__';
const GLOBAL_CODE = '__CHUNG__';

const isRequiredPermission = (roleCode: string | undefined, permissionCode: string | undefined) =>
  (roleCode === 'ADMIN' || roleCode === GLOBAL_CODE)
  && permissionCode !== undefined && ADMIN_REQUIRED_PERMISSIONS.has(permissionCode);

/** Khung soạn của mục Chung, dựng từ ma trận của một vai trò bất kỳ (isEnabled giống nhau ở mọi vai trò). */
const globalMatrix = (source: RolePermissionMatrix): RolePermissionMatrix => ({
  roleId: GLOBAL_ID,
  roleCode: GLOBAL_CODE,
  roleName: 'Chung',
  permissions: source.permissions.map((p) => ({ ...p, isGranted: p.isEnabled })),
});

type PermissionItem = RolePermissionMatrix['permissions'][number];

/** Mọi tab con, cháu của một quyền. */
function descendantsOf(permissions: PermissionItem[], code: string): PermissionItem[] {
  const children = permissions.filter((item) => item.parentCode === code);
  return children.flatMap((child) => [child, ...descendantsOf(permissions, child.permissionCode)]);
}

/** Các quyền cha, ông của một quyền, từ gần đến xa. */
function ancestorsOf(permissions: PermissionItem[], item: PermissionItem): PermissionItem[] {
  const result: PermissionItem[] = [];
  let parentCode = item.parentCode;
  while (parentCode) {
    const parent = permissions.find((candidate) => candidate.permissionCode === parentCode);
    if (!parent) break;
    result.push(parent);
    parentCode = parent.parentCode;
  }
  return result;
}

export function RolePermissionEditor({ roles, onRolesChanged }: RolePermissionEditorProps) {
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(roles[0]?.id ?? null);
  const [roleForm, setRoleForm] = useState<{ open: boolean; role: AdminRole | null }>({ open: false, role: null });
  const [roleFormSaving, setRoleFormSaving] = useState(false);
  const [roleFormError, setRoleFormError] = useState<string | null>(null);
  const [deletingRole, setDeletingRole] = useState<AdminRole | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [roleDataById, setRoleDataById] = useState<Record<string, RolePermissionMatrix>>({});
  const [loadingRole, setLoadingRole] = useState(true);
  const [saving, setSaving] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pendingRoleId, setPendingRoleId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const requestIdRef = useRef(0);
  const savedRoleDataByIdRef = useRef<Record<string, RolePermissionMatrix>>({});
  const roleData = selectedRoleId ? roleDataById[selectedRoleId] ?? null : null;

  const fetchRolePermissions = useCallback(async () => {
    const currentReqId = ++requestIdRef.current;
    setLoadingRole(true);
    setFetchError(null);
    try {
      const matrices = await adminApi.rolePermissions();
      if (currentReqId !== requestIdRef.current) return;
      const nextRoleDataById: Record<string, RolePermissionMatrix> = Object.fromEntries(
        matrices.map((matrix) => [matrix.roleId, matrix]),
      );
      if (matrices[0]) nextRoleDataById[GLOBAL_ID] = globalMatrix(matrices[0]);
      savedRoleDataByIdRef.current = nextRoleDataById;
      setRoleDataById(nextRoleDataById);
    } catch (err: unknown) {
      if (currentReqId !== requestIdRef.current) return;
      setFetchError(messageFromError(err));
    } finally {
      if (currentReqId === requestIdRef.current) setLoadingRole(false);
    }
  }, []);

  useEffect(() => {
    if (roles[0] && selectedRoleId !== GLOBAL_ID
      && (!selectedRoleId || !roles.some((role) => role.id === selectedRoleId))) {
      setSelectedRoleId(roles[0].id);
    }
  }, [roles, selectedRoleId]);

  useEffect(() => {
    void fetchRolePermissions();
    return () => {
      requestIdRef.current += 1;
    };
  }, [fetchRolePermissions]);

  // Bật một quyền rồi tắt lại là trở về như cũ, nên so với bản đã lưu thay vì đếm
  // số lần bấm — nhất là khi bật module còn tự bật kèm các tab của nó.
  // Tính lại mỗi lần vẽ: bản đã lưu nằm trong ref nên useMemo không biết khi nào nó đổi.
  const savedRoleData = roleData ? savedRoleDataByIdRef.current[roleData.roleId] : undefined;
  const savedGrantById = new Map(savedRoleData?.permissions.map((p) => [p.permissionId, p.isGranted]));
  const isDirty = Boolean(
    roleData && savedRoleData
      && roleData.permissions.some((p) => savedGrantById.get(p.permissionId) !== p.isGranted),
  );

  const handleToggle = (permissionId: string) => {
    if (!roleData || !selectedRoleId) return;
    const permission = roleData.permissions.find((item) => item.permissionId === permissionId);
    if (!permission) return;
    if (isRequiredPermission(roleData.roleCode, permission.permissionCode)) {
      toast.warning('Không thể tắt quyền bắt buộc', {
        description: roleData.roleCode === GLOBAL_CODE
          ? 'Không thể tắt chung quyền Người dùng & phân quyền và mục Phân quyền chức năng để tránh khóa màn hình quản trị.'
          : 'Vai trò Quản trị hệ thống bắt buộc phải có quyền Người dùng & phân quyền và mục Phân quyền chức năng.',
      });
      return;
    }

    const turningOn = !permission.isGranted;
    const descendants = descendantsOf(roleData.permissions, permission.permissionCode);
    // Vừa mở module mà chưa tab nào bật thì trang mở ra trống trơn. Bật kèm mọi tab;
    // đã có tab nào đang bật tức là người quản trị từng chọn riêng, giữ nguyên lựa chọn đó.
    const enableDescendants = turningOn
      && descendants.length > 0
      && descendants.every((item) => !item.isGranted);
    const descendantIds = new Set(descendants.map((item) => item.permissionId));

    setRoleDataById((current) => ({
      ...current,
      [selectedRoleId]: {
        ...roleData,
        permissions: roleData.permissions.map((p) => {
          if (p.permissionId === permissionId) return { ...p, isGranted: turningOn };
          if (enableDescendants && descendantIds.has(p.permissionId)) return { ...p, isGranted: true };
          return p;
        }),
      },
    }));
  };

  const persistCurrentRole = async (): Promise<boolean> => {
    if (!roleData) return false;
    setSaving(true);
    setSaveError(null);
    try {
      if (roleData.roleId === GLOBAL_ID) {
        await adminApi.updatePermissionSwitches(roleData.permissions.map((p) => ({
          permissionId: p.permissionId,
          isEnabled: p.isGranted,
        })));
        // Công tắc tổng hiện ở mọi vai trò: tải lại cả ma trận.
        await fetchRolePermissions();
        toast.success('Đã lưu cấu hình mục Chung', {
          description: 'Thay đổi này đã áp dụng cho tất cả vai trò trên hệ thống.',
        });
        return true;
      }
      const grants = roleData.permissions.map((p) => ({
        permissionId: p.permissionId,
        isGranted: p.isGranted,
      }));
      await adminApi.updateRolePermissions(roleData.roleId, grants);
      savedRoleDataByIdRef.current = {
        ...savedRoleDataByIdRef.current,
        [roleData.roleId]: roleData,
      };
      toast.success('Đã lưu phân quyền chức năng', {
        description: `Hệ thống đã cập nhật quyền cho vai trò ${roleDisplayName(roleData.roleCode, roleData.roleName)}.`,
      });
      return true;
    } catch (err: unknown) {
      setSaveError(messageFromError(err));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const selectRole = (roleId: string) => {
    if (roleId === selectedRoleId) return;
    if (isDirty) {
      setPendingRoleId(roleId);
      return;
    }
    setSelectedRoleId(roleId);
  };

  const handleSaveAndSwitch = async () => {
    const ok = await persistCurrentRole();
    if (ok && pendingRoleId) {
      const nextRoleId = pendingRoleId;
      setPendingRoleId(null);
      setSelectedRoleId(nextRoleId);
    }
  };

  const handleDiscardAndSwitch = () => {
    if (!pendingRoleId) return;
    const nextRoleId = pendingRoleId;
    if (selectedRoleId) {
      const savedRoleData = savedRoleDataByIdRef.current[selectedRoleId];
      if (savedRoleData) {
        setRoleDataById((current) => ({
          ...current,
          [selectedRoleId]: savedRoleData,
        }));
      }
    }
    setSaveError(null);
    setPendingRoleId(null);
    setSelectedRoleId(nextRoleId);
  };

  const groupedPermissions = useMemo(() => {
    if (!roleData) return [];
    const matchesSearch = createVietnameseSearch(searchQuery);
    const permissions = roleData.permissions;
    // Tìm ra một tab thì hiện kèm module cha của nó: nhiều module có tab trùng tên
    // ("Học phần"), đứng một mình không biết là tab của trang nào.
    const visibleIds = new Set<string>();
    for (const p of permissions) {
      if (!matchesSearch(p.permissionName, p.permissionCode)) continue;
      visibleIds.add(p.permissionId);
      for (const ancestor of ancestorsOf(permissions, p)) visibleIds.add(ancestor.permissionId);
    }

    // Backend trả sẵn theo thứ tự cây: module, rồi các tab của nó ngay bên dưới.
    const groups: { category: string; items: { perm: PermissionItem; depth: number; parentOff: boolean }[] }[] = [];
    for (const perm of permissions) {
      if (!visibleIds.has(perm.permissionId)) continue;
      const ancestors = ancestorsOf(permissions, perm);
      const item = {
        perm,
        depth: ancestors.length,
        parentOff: ancestors.some((ancestor) => !ancestor.isGranted),
      };
      const group = groups.find((g) => g.category === perm.category);
      if (group) group.items.push(item);
      else groups.push({ category: perm.category, items: [item] });
    }
    return groups;
  }, [roleData, searchQuery]);

  const isGlobal = selectedRoleId === GLOBAL_ID;
  const selectedRole = roles.find((role) => role.id === selectedRoleId) ?? null;
  const roleLimitReached = roles.length >= MAXIMUM_ROLES;

  const openRoleForm = (role: AdminRole | null) => {
    setRoleFormError(null);
    setRoleForm({ open: true, role });
  };

  const handleSaveRole = async (value: SaveAdminRole) => {
    setRoleFormSaving(true);
    setRoleFormError(null);
    try {
      const saved = roleForm.role
        ? await adminApi.updateRole(roleForm.role.id, value)
        : await adminApi.createRole(value);
      await onRolesChanged();
      await fetchRolePermissions();
      setSelectedRoleId(saved.id);
      setRoleForm({ open: false, role: null });
      toast.success(roleForm.role ? 'Đã lưu vai trò' : 'Đã thêm vai trò', { description: saved.name });
    } catch (error) {
      setRoleFormError(messageFromError(error));
    } finally {
      setRoleFormSaving(false);
    }
  };

  const handleDeleteRole = async () => {
    if (!deletingRole) return;
    setDeletingBusy(true);
    try {
      const result = await adminApi.deleteRole(deletingRole.id);
      await onRolesChanged();
      await fetchRolePermissions();
      toast.success('Đã xóa vai trò', {
        description: result.disabledProfileCount > 0
          ? `Hệ thống đã vô hiệu hóa ${result.disabledProfileCount} hồ sơ làm việc gắn với vai trò ${deletingRole.name}.`
          : `Hệ thống đã xóa vai trò ${deletingRole.name}.`,
      });
      setDeletingRole(null);
    } catch (error) {
      toast.error('Không xóa được vai trò', { description: messageFromError(error) });
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <div className="perm-editor">
      <div className="perm-sidebar">
        <label className="perm-sidebar-select-label" htmlFor="perm-role-select">
          Chọn vai trò
        </label>
        <select
          id="perm-role-select"
          className="perm-role-select"
          value={selectedRoleId ?? ''}
          onChange={(event) => selectRole(event.target.value)}
        >
          <option value={GLOBAL_ID}>Chung (mọi vai trò)</option>
          {roles.map((role) => (
            <option key={role.id} value={role.id}>
              {roleDisplayName(role.code, role.name)}
            </option>
          ))}
        </select>
        <ul className="perm-role-list" role="listbox" aria-label="Danh sách vai trò">
          <li>
            <button
              type="button"
              className={`perm-role-item perm-role-item--global${isGlobal ? ' perm-role-item--active' : ''}`}
              onClick={() => selectRole(GLOBAL_ID)}
              role="option"
              aria-selected={isGlobal}
            >
              <div className="perm-role-item__name">Chung</div>
              <div className="perm-role-item__meta">Bật / tắt chức năng cho mọi vai trò</div>
            </button>
          </li>
          {roles.map((role) => (
            <li key={role.id}>
              <button
                type="button"
                className={`perm-role-item${role.id === selectedRoleId ? ' perm-role-item--active' : ''}`}
                onClick={() => selectRole(role.id)}
                role="option"
                aria-selected={role.id === selectedRoleId}
              >
                <div className="perm-role-item__name">{roleDisplayName(role.code, role.name)}</div>
                <div className="perm-role-item__meta">{roleSummary(role)}</div>
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="btn btn-secondary perm-role-add"
          onClick={() => openRoleForm(null)}
          disabled={roleLimitReached}
          title={roleLimitReached ? `Tối đa ${MAXIMUM_ROLES} vai trò` : undefined}
        >
          <Plus size={16} aria-hidden="true" />
          Thêm vai trò ({roles.length}/{MAXIMUM_ROLES})
        </button>
      </div>

      <div className="perm-content">
        {isGlobal && (
          <div className="perm-role-card">
            <div className="perm-role-card__body">
              <strong>Chung (mọi vai trò)</strong>
              <span>
                Tắt một chức năng ở đây sẽ áp dụng cho mọi vai trò. Cấu hình riêng của từng vai trò
                vẫn được giữ nguyên khi bật lại.
              </span>
            </div>
          </div>
        )}
        {selectedRole && (
          <div className="perm-role-card">
            <div className="perm-role-card__body">
              <strong>{selectedRole.name}</strong>
              <span>
                {roleSummary(selectedRole)} · Mã hồ sơ làm việc …{selectedRole.profileCodeSuffix}
                {' · '}{selectedRole.activeProfileCount} hồ sơ làm việc đang dùng
              </span>
              {selectedRole.description && <small>{selectedRole.description}</small>}
            </div>
            <div className="perm-role-card__actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => openRoleForm(selectedRole)}>
                <Pencil size={14} aria-hidden="true" />
                Sửa
              </button>
              {!selectedRole.isSystem && (
                <button
                  type="button"
                  className="btn catalog-danger-button btn-sm"
                  onClick={() => setDeletingRole(selectedRole)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  Xóa
                </button>
              )}
            </div>
          </div>
        )}

        <div className="perm-content__toolbar">
          <div className="perm-search">
            <Search aria-hidden="true" size={16} />
            <input
              type="text"
              placeholder="Tìm quyền theo tên hoặc mã..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!isDirty || saving || !roleData}
            onClick={() => void persistCurrentRole()}
          >
            {saving ? (
              <RefreshCw className="auth-spin" size={14} />
            ) : (
              <Save size={14} />
            )}
            Lưu thay đổi
          </button>
        </div>

        {saveError && (
          <div className="perm-inline-error">
            <AlertCircle aria-hidden="true" size={16} />
            <span>{saveError}</span>
            <button type="button" className="btn btn-secondary" onClick={() => void persistCurrentRole()}>
              Thử lại
            </button>
          </div>
        )}

        {loadingRole && !roleData && (
          <div className="perm-skeleton" aria-hidden="true">
            <div className="perm-skeleton-row" />
            <div className="perm-skeleton-row" />
            <div className="perm-skeleton-row" />
          </div>
        )}

        {!loadingRole && fetchError && !roleData && (
          <div className="perm-inline-error">
            <AlertCircle aria-hidden="true" size={16} />
            <span>{fetchError}</span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void fetchRolePermissions()}
            >
              Thử lại
            </button>
          </div>
        )}

        {!fetchError && roleData && groupedPermissions.length === 0 && (
          <p className="perm-empty">Không có chức năng nào khớp với từ khóa bạn vừa nhập.</p>
        )}

        {!fetchError && groupedPermissions.map((group) => (
          <div key={group.category} className="perm-group">
            <h4 className="perm-group__title">{displayPermissionName(group.category)}</h4>
            <ul className="perm-group__list">
              {group.items.map(({ perm, depth, parentOff }) => {
                const inputId = `perm-toggle-${perm.permissionId}`;
                const isRequired = isRequiredPermission(roleData?.roleCode, perm.permissionCode);
                // Ở từng vai trò: module đang tắt ở mục Chung thì bật ở đây cũng chưa có tác dụng.
                const globallyOff = !isGlobal && !perm.isEnabled;
                const rowClass = [
                  'perm-row',
                  depth > 0 ? 'perm-row--child' : '',
                  parentOff || globallyOff ? 'perm-row--inactive' : '',
                ].filter(Boolean).join(' ');
                return (
                  <li
                    key={perm.permissionId}
                    className={rowClass}
                    // Mỗi cấp tab thụt thêm một nấc để thấy tab nào thuộc module nào.
                    style={depth > 0 ? { paddingLeft: 12 + depth * 28 } : undefined}
                  >
                    <div className="perm-row__name">
                      {displayPermissionName(perm.permissionName)}{isRequired ? ' (Bắt buộc)' : ''}
                      {globallyOff && <small>Đang tắt ở mục Chung</small>}
                    </div>
                    <span className="perm-toggle">
                      <input
                        id={inputId}
                        type="checkbox"
                        checked={perm.isGranted}
                        // Module cha đang tắt thì tab không có tác dụng gì: khóa lại
                        // cho khỏi tưởng bật tab là mở được trang.
                        disabled={parentOff}
                        aria-disabled={isRequired || parentOff}
                        title={isRequired
                          ? (isGlobal ? 'Quyền quản trị bắt buộc không thể tắt ở mục Chung.' : 'Vai trò Quản trị hệ thống bắt buộc phải giữ quyền này.')
                          : parentOff
                            ? 'Bạn cần bật quyền của nhóm chức năng cha trước.'
                            : undefined}
                        onChange={() => handleToggle(perm.permissionId)}
                      />
                      <label htmlFor={inputId} aria-label={perm.permissionName}>
                        <span className="perm-toggle-track" />
                      </label>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <RoleFormDialog
        isOpen={roleForm.open}
        role={roleForm.role}
        saving={roleFormSaving}
        error={roleFormError}
        onClose={() => setRoleForm({ open: false, role: null })}
        onSubmit={(value) => void handleSaveRole(value)}
      />

      <Modal
        isOpen={deletingRole !== null}
        onClose={() => !deletingBusy && setDeletingRole(null)}
        title="Xóa vai trò"
        beforeConfirm={deletingRole && deletingRole.activeProfileCount > 0 ? {
          title: 'Xóa vai trò sẽ vô hiệu hóa hồ sơ làm việc đang dùng',
          message: `Vai trò ${deletingRole.name} hiện có ${deletingRole.activeProfileCount} hồ sơ làm việc đang sử dụng. Nếu tiếp tục xóa, các hồ sơ làm việc này sẽ bị vô hiệu hóa và đăng xuất.`,
        } : undefined}
      >
        <div className="catalog-confirm">
          <ShieldAlert aria-hidden="true" size={20} />
          <p>
            Bạn có chắc muốn xóa vai trò <strong>{deletingRole?.name}</strong> không?
            {deletingRole && deletingRole.activeProfileCount > 0
              ? ` Hệ thống sẽ vô hiệu hóa và đăng xuất ${deletingRole.activeProfileCount} hồ sơ làm việc đang dùng vai trò này. Tài khoản còn hồ sơ làm việc khác vẫn đăng nhập được bằng hồ sơ đó.`
              : ' Hiện không có hồ sơ làm việc nào gắn với vai trò này.'}
          </p>
        </div>
        <div className="modal-footer catalog-form-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setDeletingRole(null)} disabled={deletingBusy}>
            Hủy
          </button>
          <button
            type="button"
            className="btn catalog-danger-button"
            disabled={deletingBusy}
            onClick={() => void handleDeleteRole()}
          >
            {deletingBusy ? 'Đang xóa...' : 'Xóa vai trò'}
          </button>
        </div>
      </Modal>

      <Modal
        isOpen={pendingRoleId !== null}
        onClose={() => setPendingRoleId(null)}
        title="Chưa lưu thay đổi phân quyền"
      >
        <div className="catalog-confirm">
          <ShieldAlert aria-hidden="true" size={20} />
          <p>Bạn chưa lưu các thay đổi phân quyền của vai trò này. Hãy chọn lưu hoặc bỏ qua trước khi chuyển sang vai trò khác.</p>
        </div>
        <div className="modal-footer catalog-form-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setPendingRoleId(null)}>
            Hủy
          </button>
          <button type="button" className="btn btn-secondary" onClick={handleDiscardAndSwitch}>
            Bỏ qua thay đổi
          </button>
          <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void handleSaveAndSwitch()}>
            {saving ? 'Đang lưu...' : 'Lưu và chuyển'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
