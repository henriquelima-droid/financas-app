/* Camada Google do app: login, Google Sheets, pasta oculta no Drive (dados do app),
   fotos, downloads, biometria (WebAuthn) e notificações.
   Expõe window.claude.use(...) com a mesma interface que o protótipo usava. */
(()=>{
const SCOPES='https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.appdata openid email profile';
const SHEETS='https://sheets.googleapis.com/v4/spreadsheets/';
const DRIVE='https://www.googleapis.com/drive/v3/files',UPLOAD='https://www.googleapis.com/upload/drive/v3/files';
const DATA_NAME='financas-dados.json';
const ls={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}},del:k=>{try{localStorage.removeItem(k)}catch(e){}}};
const clientId=()=>(window.FIN_CONFIG&&FIN_CONFIG.clientId)||ls.get('fin-client')||'';
let token=null,exp=0,tc=null;
try{const t=JSON.parse(sessionStorage.getItem('fin-tok')||'null');if(t&&t.exp>Date.now()+60000){token=t.token;exp=t.exp}}catch(e){}

const waitGis=()=>new Promise((r,j)=>{let n=0;const f=()=>window.google&&google.accounts&&google.accounts.oauth2?r():++n>150?j({code:'server_unavailable',message:'gis'}):setTimeout(f,100);f()});
async function login(){
  await waitGis();
  if(!tc)tc=google.accounts.oauth2.initTokenClient({client_id:clientId(),scope:SCOPES,callback:()=>{}});
  return new Promise((res,rej)=>{
    tc.callback=r=>{if(r.error)return rej({code:'needs_reauth',message:r.error});
      token=r.access_token;exp=Date.now()+(Number(r.expires_in||3600)-60)*1000;
      try{sessionStorage.setItem('fin-tok',JSON.stringify({token,exp}))}catch(e){}
      ls.set('fin-logged','1');res(token)};
    tc.error_callback=e=>rej({code:'needs_reauth',message:e&&e.type});
    const hint=ls.get('fin-email');tc.requestAccessToken(hint?{hint,prompt:''}:{});
  });
}
async function api(url,opt={}){
  if(!token||exp<Date.now())throw{code:'needs_reauth',message:'token'};
  let r;try{r=await fetch(url,{...opt,headers:{Authorization:'Bearer '+token,...(opt.body&&typeof opt.body==='string'?{'Content-Type':'application/json'}:{}),...(opt.headers||{})}})}
  catch(e){throw{code:'server_unavailable',retryable:true,message:String(e)}}
  if(r.status===401){token=null;try{sessionStorage.removeItem('fin-tok')}catch(e){}throw{code:'needs_reauth',message:'401'}}
  if(r.status===403)throw{code:'blocked_by_policy',message:await r.text()};
  if(r.status===404)throw{code:'not_found',message:await r.text()};
  if(r.status===400)throw{code:'tool_error',message:await r.text()};
  if(r.status>=500||r.status===429)throw{code:'server_unavailable',retryable:true};
  if(!r.ok)throw{code:'tool_error',message:String(r.status)};
  const ct=r.headers.get('content-type')||'';return ct.includes('json')?r.json():r.text();
}

/* ---- Google Sheets (mesma interface do conector) ---- */
const watchers=new Map();const key=i=>JSON.stringify(i);
async function get(input){const j=await api(SHEETS+encodeURIComponent(input.spreadsheetId)+'/values/'+encodeURIComponent(input.range)+'?valueRenderOption=FORMATTED_VALUE');return{payload:{range:j.range,values:j.values||[]}}}
async function run(w){try{const res=await get(w.input);w.handlers.forEach(h=>h({type:'data',result:res}))}catch(e){w.handlers.forEach(h=>h({type:'error',error:e}))}}
const mcp=Object.freeze({
  watchTool(server,tool,input,handler,opts){const k=key(input);let w=watchers.get(k);
    if(!w){w={input,handlers:new Set()};watchers.set(k,w);w.timer=setInterval(()=>{if(!document.hidden)run(w)},Math.max(30000,(opts&&opts.refetchInterval)||90000))}
    w.handlers.add(handler);run(w);return()=>w.handlers.delete(handler)},
  async invalidate(server,tool,input){for(const [k,w] of watchers)if(!input||k===key(input))run(w)},
  async callTool(server,tool,input){
    if(tool==='get_values')return get(input);
    if(tool==='update_values'){const j=await api(SHEETS+encodeURIComponent(input.spreadsheetId)+'/values/'+encodeURIComponent(input.range)+'?valueInputOption=RAW',{method:'PUT',body:JSON.stringify({range:input.range,majorDimension:'ROWS',values:input.values})});return{payload:j}}
    throw{code:'bad_request',message:tool}}
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&token)for(const w of watchers.values())run(w)});

