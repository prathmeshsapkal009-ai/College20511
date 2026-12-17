import tempfile
import unittest
from pathlib import Path
from fastapi.testclient import TestClient
import api

class WorkspaceTests(unittest.TestCase):
    def test_ocr_row_parser(self):
        data = {
            'text': ['Part', 'No', 'Qty', 'SKF', '6205-2RS', '4'],
            'conf': ['96', '96', '95', '94', '98', '97'],
            'left': [10, 48, 260, 10, 70, 260],
            'top': [10, 10, 10, 48, 48, 48],
            'height': [18, 18, 18, 18, 18, 18],
        }
        rows, warnings = api.rows_from_ocr(data)
        self.assertFalse(warnings)
        self.assertEqual(rows[0]['model'], '6205-2RS')
        self.assertEqual(rows[0]['n'], 4)
        self.assertGreaterEqual(rows[0]['confidence'], 90)

    def test_inventory(self):
        with tempfile.TemporaryDirectory() as tmp:
            api.db = Path(tmp)/'test.db'
            api.init()
            c=TestClient(api.app)
            payload=c.get('/workspace').json()
            self.assertEqual(len(payload['state']['inv']),500)
            self.assertEqual(c.put('/workspace',json=payload).status_code,200)
            self.assertEqual(c.put('/workspace',json=payload).status_code,409)
            payload=c.get('/workspace').json()
            payload['state']['inv'][50]['r']=1000
            self.assertEqual(c.put('/workspace',json=payload).status_code,422)
            self.assertEqual(len([e for e in c.get('/graph/6205-2RS').json() if e['relation']=='STOCKS']),3)
