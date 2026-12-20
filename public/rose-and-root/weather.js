'use strict';

// City-centre coordinates from Open-Meteo's Mölndal geocoding result.
// The household's street address is never stored or sent to the forecast API.
const WEATHER_URL='https://api.open-meteo.com/v1/forecast?latitude=57.6554&longitude=12.01378&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Europe%2FStockholm&forecast_days=3';
const WEATHER_CACHE_KEY='rose-and-root-weather-v1';
const WEATHER_CACHE_AGE=30*60*1000;
let weatherState={status:'loading',days:null,updatedAt:0};
let weatherRequest=null;

function weatherIcon(name){return `<svg class="icon" aria-hidden="true" focusable="false"><use href="assets/${name==='sun'?'icons':'weather-icons'}.svg#${name}"></use></svg>`;}
function weatherCondition(code){
 if(code===0)return {label:'Sunny',icon:'sun'};
 if([1,2].includes(code))return {label:'Partly cloudy',icon:'cloud-sun'};
 if(code===3)return {label:'Cloudy',icon:'cloud'};
 if([45,48].includes(code))return {label:'Foggy',icon:'cloud'};
 if([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(code))return {label:'Rainy',icon:'cloud-rain'};
 if([71,73,75,77,85,86].includes(code))return {label:'Snowy',icon:'cloud-snow'};
 if([95,96,99].includes(code))return {label:'Stormy',icon:'cloud-lightning'};
 return {label:'Mixed skies',icon:'cloud-sun'};
}
function weatherDayLabel(date,index){return index===0?'Today':index===1?'Tomorrow':new Date(date+'T12:00:00Z').toLocaleDateString('en-GB',{weekday:'short',timeZone:'UTC'});}
function weatherTip(days){
 if(days.some(d=>d.low<=5))return {title:'A little chilly outside',text:'Tender balcony plants may need shelter. Check their own cold tolerance before leaving them out.'};
 if(days.some(d=>d.rain>=60))return {title:'Rain may visit the balcony',text:'If any pots live outside, check their drainage and soil before adding water.'};
 if(days.some(d=>d.high>=25))return {title:'A warm spell ahead',text:'Outdoor pots can dry faster in heat. Give the soil a little feel before watering.'};
 return {title:'A gentle garden glance',text:'A nice moment to notice the light and check the soil. Indoor pots still set their own pace.'};
}
function normalizeWeather(data){
 const d=data?.daily,keys=['time','weather_code','temperature_2m_max','temperature_2m_min','precipitation_probability_max'];
 if(data?.timezone!=='Europe/Stockholm'||!d||keys.some(k=>!Array.isArray(d[k])||d[k].length<3))throw Error('Forecast unavailable');
 const days=[0,1,2].map(i=>({date:d.time[i],code:d.weather_code[i],high:d.temperature_2m_max[i],low:d.temperature_2m_min[i],rain:d.precipitation_probability_max[i]}));
 if(days.some(x=>!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||![x.code,x.high,x.low,x.rain].every(Number.isFinite)||x.rain<0||x.rain>100))throw Error('Forecast unavailable');
 const localToday=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 if(days[0].date!==localToday)throw Error('Forecast out of date');
 return days;
}
function weatherWidget(){
 let body='';
 if(weatherState.status==='ready'){
  const tip=weatherTip(weatherState.days);
  body=`<div class="weather-story"><span class="weather-stamp" aria-hidden="true">${weatherIcon(weatherCondition(weatherState.days[0].code).icon)}</span><div><span class="weather-kicker">A LITTLE NOTE FOR YOUR PLANTS</span><h3>${tip.title}</h3><p>${tip.text}</p></div></div><div class="weather-days" aria-label="Three-day Mölndal forecast">${weatherState.days.map((day,i)=>{const condition=weatherCondition(day.code);return `<div class="weather-day"><strong>${weatherDayLabel(day.date,i)}</strong><span class="weather-day-icon" aria-hidden="true">${weatherIcon(condition.icon)}</span><span class="weather-condition">${condition.label}</span><span class="weather-temps"><b>${Math.round(day.high)}°</b><span> / ${Math.round(day.low)}°</span></span><small>Rain chance up to ${Math.round(day.rain)}%</small></div>`;}).join('')}</div>`;
 }else if(weatherState.status==='error'){
  body=`<div class="weather-pause"><span aria-hidden="true">${weatherIcon('cloud')}</span><div><h3>The forecast is taking a little break.</h3><p>Try again when you’re back online. Your plant care notes are still here.</p></div><button type="button" class="btn secondary small" data-weather-retry>Try again</button></div>`;
 }else{
  body=`<div class="weather-pause" role="status"><span aria-hidden="true">${weatherIcon('cloud-sun')}</span><div><h3>Peeking out the window…</h3><p>Getting the next three days around Mölndal.</p></div></div>`;
 }
 return `<section class="weather-widget" id="weather-widget" aria-labelledby="weather-title"><div class="weather-topline"><div><span class="weather-kicker">WINDOWSILL WEATHER · MÖLNDAL</span><h2 id="weather-title">A little look outside.</h2></div><span class="weather-flower" aria-hidden="true">✿</span></div><div class="weather-body">${body}</div><div class="weather-foot"><span>For local planning; check each plant before moving it outdoors.</span><a href="https://open-meteo.com/en/license" target="_blank" rel="noopener">Forecast: Open-Meteo ↗</a></div></section>`;
}
function updateWeatherWidget(){const widget=document.getElementById('weather-widget');if(widget)widget.outerHTML=weatherWidget();}
async function refreshWeather(force=false){
 if(weatherRequest)return weatherRequest;
 if(!force&&weatherState.status==='ready'&&Date.now()-weatherState.updatedAt<WEATHER_CACHE_AGE)return;
 weatherState={status:'loading',days:null,updatedAt:0};updateWeatherWidget();
 weatherRequest=(async()=>{try{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);
  let response;
  try{response=await fetch(WEATHER_URL,{signal:controller.signal});}finally{clearTimeout(timer);}
  if(!response.ok)throw Error('Forecast unavailable');
  const days=normalizeWeather(await response.json());
  weatherState={status:'ready',days,updatedAt:Date.now()};
  try{sessionStorage.setItem(WEATHER_CACHE_KEY,JSON.stringify(weatherState));}catch{}
 }catch{weatherState={status:'error',days:null,updatedAt:0};}finally{weatherRequest=null;updateWeatherWidget();}})();
 return weatherRequest;
}
try{
 const cached=JSON.parse(sessionStorage.getItem(WEATHER_CACHE_KEY));
 if(cached?.status==='ready'&&Date.now()-cached.updatedAt<WEATHER_CACHE_AGE){normalizeWeather({timezone:'Europe/Stockholm',daily:{time:cached.days.map(d=>d.date),weather_code:cached.days.map(d=>d.code),temperature_2m_max:cached.days.map(d=>d.high),temperature_2m_min:cached.days.map(d=>d.low),precipitation_probability_max:cached.days.map(d=>d.rain)}});weatherState=cached;}
}catch{try{sessionStorage.removeItem(WEATHER_CACHE_KEY);}catch{}}
document.addEventListener('click',event=>{if(event.target.closest('[data-weather-retry]'))refreshWeather(true);});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshWeather();});
