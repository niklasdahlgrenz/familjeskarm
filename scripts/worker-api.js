// /api/ics?id=<feed id> – hämtar en kalender server-side. Kräver Supabase-token; RLS avgör åtkomst.
const SB_URL='__SB_URL__', SB_KEY='__SB_KEY__';
const ALLOWED=[/(^|\.)icloud\.com$/i,/^calendar\.google\.com$/i,/^outlook\.office365\.com$/i,/^outlook\.live\.com$/i,/(^|\.)personalkollen\.se$/i];
const J=(m,s)=>new Response(JSON.stringify({error:m}),{status:s,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const ICS_UA='Mozilla/5.0 (compatible; Familjeskarm/1.1; +https://familjeskarm.rose-and-root-reminders.workers.dev) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const allowedHost=h=>ALLOWED.some(x=>x.test(h));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const MAX_ICS=8*1024*1024; // tak för en kalenderfil (även efter uppackning), så att ett jättesvar inte kan fylla Workerns minne
const tooLarge=()=>Object.assign(new Error('too large'),{name:'TooLarge'});
async function readCapped(res,max){
  if(Number(res.headers.get('Content-Length'))>max) throw tooLarge();
  if(!res.body) return new Uint8Array(0);
  const reader=res.body.getReader(), chunks=[]; let n=0;
  for(;;){ const {done,value}=await reader.read(); if(done) break; n+=value.length; if(n>max){ try{ await reader.cancel(); }catch{} throw tooLarge(); } chunks.push(value); }
  const out=new Uint8Array(n); let o=0; for(const c of chunks){ out.set(c,o); o+=c.length; } return out;
}
const sha256hex=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
// Hämtar med egna redirects (bara inom tillåtna värdar), timeout och omförsök med backoff vid nätverksfel/5xx/429.
async function fetchIcs(src){
  let last='';
  for(let attempt=0;attempt<3;attempt++){
    if(attempt) await sleep(attempt===1?500:1500);
    try{
      let url=src, up;
      for(let hop=0;;hop++){
        up=await fetch(url.toString(),{headers:{'User-Agent':ICS_UA,'Accept':'text/calendar, text/plain;q=0.9, */*;q=0.8','Accept-Language':'sv-SE,sv;q=0.9,en;q=0.5'},redirect:'manual',signal:AbortSignal.timeout(10000)});
        if(up.status<300||up.status>=400) break;
        const loc=up.headers.get('Location'); if(!loc||hop>=4) return {status:502,error:'redirect loop'};
        url=new URL(loc,url); if(url.protocol!=='https:'||!allowedHost(url.hostname)) return {status:403,error:'redirect to '+url.hostname+' not allowed'};
      }
      if(!up.ok){ last='upstream '+up.status; if(up.status>=500||up.status===429||up.status===408) continue; return {status:up.status===404||up.status===410?404:502,error:last,final:true}; }
      let buf=await readCapped(up,MAX_ICS);
      if(buf[0]===0x1f&&buf[1]===0x8b) buf=await readCapped(new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))),MAX_ICS);
      const body=new TextDecoder().decode(buf);
      if(!/BEGIN:VCALENDAR/.test(body)){ last='not ics'; continue; }
      return {body};
    }catch(e){
      if(e&&e.name==='TooLarge') return {status:502,error:'too large',final:true}; // ingen idé att försöka igen
      last=(e&&e.name==='TimeoutError')?'timeout':'network '+(e&&e.name||'error');
    }
  }
  return {status:502,error:last};
}
async function ics(req,u,ctx){
  if(req.method!=='GET') return new Response(null,{status:405,headers:{Allow:'GET'}});
  const auth=req.headers.get('Authorization')||''; const id=u.searchParams.get('id')||'';
  if(!/^Bearer \S+$/.test(auth)) return J('unauthorized',401);
  if(!/^[0-9a-f-]{36}$/i.test(id)) return J('bad id',400);
  const r=await fetch(`${SB_URL}/rest/v1/calendar_feeds?id=eq.${id}&select=url`,{headers:{apikey:SB_KEY,Authorization:auth}});
  if(r.status===401||r.status===403) return J('unauthorized',401);
  if(!r.ok) return J('lookup failed',502);
  const rows=await r.json(); if(!rows.length) return J('not found',404);
  let src; try{ src=new URL(rows[0].url.trim().replace(/^webcal:/i,'https:')); }catch{ return J('bad url',400); }
  if(src.protocol!=='https:'||!allowedHost(src.hostname)) return J('host not allowed',403);
  // Schemakällor (Personalkollen) ändras sällan: 20 min färskt. Allt sparas 7 dygn som reserv (stale-if-error).
  const ttl=/personalkollen\.se$/i.test(src.hostname)?20*60e3:2*60e3;
  // Nyckeln bygger på länkens innehåll (inte dess längd), så en ändrad länk aldrig får den gamla länkens kopia.
  const key=new Request('https://ics-cache.familjeskarm.internal/v4/'+id+'/'+(await sha256hex(src.toString())).slice(0,32));
  const cache=caches.default; const hit=await cache.match(key);
  const hitAt=hit?Number(hit.headers.get('X-Fetched-At'))||0:0;
  const out=(body,at,extra={})=>new Response(body,{headers:{'Content-Type':'text/calendar; charset=utf-8','Cache-Control':'private, no-store','X-Ics-Fetched-At':String(at),...extra}});
  if(hit&&Date.now()-hitAt<ttl) return out(hit.body,hitAt,{'X-Ics-Cache':'hit'});
  const res=await fetchIcs(src);
  if(res.body){
    const now=Date.now();
    ctx.waitUntil(cache.put(key,new Response(res.body,{headers:{'Content-Type':'text/calendar; charset=utf-8','Cache-Control':'public, max-age=604800','X-Fetched-At':String(now)}})));
    return out(res.body,now,{'X-Ics-Cache':'miss'});
  }
  console.log(JSON.stringify({ics:'fail',feed:id,host:src.hostname,error:res.error,stale:!!hit}));
  if(hit&&!res.final) return out(hit.body,hitAt,{'X-Ics-Cache':'stale','X-Ics-Error':res.error});
  return J(res.error,res.status||502);
}

