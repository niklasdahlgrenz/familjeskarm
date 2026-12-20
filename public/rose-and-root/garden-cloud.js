'use strict';
(function(){
 const SERVICE_URL=location.origin+'/api/rose-and-root';
 const TIMEOUT=20_000;
 let pending=false,queued=null,chain=Promise.resolve(),lastWrite=0;

 function config(){return window.EMAIL_REMINDERS?.get?.()||null;}
 function canEdit(){return Boolean(config()?.accessKey);}
 async function request(method,body=null,authenticated=false){
  const owner=config(),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),TIMEOUT);
  const headers={'Content-Type':'application/json'};
  if(authenticated){if(!owner)throw Error('Connect the owner key in garden settings before editing the shared garden.');headers['X-Rose-Reminder-Key']=owner.accessKey;}
  try{
   const response=await fetch(`${SERVICE_URL}/garden`,{method,headers,body:body==null?null:JSON.stringify(body),signal:controller.signal,cache:'no-store'});
   let result={};try{result=await response.json();}catch{}
   if(response.status===404&&method==='GET')return null;
   if(!response.ok)throw Error(result.error||`Garden service returned ${response.status}.`);
   return result;
  }catch(error){if(error.name==='AbortError')throw Error('The shared garden took too long to respond.');if(error instanceof TypeError)throw Error('The shared garden could not be reached. Check your connection.');throw error;}finally{clearTimeout(timer);}
 }
 async function load(){return request('GET');}
 function save(garden){
  queued=structuredClone(garden);pending=true;
  chain=chain.catch(()=>{}).then(async()=>{
   while(queued){const next=queued;queued=null,pause=Math.max(0,1100-(Date.now()-lastWrite));if(pause)await new Promise(resolve=>setTimeout(resolve,pause));await request('PUT',{garden:next},true);lastWrite=Date.now();}
   pending=false;
  }).catch(error=>{pending=false;throw error;});
  return chain;
 }
 function hasPending(){return pending;}
 window.GARDEN_CLOUD={load,save,canEdit,hasPending};
})();
