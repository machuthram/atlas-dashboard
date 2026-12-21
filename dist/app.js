'use strict';

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iconPaths = {
 home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
 compass:'<circle cx="12" cy="12" r="9"/><path d="m16 8-3 5-5 3 3-5z"/>',
 bookmark:'<path d="M6 3h12v18l-6-4-6 4z"/>',
 pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
 chevron:'<path d="m7 10 5 5 5-5"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
 focus:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2"/>',
 exchange:'<path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4"/>',
 leaf:'<path d="M20 3C8 2 3 8 5 14c2 6 14 6 15-11Z"/><path d="M3 21 15 9"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M7 3v4m10-4v4M8 14h2m4 0h2m-8 3h2"/>',
 check:'<rect x="3" y="3" width="18" height="18" rx="4"/><path d="m7 12 3 3 7-7"/>',
 refresh:'<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>',play:'<path d="m8 4 12 8-12 8Z"/>',pause:'<path d="M8 4v16M16 4v16"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>',search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
 layers:'<path d="m12 3 9 5-9 5-9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>'
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${iconPaths[name] || iconPaths.compass}</svg>`;
function hydrateIcons(root = document) { $$('[data-icon]', root).forEach(el => { el.innerHTML = icon(el.dataset.icon); }); }
const storage = {
 read(key, fallback) { try { return JSON.parse(localStorage.getItem('atlas:' + key)) ?? fallback; } catch { return fallback; } },
 write(key, value) { try { localStorage.setItem('atlas:' + key, JSON.stringify(value)); return true; } catch { return false; } }
};
const defaultLocation = {name:'Paris',country_code:'FR',latitude:48.8566,longitude:2.3522,timezone:'Europe/Paris'};
let place = storage.read('location', defaultLocation);
if (!Number.isFinite(place?.latitude) || !Number.isFinite(place?.longitude)) place = defaultLocation;
let tasks = storage.read('tasks', []); if (!Array.isArray(tasks)) tasks = [];
let saved = storage.read('saved', []); if (!Array.isArray(saved)) saved = [];
let tab = 'recipes', page = 'today', recipeQuery = 'chicken', bookQuery = 'fiction';
let meals = [], books = [], holidays = [], locations = [], quakes = null;
let locationSequence = 0, recipeSequence = 0, bookSequence = 0, rateSequence = 0, holidaySequence = 0;
const serviceStatus = {};
const currencies = ['EUR','INR','USD','GBP','CHF','AUD','CAD','JPY','CNY'];
const inflight = new Map();

function toast(text) { const el = $('#toast'); el.textContent = text; el.classList.add('show'); clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 3200); }
function persist(key, value) { if (!storage.write(key, value)) toast('Browser storage is unavailable. Changes will last for this visit only.'); }
function cacheResult(url, result) {
 try {
  const keys=Object.keys(localStorage).filter(k=>k.startsWith('atlas:cache:'));
  const entries=keys.map(key=>{try{return {key,time:JSON.parse(localStorage.getItem(key))?.time||0};}catch{return {key,time:0};}}).sort((a,b)=>a.time-b.time);
  while(entries.length>=40)localStorage.removeItem(entries.shift().key);
  storage.write('cache:'+url,result);
 } catch { /* API data remains usable when browser storage is full or disabled. */ }
}
function numeric(value, decimals = 0) { return Number.isFinite(value) ? new Intl.NumberFormat('en-GB',{maximumFractionDigits:decimals}).format(value) : '—'; }
function readableDate(value, options = {}) { return new Intl.DateTimeFormat('en-GB', {day:'numeric', month:'short', ...options}).format(new Date(value)); }
function dateKey() { return new Intl.DateTimeFormat('en-CA', {timeZone:place.timezone || 'UTC',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()); }
function stateNote(result) { return `<div class="data-note ${result.stale ? 'stale' : ''}">${result.stale ? 'Saved data · could not refresh' : 'Updated'} ${esc(new Date(result.time).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}))}</div>`; }
function errorHTML(message, retry) { return `<div class="error-state" role="status">${esc(message)}${retry ? `<button data-action="${esc(retry)}">Try again ↻</button>` : ''}</div>`; }
function validPhoto(url) { try { const u = new URL(url); return u.protocol === 'https:' && (u.hostname === 'www.themealdb.com' || u.hostname === 'themealdb.com') ? u.href : ''; } catch { return ''; } }

async function api(kind, params = {}, ttl = 600000, force = false) {
 const url = '/api/data?' + new URLSearchParams({kind,...params});
 const cached = storage.read('cache:' + url, null);
 if (!force && cached && Date.now()-cached.time < ttl) { serviceStatus[kind]={ok:true,time:cached.time};return {...cached,stale:false}; }
 if (inflight.has(url)) return inflight.get(url);
 const request = (async () => {
  const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 28000);
  try {
   const res = await fetch(url,{signal:controller.signal});
   if (!res.ok) throw new Error(res.status === 429 ? 'This source is busy. Please try again shortly.' : 'This source is taking a break. Please try again.');
   const data = await res.json(); const result = {data,time:Date.now(),stale:false};
   if(ttl>0)cacheResult(url,result); serviceStatus[kind] = {ok:true,time:result.time}; return result;
  } catch (error) {
   serviceStatus[kind] = {ok:false};
   if (ttl>0 && cached && Date.now()-cached.time < Math.max(ttl*4,3600000)) return {...cached,stale:true};
   throw error;
  } finally { clearTimeout(timeout); inflight.delete(url); }
 })();
 inflight.set(url,request); return request;
}

function weatherText(code) {
 if (code === 0) return 'Clear skies'; if (code <= 2) return 'Partly cloudy'; if (code === 3) return 'Overcast';
 if ([45,48].includes(code)) return 'Foggy'; if (code >= 51 && code <= 57) return 'Light drizzle';
 if ([61,63,65,66,67,80,81,82].includes(code)) return 'Rainy'; if ([71,73,75,77,85,86].includes(code)) return 'Snowy';
 if (code >= 95) return 'Thunderstorms'; return 'Weather conditions';
}
function weatherSymbol(code) { return code === 0 ? '☀' : code <= 2 ? '⛅' : code <= 48 ? '☁' : [71,73,75,77,85,86].includes(code) ? '❄' : code >= 95 ? 'ϟ' : '☂'; }
function updatePlace() { $('#location-name').textContent = `${place.name}, ${place.country_code || ''}`; $('#weather-place').textContent = place.name; $('#today-date').textContent = new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:place.timezone || 'UTC'}).format(new Date()).toUpperCase(); }
async function loadWeather(force = false) {
 const sequence = ++locationSequence; updatePlace();
 $('#weather-content').innerHTML = '<div class="loading light">Looking at the skies…</div>';
 $('#air-content').innerHTML = '<div class="loading">Checking air quality…</div>';
 const params = {lat:place.latitude,lon:place.longitude};
 await Promise.allSettled([
  (async () => { try {
   const r = await api('weather', params, 600000, force); if (sequence !== locationSequence) return;
   const d = r.data, c = d.current; if (!c || !d.daily?.time || !Number.isFinite(c.temperature_2m)) throw new Error('No weather data');
   if (d.timezone) { place.timezone = d.timezone; storage.write('location',place); updatePlace(); }
   $('#weather-content').innerHTML = `<div class="weather-main"><div><div class="weather-temp">${Math.round(c.temperature_2m)}<span>°</span></div><div class="weather-description">${esc(weatherText(c.weather_code))} · Feels like ${numeric(c.apparent_temperature)}°</div><div class="weather-sub">Wind ${numeric(c.wind_speed_10m)} km/h · Humidity ${numeric(c.relative_humidity_2m)}%</div></div><div class="weather-art ${c.is_day ? '' : 'night'}" aria-hidden="true"><div class="sun-disc"></div>${c.weather_code ? '<div class="cloud"></div>' : ''}</div></div><div class="forecast-row">${d.daily.time.map((day,i) => `<div class="forecast-day"><div class="day">${i === 0 ? 'Today' : readableDate(day+'T12:00:00',{weekday:'short',day:undefined,month:undefined})}</div><div class="forecast-symbol" aria-label="${esc(weatherText(d.daily.weather_code[i]))}">${weatherSymbol(d.daily.weather_code[i])}</div><div class="hi-low">${numeric(d.daily.temperature_2m_max[i])}°<span>${numeric(d.daily.temperature_2m_min[i])}°</span></div></div>`).join('')}</div>${stateNote(r)}`;
  } catch { if (sequence === locationSequence) $('#weather-content').innerHTML = errorHTML('The forecast could not be loaded. Your other tools are ready.','weather-retry'); } })(),
  (async () => { try {
   const r = await api('air', params, 900000, force); if (sequence !== locationSequence) return;
   const c = r.data.current; if (!Number.isFinite(c?.european_aqi)) throw new Error('No air data');
   const v = c.european_aqi; const label = v<=20?'Good':v<=40?'Fair':v<=60?'Moderate':v<=80?'Poor':v<=100?'Very poor':'Extremely poor';
   $('#air-content').innerHTML = `<div class="air-main"><span class="air-number">${Math.round(v)}</span><span class="air-label">${label}</span></div><div class="aq-bar" aria-hidden="true">${['#8aa480','#b4be87','#d2c48c','#cba174','#ba8474','#ac8194'].map(c=>`<span style="background:${c}"></span>`).join('')}<i style="left:${Math.min(98,v/120*100)}%"></i></div><div class="air-detail">${esc(place.name)} · PM2.5 ${numeric(c.pm2_5,1)} µg/m³ · model estimate</div>${stateNote(r)}`;
  } catch { if (sequence === locationSequence) $('#air-content').innerHTML = errorHTML('Air quality is unavailable right now.','weather-retry'); } })()
 ]);
}

async function convertCurrency(force = false) {
 const sequence = ++rateSequence, from = $('#currency-from').value, to = $('#currency-to').value;
 const amount = Number($('#currency-amount').value); const note = $('#currency-note');
 if ($('#currency-amount').value === '' || !Number.isFinite(amount) || amount < 0 || amount > 1e12) { $('#currency-result').textContent = '—'; note.textContent = 'Enter an amount from 0 to 1 trillion.'; return; }
 if (from === to) { $('#currency-result').textContent = numeric(amount,2); note.textContent = 'Same currency · no conversion needed'; return; }
 $('#currency-result').textContent = '…'; note.textContent = 'Getting reference rates…';
 try {
  const r = await api('rates',{base:from},3600000,force); if (sequence !== rateSequence) return;
  const rate = r.data.find(item=>item.quote === to); if (!Number.isFinite(rate?.rate)) throw new Error('Rate unavailable');
  $('#currency-result').textContent = new Intl.NumberFormat('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2}).format(amount*rate.rate);
  note.innerHTML = `1 ${from} = ${numeric(rate.rate,4)} ${to}<br><a href="https://frankfurter.dev/" target="_blank" rel="noopener noreferrer">Frankfurter ↗</a> · ${esc(rate.date)}${r.stale ? ' · Saved rate' : ''}<br>Reference rate · bank fees excluded`;
 } catch { if (sequence === rateSequence) { $('#currency-result').textContent = '—'; note.innerHTML = 'Rates unavailable. <button class="text-button small" data-action="rates-retry">Try again</button>'; } }
}
async function loadHolidays(force = false) {
 const sequence=++holidaySequence, country=String(place.country_code||'').toUpperCase();
 holidays=[];
 $('#holiday-region').textContent='Public holidays · '+(country||'Choose a city');
 $('#holiday-content').innerHTML='<div class="loading">Finding the next day off…</div>';
 try {
  if(!/^[A-Z]{2}$/.test(country))throw new Error('Choose a city');
  const now = dateKey(), year = Number(now.slice(0,4));
  const r = await api('holidays',{year,country},86400000,force);
  let all = r.data;
  if (!Array.isArray(all)) throw new Error('No holiday data');
  const upcoming = all.filter(h => h.date >= now && h.types?.includes('Public') && h.global);
  if (upcoming.length < 4) { const next = await api('holidays',{year:year+1,country},86400000,force); upcoming.push(...next.data.filter(h=>h.types?.includes('Public') && h.global)); }
  if(sequence!==holidaySequence)return;
  holidays=upcoming.sort((a,b)=>a.date.localeCompare(b.date));
  const h = holidays[0]; if (!h) throw new Error('No upcoming holiday');
  const days = Math.round((Date.parse(h.date+'T00:00:00Z')-Date.parse(now+'T00:00:00Z'))/86400000);
  $('#holiday-content').innerHTML = `<div class="holiday-main">${dateTile(h.date)}<div><h3>${esc(h.name)}</h3><p>${days === 0 ? 'Today' : `In ${days} day${days===1?'':'s'}`} · ${esc(h.localName)}</p></div></div>${r.stale?'<div class="data-note stale">Saved holiday data</div>':''}`;
 } catch { if(sequence===holidaySequence)$('#holiday-content').innerHTML = errorHTML('Holiday dates could not be loaded.','holiday-retry'); }
}
function dateTile(date) { return `<div class="date-tile"><span>${readableDate(date+'T12:00:00',{month:'short',day:undefined}).toUpperCase()}</span><strong>${Number(date.slice(8,10))}</strong></div>`; }

function renderTasks() {
 $('#todo-progress').textContent = `${tasks.filter(t=>t.done).length} / ${tasks.length}`;
 $('#todo-list').innerHTML = tasks.length ? tasks.map(t=>`<div class="todo-row ${t.done?'done':''}"><label><input type="checkbox" data-task-id="${esc(t.id)}" ${t.done?'checked':''}><span>${esc(t.text)}</span></label><button class="icon-button" data-action="delete-task" data-id="${esc(t.id)}" aria-label="Delete ${esc(t.text)}">${icon('close')}</button></div>`).join('') : '<div class="todo-empty">Small steps count.<small>Add something you’d like to get done today.</small></div>';
}
function addTask(event) { event.preventDefault(); const input = $('#todo-input'), text = input.value.trim(); if (!text) return; if (tasks.length >= 50) return toast('Keep your list focused: up to 50 tasks.'); const id=crypto.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);tasks.push({id,text,done:false}); persist('tasks',tasks); input.value=''; renderTasks(); }
let timer = storage.read('timer',{minutes:25,remaining:1500000,end:null});
if (![5,25].includes(timer?.minutes) || !Number.isFinite(timer?.remaining) || !(timer.end === null || Number.isFinite(timer.end))) timer = {minutes:25,remaining:1500000,end:null};
function renderTimer() {
 let remaining = timer.end ? Math.max(0,timer.end-Date.now()) : timer.remaining;
 if (timer.end && remaining === 0) { timer.end=null;timer.remaining=0;persist('timer',timer);toast(timer.minutes===25?'Focus complete. Take a well-earned break.':'Break complete. Ready when you are.'); }
 const s = Math.ceil(remaining/1000); $('#timer-display').innerHTML = `${String(Math.floor(s/60)).padStart(2,'0')}<span>:</span>${String(s%60).padStart(2,'0')}`;
 $('#timer-toggle').innerHTML = icon(timer.end?'pause':'play')+(timer.end?'Pause':remaining===0?'Start again':remaining<timer.minutes*60000?'Resume':timer.minutes===25?'Start focus':'Start break');
 $('#timer-caption').textContent = remaining===0?'Nicely done. Make room for a break.':timer.end?(timer.minutes===25?'You’ve got this. Stay with it.':'Breathe. Stretch. Look away.'):'One thing at a time.';
 $$('[data-action="timer-mode"]').forEach(b=>{b.classList.toggle('selected',Number(b.dataset.minutes)===timer.minutes);b.setAttribute('aria-pressed',String(Number(b.dataset.minutes)===timer.minutes));});
}
function toggleTimer() { if (timer.end) { timer.remaining=Math.max(0,timer.end-Date.now());timer.end=null; } else { if(timer.remaining<=0) timer.remaining=timer.minutes*60000;timer.end=Date.now()+timer.remaining; } persist('timer',timer);renderTimer(); }

function showPage(name, keepScroll=false) {
 ++featureSequence;
 page = ['today','discover','learn','world','saved'].includes(name)?name:'today';
 ['discover','learn','world'].filter(k=>k!==page).forEach(k=>{$('#'+k+'-panel').innerHTML='';});
 $$('.page').forEach(p=>p.hidden=p.id!==`page-${page}`);
 $$('.nav-link').forEach(a=>{a.classList.toggle('active',a.dataset.page===page);if(a.dataset.page===page)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 $('#breadcrumb').textContent = ({today:'Your overview',discover:'A little discovery',learn:'Follow a question',world:'The bigger picture',saved:'Your collection'})[page];
 if(page==='learn'||page==='world') renderFeaturePage(page); if(page==='discover') renderDiscover(); if(page==='saved') renderSaved();
 if(!keepScroll) window.scrollTo({top:0,behavior:'instant'});
}
function openTab(name) { if(name==='planet'){openFeature('world','quakes');return;} tab=name; if(location.hash!=='#discover') location.hash='discover'; else renderDiscover(); }
function renderDiscover() {
 if(['news','podcasts','food'].includes(tab)){renderFeature('discover',tab);return;}
 $$('#page-discover .tabs [role="tab"]').forEach(b=>{const active=b.dataset.tab===tab;b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;});
 if(tab==='recipes') {
  $('#discover-panel').innerHTML = `<div class="search-toolbar"><form class="search-form" id="recipe-search">${icon('search')}<input aria-label="Search recipes by name" id="recipe-query" placeholder="Find a recipe, e.g. chicken curry" maxlength="80" value="${esc(recipeQuery)}" required><button class="button dark">Find recipes</button></form><button class="button" data-action="random-recipe">Surprise me ↗</button></div><div class="chips">${['Chicken','Vegetarian','Pasta','Seafood','Dessert'].map(c=>`<button class="chip" data-action="recipe-category" data-category="${c}">${c}</button>`).join('')}</div><div id="recipe-status" class="result-meta">Recipes from TheMealDB · Personal-use API</div><div id="recipe-results" class="results-grid"></div>`;
  $('#recipe-search').addEventListener('submit',e=>{e.preventDefault();recipeQuery=$('#recipe-query').value.trim();loadRecipes('search',recipeQuery);});
  if(meals.length) renderMeals();else loadRecipes('search',recipeQuery);
 } else if(tab==='books') {
  $('#discover-panel').innerHTML = `<div class="search-toolbar"><form class="search-form" id="book-search">${icon('search')}<input aria-label="Search books by title author or subject" id="book-query" placeholder="A title, author, or a subject…" value="${esc(bookQuery)}" maxlength="100" required><button class="button dark">Find books</button></form></div><div class="chips">${['Sustainability','Engineering','Science fiction','Design','Travel'].map(c=>`<button class="chip" data-action="book-topic" data-query="${c}">${c}</button>`).join('')}</div><div id="book-status" class="result-meta">Discover books through Open Library · Links lead to book details; borrowing availability varies.</div><div id="book-results" class="results-grid"></div>`;
  $('#book-search').addEventListener('submit',e=>{e.preventDefault();bookQuery=$('#book-query').value.trim();loadBooks();});
  if(books.length) renderBooks();else loadBooks();
 } else {
  $('#discover-panel').innerHTML = '<div class="planet-header"><div><h2>A planet in motion.</h2><p>Magnitude 2.5+ earthquakes reported in the past day.</p></div><button class="button" data-action="quakes-refresh">Refresh ↻</button></div><div id="quake-content"><div class="loading">Checking the latest activity…</div></div>';
  loadQuakes();
 }
}
async function loadRecipes(mode='search', query=recipeQuery, force=false) {
 const seq=++recipeSequence;
 if($('#recipe-results')) $('#recipe-results').innerHTML='<div class="loading">Finding something delicious…</div>';
 try {
  const r=await api('meals',{mode,q:query},mode==='random'?0:3600000,force); if(seq!==recipeSequence)return;
  meals=Array.isArray(r.data.meals)?r.data.meals:[];
  if(mode==='random' && meals.length) openRecipe(meals[0].idMeal);
  if(page==='discover'&&tab==='recipes') { renderMeals();$('#recipe-status').textContent=`${meals.length} recipe${meals.length===1?'':'s'} · TheMealDB${r.stale?' · Saved results':''}`; }
  if(meals[0]) setTeaser(meals[0]);
 } catch { if(seq===recipeSequence && $('#recipe-results')) $('#recipe-results').innerHTML=errorHTML('Recipes could not be loaded. Please try again.','recipe-retry'); }
}
function setTeaser(meal) { const photo=validPhoto(meal.strMealThumb);if(photo) $('#recipe-teaser-photo').innerHTML=`<img src="${esc(photo)}" alt="${esc(meal.strMeal)}" loading="lazy">`; $('#recipe-teaser-name').textContent=meal.strMeal; }
function savedItem(type,id) { return saved.some(s=>s.type===type&&String(s.id)===String(id)); }
function saveButton(type,id) { const yes=savedItem(type,id);return `<button class="save-button ${yes?'saved':''}" data-action="save" data-type="${type}" data-id="${esc(id)}" aria-label="${yes?'Remove from saved':'Save '+(type==='book'?'book':type==='meal'?'recipe':'item')}" aria-pressed="${yes}">${icon('bookmark')}${yes?'Saved':'Save'}</button>`; }
function mealCard(m) { return `<article class="result-card"><img class="result-photo" src="${esc(validPhoto(m.strMealThumb))}" alt="${esc(m.strMeal)}" loading="lazy"><div class="result-body"><div class="result-category">${esc(m.strArea || 'Recipe inspiration')}${m.strCategory?' · '+esc(m.strCategory):''}</div><h3>${esc(m.strMeal)}</h3><div class="result-actions"><button class="text-button" data-action="recipe" data-id="${esc(m.idMeal)}">View recipe ↗</button>${saveButton('meal',m.idMeal)}</div></div></article>`; }
function renderMeals() { if(!$('#recipe-results'))return;$('#recipe-results').innerHTML=meals.length?meals.map(mealCard).join(''):'<div class="empty-inline">No recipes found. Try a shorter name, like “curry” or “pasta”.</div>'; }
async function openRecipe(id) {
 let meal=meals.find(m=>m.idMeal===id)||saved.find(s=>s.type==='meal'&&s.id===id)?.data;
 openModal(meal?.strMeal||'Your recipe','<div class="loading">Opening the recipe…</div>');
 try {
  if(!meal?.strInstructions) { const r=await api('meals',{mode:'lookup',q:id},86400000);meal=r.data.meals?.[0]; }
  if(!meal) throw new Error('Missing recipe');
  if(!meals.find(m=>m.idMeal===id)) meals.push(meal); else meals=meals.map(m=>m.idMeal===id?meal:m);
  let ingredients=[];for(let i=1;i<=20;i++)if(meal[`strIngredient${i}`]?.trim())ingredients.push(`<li>${esc(meal[`strIngredient${i}`])}<br><span>${esc(meal[`strMeasure${i}`])}</span></li>`);
  $('#modal-title').textContent=meal.strMeal;
  $('#modal-content').innerHTML=`<img class="modal-recipe-photo" src="${esc(validPhoto(meal.strMealThumb))}" alt="${esc(meal.strMeal)}"><div class="result-actions"><span class="result-category">${esc(meal.strArea||'')} · ${esc(meal.strCategory||'')}</span>${saveButton('meal',meal.idMeal)}</div><div class="recipe-columns"><section><h3>What you’ll need</h3><ul class="ingredients">${ingredients.join('')}</ul></section><section class="instructions"><h3>Let’s make it</h3>${meal.strInstructions.split(/\r?\n+/).filter(Boolean).map(p=>`<p>${esc(p)}</p>`).join('')}</section></div><a class="text-button" href="https://www.themealdb.com/meal/${encodeURIComponent(meal.idMeal)}" target="_blank" rel="noopener noreferrer">Recipe & image: TheMealDB ↗</a>`;
 } catch { $('#modal-content').innerHTML=errorHTML('This recipe could not be opened. Close this window and try again.'); }
}
async function loadBooks(force=false) {
 const seq=++bookSequence;if($('#book-results'))$('#book-results').innerHTML='<div class="loading">Looking through the shelves…</div>';
 try { const r=await api('books',{q:bookQuery},3600000,force);if(seq!==bookSequence)return;books=r.data.docs||[];if(page==='discover'&&tab==='books'){renderBooks();$('#book-status').textContent=`${numeric(r.data.numFound)} matching titles · Open Library${r.stale?' · Saved results':''}`;} }
 catch { if(seq===bookSequence&&$('#book-results'))$('#book-results').innerHTML=errorHTML('The library is unavailable right now. Please try again.','book-retry'); }
}
function bookCard(b) {
 const key=/^\/works\/[A-Za-z0-9]+$/.test(b.key)?b.key:null;
 const cover=Number.isInteger(b.cover_i)?`<img class="book-cover" src="https://covers.openlibrary.org/b/id/${b.cover_i}-M.jpg" alt="Cover of ${esc(b.title)}" loading="lazy">`:`<div class="cover-fallback">${esc(b.title)}</div>`;
 return `<article class="result-card book-result"><div class="book-cover-wrap">${cover}</div><div class="result-body"><div class="result-category">${b.first_publish_year?esc(b.first_publish_year):'Discover a new perspective'}</div><h3>${esc(b.title)}</h3><div class="author">${esc(b.author_name?.slice(0,2).join(', ')||'Author not listed')}</div><div class="result-actions">${key?`<a class="text-button" href="https://openlibrary.org${key}" target="_blank" rel="noopener noreferrer">Book details ↗</a>`:'<span></span>'}${saveButton('book',b.key)}</div></div></article>`;
}
function renderBooks() { if($('#book-results'))$('#book-results').innerHTML=books.length?books.map(bookCard).join(''):'<div class="empty-inline">No books found. Try another title, author, or subject.</div>'; }
async function loadQuakes(force=false) {
 try {
  const r=await api('quakes',{},300000,force);quakes=r.data; if(!$('#quake-content'))return;
  const events=quakes.features;if(!Array.isArray(events))throw new Error('Invalid feed');
  const sorted=[...events].sort((a,b)=>b.properties.time-a.properties.time),largest=events.reduce((max,f)=>Math.max(max,f.properties.mag||0),0);
  $('#quake-content').innerHTML=`<div class="quake-summary"><div class="stat-card"><strong>${events.length}</strong><span>Reported events</span></div><div class="stat-card"><strong>${events.length?largest.toFixed(1):'—'}</strong><span>Largest magnitude</span></div><div class="stat-card"><strong>24h</strong><span>Feed window</span></div></div><div class="quake-list">${sorted.slice(0,30).map(f=>{const p=f.properties;return `<article class="quake-item"><div class="magnitude"><small>MAG</small>${numeric(p.mag,1)}</div><div><h3>${esc(p.place||'Location not specified')}</h3><p>${esc(readableDate(p.time,{hour:'2-digit',minute:'2-digit'}))} · ${numeric(f.geometry?.coordinates?.[2],1)} km deep</p></div><a href="https://earthquake.usgs.gov/earthquakes/eventpage/${encodeURIComponent(f.id)}" target="_blank" rel="noopener noreferrer" aria-label="Open USGS details for ${esc(p.place)}">↗</a></article>`;}).join('')||'<div class="empty-inline">No magnitude 2.5+ events in this feed.</div>'}</div><p class="quake-source">${events.length>30?'Showing the 30 most recent events. ':''}Source: <a href="https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson" target="_blank" rel="noopener noreferrer">USGS Earthquake Hazards Program ↗</a> · Feed updated ${esc(new Date(quakes.metadata.generated).toLocaleString('en-GB'))}${r.stale?' · Saved feed':''}.<br>Preliminary reports may change. This is an explorer, not an emergency alert service. Times use your device’s time zone.</p>`;
 } catch { if($('#quake-content'))$('#quake-content').innerHTML=errorHTML('The earthquake feed is unavailable right now.','quakes-refresh'); }
}
function toggleSaved(type,id) {
 const idx=saved.findIndex(s=>s.type===type&&s.id===id);
 if(idx>=0){saved.splice(idx,1);toast('Removed from your collection.');}
 else { if(saved.length>=60)return toast('Your collection can hold up to 60 items.');const data=type==='meal'?meals.find(m=>m.idMeal===id):type==='book'?books.find(b=>b.key===id):extraItems.get(type+':'+id);if(!data)return;saved.push({id,type,data});toast('A good little thing, saved.'); }
 persist('saved',saved);updateSavedCount();
 $$('[data-action="save"]').forEach(button=>{if(button.dataset.id===id&&button.dataset.type===type)button.outerHTML=saveButton(type,id);});
 if(page==='saved')renderSaved();
}
function updateSavedCount() { $('#saved-count').textContent=saved.length; }
function renderSaved() {
 const q=($('#saved-filter')?.value||'').trim().toLowerCase();
 const matches=saved.filter(s=>!q||JSON.stringify(s.data).toLowerCase().includes(q));
 const groups=[['meal','Recipes to come back to',mealCard],['book','On your bookshelf',bookCard],...Object.entries(extraLabels).map(([k,n])=>[k,n,d=>featureCard(d,k)])];
 $('#saved-content').innerHTML=matches.length?groups.map(([type,title,render])=>{const items=matches.filter(s=>s.type===type);return items.length?`<h2 class="collection-heading">${title} <span class="count">${items.length}</span></h2><div class="results-grid">${items.map(s=>render(s.data)).join('')}</div>`:'';}).join(''):`<div class="empty-state"><div class="empty-symbol">✳</div><h2>${q?'No matches in your collection.':'A space for your next favourites.'}</h2><p>${q?'Try another search.':'Tap a bookmark to keep a recipe, book, article, paper or podcast here.'}</p><a class="button dark" href="#discover">Find something worth saving ↗</a></div>`;
}

function openModal(title, html) { $('#modal-title').textContent=title;$('#modal-content').innerHTML=html;hydrateIcons($('#modal'));if(!$('#modal').open)$('#modal').showModal();$('#modal').scrollTop=0; }
function showLocation() {
 openModal('Where’s your everyday?',`<p class="modal-intro">Choose a city for the weather, air quality and nationwide public holidays.</p><form class="location-form" id="location-form"><input id="location-query" aria-label="Search for a city" placeholder="Search a city…" maxlength="80" required><button class="button dark">Search</button></form><div id="location-results"></div>`);
 $('#location-form').addEventListener('submit', async e=>{e.preventDefault();const q=$('#location-query').value.trim();if(q.length<2)return toast('Enter at least two characters.');$('#location-results').innerHTML='<div class="loading">Finding your city…</div>';try {const r=await api('geocode',{q},86400000);locations=r.data.results||[];if(!$('#location-results'))return;$('#location-results').innerHTML=locations.length?locations.map((l,i)=>`<button class="location-result" data-action="choose-location" data-index="${i}"><span>${esc(l.name)}<small>${esc([l.admin1,l.country].filter(Boolean).join(', '))}</small><span>→</span></button>`).join(''):'<p class="muted small">No cities found. Try a nearby town or another spelling.</p>';}catch{if($('#location-results'))$('#location-results').innerHTML=errorHTML('City search is temporarily unavailable. Please try again.');}});
 $('#location-query').focus();
}
function showSources() {
 const entries=[...extraSources,['Open-Meteo','Weather, air quality & city search','https://open-meteo.com/','weather'],['Frankfurter','Daily currency reference rates','https://frankfurter.dev/','rates'],['Nager.Date','Nationwide public holidays for your selected country','https://date.nager.at/','holidays'],['TheMealDB','Recipes & photography · development/educational key or your own key','https://www.themealdb.com/api.php','meals'],['Open Library','Book search & cover images','https://openlibrary.org/developers/api','books'],['USGS','Magnitude 2.5+ earthquakes in the past day','https://earthquake.usgs.gov/earthquakes/feed/','quakes']];
 openModal('Connected by curiosity.',`<p class="modal-intro">16 API integrations from 14 providers, with discovery credit to the <a href="https://github.com/public-apis/public-apis" target="_blank" rel="noopener noreferrer"><u>public-apis directory and its contributors ↗</u></a>. Run your own instance. API services have their own terms and usage limits.</p>${entries.map(([n,d,u,k])=>`<div class="source-row"><div><a href="${u}" target="_blank" rel="noopener noreferrer">${n} ↗</a><p>${d}</p></div><span class="source-state">${serviceStatus[k]?.ok?'Connected':serviceStatus[k]?.ok===false?'Unavailable':'Loads when needed'}</span></div>`).join('')}<div class="privacy-note"><h3>A little transparency</h3>Tasks, saved items, your chosen city and the focus timer are stored in this browser. They do not sync across devices and can be lost if browser storage is cleared. No account, analytics or tracking cookies are added by Atlas. API queries pass through your own Atlas server; only the search terms or coordinates needed for each request reach its provider. Images and fonts load from their respective providers.<br><br>Weather data is CC BY 4.0 via Open-Meteo. Air-quality data includes Copernicus CAMS. Open-Meteo’s free endpoint is for non-commercial use; TheMealDB test key 1 is for development and educational use only; use your own authorized key for other deployments. Open Trivia DB uses CC BY-SA 4.0; Wikipedia content uses CC BY-SA; food data is from Open Food Facts under ODbL. Book and recipe content remains subject to its source’s terms. Rates are reference values, not bank quotes. Cached data is labelled when a refresh fails.</div>`);
}

document.addEventListener('click',event=>{
 const button=event.target.closest('[data-action]');if(!button)return;
 const a=button.dataset.action;
 if(a==='refresh'){loadWeather(true);convertCurrency(true);loadHolidays(true);toast('Refreshing your essentials…');}
 else if(a==='weather-retry')loadWeather(true);
 else if(a==='rates-retry')convertCurrency(true);
 else if(a==='holiday-retry')loadHolidays(true);
 else if(a==='location')showLocation();
 else if(a==='choose-location'){const l=locations[Number(button.dataset.index)];if(l){place=l;persist('location',place);$('#modal').close();loadWeather();loadHolidays();}}
 else if(a==='close-modal')$('#modal').close();
 else if(a==='sources')showSources();
 else if(a==='holidays')openModal('Days to look forward to.',`<p class="modal-intro">Upcoming nationwide public holidays · ${esc(place.country_code||'')} · Nager.Date</p>${holidays.length?holidays.slice(0,12).map(h=>`<div class="holiday-list-row">${dateTile(h.date)}<div><h3>${esc(h.name)}</h3><p>${esc(h.localName)} · ${esc(readableDate(h.date+'T12:00:00',{year:'numeric',weekday:'long'}))}</p></div></div>`).join(''):'<p class="muted">Holiday data has not loaded yet. Close this window and refresh the holiday card.</p>'}`);
 else if(a==='timer-toggle')toggleTimer();
 else if(a==='timer-reset'||a==='timer-mode'){if(a==='timer-mode')timer.minutes=Number(button.dataset.minutes);timer.remaining=timer.minutes*60000;timer.end=null;persist('timer',timer);renderTimer();}
 else if(a==='swap'){const from=$('#currency-from');const to=$('#currency-to');[from.value,to.value]=[to.value,from.value];convertCurrency();}
 else if(a==='delete-task'){tasks=tasks.filter(t=>t.id!==button.dataset.id);persist('tasks',tasks);renderTasks();}
 else if(a==='clear-done'){tasks=tasks.filter(t=>!t.done);persist('tasks',tasks);renderTasks();}
 else if(a==='discover-tab')openTab(button.dataset.tab);
 else if(a==='recipe-category'){$$('.chip').forEach(c=>c.classList.toggle('selected',c===button));recipeQuery=button.dataset.category;$('#recipe-query').value=recipeQuery;loadRecipes('category',recipeQuery);}
 else if(a==='random-recipe')loadRecipes('random','',true);
 else if(a==='recipe-retry')loadRecipes('search',recipeQuery,true);
 else if(a==='recipe')openRecipe(button.dataset.id);
 else if(a==='book-topic'){bookQuery=button.dataset.query;$('#book-query').value=bookQuery;$$('.chip').forEach(c=>c.classList.toggle('selected',c===button));loadBooks();}
 else if(a==='book-retry')loadBooks(true);
 else if(a==='quakes-refresh')loadQuakes(true);
 else if(a==='save')toggleSaved(button.dataset.type,button.dataset.id);
});
document.addEventListener('change',e=>{if(e.target.dataset.taskId){const t=tasks.find(t=>t.id===e.target.dataset.taskId);if(t){t.done=e.target.checked;persist('tasks',tasks);renderTasks();}}});
document.addEventListener('error',e=>{if(e.target instanceof HTMLImageElement){if(e.target.classList.contains('book-cover')){const node=document.createElement('div');node.className='cover-fallback';node.textContent=e.target.alt.replace(/^Cover of /,'');e.target.replaceWith(node);}else{e.target.style.visibility='hidden';}}},true);
$('#todo-form').addEventListener('submit',addTask);
['#currency-from','#currency-to'].forEach(s=>{$(s).innerHTML=currencies.map(c=>`<option>${c}</option>`).join('');$(s).addEventListener('change',()=>convertCurrency());});
$('#currency-from').value='USD';$('#currency-to').value='EUR';
let amountDebounce;$('#currency-amount').addEventListener('input',()=>{clearTimeout(amountDebounce);amountDebounce=setTimeout(()=>convertCurrency(),250);});
window.addEventListener('hashchange',()=>showPage(location.hash.slice(1)));
$$('.tabs').forEach(bar=>bar.addEventListener('keydown',e=>{const buttons=$$('[role="tab"]',bar),i=buttons.indexOf(e.target);if(i<0)return;let n;if(e.key==='ArrowRight')n=(i+1)%buttons.length;else if(e.key==='ArrowLeft')n=(i+buttons.length-1)%buttons.length;else if(e.key==='Home')n=0;else if(e.key==='End')n=buttons.length-1;else return;e.preventDefault();buttons[n].focus();buttons[n].click();}));
$('#modal').addEventListener('click',e=>{if(e.target===$('#modal')){const r=$('#modal').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('#modal').close();}});
window.addEventListener('storage',e=>{if(e.key==='atlas:tasks'){tasks=storage.read('tasks',[]);renderTasks();}if(e.key==='atlas:saved'){saved=storage.read('saved',[]);updateSavedCount();if(page==='saved')renderSaved();}if(e.key==='atlas:timer'){timer=storage.read('timer',timer);renderTimer();}});
document.addEventListener('DOMContentLoaded',()=>{hydrateIcons();renderTasks();renderTimer();updateSavedCount();showPage(location.hash.slice(1),true);loadWeather();convertCurrency();loadHolidays();
if(!meals.length&&page!=='discover')loadRecipes('search','chicken');
});
setInterval(renderTimer,1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){renderTimer();updatePlace();}});
