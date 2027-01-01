"""Chạy web trên máy này, có thêm chức năng nạp học kỳ và sửa tham số.

    python chay.py            -> mở http://localhost:8770

Trên GitHub Pages, cùng thư mục web/ chạy ở chế độ chỉ xem (không có /api).
"""
import ipaddress
import json
import os
import secrets
import shutil
import sys
import threading
import time
import traceback
import webbrowser
from contextlib import ExitStack
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import mkdtemp
from urllib.parse import parse_qs, urlparse

from python_multipart import MultipartParser
from python_multipart.exceptions import MultipartParseError
from python_multipart.multipart import parse_options_header

import pham_vi
from xu_ly import kho

GOC = Path(__file__).resolve().parent
WEB = GOC / 'web'
# khaosatvmu: trong container lắng nghe 0.0.0.0 (chỉ API khaosatvmu gọi vào, không mở ra ngoài).
DIA_CHI = os.environ.get('AUDIT_HOST', '127.0.0.1')
CONG = int(os.environ.get('AUDIT_PORT', '8770'))
STATIC_FILES = {
    '/', '/index.html', '/assets/app.css', '/assets/app.js', '/assets/bieu_do.js',
    '/assets/logo-vmu.png',
}
khoa_xu_ly = threading.Lock()
khoa_cong_viec = threading.Lock()
cho_xu_ly = threading.BoundedSemaphore(3)
cong_viec = {}
GIOI_HAN_UPLOAD = 50 * 1024 * 1024


def don_cong_viec():
    with khoa_cong_viec:
        hien_tai = time.monotonic()
        het_han = [ma for ma, (_, han) in cong_viec.items() if han is not None and han <= hien_tai]
        for ma in het_han:
            del cong_viec[ma]


def don_dinh_ky(dung):
    while not dung.wait(60):
        don_cong_viec()
        try:
            kho.don_phien_nap()
        except OSError:
            traceback.print_exc()


def chay_nen(ham, *args):
    """Nhận chỗ đã giữ bởi do_POST và trả lại khi tác vụ kết thúc."""
    don_cong_viec()
    with khoa_cong_viec:
        ma = secrets.token_hex(12)
        cong_viec[ma] = ({'trang_thai': 'dang_chay'}, None)

    def _run():
        try:
            try:
                with khoa_xu_ly:
                    ket_qua = {'trang_thai': 'xong', 'ket_qua': ham(*args)}
            except ValueError as e:
                ket_qua = {'trang_thai': 'loi', 'loi': str(e)}
            except Exception:
                traceback.print_exc()
                ket_qua = {'trang_thai': 'loi', 'loi': 'Có lỗi khi xử lý tác vụ.'}
            with khoa_cong_viec:
                cong_viec[ma] = (ket_qua, time.monotonic() + kho.TTL_PHIEN_NAP)
        finally:
            cho_xu_ly.release()

    try:
        threading.Thread(target=_run, daemon=True).start()
    except Exception:
        with khoa_cong_viec:
            del cong_viec[ma]
        raise
    return ma


def chuan_bi(thu_muc, ky, ten_lop, ten_diem):
    try:
        return kho.chuan_bi_nap(ky, thu_muc / 'file_lop.xlsx', thu_muc / 'file_diem.xlsx', ten_lop, ten_diem)
    finally:
        shutil.rmtree(thu_muc)


