"""khaosatvmu: lọc dữ liệu theo phạm vi người xem.

API khaosatvmu gửi kèm mỗi yêu cầu hai header (người dùng không tự đặt được, vì API không
chuyển header của trình duyệt sang đây):

    X-Audit-Pham-Vi: ALL | KHOA:<mã BM>,<mã BM>… | BM:<mã BM> | GV:<email, mã hóa URL>
    X-Audit-Quyen:   nap,tham_so   (có thể rỗng)

Mã bộ môn của audit trùng DepartmentId của khaosatvmu; khoa gửi sang dưới dạng danh sách bộ môn
của khoa. Quy tắc lọc như module phân tích điểm trong hệ thống:

- ALL: không lọc.
- KHOA / BM: học phần của các bộ môn được xem (theo bộ môn của học phần) cùng mọi lớp của học
  phần đó; bỏ số liệu toàn trường (tổng của kỳ, xu hướng, mức ngẫu nhiên G1).
- GV: chỉ lớp mình dạy (so theo email trong file danh sách lớp) và học phần có lớp đó.

Nạp kỳ và sửa tham số tác động cả trường: chỉ phạm vi ALL kèm đúng quyền mới làm được.

Chạy riêng `python chay.py` (không qua khaosatvmu, không có header) thì như bản gốc: thấy hết,
ghi được. Trong container, yêu cầu cần bí mật AUDIT_PROXY_SECRET do API gửi.
"""
import hmac
import json
import os
import re
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from urllib.parse import unquote

BAT_BUOC = os.environ.get('AUDIT_BAT_BUOC_PHAM_VI') == '1'
PROXY_SECRET = os.environ.get('AUDIT_PROXY_SECRET', '').encode()
PROXY_HEADER = 'X-Audit-Proxy-Secret'
RE_BM = re.compile(r'\d{1,6}')
RE_DATA = re.compile(r'(?:danh_sach_ky|danh_muc|lien_ky|tham_so|van_ban)\.json'
                     r'|ky/\d{4}_HK[12]\.json|ho_so/\d{4}_HK[12]/\d{1,6}\.json')
MAX_CACHE_FILE = 2 * 1024 * 1024


@dataclass(frozen=True)
class PhamVi:
    muc: str                                   # 'ALL' | 'KHOA' | 'BM' | 'GV'
    bm: frozenset = field(default_factory=frozenset)
    email: str = ''
    nap: bool = False
    tham_so: bool = False

    @property
    def toan_truong(self):
        return self.muc == 'ALL'


TOAN_QUYEN = PhamVi('ALL', nap=True, tham_so=True)


def doc(headers):
    """PhamVi của yêu cầu; None nếu không được xem gì."""
    if BAT_BUOC and (
        len(PROXY_SECRET) < 32
        or not hmac.compare_digest(PROXY_SECRET, headers.get(PROXY_HEADER, '').encode())
    ):
        return None
    pv = headers.get('X-Audit-Pham-Vi')
    if pv is None:
        return None if BAT_BUOC else TOAN_QUYEN
    quyen = {q.strip() for q in (headers.get('X-Audit-Quyen') or '').split(',')}
    loai, _, gt = pv.strip().partition(':')
    if loai == 'ALL':
        return PhamVi('ALL', nap='nap' in quyen, tham_so='tham_so' in quyen)
    if loai in ('KHOA', 'BM'):
        bm = frozenset(x.strip() for x in gt.split(',') if RE_BM.fullmatch(x.strip()))
        return PhamVi(loai, bm=bm) if bm else None
    if loai == 'GV':
        email = unquote(gt).strip().lower()
        return PhamVi('GV', email=email) if email else None
    return None


def duong_dan_du_lieu(web_data, relative):
    if not RE_DATA.fullmatch(relative):
        return None
    root = web_data.resolve()
    candidate = root / relative
    if candidate.resolve() != candidate:
        return None
    return candidate


def _phien_ban(p):
    stat = p.stat()
    return (stat.st_dev, stat.st_ino, stat.st_mtime_ns, stat.st_size)


@lru_cache(maxsize=8)
def _doc_json_cache(p, phien_ban):
    return json.loads(p.read_text(encoding='utf-8'))


def _doc_json(p):
    phien_ban = _phien_ban(p)
    if phien_ban[-1] <= MAX_CACHE_FILE:
        return _doc_json_cache(p, phien_ban)
    return json.loads(p.read_text(encoding='utf-8'))


@lru_cache(maxsize=16)
def _hp_theo_giang_vien(p, phien_ban):
    by_email = {}
    for lop in _doc_json(p).get('lop', []):
        email = lop.get('email')
        if email:
            by_email.setdefault(email, set()).add(lop['goc'])
    return by_email


# ------------------------------------------------------------------ học phần được xem
def hp_duoc_xem(pv, web_data):
    """Tập mã học phần (mã gốc) được xem qua các kỳ."""
    if pv.muc == 'GV':
        # Theo lớp của mọi kỳ đã xuất (gv_hp của liên kỳ bỏ lớp không đưa vào thống kê).
        result = set()
        for f in (web_data / 'ky').glob('*.json'):
            safe_path = duong_dan_du_lieu(web_data, f'ky/{f.name}')
            if safe_path is None:
                continue
            try:
                result.update(_hp_theo_giang_vien(safe_path, _phien_ban(safe_path)).get(pv.email, ()))
            except FileNotFoundError:
                continue
        return result
    p = web_data / 'danh_muc.json'
    dm = _doc_json(p) if p.exists() else {'hp': {}}
    return {ma for ma, v in dm.get('hp', {}).items() if v.get('bm') in pv.bm}


