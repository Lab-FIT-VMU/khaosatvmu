import { useEffect, useState } from 'react';
import { LoaderCircle, Save } from 'lucide-react';
import { Modal } from './Modal';
import { ROLE_DATA_SCOPE_LABELS, type RoleDataScope } from '../auth/roles';
import type { AdminRole, SaveAdminRole } from '../types';

interface RoleFormDialogProps {
  isOpen: boolean;
  /** Null là thêm vai trò mới. */
  role: AdminRole | null;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (value: SaveAdminRole) => void;
}

const SCOPE_HINTS: Readonly<Record<RoleDataScope, string>> = {
  ALL: 'Hồ sơ làm việc thuộc vai trò này xem được dữ liệu của toàn trường.',
  FACULTY: 'Hồ sơ làm việc thuộc vai trò này xem được toàn bộ bộ môn thuộc khoa / viện được gắn.',
  DEPARTMENT: 'Hồ sơ làm việc thuộc vai trò này xem được dữ liệu của bộ môn được gắn.',
  OWN: 'Giảng viên chỉ xem được các lớp học phần do chính mình phụ trách. Phạm vi này luôn ở chế độ chỉ xem.',
};

const emptyRole: SaveAdminRole = {
  name: '',
  description: null,
  dataScope: 'DEPARTMENT',
  canWrite: false,
  profileCodeSuffix: '',
};

/** Thêm hoặc sửa vai trò: tên, mô tả, phạm vi dữ liệu, quyền ghi và hậu tố mã hồ sơ. */
export function RoleFormDialog({ isOpen, role, saving, error, onClose, onSubmit }: RoleFormDialogProps) {
  const [form, setForm] = useState<SaveAdminRole>(emptyRole);

  useEffect(() => {
    if (!isOpen) return;
    setForm(role
      ? {
          name: role.name,
          description: role.description,
          dataScope: role.dataScope,
          canWrite: role.canWrite,
          profileCodeSuffix: role.profileCodeSuffix,
        }
      : emptyRole);
  }, [isOpen, role]);

  // ADMIN luôn thấy và ghi toàn trường, không thì không ai còn vào được trang này.
  const scopeLocked = role?.code === 'ADMIN';
  const ownScope = form.dataScope === 'OWN';

  return (
    <Modal isOpen={isOpen} onClose={() => !saving && onClose()} title={role ? 'Sửa vai trò' : 'Thêm vai trò'}>
      <form
        className="catalog-form role-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit({
            ...form,
            name: form.name.trim(),
            description: form.description?.trim() || null,
            profileCodeSuffix: form.profileCodeSuffix.trim().toUpperCase(),
            canWrite: ownScope ? false : form.canWrite,
          });
        }}
      >
        {error && <div className="catalog-validation-error" role="alert">{error}</div>}

        <div className="role-form__row">
          <div className="form-group">
            <label htmlFor="role-name">Tên vai trò</label>
            <input
              id="role-name"
              type="text"
              maxLength={200}
              placeholder="VD: Thanh tra khoa"
              value={form.name}
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="role-suffix">Ký hiệu cuối mã hồ sơ làm việc</label>
            <input
              id="role-suffix"
              type="text"
              maxLength={4}
              placeholder="VD: TK"
              value={form.profileCodeSuffix}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, profileCodeSuffix: event.target.value.toUpperCase() }))}
              pattern="[A-Za-z0-9]{2,4}"
              title="Gồm 2 đến 4 chữ cái hoặc chữ số"
              required
            />
            <small>Hệ thống sẽ gắn ký hiệu này vào cuối mã hồ sơ làm việc mới thuộc vai trò (ví dụ: 000123{form.profileCodeSuffix || 'XX'}).</small>
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="role-description">Mô tả</label>
          <input
            id="role-description"
            type="text"
            maxLength={1000}
            value={form.description ?? ''}
            onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
          />
        </div>

        <fieldset className="role-form__scope" disabled={scopeLocked}>
          <legend>Phạm vi dữ liệu</legend>
          {(Object.keys(ROLE_DATA_SCOPE_LABELS) as RoleDataScope[]).map((scope) => (
            <label key={scope} className="role-form__option">
              <input
                type="radio"
                name="role-scope"
                value={scope}
                checked={form.dataScope === scope}
                onChange={() => setForm((prev) => ({
                  ...prev,
                  dataScope: scope,
                  canWrite: scope === 'OWN' ? false : prev.canWrite,
                }))}
              />
              <span>
                <strong>{ROLE_DATA_SCOPE_LABELS[scope]}</strong>
                <small>{SCOPE_HINTS[scope]}</small>
              </span>
            </label>
          ))}
        </fieldset>

        <fieldset className="role-form__scope" disabled={scopeLocked || ownScope}>
          <legend>Quyền chỉnh sửa dữ liệu</legend>
          <label className="role-form__option">
            <input
              type="radio"
              name="role-write"
              checked={form.canWrite && !ownScope}
              onChange={() => setForm((prev) => ({ ...prev, canWrite: true }))}
            />
            <span>
              <strong>Cho phép chỉnh sửa</strong>
              <small>Hồ sơ làm việc thuộc vai trò này được thêm và sửa dữ liệu trong phạm vi đơn vị đã chọn theo các chức năng được bật.</small>
            </span>
          </label>
          <label className="role-form__option">
            <input
              type="radio"
              name="role-write"
              checked={!form.canWrite || ownScope}
              onChange={() => setForm((prev) => ({ ...prev, canWrite: false }))}
            />
            <span>
              <strong>Chỉ xem</strong>
              <small>Hồ sơ làm việc thuộc vai trò này chỉ được xem số liệu, hệ thống sẽ chặn mọi thao tác thêm, sửa hoặc xóa.</small>
            </span>
          </label>
        </fieldset>
        {scopeLocked && (
          <p className="role-form__note">Vai trò Quản trị hệ thống luôn có quyền xem và chỉnh sửa toàn trường nên không thể thay đổi.</p>
        )}
        {role && role.activeProfileCount > 0 && (
          <p className="role-form__note">
            Hiện có {role.activeProfileCount} hồ sơ làm việc đang dùng vai trò này. Thay đổi phạm vi hoặc quyền chỉnh sửa sẽ áp dụng ngay cho toàn bộ các hồ sơ đó.
          </p>
        )}

        <div className="modal-footer catalog-form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Hủy
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? <LoaderCircle className="auth-spin" size={16} /> : <Save size={16} />}
            {role ? 'Lưu vai trò' : 'Thêm vai trò'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
