'use strict';
(function(){
 const KEY='rose-and-root-email-v1';
 const OLD_RECIPIENT='r9@hotmail.com';
 const CURRENT_RECIPIENT='r9@hotmail.com.au';
 const TIMEOUT=10000;
 function cleanUrl(value){const url=String(value||'').trim().replace(/\/+$/,'');if(!url)throw Error('Add the reminder service URL.');let parsed;try{parsed=new URL(url);}catch{throw Error('Use a valid reminder service URL.');}if(parsed.protocol!=='https:'&&!(parsed.protocol==='http:'&&['localhost','127.0.0.1'].includes(parsed.hostname)))throw Error('The reminder service must use HTTPS.');return url;}
 function normalize(config){const next={apiUrl:cleanUrl(config.apiUrl),accessKey:String(config.accessKey||'').trim(),recipient:String(config.recipient||'').trim().toLowerCase(),timeZone:String(config.timeZone||'Europe/Stockholm').trim(),sendTime:String(config.sendTime||'09:00').trim()};if(next.accessKey.length<16)throw Error('The reminder key must be at least 16 characters.');if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.recipient)||next.recipient.length>254)throw Error('Add a valid reminder email address.');if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(next.sendTime))throw Error('Choose a valid email time.');try{new Intl.DateTimeFormat('en',{timeZone:next.timeZone}).format();}catch{throw Error('Choose a valid time zone.');}return next;}
 function read(){try{const value=JSON.parse(localStorage.getItem(KEY)||'null');if(!value)return null;if(String(value.recipient||'').trim().toLowerCase()===OLD_RECIPIENT){value.recipient=CURRENT_RECIPIENT;localStorage.setItem(KEY,JSON.stringify(value));}return normalize(value);}catch{return null;}}
 function save(config){const next=normalize(config);localStorage.setItem(KEY,JSON.stringify(next));return next;}
 function clear(){localStorage.removeItem(KEY);}
 async function request(path,options={},config=read()){
  if(!config)throw Error('Connect email reminders in garden settings first.');config=normalize(config);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),TIMEOUT);
  try{
   const response=await fetch(cleanUrl(config.apiUrl)+path,{...options,headers:{'Content-Type':'application/json','X-Rose-Reminder-Key':config.accessKey,...options.headers},signal:controller.signal});
   let body={};try{body=await response.json();}catch{}
   if(!response.ok)throw Error(body.error||`Reminder service returned ${response.status}.`);
   return body;
  }catch(error){if(error.name==='AbortError')throw Error('The reminder service took too long to respond.');if(error instanceof TypeError)throw Error('Could not reach the reminder service. Check its URL and allowed website origin.');throw error;}finally{clearTimeout(timer);}
 }
 async function test(config){return request('/health',{},config);}
 async function schedule(reminder){return request('/reminders',{method:'POST',body:JSON.stringify(reminder)});}
 async function cancel(id){return request(`/reminders/${encodeURIComponent(id)}`,{method:'DELETE'});}
 async function status(id){return request(`/reminders/${encodeURIComponent(id)}`);}
 window.EMAIL_REMINDERS={get:read,validate:normalize,save,clear,test,schedule,cancel,status};
})();
