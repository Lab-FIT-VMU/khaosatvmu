import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { ModalStepContext } from './modalStepContext';

interface BeforeConfirm {
  title: string;
  message: React.ReactNode;
}

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  onSubmit?: () => void;
  submitText?: string;
  size?: 'workspace' | 'compact' | 'import' | 'data-preview' | 'designer' | 'note';
  /**
   * Bấm ra vùng tối bên ngoài thì đóng hộp. Tắt cho hộp soạn dài: bấm trượt một cái
   * là mất hết những gì đang sửa dở.
   */
  closeOnBackdropClick?: boolean;
  /** Allow an import confirmation to replace the body with its next step. */
  stepFlow?: boolean;
  beforeConfirm?: BeforeConfirm;
}

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  recordName: string;
  confirmText?: string;
  /** Cảnh báo thêm, ví dụ các bản ghi bị xóa lây theo ON DELETE CASCADE. */
  warning?: React.ReactNode;
  /**
   * Câu mô tả việc sắp làm. Bỏ trống thì dùng câu xoá mặc định. Truyền vào khi
   * hộp thoại dùng cho việc khác, ví dụ xác nhận nộp bài.
   */
  message?: React.ReactNode;
  /** 'danger' cho việc xoá, 'primary' cho các việc không phá dữ liệu. */
  confirmVariant?: 'danger' | 'primary';
  beforeConfirm?: BeforeConfirm;
}

export const Modal: React.FC<ModalProps> = ({ beforeConfirm, ...props }) => {
  if (!beforeConfirm) return <ModalContent {...props} />;
  return props.isOpen ? <ModalWithConfirmation {...props} beforeConfirm={beforeConfirm} /> : null;
};

const ModalContent: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  onSubmit,
  submitText = 'Lưu thay đổi',
  size = 'workspace',
  closeOnBackdropClick = true,
  stepFlow = false,
}) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [stepTarget, setStepTarget] = useState<HTMLDivElement | null>(null);
  const [stepActive, setStepActive] = useState(false);
  const stepContext = useMemo(() => ({ target: stepTarget, setActive: setStepActive }), [stepTarget]);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [stepActive]);

  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const dialog = dialogRef.current;
    const focusable = dialog?.querySelector<HTMLElement>(
      'input, select, textarea, button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
    );
    window.requestAnimationFrame(() => (focusable ?? dialog)?.focus());

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab' || !dialog) return;
      const elements = Array.from(dialog.querySelectorAll<HTMLElement>(
        'input, select, textarea, button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
      )).filter(element => element.getClientRects().length > 0);
      if (elements.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = elements[0];
      const last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocusRef.current?.focus();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className={`modal-backdrop catalog-modal-backdrop${stepActive ? ' catalog-modal-backdrop--step' : ''}`}
      onMouseDown={(event) => {
        if (closeOnBackdropClick && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`modal-card catalog-modal-card catalog-modal-card--${size}${stepActive ? ' catalog-modal-card--step' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <header className="modal-header catalog-modal-header">
          <h3 id={titleId}>{title}</h3>
          <button
            type="button"
            className="modal-close-btn catalog-modal-close"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            title="Đóng"
          >
            <X aria-hidden="true" size={18} />
          </button>
        </header>

        <div ref={bodyRef} className={`modal-body catalog-modal-body${stepActive ? ' catalog-modal-body--step' : ''}`}>
          <ModalStepContext.Provider value={stepContext}>
            {stepFlow ? (
              <>
                <div hidden={stepActive} style={{ display: stepActive ? 'none' : 'contents' }}>{children}</div>
                <div ref={setStepTarget} hidden={!stepActive} className="catalog-modal-step" />
              </>
            ) : children}
          </ModalStepContext.Provider>
        </div>

        {onSubmit && (
          <footer className="modal-footer catalog-modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Hủy
            </button>
            <button type="button" className="btn btn-primary" onClick={onSubmit}>
              {submitText}
            </button>
          </footer>
        )}
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  recordName,
  confirmText = 'Xóa',
  warning,
  message,
  confirmVariant = 'danger',
  beforeConfirm,
}) => (
  <Modal isOpen={isOpen} onClose={onClose} title={title} size="compact" beforeConfirm={beforeConfirm}>
    <div className="catalog-confirm">
      <AlertTriangle aria-hidden="true" size={20} />
      <div>
        <p>
          {message ?? (
            <>
              Bạn sắp xóa <strong>{recordName}</strong>.
              {!beforeConfirm && ' Thao tác này không thể hoàn tác.'}
            </>
          )}
        </p>
        {warning && <p className="catalog-confirm__warning">{warning}</p>}
      </div>
    </div>
    <div className="modal-footer catalog-form-actions">
      <button type="button" className="btn btn-secondary" onClick={onClose}>
        Hủy
      </button>
      <button
        type="button"
        className={confirmVariant === 'danger' ? 'btn catalog-danger-button' : 'btn btn-primary'}
        onClick={onConfirm}
      >
        {confirmText}
      </button>
    </div>
  </Modal>
);

const ModalWithConfirmation: React.FC<ModalProps & { beforeConfirm: BeforeConfirm }> = ({
  beforeConfirm, ...props
}) => {
  const [confirmed, setConfirmed] = useState(false);
  return confirmed ? <ModalContent {...props} /> : (
    <ConfirmDialog
      isOpen
      onClose={props.onClose}
      onConfirm={() => setConfirmed(true)}
      title={beforeConfirm.title}
      recordName=""
      message={beforeConfirm.message}
      confirmText="Tiếp tục"
      confirmVariant="primary"
    />
  );
};
