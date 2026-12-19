import model from '../models/forest.json'
import explanations from '../models/shap.json'
export const {trees,threshold,importance,cats}=model
export const names=['Amount','Simulation day','7-day count','Amount / recent mean','Unseen merchant',...cats]
export const levels=['Low','Medium','High','Critical'], colors=['#26c6a0','#ffc061','#ff8855','#ff5775']
export const sum=(t:T[])=>t.reduce((a,b)=>a+b.amount,0)
export type T={id:string,c:string,m:string,d:number,k:string,amount:number,y:number,r:number,x:number[],sh?:number[]}
export const flag=(t:T)=>t.r>=threshold
export const level=(t:T)=>+(t.r>=40)+ +(t.r>=70)+ +(t.r>=90)
export function score(x:number[],explain=false){
 let r=0,sh=x.map(()=>0)
 for(let tree of trees){
 let i=0
 while(tree[i][0]>=0){
 let [f,v,l,h,p]=tree[i]; i=x[f]<=v?l:h
 if(explain)sh[f]+=(tree[i][4]-p)*100/trees.length
 }
 r+=tree[i][4]*100/trees.length
 }
 return {r,sh:explain?sh:undefined}
}
export function prepare(rows:any[][],seed=false){
 const hist=new Map<string,T[]>()
 return rows.map(([d,c,,, ,m,,k,amount,y],i)=>{
 let h=hist.get(c)||[],past=h.filter(t=>t.d<d),a=past.filter(t=>t.d>=d-7)
 let x=[amount,d,a.length,a.length&&sum(a)?amount*a.length/sum(a):1,+!past.some(t=>t.m==m),...cats.map(z=>+(k===z))]
 let t={id:'TX-'+(100001+i),c,m,d,k,amount,y,x,...score(x),sh:seed?explanations.values[i]:undefined}
 h.push(t);hist.set(c,h);return t
 })
}
export const demo=prepare(model.rows,true)
export const pct=(x:number)=>isFinite(x)?(100*x).toFixed(1)+'%':'—'
export const rate=(a:T[])=>a.filter(flag).length/a.length
export function stats(a:T[]){
 let tp=0,tn=0,fp=0,fn=0
 a.forEach(t=>{if(t.y===1)flag(t)?tp++:fn++;if(t.y===0)flag(t)?fp++:tn++})
 return {tp,tn,fp,fn,Recall:pct(tp/(tp+fn)),Precision:pct(tp/(tp+fp)),Accuracy:pct((tp+tn)/(tp+tn+fp+fn)),F1:pct(2*tp/(2*tp+fn+fp)),FPR:pct(fp/(fp+tn)),FNR:pct(fn/(fn+tp))}
}
export function ks(a:T[],b:T[]){
 let x=a.map(t=>t.amount).sort((a,b)=>a-b),y=b.map(t=>t.amount).sort((a,b)=>a-b),i=0,j=0,z=0
 while(i<x.length||j<y.length){
 let v=Math.min(x[i]??Infinity,y[j]??Infinity)
 while(x[i]<=v)i++
 while(y[j]<=v)j++
 z=Math.max(z,Math.abs(i/x.length-j/y.length))
 }
 return z
}
export function days(a:T[]){
 const map=new Map<number,T[]>()
 for(let t of a){if(!map.has(t.d))map.set(t.d,[]);map.get(t.d)!.push(t)}
 return Array.from(map,([day,x])=>({day,Total:sum(x),High:x.filter(t=>t.r>=70).length,Volume:x.length,Alerts:x.filter(flag).length,Average:+(sum(x)/x.length).toFixed(1),Rate:+(rate(x)*100).toFixed(2)}))
}