# ------------------------------------------------------------------ từng file
def loc_danh_sach_ky(ds, pv):
    # Số lớp, số dòng, tên file là của cả trường: chỉ giữ nhãn kỳ.
    return [{'ky': k['ky'], 'nhan': k['nhan'], 'nhan_ngan': k['nhan_ngan']} for k in ds]


def loc_danh_muc(dm, pv, hp_ok):
    hp = {ma: v for ma, v in dm.get('hp', {}).items() if ma in hp_ok}
    bm_ok = {v['bm'] for v in hp.values()}
    if pv.muc != 'GV':
        bm_ok |= set(pv.bm)
    bm = {m: v for m, v in dm.get('bm', {}).items() if m in bm_ok}
    khoa_ok = {v['khoa'] for v in bm.values()}
    khoa = {m: v for m, v in dm.get('khoa', {}).items() if m in khoa_ok}
    return {'khoa': khoa, 'bm': bm, 'hp': hp}


def loc_lien_ky(lk, pv, hp_ok):
    lk = dict(lk)
    lk['xu_huong'] = {}
    lk['g1_ngau_nhien'] = {}
    for k in ('co_hp', 'de_thi', 'de_thi_lech'):
        lk[k] = {ma: v for ma, v in (lk.get(k) or {}).items() if ma in hp_ok}
    if pv.muc == 'GV':
        lk['gv_hp'] = [g for g in lk.get('gv_hp', []) if (g.get('email') or '') == pv.email]
    else:
        lk['gv_hp'] = [g for g in lk.get('gv_hp', []) if g.get('goc') in hp_ok]
    return lk


def _khoa_lop(l):
    return f"{l['ma']}|{l['nhom']}"


def loc_ky(d, pv):
    if pv.muc == 'GV':
        lop = [l for l in d.get('lop', []) if (l.get('email') or '') == pv.email]
        hp_ok = {l['goc'] for l in lop}
        cua_minh = {(l['ma'], l['nhom']) for l in lop}
        hp = []
        for h in d.get('hp', []):
            if h['ma'] not in hp_ok:
                continue
            h = dict(h)
            if h.get('gp'):                          # lớp liên quan đến điểm lưu ý: chỉ lớp mình
                gp = {}
                for c, g in h['gp'].items():
                    g = dict(g)
                    g['ds'] = [x for x in g.get('ds', []) if (x.get('ma'), x.get('nhom')) in cua_minh]
                    gp[c] = g
                h['gp'] = gp
            hp.append(h)
    else:
        hp = [h for h in d.get('hp', []) if h.get('bm') in pv.bm]
        hp_ok = {h['ma'] for h in hp}
        lop = [l for l in d.get('lop', []) if l.get('goc') in hp_ok]
    return {'ky': d.get('ky'), 'tong': None, 'hp': hp, 'lop': lop}


def loc_ho_so(hs, pv, ky_data):
    if pv.muc != 'GV':
        return hs
    cua_minh = {_khoa_lop(l) for l in ky_data.get('lop', []) if (l.get('email') or '') == pv.email}
    hs = dict(hs)
    hs['lop'] = {k: v for k, v in (hs.get('lop') or {}).items() if k in cua_minh}
    return hs


def tra_du_lieu(duong_dan, pv, web_data):
    """Nội dung đã lọc của data/<duong_dan> cho phạm vi hẹp; None nếu không được xem / không có.

    Chỉ gọi khi pv không phải toàn trường. Đường dẫn lạ (kể cả liệt kê thư mục) đều bị từ chối.
    """
    p = duong_dan
    f = duong_dan_du_lieu(web_data, p)
    if f is None or not f.is_file():
        return None
    if p in ('tham_so.json', 'van_ban.json'):
        return _doc_json(f)
    if p == 'danh_sach_ky.json':
        return loc_danh_sach_ky(_doc_json(f), pv)
    if p == 'danh_muc.json':
        return loc_danh_muc(_doc_json(f), pv, hp_duoc_xem(pv, web_data))
    if p == 'lien_ky.json':
        return loc_lien_ky(_doc_json(f), pv, hp_duoc_xem(pv, web_data))
    m = re.fullmatch(r'ky/(\d{4}_HK[12])\.json', p)
    if m:
        return loc_ky(_doc_json(f), pv)
    m = re.fullmatch(r'ho_so/(\d{4}_HK[12])/(\d{1,6})\.json', p)
    if m:
        ky, bm = m.groups()
        if pv.muc == 'GV':
            fk = duong_dan_du_lieu(web_data, f'ky/{ky}.json')
            return loc_ho_so(_doc_json(f), pv, _doc_json(fk)) if fk and fk.is_file() else None
        return _doc_json(f) if bm in pv.bm else None
    return None