def doc_upload(stream, do_dai, content_type, thu_muc):
    loai, tham_so = parse_options_header(content_type)
    boundary = tham_so.get(b'boundary', b'')
    if loai != b'multipart/form-data' or not 1 <= len(boundary) <= 70 or do_dai <= 0:
        raise ValueError('Dữ liệu tải lên không hợp lệ.')

    ten_tep = {}
    ky = bytearray()
    ten = None
    tep = None
    da_doc = set()
    da_ket_thuc = False
    header = {}
    khoa, gia_tri = bytearray(), bytearray()

    def bat_dau():
        header.clear()

    def het_header():
        header[bytes(khoa).lower()] = bytes(gia_tri)
        khoa.clear()
        gia_tri.clear()

    def het_cac_header():
        nonlocal ten, tep
        kieu, thong_tin = parse_options_header(header.get(b'content-disposition'))
        ten = thong_tin.get(b'name')
        if kieu != b'form-data' or ten not in (b'ky', b'file_lop', b'file_diem') or ten in da_doc:
            raise ValueError('Trường tải lên không hợp lệ.')
        da_doc.add(ten)
        if ten != b'ky':
            filename = thong_tin.get(b'filename')
            if not filename:
                raise ValueError('Vui lòng chọn đủ hai tệp.')
            ten_tep[ten] = filename.decode('utf-8', errors='replace')
            tep = tai_nguyen.enter_context((thu_muc / f'{ten.decode()}.xlsx').open('xb'))

    def doc_phan(data, start, end):
        if tep is not None:
            tep.write(memoryview(data)[start:end])
        elif len(ky) + end - start <= 128:
            ky.extend(data[start:end])
        else:
            raise ValueError('Mã học kỳ quá dài.')

    def het_phan():
        nonlocal tep
        if tep is not None:
            tep.close()
            tep = None

    def ket_thuc():
        nonlocal da_ket_thuc
        da_ket_thuc = True

    with ExitStack() as tai_nguyen:
        parser = MultipartParser(boundary, {
            'on_part_begin': bat_dau,
            'on_header_field': lambda d, s, e: khoa.extend(d[s:e]),
            'on_header_value': lambda d, s, e: gia_tri.extend(d[s:e]),
            'on_header_end': het_header,
            'on_headers_finished': het_cac_header,
            'on_part_data': doc_phan,
            'on_part_end': het_phan,
            'on_end': ket_thuc,
        })
        while do_dai:
            chunk = stream.read(min(do_dai, 64 * 1024))
            if not chunk:
                raise ValueError('Tệp tải lên chưa đầy đủ.')
            parser.write(chunk)
            do_dai -= len(chunk)
        parser.finalize()
    if not da_ket_thuc or len(ten_tep) != 2 or b'ky' not in da_doc:
        raise ValueError('Vui lòng nhập học kỳ và chọn đủ hai tệp.')
    return ky.decode('utf-8').strip(), ten_tep[b'file_lop'], ten_tep[b'file_diem']


