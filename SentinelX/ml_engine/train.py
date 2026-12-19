import numpy as np, pandas as pd, json
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import *
rng=np.random.default_rng(14)
cats=['transportation','food','health','shopping','travel','services','entertainment']
rows=[]
for day in range(180):
 for i in range(int(61+12*np.sin(day*.4)+rng.integers(0,28))):
  c=int(rng.integers(320))
  f=rng.random()<.046
  k=int(rng.integers(7))
  m=int(rng.integers(8)) if f or rng.random()<.32 else c%8
  amt=rng.lognormal(3.4+k*.11+(day>=120)*.22+f*2.25,.72)
  rows.append([day,'C%04d'%c,c%7,'U','000','M%03d'%(10*k+m),'000',cats[k],round(amt,2),int(f)])
df=pd.DataFrame(rows,columns='step customer age gender zipcodeOri merchant zipMerchant category amount fraud'.split())
df.tail(300).to_csv('datasets/sample.csv',index=False)
def features(df):
 hist={}
 out=[]
 for d,g in df.groupby('step'):
  for t in g.itertuples():
   h=hist.setdefault(t.customer,[])
   a=[x for x in h if x.step>=d-7]
   out.append([t.amount,d,len(a),t.amount/np.mean([x.amount for x in a]) if a else 1,int(all(x.merchant!=t.merchant for x in h))]+[int(t.category==k) for k in cats])
  for t in g.itertuples():hist[t.customer].append(t)
 return np.array(out)
X=features(df)
y=df.fraud
a,b=[sum(df.step<v) for v in [100,120]]
rf=RandomForestClassifier(n_estimators=32,max_depth=7,min_samples_leaf=5,class_weight='balanced',random_state=17).fit(X[:a],y[:a])
s=rf.predict_proba(X[a:b])[:,1]
threshold=int(max(range(20,96),key=lambda k:f1_score(y[a:b],s>=k/100)))
def tree(t):
 return [[int(f),round(v,8),int(l),int(r),round(p[0,1]/p.sum(),8)] for f,v,l,r,p in zip(t.feature,t.threshold,t.children_left,t.children_right,t.value)]
json.dump(dict(cats=cats,rows=rows,a=a,b=b,threshold=threshold,trees=[tree(t.tree_) for t in rf.estimators_],importance=rf.feature_importances_.tolist()),open('models/forest.json','w'))
print(a,b,threshold,classification_report(y[b:],rf.predict_proba(X[b:])[:,1]>=threshold/100))
import shap
vals=shap.TreeExplainer(rf)(X)
json.dump(dict(base=float(vals.base_values[0,1]),values=np.round(vals.values[:,:,1]*100,3).tolist()),open('models/shap.json','w'))
