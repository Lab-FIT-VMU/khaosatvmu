import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import pham_vi


class PhamViTests(unittest.TestCase):
    def test_managed_mode_requires_proxy_secret(self):
        secret = b'test-secret-only-for-this-unit-test'
        headers = {'X-Audit-Pham-Vi': 'BM:34', 'X-Audit-Quyen': 'nap'}
        with patch.multiple(pham_vi, BAT_BUOC=True, PROXY_SECRET=secret):
            self.assertIsNone(pham_vi.doc(headers))
            self.assertIsNone(pham_vi.doc({**headers, pham_vi.PROXY_HEADER: 'incorrect'}))
            scope = pham_vi.doc({**headers, pham_vi.PROXY_HEADER: secret.decode()})
            self.assertEqual(scope.bm, frozenset({'34'}))
            self.assertFalse(scope.nap)
        with patch.multiple(pham_vi, BAT_BUOC=True, PROXY_SECRET=b''):
            self.assertIsNone(pham_vi.doc(headers))

    def test_only_generated_data_paths_are_served(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.assertEqual(
                pham_vi.duong_dan_du_lieu(root, 'ky/2526_HK2.json'),
                root / 'ky' / '2526_HK2.json',
            )
            self.assertIsNone(pham_vi.duong_dan_du_lieu(root, 'ky/'))
            self.assertIsNone(pham_vi.duong_dan_du_lieu(root, 'debug.json'))

    def test_lecturer_index_refreshes_when_term_is_replaced(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'ky').mkdir()
            term = root / 'ky' / '2526_HK2.json'

            def replace_term(courses):
                updated = term.with_suffix('.tmp')
                updated.write_text(json.dumps({'lop': courses}), encoding='utf-8')
                updated.replace(term)

            lecturer = pham_vi.PhamVi('GV', email='lecturer@example.invalid')
            replace_term([{'email': lecturer.email, 'goc': 'ABC'}, {'email': 'other', 'goc': 'XYZ'}])
            self.assertEqual(pham_vi.hp_duoc_xem(lecturer, root), {'ABC'})
            replace_term([{'email': lecturer.email, 'goc': 'XYZ'}])
            self.assertEqual(pham_vi.hp_duoc_xem(lecturer, root), {'XYZ'})