/* ---- dados do app: um JSON na pasta oculta do app no Drive ---- */
let dataId=null,data={},loaded=false,saveT=null;const subs=[];
try{data=JSON.parse(ls.get('fin-data')||'{}')}catch(e){}
async function loadData(){
  try{const q=await api(DRIVE+'?spaces=appDataFolder&fields=files(id,name)&q='+encodeURIComponent("name='"+DATA_NAME+"'"));
    if(q.files&&q.files.length){dataId=q.files[0].id;const t=await api(DRIVE+'/'+dataId+'?alt=media');data=typeof t==='string'?JSON.parse(t||'{}'):t}
    loaded=true;ls.set('fin-data',JSON.stringify(data));emit(false)}
  catch(e){emit(true)}
}
function emit(cache){for(const s of subs)s.cb(snap(s.path,cache))}
const snap=(p,cache)=>({exists:data[p]!=null,data:()=>data[p],metadata:{fromCache:!!cache}});
async function saveData(){
  ls.set('fin-data',JSON.stringify(data));const body=JSON.stringify(data);
  if(dataId){await api(UPLOAD+'/'+dataId+'?uploadType=media',{method:'PATCH',body});return}
  const b='fin'+Math.random().toString(36).slice(2);
  const mp=`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({name:DATA_NAME,parents:['appDataFolder']})}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--`;
  const j=await api(UPLOAD+'?uploadType=multipart&fields=id',{method:'POST',body:mp,headers:{'Content-Type':'multipart/related; boundary='+b}});dataId=j.id;
}
const db=Object.freeze({doc(path){return Object.freeze({
  onSnapshot(cb,err){const s={path,cb};subs.push(s);setTimeout(()=>cb(snap(path,!loaded)),0);return()=>subs.splice(subs.indexOf(s),1)},
  get:async()=>snap(path,!loaded),
  set(obj){data[path]=obj;ls.set('fin-data',JSON.stringify(data));clearTimeout(saveT);
    return new Promise((res,rej)=>{saveT=setTimeout(()=>saveData().then(res,rej),700)})}})}});

/* ---- fotos: comprimidas e guardadas junto dos dados do app ---- */
const assets=Object.freeze({async upload(file){
  if(!/^image\//.test(file.type))throw{code:'unsupported_type'};
  const img=await createImageBitmap(file);const sc=Math.min(1,1000/Math.max(img.width,img.height));
  const c=document.createElement('canvas');c.width=Math.round(img.width*sc);c.height=Math.round(img.height*sc);c.getContext('2d').drawImage(img,0,0,c.width,c.height);
  return{id:'img'+Date.now(),url:c.toDataURL('image/jpeg',.72)}}});

/* ---- downloads ---- */
const downloads=Object.freeze({async save({filename,data:d}){const b=d instanceof Blob?d:new Blob([d]);const u=URL.createObjectURL(b);const a=document.createElement('a');a.href=u;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);return{status:'saved'}}});

/* ---- biometria (WebAuthn local) ---- */
const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))),unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const rnd=()=>crypto.getRandomValues(new Uint8Array(32));
async function bioAvailable(){try{return !!(window.PublicKeyCredential&&await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())}catch(e){return false}}
async function bioRegister(name){const c=await navigator.credentials.create({publicKey:{challenge:rnd(),rp:{name:'Finanças da família'},user:{id:rnd(),name:ls.get('fin-email')||'usuario',displayName:name||'Você'},
  pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],authenticatorSelection:{authenticatorAttachment:'platform',userVerification:'required',residentKey:'discouraged'},timeout:60000}});ls.set('fin-bio',b64(c.rawId))}
async function bioUnlock(){const id=ls.get('fin-bio');if(!id)return false;try{const a=await navigator.credentials.get({publicKey:{challenge:rnd(),allowCredentials:[{type:'public-key',id:unb64(id)}],userVerification:'required',timeout:60000}});return !!a}catch(e){return false}}

/* ---- notificações ---- */
const notif=()=>('Notification' in window)?Notification.permission:'denied';
async function notify(title,body){try{const r=await navigator.serviceWorker.ready;await r.showNotification(title,{body,icon:'img/icon-192.png',badge:'img/icon-192.png',tag:'fin-venc'})}catch(e){try{new Notification(title,{body,icon:'img/icon-192.png'})}catch(e2){}}}

