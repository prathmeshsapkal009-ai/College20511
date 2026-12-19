from fastapi.testclient import TestClient
from backend.main import app
client=TestClient(app)
for path in ['health','dashboard/summary','transactions','alerts','investigate/TX-100001/graph','explain/TX-100001','drift','models/metrics']:
 r=client.get('/api/'+path)
 assert r.status_code==200,(path,r.text)
for key in ['TX-100001','TX-113520','TX-110101']:
 a=client.get('/api/transactions/'+key).json()
 b=client.get('/api/explain/'+key).json()
 assert abs(b['base']*100+sum(b['shap_points'])-a['score'])<0.01
assert client.get('/metrics').status_code==200
print('OK')
