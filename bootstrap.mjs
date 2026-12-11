import {createMobileApi,makeCatalogRequest} from './mobile-api.mjs';
import {createCloudAuth} from './cloud-auth.mjs';
const nativeFetch=window.fetch.bind(window);
let cap=window.Capacitor,nativeHttp;
if(cap?.isNativePlatform?.()){
 try{const native=await import('./native-http.mjs');cap=native.Capacitor;nativeHttp=native.CapacitorHttp}catch{console.warn('Native HTTP bundle missing; product lookup may fail. Rebuild native assets.')}
}
window.snapDishNativeLocalOnly=!!cap?.isNativePlatform?.();
if(!window.snapDishNativeLocalOnly)window.snapDishCloudAuth=createCloudAuth({request:nativeFetch});
window.snapDishMobileApi=createMobileApi({request:makeCatalogRequest(nativeFetch,cap,nativeHttp)});
const script=document.createElement('script');script.src='./app.js';document.body.append(script);
if('serviceWorker' in navigator&&!window.Capacitor?.isNativePlatform?.()&&(location.protocol==='https:'||['localhost','127.0.0.1'].includes(location.hostname))){
 let previousController=navigator.serviceWorker.controller;
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(previousController&&navigator.serviceWorker.controller!==previousController){const banner=document.getElementById('updateNotice');if(banner)banner.hidden=false}previousController=navigator.serviceWorker.controller});
 document.getElementById('reloadUpdate')?.addEventListener('click',()=>{if(window.confirm('Refresh now? Save any unsaved changes first.'))location.reload()});
 navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
