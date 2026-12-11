import {lookupBarcode} from './product.mjs';
import {findLocalRecipes,browseLocalRecipes,weeklyLocalRecipes} from './recipes.mjs';
import {createOnlineRecipes} from './online-recipes.mjs';
const result=(status,data)=>({ok:status>=200&&status<300,status,json:async()=>data});
export function createMobileApi({request=globalThis.fetch?.bind(globalThis)}={}){
 const browseOnline=createOnlineRecipes(request);
 return async (path,options={})=>{
 try{
 const b=options.body?JSON.parse(options.body):{};
 if(path==='/api/status')return result(200,{mode:'demo',cloudEnabled:false});
 if(path==='/api/weekly-local')return result(200,weeklyLocalRecipes(b));
 if(path==='/api/plan')return result(200,findLocalRecipes(b));
 if(path==='/api/online-recipes'){try{return result(200,await browseOnline(b))}catch(e){const local=browseLocalRecipes(b);return result(200,{...local,sourceProvider:'Offline fallback',fallbackReason:String(e.message||'Online source unavailable').slice(0,200)})}}
 if(path==='/api/grocery'&&b.action==='lookup')return result(200,await lookupBarcode(b.code,request));
 if(path==='/api/grocery'&&b.action==='state')return result(200,{active:false,pending:0});
 throw Error('This feature is not available in the standalone mobile build.');
 }catch(e){return result(400,{error:String(e.message||'Request failed').slice(0,300)})}
 };
}
export function makeCatalogRequest(browserFetch,capacitor,nativeHttp=capacitor?.Plugins?.CapacitorHttp){
 return async (url,options)=>{
 if(capacitor?.isNativePlatform?.()&&nativeHttp){
 const d=await nativeHttp.get({url,headers:options.headers,connectTimeout:10000,readTimeout:10000,disableRedirects:true,responseType:'json'});
 return result(d.status,typeof d.data==='string'?JSON.parse(d.data):d.data);
 }
 return browserFetch(url,options);
 };
}