class XuLy(SimpleHTTPRequestHandler):
    timeout = 60

    def log_message(self, fmt, *args):
        # khaosatvmu: send_error gọi log_message(fmt, HTTPStatus, ...) — bản gốc lỗi TypeError ở đây
        # nên 404 (vd hồ sơ lớp chưa có) bị cắt kết nối thay vì trả 404.
        if args and isinstance(args[0], str) and '/api/' in args[0]:
            sys.stderr.write('%s\n' % (fmt % args))

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def _json(self, obj, ma=200):
        b = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(ma)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(b)))
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(b)

    def _body(self):
        n = int(self.headers.get('Content-Length') or 0)
        if not 0 <= n <= 1024 * 1024:
            raise ValueError('Dữ liệu yêu cầu quá lớn hoặc không hợp lệ.')
        return self.rfile.read(n) if n else b''

    # khaosatvmu: phạm vi người xem do API khaosatvmu gửi kèm (xem pham_vi.py).
    def _khong_duoc(self, loi='Bạn không có quyền với chức năng này.'):
        return self._json({'loi': loi}, 403)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == '/healthz':
            ready = not pham_vi.BAT_BUOC or len(pham_vi.PROXY_SECRET) >= 32
            return self._json({'ready': ready}, 200 if ready else 503)
        pv = pham_vi.doc(self.headers)
        if pv is None:
            return self._khong_duoc()
        if u.path == '/api/trang-thai':
            tt = {'tren_may': True, 'dang_xu_ly': khoa_xu_ly.locked()}
            if 'X-Audit-Pham-Vi' in self.headers or pv is None:
                tt['pham_vi'] = pv.muc if pv else 'NONE'
                tt['quyen'] = {'nap': bool(pv and pv.toan_truong and pv.nap),
                               'tham_so': bool(pv and pv.toan_truong and pv.tham_so)}
            return self._json(tt)
        if u.path == '/api/cong-viec':
            if pv is None or not pv.toan_truong or not (pv.nap or pv.tham_so):
                return self._khong_duoc()
            ma = parse_qs(u.query).get('id', [''])[0]
            don_cong_viec()
            with khoa_cong_viec:
                muc = cong_viec.get(ma)
            return self._json(muc[0] if muc else {'trang_thai': 'loi', 'loi': 'Không tìm thấy tác vụ.'})
        if u.path.startswith('/data/'):
            relative = u.path[len('/data/'):]
            web_data = WEB / 'data'
            f = pham_vi.duong_dan_du_lieu(web_data, relative)
            if f is not None and f.is_file():
                if pv.toan_truong:
                    return super().do_HEAD() if self.command == 'HEAD' else super().do_GET()
                try:
                    kq = pham_vi.tra_du_lieu(relative, pv, web_data)
                except FileNotFoundError:
                    kq = None
                if kq is not None:
                    return self._json(kq)
            return self._json({'loi': 'Không có dữ liệu.'}, 404)
        if u.path in STATIC_FILES:
            return super().do_HEAD() if self.command == 'HEAD' else super().do_GET()
        return self.send_error(404)

    def do_POST(self):
        u = urlparse(self.path)
        pv = pham_vi.doc(self.headers)
        can = 'tham_so' if u.path.startswith('/api/tham-so') else 'nap'
        if pv is None or not pv.toan_truong or not getattr(pv, can):
            return self._khong_duoc('Bạn không có quyền '
                                    + ('sửa tham số.' if can == 'tham_so' else 'nạp hoặc gỡ học kỳ.'))
        if not cho_xu_ly.acquire(blocking=False):
            return self._json({'loi': 'Đang có quá nhiều tác vụ. Vui lòng thử lại sau.'}, 503)
        ma = None
        thu_muc = None
        try:
            if u.path == '/api/nap/chuan-bi':
                do_dai = int(self.headers.get('Content-Length') or 0)
                if do_dai > GIOI_HAN_UPLOAD:
                    return self._json({'loi': 'Tổng dung lượng tải lên không được vượt quá 50 MiB.'}, 413)
                kho.TAM.mkdir(parents=True, exist_ok=True)
                thu_muc = Path(mkdtemp(prefix='up_', dir=kho.TAM))
                tham_so = doc_upload(self.rfile, do_dai, self.headers.get('Content-Type'), thu_muc)
                ma = chay_nen(chuan_bi, thu_muc, *tham_so)
            else:
                tac_vu = {
                    '/api/nap/xac-nhan': (kho.xac_nhan_nap, 'token'),
                    '/api/go-ky': (kho.go_ky, 'ky'),
                    '/api/nap-lai': (kho.tinh_lai_tat_ca, None),
                    '/api/tham-so': (kho.luu_tham_so, 'gia_tri'),
                    '/api/tham-so/mac-dinh': (kho.khoi_phuc_tham_so, None),
                }.get(u.path)
                if tac_vu is None:
                    return self._json({'loi': 'Không có chức năng này.'}, 404)
                ham, khoa = tac_vu
                data = json.loads(self._body() or b'{}')
                ma = chay_nen(ham, *([data[khoa]] if khoa else []))
        except MultipartParseError:
            return self._json({'loi': 'Dữ liệu tải lên không hợp lệ.'}, 400)
        except ValueError as e:
            return self._json({'loi': str(e)}, 400)
        except Exception:
            traceback.print_exc()
            return self._json({'loi': 'Yêu cầu không hợp lệ.'}, 400)
        finally:
            if ma is None:
                try:
                    if thu_muc is not None:
                        shutil.rmtree(thu_muc)
                finally:
                    cho_xu_ly.release()
        return self._json({'id': ma})


def main():
    if not pham_vi.BAT_BUOC and DIA_CHI != 'localhost' and not ipaddress.ip_address(DIA_CHI).is_loopback:
        raise SystemExit('Chế độ chạy riêng chỉ lắng nghe trên loopback.')
    sys.stdout.reconfigure(encoding='utf-8')
    shutil.rmtree(kho.TAM, ignore_errors=True)
    if not (WEB / 'data' / 'danh_sach_ky.json').exists():
        kho.xuat()
    url = f'http://localhost:{CONG}/'
    with ThreadingHTTPServer((DIA_CHI, CONG), partial(XuLy, directory=str(WEB))) as srv:
        dung = threading.Event()
        threading.Thread(target=don_dinh_ky, args=(dung,), daemon=True).start()
        print(f'Đang chạy tại {url}  (Ctrl+C để dừng)')
        if '--khong-mo' not in sys.argv:
            webbrowser.open(url)
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            dung.set()


if __name__ == '__main__':
    main()