/* ---- tela de entrada ---- */
let readyRes;const ready=new Promise(r=>readyRes=r);
const css=`#gate{position:fixed;inset:0;z-index:120;background:radial-gradient(circle at 50% 28%,#14251D,#0B0B0A 70%);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:28px;text-align:center;font-family:Inter,system-ui,sans-serif}
#gate img{width:112px;height:112px;border-radius:26px;box-shadow:0 0 0 1px rgba(201,165,92,.6),0 14px 44px rgba(0,0,0,.55)}
#gate h1{font-family:Manrope,Inter,sans-serif;font-weight:800;font-size:26px;margin:6px 0 0}#gate p{color:rgba(255,255,255,.72);margin:0;max-width:340px;font-size:14px}
#gate button{min-height:50px;border-radius:999px;padding:0 24px;font-weight:700;font-size:15px;background:#C9A55C;color:#0B0B0A;border:0;cursor:pointer;width:100%;max-width:320px}
#gate input{width:100%;max-width:320px;min-height:48px;border-radius:12px;border:1px solid rgba(201,165,92,.5);background:rgba(255,255,255,.06);color:#fff;padding:0 12px;font-size:16px}
#gate .err{color:#F0A29C;font-size:13px}`;
function gate(html){let g=document.getElementById('gate');if(!g){const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);g=document.createElement('div');g.id='gate';document.body.appendChild(g)}
  g.innerHTML='<img src="img/icon-192.png" alt=""><h1>Finanças da família</h1>'+html;return g}
const close=()=>{const g=document.getElementById('gate');if(g)g.remove()};
async function profile(){try{const u=await api('https://www.googleapis.com/oauth2/v3/userinfo');ls.set('fin-name',u.given_name||u.name||'');ls.set('fin-email',u.email||'')}catch(e){}}
function telaClient(){const g=gate('<p>Falta configurar o acesso ao Google deste app. Cole o Client ID do Google (veja o guia no README).</p><input id="gci" placeholder="xxxx.apps.googleusercontent.com"><button id="gcb">Salvar</button>');
  g.querySelector('#gcb').onclick=()=>{const v=g.querySelector('#gci').value.trim();if(v.endsWith('.apps.googleusercontent.com')){ls.set('fin-client',v);fluxo()}}}
function telaLogin(msg){const nome=ls.get('fin-name');const g=gate(`<p>${nome?'Continue como '+nome.replace(/[<>&]/g,'')+'.':'Entre com a conta Google onde está a sua planilha.'}</p>${msg?'<p class="err">'+msg+'</p>':''}<button id="glb">${nome?'Continuar':'Entrar com Google'}</button>`);
  g.querySelector('#glb').onclick=async()=>{try{await login();await profile();fluxo()}catch(e){telaLogin('Não deu certo. Tente de novo.')}}}
function telaSheet(msg){const g=gate(`<p>Cole o link da sua planilha de forecast (Google Sheets).</p>${msg?'<p class="err">'+msg+'</p>':''}<input id="gsi" placeholder="https://docs.google.com/spreadsheets/d/..."><button id="gsb">Conectar planilha</button>`);
  g.querySelector('#gsb').onclick=async()=>{const m=/\/d\/([\w-]{20,})/.exec(g.querySelector('#gsi').value)||/^([\w-]{30,})$/.exec(g.querySelector('#gsi').value.trim());
    if(!m)return telaSheet('Link não reconhecido.');
    try{await get({spreadsheetId:m[1],range:"'Controle Mensal'!C1:D2"});ls.set('fin-sheet',m[1]);fluxo()}catch(e){telaSheet(e.code==='needs_reauth'?'Sessão expirou, entre de novo.':'Não consegui abrir essa planilha com esta conta (ou falta a aba Controle Mensal).')}}}
async function fluxo(){
  if(!clientId())return telaClient();
  if(!token||exp<Date.now())return telaLogin();
  if(!ls.get('fin-name'))await profile();
  if(!ls.get('fin-sheet'))return telaSheet();
  close();loadData();readyRes();
}
document.addEventListener('DOMContentLoaded',fluxo);

window.claude={use:async n=>{await ready;return({mcp,db,assets,downloads})[n]||null}};
window.FIN={ready,login:async()=>{await login();for(const w of watchers.values())run(w);if(!loaded)loadData()},
  logout(){try{if(token&&window.google)google.accounts.oauth2.revoke(token,()=>{})}catch(e){}token=null;try{sessionStorage.removeItem('fin-tok')}catch(e){}['fin-logged','fin-name','fin-email','fin-raw','fin-data'].forEach(ls.del);location.reload()},
  changeSheet(){ls.del('fin-sheet');ls.del('fin-raw');location.reload()},
  sheetId:()=>ls.get('fin-sheet')||'',profile:()=>({name:ls.get('fin-name')||'',email:ls.get('fin-email')||''}),
  bioAvailable,bioRegister,bioUnlock,bioOn:()=>!!ls.get('fin-bio'),bioOff:()=>ls.del('fin-bio'),
  notif,askNotif:async()=>{try{await Notification.requestPermission()}catch(e){}},notify};
})();
