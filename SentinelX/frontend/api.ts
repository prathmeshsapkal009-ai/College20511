export const endpoint=import.meta.env.VITE_API_URL
export async function api(path:string,body?:object){
 const r=await fetch(endpoint+'/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
 if(!r.ok)throw Error('Service unavailable')
 return r.json()
}
