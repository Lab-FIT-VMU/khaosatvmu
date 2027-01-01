import React, { useEffect, useState } from 'react';
import { Copy, Download, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { Modal } from './Modal';
import { toVietnameseFileSlug } from '../utils/vietnamese';

interface QRCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  /** Ảnh QR dựng sẵn. Bỏ trống thì mã QR được sinh ngay trong trình duyệt. */
  qrUrl?: string;
  surveyLink: string;
  /** Phần tên tệp trước đuôi .png; component sẽ tự bỏ dấu và nối bằng dấu gạch ngang. */
  downloadFileName?: string;
  onOpenSurveySimulator: () => void;
}

export const QRCodeModal: React.FC<QRCodeModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  qrUrl,
  surveyLink,
  downloadFileName,
  onOpenSurveySimulator,
}) => {
  // Sinh mã QR tại chỗ để không phụ thuộc dịch vụ ảnh bên ngoài.
  const [generatedQr, setGeneratedQr] = useState('');

  useEffect(() => {
    if (!isOpen || !surveyLink) return;

    let cancelled = false;
    const generate = async () => {
      try {
        const { toDataURL } = await import('qrcode');
        const dataUrl = await toDataURL(surveyLink, { width: 260, margin: 1 });
        if (!cancelled) setGeneratedQr(dataUrl);
      } catch {
        if (!cancelled) setGeneratedQr('');
      }
    };

    void generate();
    return () => {
      cancelled = true;
    };
  }, [isOpen, surveyLink]);

  const qrImage = generatedQr || qrUrl || '';
  const qrDownloadFileName = `${toVietnameseFileSlug(
    downloadFileName || 'ma qr khao sat',
    'ma-qr-khao-sat'
  )}.png`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(surveyLink);
      toast.success('Đã sao chép đường dẫn khảo sát');
    } catch {
      toast.error('Không sao chép tự động được', {
        description: 'Trình duyệt không cho phép sao chép tự động. Bạn hãy bôi đen và sao chép đường dẫn ở ô bên dưới.',
      });
    }
  };

  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Mã QR phiếu khảo sát">
      <div className="survey-operations-page qr-modal-content">
        <h4 className="qr-modal-heading">{title}</h4>
        <p className="qr-modal-subtitle">{subtitle}</p>

        <div className="qr-preview-box">
          {qrImage ? (
            <img src={qrImage} alt="Mã QR phiếu khảo sát" className="qr-image" />
          ) : (
            <div className="qr-caption">Đang tạo mã QR...</div>
          )}
          <div className="qr-caption">
            Quét mã QR bằng điện thoại để mở phiếu khảo sát
          </div>
        </div>

        <div className="form-group qr-link-field">
          <label htmlFor="qr-survey-link">Đường dẫn phiếu khảo sát</label>
          <div className="qr-link-row">
            <input id="qr-survey-link" type="text" readOnly value={surveyLink} />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void handleCopy()}
            >
              <Copy className="operation-icon" aria-hidden="true" />
              Sao chép
            </button>
          </div>
        </div>

        <div className="qr-modal-actions">
          <button
            className="btn btn-secondary"
            onClick={() => {
              onClose();
              onOpenSurveySimulator();
            }}
          >
            <Smartphone className="operation-icon" aria-hidden="true" />
            Mở giao diện sinh viên
          </button>
          <a
            href={qrImage}
            download={qrDownloadFileName}
            target="_blank"
            rel="noreferrer"
            className="btn btn-primary qr-download-link"
          >
            <Download className="operation-icon" aria-hidden="true" />
            Tải ảnh QR
          </a>
        </div>
      </div>
    </Modal>
  );
};
