'use strict';
(function(){
 const MAX_HISTORY=8,MAX_PHOTO_BYTES=4_000_000,TIMEOUT=45_000;
 let garden=null,messages=[],selectedPlant='',photoData='',busy=false,returnFocus=null;
 const panel=document.getElementById('rooty-panel'),launcher=document.getElementById('rooty-launcher');
 const closeButton=document.getElementById('rooty-close'),plantSelect=document.getElementById('rooty-plant');
 const conversation=document.getElementById('rooty-conversation'),form=document.getElementById('rooty-form');
 const input=document.getElementById('rooty-input'),photoInput=document.getElementById('rooty-photo');
 const photoPreview=document.getElementById('rooty-photo-preview'),submit=document.getElementById('rooty-submit');

 function serviceConfig(){return window.EMAIL_REMINDERS?.get?.()||null;}
 function setOpen(open){
  if(open){returnFocus=document.activeElement;panel.hidden=false;requestAnimationFrame(()=>panel.classList.add('open'));launcher.setAttribute('aria-expanded','true');refreshPlants();setTimeout(()=>input.focus(),180);}
  else{panel.classList.remove('open');panel.hidden=true;launcher.setAttribute('aria-expanded','false');if(returnFocus?.isConnected)returnFocus.focus();}
 }
 function refreshPlants(){
  if(!garden)return;
  const available=Boolean(serviceConfig());launcher.hidden=!available;if(!available&&!panel.hidden)setOpen(false);
  const plants=garden.getPlants(),wanted=selectedPlant&&plants.some(p=>p.id===selectedPlant)?selectedPlant:'';
  plantSelect.replaceChildren(new Option('My whole garden',''),...plants.map(p=>new Option(p.name,p.id)));
  plantSelect.value=wanted;selectedPlant=wanted;
 }
 function emptyState(){
  conversation.replaceChildren();
  const wrap=document.createElement('div');wrap.className='rooty-welcome';
  const mark=document.createElement('span');mark.className='rooty-mark';mark.textContent='❧';mark.setAttribute('aria-hidden','true');
  const title=document.createElement('h3');title.textContent=selectedPlant?`Let’s look at ${plantSelect.selectedOptions[0]?.textContent||'this plant'}.`:'Hello, I’m Ruthy.';
  const copy=document.createElement('p');copy.textContent=selectedPlant?'I can use this plant’s care notes and history. Add a photo if something is easier to show.':'Ask about one leafy friend or your whole garden. I can use the care details already saved here.';
  const prompts=document.createElement('div');prompts.className='rooty-prompts';
  const ideas=selectedPlant?['What should I check first?','Help with yellow leaves','Read the recent care history']:['What needs attention today?','Help me understand a whoopsie','Which plants need similar care?'];
  for(const idea of ideas){const button=document.createElement('button');button.type='button';button.textContent=idea;button.addEventListener('click',()=>{input.value=idea;input.focus();});prompts.append(button);}
  wrap.append(mark,title,copy,prompts);conversation.append(wrap);
 }
 function addMessage(role,text,sources=[]){
  conversation.querySelector('.rooty-welcome')?.remove();
  const article=document.createElement('article');article.className=`rooty-message ${role}`;
  const label=document.createElement('strong');label.textContent=role==='user'?'You':'Ruthy';
  const body=document.createElement('div');body.className='rooty-message-text';body.textContent=text;
  article.append(label,body);
  if(sources.length){
   const sourceWrap=document.createElement('div');sourceWrap.className='rooty-sources';
   const sourceLabel=document.createElement('span');sourceLabel.textContent='Sources';sourceWrap.append(sourceLabel);
   for(const source of sources.slice(0,5)){const link=document.createElement('a');link.href=source.url;link.target='_blank';link.rel='noopener';link.textContent=source.title||new URL(source.url).hostname;sourceWrap.append(link);}
   article.append(sourceWrap);
  }
  conversation.append(article);conversation.scrollTop=conversation.scrollHeight;return article;
 }
 function addThinking(){
  conversation.querySelector('.rooty-welcome')?.remove();
  const article=document.createElement('article');article.className='rooty-message assistant rooty-thinking';article.setAttribute('aria-label','Ruthy is thinking');
  const label=document.createElement('strong');label.textContent='Ruthy';
  const lines=document.createElement('div');lines.className='rooty-thinking-lines';lines.innerHTML='<i></i><i></i><i></i>';
  article.append(label,lines);conversation.append(article);conversation.scrollTop=conversation.scrollHeight;return article;
 }
 function showPhoto(name){
  photoPreview.replaceChildren();
  if(!photoData){photoPreview.hidden=true;return;}
  const image=document.createElement('img');image.src=photoData;image.alt='Photo ready to send to Ruthy';
  const copy=document.createElement('span');copy.textContent=name||'Plant photo attached';
  const remove=document.createElement('button');remove.type='button';remove.textContent='Remove';remove.addEventListener('click',clearPhoto);
  photoPreview.append(image,copy,remove);photoPreview.hidden=false;
 }
 function clearPhoto(){photoData='';photoInput.value='';showPhoto('');}
 async function preparePhoto(file){
  if(!file)return clearPhoto();
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Choose a JPG, PNG, or WebP photo.');
  if(file.size>15*1024*1024)throw Error('Choose a photo smaller than 15 MB.');
  const bitmap=await createImageBitmap(file),scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const context=canvas.getContext('2d');context.fillStyle='#f8f5ed';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  const result=canvas.toDataURL('image/jpeg',.72);if(result.length>MAX_PHOTO_BYTES)throw Error('That photo is still too large. Try a smaller image.');
  photoData=result;showPhoto(file.name);
 }
 async function ask(message,history,context,image){
  const config=serviceConfig();if(!config)throw Error('Open garden settings and connect the private reminder service first. Ruthy uses the same private connection.');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),TIMEOUT);
  try{
   const response=await fetch(config.apiUrl.replace(/\/+$/,'')+'/chat',{method:'POST',headers:{'Content-Type':'application/json','X-Rose-Reminder-Key':config.accessKey},body:JSON.stringify({message,history,context,image}),signal:controller.signal});
   let result={};try{result=await response.json();}catch{}
   if(!response.ok)throw Error(result.error||`Ruthy returned ${response.status}.`);
   if(!result.answer)throw Error('Ruthy did not return an answer.');
   return result;
  }catch(error){if(error.name==='AbortError')throw Error('Ruthy took too long to answer. Please try again.');if(error instanceof TypeError)throw Error('Ruthy could not reach the garden service. Check your connection.');throw error;}finally{clearTimeout(timer);}
 }
 async function suggestProfile(name,catalog){
  const config=serviceConfig();if(!config)throw Error('Open garden settings and connect the private reminder service first. Ruthy uses the same private connection.');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),TIMEOUT);
  try{
   const response=await fetch(config.apiUrl.replace(/\/+$/,'')+'/plant-profile',{method:'POST',headers:{'Content-Type':'application/json','X-Rose-Reminder-Key':config.accessKey},body:JSON.stringify({name,catalog}),signal:controller.signal});
   let result={};try{result=await response.json();}catch{}
   if(!response.ok)throw Error(result.error||`Ruthy returned ${response.status}.`);
   return result;
  }catch(error){if(error.name==='AbortError')throw Error('Ruthy took too long to find a profile. Please try again.');if(error instanceof TypeError)throw Error('Ruthy could not reach the garden service. Check your connection.');throw error;}finally{clearTimeout(timer);}
 }
 async function send(){
  const message=input.value.trim();if(!message||busy)return;
  if(message.length>2000){addMessage('assistant','Please keep each question under 2,000 characters.');return;}
  busy=true;submit.disabled=true;input.disabled=true;photoInput.disabled=true;
  const history=messages.slice(-MAX_HISTORY),image=photoData||null;messages.push({role:'user',content:message});addMessage('user',message);input.value='';clearPhoto();
  const thinking=addThinking();
  try{
   const result=await ask(message,history,garden.getContext(selectedPlant),image);thinking.remove();messages.push({role:'assistant',content:result.answer});addMessage('assistant',result.answer,result.sources||[]);
  }catch(error){thinking.remove();addMessage('assistant',error.message||'Something went wrong. Please try again.');}
  finally{busy=false;submit.disabled=false;input.disabled=false;photoInput.disabled=false;input.focus();}
 }
 function reset(){messages=[];clearPhoto();emptyState();}
 function init(callbacks){
  garden=callbacks;refreshPlants();emptyState();
  launcher.addEventListener('click',()=>setOpen(panel.hidden));closeButton.addEventListener('click',()=>setOpen(false));
  plantSelect.addEventListener('change',()=>{selectedPlant=plantSelect.value;reset();});
  photoInput.addEventListener('change',async()=>{try{await preparePhoto(photoInput.files[0]);}catch(error){clearPhoto();callbacks.notify(error.message);}});
  form.addEventListener('submit',event=>{event.preventDefault();send();});
  input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();form.requestSubmit();}});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!panel.hidden)setOpen(false);});
 }
 function open(plantId=''){selectedPlant=plantId||'';refreshPlants();reset();setOpen(true);}
 window.ROOTY={init,open,refresh:refreshPlants,suggestProfile};
})();
