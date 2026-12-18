import os
import tempfile
from contextlib import contextmanager
import unittest
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
import api
import cv2
import numpy as np


@contextmanager
def local_client():
    # Never use a configured Supabase project or the developer's local database.
    with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, SPARELINK_SETUP_PASSWORD=""):
        with patch.object(api, "db", api.Database(Path(tmp) / "test.db")), TestClient(api.app) as client:
            yield client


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

    def test_part_label_needs_no_quantity(self):
        data = {
            'text': ['SKF', '6205-2RS'],
            'conf': ['94', '98'],
            'left': [10, 70], 'top': [10, 10], 'height': [18, 18],
        }
        rows = api.labels_from_ocr(data)
        self.assertEqual([row['model'] for row in rows], ['6205-2RS'])
        self.assertNotIn('n', rows[0])

    def test_label_upload_uses_label_parser(self):
        with local_client() as client:
            login = client.post('/auth/login', json={'email': 'manager@sparelink.local', 'password': 'ChangeMe!123'}).json()
            image = cv2.imencode('.png', np.full((60, 180, 3), 255, np.uint8))[1].tobytes()
            data = {'text': ['SKF', '6205-2RS'], 'conf': ['94', '98'], 'left': [10, 70], 'top': [10, 10], 'height': [18, 18]}
            with patch('api.pytesseract.get_languages', return_value=['eng']), patch('api.pytesseract.image_to_data', return_value=data):
                response = client.post('/scan/ocr', headers={'Authorization': 'Bearer ' + login['token']},
                    data={'mode': 'label', 'language': 'eng'}, files={'image': ('part.png', image, 'image/png')})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()['rows'][0]['model'], '6205-2RS')

    def test_inventory(self):
        with local_client() as c:
            self.assertEqual(c.get('/health').json()['database'], 'sqlite')
            self.assertEqual(c.get('/workspace').status_code, 401)
            manager = c.post('/auth/login', json={
                'email': 'manager@sparelink.local', 'password': 'ChangeMe!123'
            }).json()
            manager_headers = {'Authorization': 'Bearer ' + manager['token']}
            self.assertEqual(c.post('/auth/password', json={
                'current_password': 'wrong-password', 'new_password': 'ChangedPassword!1'
            }, headers=manager_headers).status_code, 401)
            self.assertEqual(c.post('/auth/password', json={
                'current_password': 'ChangeMe!123', 'new_password': 'ChangedPassword!1'
            }, headers=manager_headers).status_code, 200)
            payload=c.get('/workspace', headers=manager_headers).json()
            self.assertEqual(len(payload['state']['inv']),500)
            self.assertEqual(c.put('/workspace',json={'revision': payload['revision'], 'state': payload['state']}, headers=manager_headers).status_code,200)
            self.assertEqual(c.put('/workspace',json={'revision': payload['revision'], 'state': payload['state']}, headers=manager_headers).status_code,409)
            payload=c.get('/workspace', headers=manager_headers).json()
            payload['state']['inv'][50]['price']=999999
            self.assertEqual(c.put('/workspace',json={'revision': payload['revision'], 'state': payload['state']}, headers=manager_headers).status_code,403)
            self.assertEqual(len([e for e in c.get('/graph/6205-2RS', headers=manager_headers).json() if e['relation']=='STOCKS']),3)

            supplier = c.post('/auth/login', json={
                'email': 'supplier@sparelink.local', 'password': 'ChangeMe!123'
            }).json()
            supplier_headers = {'Authorization': 'Bearer ' + supplier['token']}
            confirmation = c.post('/stock/confirm', json={'inventory_ids': [50]}, headers=supplier_headers)
            self.assertEqual(confirmation.status_code, 200)
            self.assertEqual(confirmation.json()['count'], 1)
            self.assertEqual(c.post('/stock/confirm', json={'inventory_ids': [0]}, headers=supplier_headers).status_code, 403)

    def test_onboarding_and_company_restrictions(self):
        with local_client() as c:
            result = c.post('/auth/register', json={
                'email': 'new@example.com', 'password': 'SecurePassword!1',
                'business_name': 'New Supplier', 'role': 'Supplier'
            })
            self.assertEqual(result.status_code, 200)
            supplier = {'Authorization': 'Bearer ' + result.json()['token']}
            submitted = c.post('/supplier/onboarding', headers=supplier,
                data={'registration': 'REG-123', 'address': 'Nagpur', 'latitude': '21.1', 'longitude': '79.1'},
                files={'document': ('registration.pdf', b'%PDF-1.4 example', 'application/pdf')})
            self.assertEqual(submitted.status_code, 200)
            index = result.json()['account']['businessIndex']
            self.assertEqual(c.get(f'/supplier/{index}/document', headers=supplier).content, b'%PDF-1.4 example')
            state = c.get('/workspace', headers=supplier).json()
            state['state']['biz'][index]['status'] = 'Verified'
            self.assertEqual(c.put('/workspace', json=state, headers=supplier).status_code, 403)
            admin = c.post('/auth/login', json={'email': 'admin@sparelink.local', 'password': 'ChangeMe!123'}).json()
            admin_headers = {'Authorization': 'Bearer ' + admin['token']}
            self.assertEqual(c.post(f'/supplier/{index}/verify', json={'status': 'Verified'}, headers=supplier).status_code, 403)
            self.assertEqual(c.post(f'/supplier/{index}/verify', json={'status': 'Verified'}, headers=admin_headers).status_code, 200)
