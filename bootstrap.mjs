import {createMobileApi,makeCatalogRequest} from './mobile-api.mjs';
import {createCloudAuth} from './cloud-auth.mjs';
const nativeFetch=window.fetch.bind(window);
let cap=window.Capacitor,nativeHttp;
if(cap?.isNativePlatform?.()){
 try{const native=await import('./native-http.mjs');cap=native.Capacitor;nativeHttp=native.CapacitorHttp}catch{console.warn('Native HTTP bundle missing; product lookup may fail. Rebuild native assets.')}
}
window.snapDishCloudAuth=createCloudAuth({request:nativeFetch});
window.snapDishMobileApi=createMobileApi({request:makeCatalogRequest(nativeFetch,cap,nativeHttp)});
const script=document.createElement('script');script.src='./app.js';document.body.append(script);
if('serviceWorker' in navigator&&!window.Capacitor?.isNativePlatform?.()&&(location.protocol==='https:'||['localhost','127.0.0.1'].includes(location.hostname))){
 navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
