"""Optional localhost service for the bundled synthetic data only."""
import json,os,time
from pathlib import Path
import networkx as nx
from scipy.stats import ks_2samp
from fastapi import FastAPI,HTTPException,Query,Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel,Field
from prometheus_client import Counter,Gauge,Histogram,generate_latest,CONTENT_TYPE_LATEST
import httpx
app=FastAPI(title='SentinelX synthetic sandbox')
app.add_middleware(CORSMiddleware,allow_origins=['http://localhost:5173','http://127.0.0.1:5173'],allow_methods=['GET','POST'],allow_headers=['Content-Type'])
folder=Path(__file__).resolve().parents[1]/'models'
model=json.loads((folder/'forest.json').read_text())
sh=json.loads((folder/'shap.json').read_text())
requests=Counter('api_requests_total','Requests')
latency=Histogram('api_request_duration_seconds','Time per request')
processed=Counter('transactions_processed_total','Scored records')
alerts=Counter('fraud_alerts_total','Alerts')
distance=Gauge('data_drift_score','Most recent amount KS')
@app.middleware('http')
async def timing(request,call_next):
 requests.inc()
 with latency.time():return await call_next(request)
@app.get('/metrics')
def metrics():return Response(generate_latest(),media_type=CONTENT_TYPE_LATEST)
@app.get('/api/health')
def health():return {'mode':'synthetic','version':'RF 1.0'}
class Input(BaseModel):
 amount:float=Field(ge=0,allow_inf_nan=False)
 step:int=Field(ge=0)
 category:str=Field(max_length=80)
 customer:str=Field(max_length=80)
 merchant:str=Field(max_length=80)
history={}
records=[]
graph=nx.Graph()
@app.post('/api/predict')
def predict(t:Input):
 past=[x for x in history.get(t.customer,[]) if x.step<t.step]
 recent=[x.amount for x in past if x.step>=t.step-7]
 v=[t.amount,t.step,len(recent),t.amount*len(recent)/sum(recent) if sum(recent) else 1,int(all(x.merchant!=t.merchant for x in past))]+[int(t.category==k) for k in model['cats']]
 r=0
 for tree in model['trees']:
  i=0
  while tree[i][0]>=0:
   f,z,l,h,_=tree[i]
   i=l if v[f]<=z else h
  r+=tree[i][4]*100/len(model['trees'])
 processed.inc()
 if r>=model['threshold']:alerts.inc()
 return dict(score=r,suspicious=r>=model['threshold'],features=v)
for i,(d,c,_,_,_,m,_,k,v,y) in enumerate(model['rows']):
 t=Input(amount=v,step=d,category=k,customer=c,merchant=m)
 key=f'TX-{100001+i}'
 records.append(dict(id=key,**t.model_dump(),**predict(t),label=y))
 history.setdefault(c,[]).append(t)
 graph.add_edges_from([(c,key),(key,m)])
def get(key):
 if key not in graph or not key.startswith('TX-'):raise HTTPException(404,'Unknown transaction')
 return records[int(key[3:])-100001]
@app.post('/api/predict/batch')
def batch(rows:list[Input]):
 if len(rows)>1000:raise HTTPException(413,'Max 1000')
 return [predict(t) for t in rows]
@app.get('/api/transactions')
def transactions(offset:int=Query(0,ge=0),limit:int=Query(50,ge=1,le=500)):return records[offset:offset+limit]
@app.get('/api/alerts')
def flagged(offset:int=Query(0,ge=0)):return [r for r in reversed(records) if r['suspicious']][offset:offset+50]
@app.get('/api/dashboard/summary')
def summary():return dict(total=len(records),alerts=sum(x['suspicious'] for x in records))
app.get('/api/transactions/{key}')(get)
app.get('/api/investigate/{key}')(get)
@app.get('/api/investigate/{key}/graph')
def links(key:str):
 get(key)
 return list(nx.ego_graph(graph,key,radius=2).edges())
@app.get('/api/investigate/{key}/timeline')
def timeline(key:str):
 t=get(key)
 return [x for x in records if x['merchant']==t['merchant'] or x['customer']==t['customer']]
@app.get('/api/explain/{key}')
def explain(key:str):
 get(key)
 return dict(base=sh['base'],shap_points=sh['values'][int(key[3:])-100001])
@app.get('/api/drift')
@app.post('/api/drift/analyze')
def drift(split:int=Query(120,ge=1,le=179)):
 a,b=([x['amount'] for x in records if (x['step']<split)==v] for v in [True,False])
 result=ks_2samp(a,b)
 distance.set(result.statistic)
 return dict(split=split,statistic=float(result.statistic),p_value=float(result.pvalue))
@app.get('/api/models/metrics')
def performance():
 from sklearn.metrics import classification_report,average_precision_score,roc_auc_score
 data=records[model['b']:]
 y=[t['label'] for t in data]
 s=[t['score'] for t in data]
 return dict(report=classification_report(y,[int(x['suspicious']) for x in data],output_dict=True),average_precision=average_precision_score(y,s),roc_auc=roc_auc_score(y,s))
@app.get('/api/models/versions')
def versions():return [health()]
class Question(BaseModel):
 key:str
 topic:str=Field(pattern='^(summary|drivers|history|drift)$')
@app.post('/api/assistant/chat')
def assistant(q:Question):
 t=get(q.key)
 token=os.getenv('GEMINI_API_KEY')
 name=os.getenv('GEMINI_MODEL')
 if not token or not name:raise HTTPException(503,'Gemini not configured')
 evidence=dict(topic=q.topic,amount=t['amount'],category=t['category'],score=t['score'],history7=t['features'][2],ratio=t['features'][3],newMerchant=t['features'][4],drift=drift(120),contributions=dict(zip(['amount','step','count7','ratio','newMerchant']+model['cats'],explain(q.key)['shap_points'])))
 prompt='Summarize synthetic evidence for an investigator. Address the topic in 100 words. Include limits and next checks. No guilt, payment decisions or probability claims. Contributions in score points. '+json.dumps(evidence)
 try:
  response=httpx.post(f'https://generativelanguage.googleapis.com/v1beta/models/{name}:generateContent',headers={'x-goog-api-key':token},json={'contents':[{'parts':[{'text':prompt}]}]},timeout=25)
  response.raise_for_status()
  return {'answer':response.json()['candidates'][0]['content']['parts'][0]['text']}
 except Exception:raise HTTPException(502,'Assistant unavailable')