// Västtrafik Planera Resa v4. Endast serverhemligheter; inga exempelavgångar.
const VT_BASE='https://ext-api.vasttrafik.se/pr/v4';
let vtToken=null, vtStop=null;
const vtJson = body => new Response(JSON.stringify(body), {headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
async function vtFetch(url, options={}) {
  return fetch(url,{...options,signal:AbortSignal.timeout(10000)});
}
async function vtAccess(env) {
  if(vtToken && vtToken.client===env.VASTTRAFIK_CLIENT_ID && vtToken.expires>Date.now()) return vtToken.value;
  const r=await vtFetch('https://ext-api.vasttrafik.se/token',{method:'POST',headers:{Authorization:'Basic '+btoa(env.VASTTRAFIK_CLIENT_ID+':'+env.VASTTRAFIK_CLIENT_SECRET),'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials'});
  if(!r.ok) throw new Error('token');
  const d=await r.json(); if(!d.access_token) throw new Error('token');
  vtToken={client:env.VASTTRAFIK_CLIENT_ID,value:d.access_token,expires:Date.now()+Math.max(0,Number(d.expires_in||300)-60)*1000};
  return vtToken.value;
}
async function vtGet(path,env) {
  let token=await vtAccess(env);
  let r=await vtFetch(VT_BASE+path,{headers:{Authorization:'Bearer '+token,Accept:'application/json'}});
  if(r.status===401){ vtToken=null; token=await vtAccess(env); r=await vtFetch(VT_BASE+path,{headers:{Authorization:'Bearer '+token,Accept:'application/json'}}); }
  if(!r.ok) throw new Error('upstream');
  return r.json();
}
async function vtStopGid(env) {
  if(env.VASTTRAFIK_STOP_GID){if(!/^9021\d{12}$/.test(env.VASTTRAFIK_STOP_GID)) throw new Error('stop'); return env.VASTTRAFIK_STOP_GID;}
  if(vtStop) return vtStop;
  const d=await vtGet('/locations/by-text?q=Lackareb%C3%A4ck&types=stoparea&limit=20&latitude=57.665&longitude=12.012',env);
  const candidates=(d.results||[]).filter(x=>/^9021\d{12}$/.test(x.gid)&&/^Lackarebäck(?:,|$)/i.test(x.name||''));
  // Prioritera exakt hållplatsnamn i Mölndal; annars närmast hemorten. Inga hållplatslägen filtreras bort.
  candidates.sort((a,b)=>Number(/Mölndal/i.test(b.name))-Number(/Mölndal/i.test(a.name))||((a.latitude-57.665)**2+(a.longitude-12.012)**2)-((b.latitude-57.665)**2+(b.longitude-12.012)**2));
  if(!candidates.length) throw new Error('stop'); vtStop=candidates[0].gid; return vtStop;
}
const vtColor=(s,f)=>/^#?[0-9a-f]{6}$/i.test(s||'')?'#'+s.replace('#',''):f;
async function departures(req,env,ctx) {
  if(req.method!=='GET') return new Response(null,{status:405,headers:{Allow:'GET'}});
  if(!env.VASTTRAFIK_CLIENT_ID||!env.VASTTRAFIK_CLIENT_SECRET) return vtJson({status:'unconfigured',stop:'Lackarebäck',departures:[]});
  try {
    const gid=await vtStopGid(env);
    const key=new Request('https://departures-cache.familjeskarm.internal/v1/'+gid);
    const cached=await caches.default.match(key); if(cached) return vtJson(await cached.json());
    const d=await vtGet('/stop-areas/'+gid+'/departures?timeSpanInMinutes=120&maxDeparturesPerLineAndDirection=2&limit=12',env);
    if(!Array.isArray(d.results)) throw new Error('shape');
    const rows=d.results.map(x=>{const j=x.serviceJourney||{},l=j.line||{};return {
      line:l.shortName||l.designation||l.name||'–',destination:j.direction||'Okänd destination',
      background:vtColor(l.backgroundColor,'#475569'),foreground:vtColor(l.foregroundColor,'#ffffff'),
      planned:x.plannedTime,estimated:x.estimatedTime||null,cancelled:!!x.isCancelled,partCancelled:!!x.isPartCancelled,
      platform:x.stopPoint?.platform||'',
    };}).filter(x=>Number.isFinite(Date.parse(x.planned))).sort((a,b)=>Date.parse(a.estimated||a.planned)-Date.parse(b.estimated||b.planned));
    const body={status:'ok',stop:'Lackarebäck',gid,updatedAt:new Date().toISOString(),departures:rows};
    ctx.waitUntil(caches.default.put(key,new Response(JSON.stringify(body),{headers:{'Cache-Control':'public, max-age=30','Content-Type':'application/json'}})).catch(()=>{}));
    return vtJson(body);
  } catch(e) {
    // Logga aldrig tokens eller uppströms svar som kan innehålla hemligheter.
    console.info('Västtrafik kunde inte hämtas:',e.message==='stop'?'hållplats saknas':'tillfälligt fel');
    return vtJson({status:'unavailable',stop:'Lackarebäck',departures:[]});
  }
}

// Same-origin proxy för Rose & Root-tjänsten (delad trädgård, påminnelser och Ask Ruthy).
const RR_UPSTREAM='https://rose-and-root-reminders.rose-and-root-reminders.workers.dev';
const RR_PATHS=/^\/(garden|health|chat|plant-profile|reminders(?:\/[A-Za-z0-9_-]+)?)$/;
const RR_METHODS=new Set(['GET','POST','PUT','DELETE']);
async function roseAndRoot(req,u) {
  const origin=req.headers.get('Origin');
  if(origin && origin!==u.origin) return new Response(JSON.stringify({error:'Forbidden origin'}),{status:403,headers:{'Content-Type':'application/json; charset=utf-8'}});
  if(!RR_METHODS.has(req.method)) return new Response(null,{status:405,headers:{Allow:'GET, POST, PUT, DELETE'}});
  const sub=u.pathname.slice('/api/rose-and-root'.length)||'/';
  if(!RR_PATHS.test(sub)) return new Response(JSON.stringify({error:'Not found'}),{status:404,headers:{'Content-Type':'application/json; charset=utf-8'}});
  const headers={'Accept':'application/json'};
  const ct=req.headers.get('Content-Type'); if(ct) headers['Content-Type']=ct;
  const rk=req.headers.get('X-Rose-Reminder-Key'); if(rk) headers['X-Rose-Reminder-Key']=rk;
  try {
    const up=await fetch(RR_UPSTREAM+sub,{method:req.method,headers,body:(req.method==='GET'||req.method==='DELETE')?undefined:req.body,signal:AbortSignal.timeout(25000)});
    return new Response(up.body,{status:up.status,headers:{'Content-Type':up.headers.get('Content-Type')||'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  } catch {
    return new Response(JSON.stringify({error:'Rose & Root service temporarily unavailable.'}),{status:502,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
  }
}

// /api/health/ingest — tar emot synk från Android Health Connect (t.ex. HC Webhook, Tasker, MacroDroid) eller JSON.
// Autentiseras med personlig 256-bitars token (Bearer, X-Health-Token eller ?token=) via SECURITY DEFINER RPC i Supabase.
const MAX_HEALTH_BODY = 2 * 1024 * 1024;
const hlDayInSe = ts => {
  if (!ts) return '';
  if (typeof ts === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ts.trim())) return ts.trim();
  const d = new Date(ts); if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
};
const hlNum = v => { if (v === '' || v == null || typeof v === 'boolean') return null; const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const hlWeightKg = r => {
  if (r == null) return null;
  if (typeof r === 'number') return r;
  const kg = hlNum(r.weight_kg ?? r.weightKg ?? r.inKilograms ?? r.kilograms); if (kg != null) return kg;
  const lb = hlNum(r.weight_lbs ?? r.inPounds ?? r.pounds); if (lb != null) return lb * 0.45359237;
  const g = hlNum(r.inGrams ?? r.grams); if (g != null) return g / 1000;
  const val = hlNum(r.weight ?? r.value ?? r.mass); if (val == null) return null;
  const u = String(r.unit || '').toLowerCase();
  if (u.includes('lb') || u.includes('pound')) return val * 0.45359237;
  if (u === 'g' || u.includes('gram')) return val / 1000;
  return val > 400 ? val / 1000 : val;
};
const hlSleepMin = s => {
  const dm = hlNum(s.duration_minutes ?? s.durationMinutes ?? s.sleep_min ?? s.sleepMin); if (dm != null) return dm;
  const hr = hlNum(s.sleep_hours ?? s.sleepHours ?? s.hours); if (hr != null) return hr * 60;
  const st = Date.parse(s.start_time ?? s.startTime ?? ''), en = Date.parse(s.end_time ?? s.endTime ?? '');
  if (!Number.isFinite(st) || !Number.isFinite(en) || en <= st) return null;
  if (Array.isArray(s.stages) && s.stages.length) {
    let ms = 0;
    for (const g of s.stages) {
      const k = String(g.stage ?? g.type ?? '').toUpperCase();
      if (k === 'AWAKE' || k === 'AWAKE_IN_BED' || k === 'OUT_OF_BED' || k === '1' || k === '3') continue;
      const gs = Date.parse(g.start_time ?? g.startTime ?? ''), ge = Date.parse(g.end_time ?? g.endTime ?? '');
      if (Number.isFinite(gs) && Number.isFinite(ge) && ge > gs) ms += (ge - gs);
    }
    if (ms > 0) return ms / 60000;
  }
  return (en - st) / 60000;
};
function normalizeHealthIngest(payload) {
  if (!payload || typeof payload !== 'object') return [];
  const byDay = new Map();
  const bucket = day => {
    if (!day) return null;
    let b = byDay.get(day);
    if (!b) { b = { day, steps: 0, hasSteps: false, sleep: 0, hasSleep: false, rhr: [], hr: [], weight: null, wt: -1 }; byDay.set(day, b); }
    return b;
  };
  const flat = Array.isArray(payload) ? payload
    : Array.isArray(payload.days) ? payload.days
    : Array.isArray(payload.records) ? payload.records
    : (payload.day || payload.date || (payload.steps != null && !Array.isArray(payload.steps)) || payload.sleep_min != null || payload.sleep_hours != null || payload.resting_hr != null || payload.weight_kg != null) ? [payload] : [];
  for (const r of flat) {
    if (!r || typeof r !== 'object') continue;
    const b = bucket(hlDayInSe(r.day || r.date || r.time || r.timestamp || new Date().toISOString()));
    if (!b) continue;
    const st = hlNum(r.steps ?? r.step_count); if (st != null && st >= 0 && st <= 250000) { b.steps = Math.round(st); b.hasSteps = true; }
    const sl = hlNum(r.sleep_min ?? r.sleepMin) ?? (hlNum(r.sleep_hours ?? r.sleepHours) != null ? hlNum(r.sleep_hours ?? r.sleepHours) * 60 : null);
    if (sl != null && sl >= 0 && sl <= 1440) { b.sleep = Math.round(sl); b.hasSleep = true; }
    const hr = hlNum(r.resting_hr ?? r.restingHr ?? r.resting_heart_rate ?? r.rhr); if (hr != null && hr >= 25 && hr <= 220) b.rhr.push(hr);
    const w = hlWeightKg(r); if (w != null && w >= 20 && w <= 350) { b.weight = Number(w.toFixed(2)); b.wt = Date.now(); }
  }
  const root = payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data) ? payload.data : payload;
  for (const s of (Array.isArray(root.steps) ? root.steps : Array.isArray(root.StepsRecord) ? root.StepsRecord : [])) {
    const b = bucket(hlDayInSe(s.end_time ?? s.endTime ?? s.start_time ?? s.startTime ?? s.date ?? s.day));
    const c = hlNum(s.count ?? s.steps ?? s.value); if (b && c != null && c >= 0) { b.steps += Math.round(c); b.hasSteps = true; }
  }
  for (const s of (Array.isArray(root.sleep) ? root.sleep : Array.isArray(root.sleep_sessions) ? root.sleep_sessions : Array.isArray(root.SleepSessionRecord) ? root.SleepSessionRecord : [])) {
    const b = bucket(hlDayInSe(s.end_time ?? s.endTime ?? s.date ?? s.day ?? s.start_time ?? s.startTime));
    const m = hlSleepMin(s); if (b && m != null && m > 0 && m <= 1440) { b.sleep += Math.round(m); b.hasSleep = true; }
  }
  for (const h of (Array.isArray(root.resting_heart_rate) ? root.resting_heart_rate : Array.isArray(root.RestingHeartRateRecord) ? root.RestingHeartRateRecord : [])) {
    const b = bucket(hlDayInSe(h.time ?? h.timestamp ?? h.date ?? h.day));
    const v = hlNum(h.beats_per_minute ?? h.beatsPerMinute ?? h.bpm ?? h.value); if (b && v != null && v >= 25 && v <= 220) b.rhr.push(v);
  }
  for (const h of (Array.isArray(root.heart_rate) ? root.heart_rate : Array.isArray(root.HeartRateRecord) ? root.HeartRateRecord : [])) {
    if (Array.isArray(h.samples)) {
      for (const sm of h.samples) {
        const b = bucket(hlDayInSe(sm.time ?? h.start_time ?? h.startTime));
        const v = hlNum(sm.beats_per_minute ?? sm.beatsPerMinute ?? sm.bpm); if (b && v != null && v >= 25 && v <= 220) b.hr.push(v);
      }
    } else {
      const b = bucket(hlDayInSe(h.time ?? h.timestamp ?? h.date ?? h.day));
      const v = hlNum(h.beats_per_minute ?? h.beatsPerMinute ?? h.bpm ?? h.value); if (b && v != null && v >= 25 && v <= 220) b.hr.push(v);
    }
  }
  for (const w of (Array.isArray(root.weight) ? root.weight : Array.isArray(root.WeightRecord) ? root.WeightRecord : [])) {
    const ts = Date.parse(w.time ?? w.timestamp ?? w.date ?? '') || 0;
    const b = bucket(hlDayInSe(w.time ?? w.timestamp ?? w.date ?? w.day));
    const kg = hlWeightKg(w); if (b && kg != null && kg >= 20 && kg <= 350 && ts >= b.wt) { b.weight = Number(kg.toFixed(2)); b.wt = ts; }
  }
  const out = [];
  for (const b of byDay.values()) {
    const row = { day: b.day };
    if (b.hasSteps && b.steps <= 250000) row.steps = Math.round(b.steps);
    if (b.hasSleep && b.sleep <= 1440) row.sleep_min = Math.round(b.sleep);
    if (b.rhr.length) row.resting_hr = Math.round(b.rhr.reduce((a, x) => a + x, 0) / b.rhr.length);
    else if (b.hr.length) { const s = b.hr.slice().sort((a, x) => a - x); row.resting_hr = Math.round(s[Math.floor(s.length * 0.1)]); }
    if (b.weight != null) row.weight_kg = b.weight;
    if (row.steps != null || row.sleep_min != null || row.resting_hr != null || row.weight_kg != null) out.push(row);
  }
  return out.sort((a, b) => a.day.localeCompare(b.day)).slice(-180);
}

async function healthIngest(req, u) {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  const auth = req.headers.get('Authorization') || '';
  const bearer = /^Bearer\s+(\S+)$/i.exec(auth)?.[1] || '';
  const token = (bearer || req.headers.get('X-Health-Token') || u.searchParams.get('token') || '').trim();
  if (!rateLimitOk(req, 'health_ingest', 30, 60000)) return J('rate limit exceeded', 429);
  if (token.length < 24) return J('unauthorized', 401);
  let buf;
  try { buf = await readCapped(req, MAX_HEALTH_BODY); } catch (e) { return J(e?.name === 'TooLarge' ? 'payload too large' : 'bad body', e?.name === 'TooLarge' ? 413 : 400); }
  let body;
  try { body = buf.length ? JSON.parse(new TextDecoder().decode(buf)) : {}; } catch { return J('invalid json', 400); }
  const rows = normalizeHealthIngest(body);
  const src = String(body?.source || body?.app || 'health_connect').slice(0, 60);
  try {
    const r = await fetch(`${SB_URL}/rest/v1/rpc/ingest_health_daily`, {
      method: 'POST',
      headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token, p_rows: rows, p_source: src }),
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      const msg = String(err?.message || err?.error || '');
      if (r.status === 401 || r.status === 403 || /unauthorized|28000/i.test(msg)) return J('unauthorized', 401);
      return J('ingest failed', 502);
    }
    const data = await r.json();
    return new Response(JSON.stringify({ ...data, source: src }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  } catch {
    return J('upstream unavailable', 502);
  }
}

// Enkel per-IP sliding-window rate limiter i Worker-minnet (skyddar webhook-tokens & Gemini-endpoints mot missbruk)
const RL_BUCKETS = new Map();
function rateLimitOk(req, bucket, limit = 25, windowMs = 60000) {
  const ip = (req.headers?.get?.('CF-Connecting-IP') || 'local').slice(0, 64);
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const hits = (RL_BUCKETS.get(key) || []).filter(ts => now - ts < windowMs);
  if (hits.length >= limit) { RL_BUCKETS.set(key, hits); return false; }
  hits.push(now);
  RL_BUCKETS.set(key, hits);
  if (RL_BUCKETS.size > 500) {
    for (const [k, arr] of RL_BUCKETS) {
      if (!arr.length || now - arr[arr.length - 1] >= windowMs) RL_BUCKETS.delete(k);
    }
  }
  return true;
}

// /api/health/coach — valfri live Gemini-AI för hälsomedveten matsedel + vaneexperiment-insikt (på svenska).
// Kräver inloggad Supabase-session (verifieras via RLS på health_profiles) och Cloudflare Worker-hemlighet GEMINI_API_KEY.
async function healthCoach(req, env) {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  if (!rateLimitOk(req, 'ai', 20, 60000)) return J('rate limit exceeded', 429);
  const auth = req.headers.get('Authorization') || '';
  if (!/^Bearer \S+$/.test(auth)) return J('unauthorized', 401);
  if (!env.GEMINI_API_KEY) {
    return new Response(JSON.stringify({ status: 'unconfigured' }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  // Bekräfta att token tillhör hushållet via RLS innan vi anropar Gemini
  const chk = await fetch(`${SB_URL}/rest/v1/health_profiles?select=person&limit=1`, { headers: { apikey: SB_KEY, Authorization: auth }, signal: AbortSignal.timeout(8000) });
  if (!chk.ok) return J('unauthorized', 401);
  const rows = await chk.json().catch(() => []);
  if (!rows.length) return J('unauthorized', 401);

  let input;
  try { input = JSON.parse(new TextDecoder().decode(await readCapped(req, 64 * 1024))); } catch { return J('invalid json', 400); }
  const prompt = [
    'Du är en varm, praktisk svensk hälso- och matlagningscoach för ett hushåll.',
    'Utifrån denna anonymiserade hälsobild (ingen medicinsk diagnos!), svara på SVENSKA i strikt JSON:',
    '{ "coachNote": "2 korta meningar på svenska som väver ihop återhämtning + aktivt 2-veckorsexperiment",',
    '  "meals": [ { "title": "Svensk middagsrätt", "why": "1 kort mening på svenska kopplad till dagsformen", "tags": ["2-3 korta svenska taggar"], "ingredients": ["5-7 svenska matvaror"], "steps": ["3 korta tillagningssteg på svenska"] } ] }',
    'Föreslå exakt 3 praktiska svenska vardagsmiddagar (20–30 min, undvik dubbletter av redan planerade rätter).',
    'Snapshot JSON: ' + JSON.stringify(input),
  ].join('\n');

  try {
    const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const gr = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.7 },
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (!gr.ok) return J('ai upstream error', 502);
    const gd = await gr.json();
    const text = gd?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(text);
    return new Response(JSON.stringify({ status: 'ok', coachNote: String(parsed.coachNote || ''), meals: Array.isArray(parsed.meals) ? parsed.meals.slice(0, 4) : [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  } catch {
    return J('ai response invalid', 502);
  }
}

// /api/kitchen/import — importerar recept från URL (JSON-LD Recipe på ICA/Köket/Arla m.fl., fungerar utan AI-nyckel!)
// eller via valfri Gemini AI för fri text / foto av kokbokssida. Kräver inloggad hushållssession.
const BLOCKED_NET = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[::1\]|.*\.local$|.*\.internal$)/i;
function extractJsonLdRecipe(html) {
  const scripts = [...String(html || '').matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  const findRec = node => {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) { for (const x of node) { const r = findRec(x); if (r) return r; } return null; }
    const t = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
    if (t.some(x => typeof x === 'string' && /^recipe$/i.test(x))) return node;
    if (Array.isArray(node['@graph'])) return findRec(node['@graph']);
    return null;
  };
  for (const m of scripts) {
    try {
      const rec = findRec(JSON.parse(m[1].trim()));
      if (!rec) continue;
      const title = String(rec.name || '').trim();
      const ingredients = (Array.isArray(rec.recipeIngredient) ? rec.recipeIngredient : []).map(x => String(x || '').trim()).filter(Boolean);
      const rawSteps = rec.recipeInstructions;
      const steps = [];
      const pushStep = x => {
        if (!x) return;
        if (typeof x === 'string') { const s = x.trim(); if (s) steps.push(s); return; }
        if (Array.isArray(x)) { x.forEach(pushStep); return; }
        if (x.text) steps.push(String(x.text).trim());
        else if (Array.isArray(x.itemListElement)) x.itemListElement.forEach(pushStep);
      };
      pushStep(rawSteps);
      const img = typeof rec.image === 'string' ? rec.image : Array.isArray(rec.image) ? (typeof rec.image[0] === 'string' ? rec.image[0] : rec.image[0]?.url || '') : rec.image?.url || '';
      if (title && (ingredients.length || steps.length)) return { title, ingredients: ingredients.slice(0, 40), steps: steps.slice(0, 25), image: /^https:\/\//i.test(img) ? img : '' };
    } catch {}
  }
  return null;
}

async function verifyHouseholdAuth(req) {
  const auth = req.headers.get('Authorization') || '';
  if (!/^Bearer \S+$/.test(auth)) return false;
  const chk = await fetch(`${SB_URL}/rest/v1/recipes?select=id&limit=1`, { headers: { apikey: SB_KEY, Authorization: auth }, signal: AbortSignal.timeout(8000) });
  return chk.ok;
}

async function kitchenImport(req, env) {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  if (!rateLimitOk(req, 'ai', 20, 60000)) return J('rate limit exceeded', 429);
  if (!(await verifyHouseholdAuth(req))) return J('unauthorized', 401);
  let body;
  try { body = JSON.parse(new TextDecoder().decode(await readCapped(req, 3 * 1024 * 1024))); } catch { return J('invalid json', 400); }

  if (body?.url) {
    let u;
    try { u = new URL(String(body.url).trim()); } catch { return J('bad url', 400); }
    if (u.protocol !== 'https:' || BLOCKED_NET.test(u.hostname)) return J('url not allowed', 403);
    try {
      const up = await fetch(u.toString(), { headers: { 'User-Agent': ICS_UA, Accept: 'text/html,application/xhtml+xml' }, signal: AbortSignal.timeout(10000) });
      if (!up.ok) return J('could not fetch page', 502);
      const html = new TextDecoder().decode(await readCapped(up, 2 * 1024 * 1024));
      const rec = extractJsonLdRecipe(html);
      if (rec) return new Response(JSON.stringify({ status: 'ok', source: 'jsonld', recipe: rec }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
      if (!env.GEMINI_API_KEY) return new Response(JSON.stringify({ status: 'no_recipe_found' }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
      body.text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 12000);
    } catch { return J('could not fetch page', 502); }
  }

  if (!env.GEMINI_API_KEY) {
    return new Response(JSON.stringify({ status: 'unconfigured' }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  const parts = [{ text: 'Extract a clean Swedish recipe as strict JSON: {"title":"...","ingredients":["..."],"steps":["..."]}. Keep steps concise (3-6 steps).' }];
  if (body?.text) parts.push({ text: String(body.text).slice(0, 12000) });
  if (body?.image && /^data:image\/(jpeg|png|webp);base64,/i.test(body.image)) {
    const [meta, b64] = body.image.split(',');
    parts.push({ inlineData: { mimeType: meta.slice(5, meta.indexOf(';')), data: b64 } });
  }
  try {
    const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const gr = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.3 } }),
      signal: AbortSignal.timeout(25000),
    });
    if (!gr.ok) return J('ai upstream error', 502);
    const gd = await gr.json();
    const parsed = JSON.parse(gd?.candidates?.[0]?.content?.parts?.[0]?.text || '{}');
    return new Response(JSON.stringify({ status: 'ok', source: 'gemini', recipe: { title: String(parsed.title || '').trim(), ingredients: Array.isArray(parsed.ingredients) ? parsed.ingredients : [], steps: Array.isArray(parsed.steps) ? parsed.steps : [], image: '' } }), {
      status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  } catch { return J('ai response invalid', 502); }
}

async function kitchenAi(req, env) {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  if (!rateLimitOk(req, 'ai', 20, 60000)) return J('rate limit exceeded', 429);
  if (!(await verifyHouseholdAuth(req))) return J('unauthorized', 401);
  if (!env.GEMINI_API_KEY) {
    return new Response(JSON.stringify({ status: 'unconfigured' }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  let input;
  try { input = JSON.parse(new TextDecoder().decode(await readCapped(req, 64 * 1024))); } catch { return J('invalid json', 400); }
  const mode = input?.mode === 'fridge' ? 'fridge' : 'week_plan';
  const prompt = mode === 'fridge'
    ? `You are a practical Swedish home cook. Given these ingredients on hand: "${String(input.ingredients || '')}", suggest 3 fast (15-25 min) healthy Swedish dinners in strict JSON: {"meals":[{"title":"...","minutes":20,"tags":["Snabb"],"ingredients":["..."],"steps":["..."]}]}.`
    : `You are a practical Swedish family meal planner. Given open days & busy-evening flags, plan healthy Swedish dinners that share ingredients to reduce food waste. Return strict JSON: {"meals":[{"day":"YYYY-MM-DD","title":"...","minutes":20,"tags":["Snabb"],"ingredients":["..."],"steps":["..."]}]}. Input: ${JSON.stringify(input)}`;
  try {
    const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const gr = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.7 } }),
      signal: AbortSignal.timeout(25000),
    });
    if (!gr.ok) return J('ai upstream error', 502);
    const gd = await gr.json();
    const parsed = JSON.parse(gd?.candidates?.[0]?.content?.parts?.[0]?.text || '{}');
    return new Response(JSON.stringify({ status: 'ok', meals: Array.isArray(parsed.meals) ? parsed.meals.slice(0, 7) : [] }), {
      status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  } catch { return J('ai response invalid', 502); }
}

// /api/home/briefing — lugn 2-meningars svensk Dagskoll för Hem-vyn (väder i Mölndal + dagens schema + kvällens middag)
async function homeBriefing(req, env) {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  if (!rateLimitOk(req, 'ai', 20, 60000)) return J('rate limit exceeded', 429);
  if (!(await verifyHouseholdAuth(req))) return J('unauthorized', 401);
  if (!env.GEMINI_API_KEY) {
    return new Response(JSON.stringify({ status: 'unconfigured' }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  let input;
  try { input = JSON.parse(new TextDecoder().decode(await readCapped(req, 32 * 1024))); } catch { return J('invalid json', 400); }
  const prompt = [
    'Du skriver "Dagskollen" på ett svenskt pars (Hubby & Wifey) väggskärm i Mölndal.',
    'Skriv exakt 2 korta, varma och praktiska meningar på svenska (inga emojis i texten, inget hälsningsord).',
    'Väv naturligt ihop väder/regnrisk, dagens viktigaste hålltider och kvällens planerade middag (eller tips om ingen middag är vald).',
    'Returnera strikt JSON: {"briefing":"..."}',
    'Data: ' + JSON.stringify(input),
  ].join('\n');
  try {
    const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const gr = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.5 } }),
      signal: AbortSignal.timeout(20000),
    });
    if (!gr.ok) return J('ai upstream error', 502);
    const gd = await gr.json();
    const parsed = JSON.parse(gd?.candidates?.[0]?.content?.parts?.[0]?.text || '{}');
    return new Response(JSON.stringify({ status: 'ok', briefing: String(parsed.briefing || '').trim() }), {
      status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  } catch { return J('ai response invalid', 502); }
}
