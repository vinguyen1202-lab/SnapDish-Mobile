export const RECEIPT_SERVICE='https://snapdish-receipt-ai.onrender.com';
const sdkURL='https://www.gstatic.com/firebasejs/13.4.0/';
export function createCloudAuth({request=fetch,load=()=>Promise.all([import(sdkURL+'firebase-app.js'),import(sdkURL+'firebase-auth.js')])}={}){
 let auth,sdk,initializing,mode='loading',message='Connecting automatically…',user=null;const listeners=new Set();
 function update(next,msg){mode=next;message=msg;user=auth?.currentUser||null;for(const callback of listeners)callback(snapshot())}
 function snapshot(){return {mode,message,guest:mode==='guest',member:mode==='member',enabled:mode==='guest'||mode==='member',name:mode==='member'?(user?.displayName||'Google account'):''}}
 function subscribe(fn){listeners.add(fn);fn(snapshot());return ()=>listeners.delete(fn)}
 async function initialize(){
  if(initializing)return initializing;
  initializing=(async()=>{
   update('loading','Connecting automatically…');
   try{
    const response=await request(RECEIPT_SERVICE+'/auth-config',{method:'GET',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(60000)});
    if(!response.ok)throw Error('Authentication service unavailable.');
    const config=await response.json();
    if(!config.enabled){update('beta','Private beta access is available. Automatic guest access has not been enabled yet.');return snapshot()}
    const [app,authSDK]=await load();sdk=authSDK;auth=sdk.getAuth(app.initializeApp(config.config,'snapdish-mobile-auth'));
    await auth.authStateReady();
    if(!auth.currentUser)await sdk.signInAnonymously(auth);
    await auth.currentUser.getIdToken();
    update(auth.currentUser.isAnonymous?'guest':'member',auth.currentUser.isAnonymous?'Guest access ready. No code required.':'Signed in. AI receipt access ready.');
   }catch{update('error','Automatic connection unavailable. You can retry or use standard recognition.')}
   return snapshot();
  })();return initializing;
 }
 async function getToken(){await initialize();if(!auth?.currentUser||!snapshot().enabled)return '';return auth.currentUser.getIdToken()}
 async function signInGoogle(){
  if(!auth||!sdk||!snapshot().enabled)throw Error('Guest connection is not ready.');
  try{await sdk.signInWithPopup(auth,new sdk.GoogleAuthProvider());await auth.currentUser.getIdToken();update('member','Signed in with Google. Your pantry remains on this device.')}
  catch{throw Error('Google sign-in did not finish. Stay in guest mode or try again in Safari.')}
 }
 async function signOut(){
  if(!auth||!sdk)return;await sdk.signOut(auth);await sdk.signInAnonymously(auth);await auth.currentUser.getIdToken();update('guest','Signed out. Guest access ready.');
 }
 async function deleteIdentity(){if(!auth?.currentUser||!sdk)throw Error('No active AI identity. Connect first to manage an existing session.');try{await sdk.deleteUser(auth.currentUser);initializing=null;update('disabled','AI identity deleted. Cloud receipt recognition is disconnected.');return true}catch{throw Error('Could not delete the AI identity. Reauthenticate if required, then try again; your data has not been cleared.')}}
 async function retry(){if(mode==='loading')return initialize();if(auth&&sdk){try{if(!auth.currentUser)await sdk.signInAnonymously(auth);await auth.currentUser.getIdToken();update(auth.currentUser.isAnonymous?'guest':'member','AI receipt access ready.');return snapshot()}catch{update('error','Automatic connection unavailable. Try again.');return snapshot()}}initializing=null;return initialize()}
 return {initialize,getToken,signInGoogle,signOut,deleteIdentity,retry,subscribe,snapshot};
}
