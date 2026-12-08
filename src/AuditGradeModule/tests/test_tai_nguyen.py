import io
import os
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import chay
from xu_ly import kho


class TaiNguyenTests(unittest.TestCase):
    def test_upload_streams_binary_files_and_preserves_names(self):
        file_lop = bytes(range(256)) * 600
        file_diem = b'\x00\r\n--test-boundaryX\xff' * 5000
        body = (
            b'--test-boundary\r\nContent-Disposition: form-data; name="ky"\r\n\r\n2526_HK1\r\n'
            b'--test-boundary\r\nContent-Disposition: form-data; name="file_lop"; filename="lop.xlsx"\r\n\r\n'
            + file_lop +
            b'\r\n--test-boundary\r\nContent-Disposition: form-data; name="file_diem"; filename="diem.xlsx"\r\n\r\n'
            + file_diem + b'\r\n--test-boundary--\r\n'
        )
        with tempfile.TemporaryDirectory() as tmp:
            destination = Path(tmp)
            content_type = 'multipart/form-data; boundary="test-boundary"'
            result = chay.doc_upload(io.BytesIO(body), len(body), content_type, destination)
            self.assertEqual(result, ('2526_HK1', 'lop.xlsx', 'diem.xlsx'))
            self.assertEqual((destination / 'file_lop.xlsx').read_bytes(), file_lop)
            self.assertEqual((destination / 'file_diem.xlsx').read_bytes(), file_diem)
            truncated = body[:-8]
            with tempfile.TemporaryDirectory() as incomplete:
                with self.assertRaisesRegex(ValueError, 'chọn đủ hai file'):
                    chay.doc_upload(io.BytesIO(truncated), len(truncated), content_type, Path(incomplete))

    def test_expired_previews_cannot_confirm_and_are_removed(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(kho, 'TAM', Path(tmp)):
            token = 'a' * 16
            expired = kho.TAM / f'{token}.json'
            fresh = kho.TAM / f'{"b" * 16}.json'
            expired.write_text('{}', encoding='utf-8')
            fresh.write_text('{}', encoding='utf-8')
            old_time = time.time() - kho.TTL_PHIEN_NAP - 1
            os.utime(expired, (old_time, old_time))
            with self.assertRaisesRegex(ValueError, 'hết hạn'):
                kho.xac_nhan_nap(token)
            kho.don_phien_nap()
            self.assertFalse(expired.exists())
            self.assertTrue(fresh.exists())

    def test_cleanup_retains_running_and_fresh_jobs(self):
        jobs = {
            'running': ({'trang_thai': 'dang_chay'}, None),
            'expired': ({'trang_thai': 'xong'}, time.monotonic() - 1),
            'fresh': ({'trang_thai': 'xong'}, time.monotonic() + 60),
        }
        with patch.object(chay, 'cong_viec', jobs):
            chay.don_cong_viec()
            self.assertEqual(set(jobs), {'running', 'fresh'})
