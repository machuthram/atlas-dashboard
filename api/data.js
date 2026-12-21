// Fixed, read-only upstreams. User input can never select a host or URL.
const CURRENCIES = ['EUR','INR','USD','GBP','CHF','AUD','CAD','JPY','CNY'];
const CATEGORIES = ['Chicken','Vegetarian','Pasta','Seafood','Dessert'];
class InputError extends Error {}
function required(p, key, max=100) {
  const value=p.get(key)?.trim();
  if (!value || value.length>max || /[\x00-\x1f]/.test(value)) throw new InputError('Invalid '+key);
  return value;
}
function coordinate(p,key,min,max) {
  const text=required(p,key,20), n=Number(text);
  if (!Number.isFinite(n)||n<min||n>max) throw new InputError('Invalid '+key);
  return n.toFixed(4);
}
function endpoint(host,path,query={}) { return host+path+'?'+new URLSearchParams(query); }
export function upstreamFor(p) {
  const kind=p.get('kind');
  if (kind==='weather'||kind==='air') {
    const geo={latitude:coordinate(p,'lat',-90,90),longitude:coordinate(p,'lon',-180,180),timezone:'auto'};
    if(kind==='weather')return {kind,ttl:600,url:endpoint('https://api.open-meteo.com','/v1/forecast',{...geo,current:'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m',daily:'weather_code,temperature_2m_max,temperature_2m_min',forecast_days:'7'})};
    return {kind,ttl:900,url:endpoint('https://air-quality-api.open-meteo.com','/v1/air-quality',{...geo,current:'european_aqi,pm2_5'})};
  }
  if(kind==='geocode')return {kind,ttl:86400,url:endpoint('https://geocoding-api.open-meteo.com','/v1/search',{name:required(p,'q',80),count:'6',language:'en',format:'json'})};
  if(kind==='rates') {
    const base=required(p,'base',3);if(!CURRENCIES.includes(base))throw new InputError('Unsupported currency');
    return {kind,ttl:3600,url:endpoint('https://api.frankfurter.dev','/v2/rates',{base,quotes:CURRENCIES.filter(c=>c!==base).join(',')})};
  }
  if(kind==='holidays') {
    const y=required(p,'year',4), country=required(p,'country',2);if(!/^[A-Z]{2}$/.test(country))throw new InputError('Invalid country');if(!/^\d{4}$/.test(y)||Number(y)<2020||Number(y)>2100)throw new InputError('Invalid year');
    return {kind,ttl:86400,url:`https://date.nager.at/api/v3/PublicHolidays/${y}/${country}`};
  }
  if(kind==='books')return {kind,ttl:3600,url:endpoint('https://openlibrary.org','/search.json',{q:required(p,'q'),limit:'12',fields:'key,title,author_name,cover_i,first_publish_year'})};
  if(kind==='quakes')return {kind,ttl:300,url:'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson'};
  if(kind==='news')return {kind,ttl:900,url:endpoint('https://hn.algolia.com','/api/v1/search',{tags:p.get('q')?'story':'front_page',hitsPerPage:'12',...(p.get('q')?{query:required(p,'q')}:{})})};
  if(kind==='papers')return {kind,ttl:3600,url:endpoint('https://api.crossref.org','/works',{query:required(p,'q'),rows:'8',select:'DOI,title,author,published,publisher,URL,type,is-referenced-by-count'})};
  if(kind==='podcasts')return {kind,ttl:3600,url:endpoint('https://itunes.apple.com','/search',{term:required(p,'q'),entity:'podcast',limit:'12',explicit:'No'})};
  if(kind==='wiki')return {kind,ttl:86400,url:endpoint('https://en.wikipedia.org','/w/api.php',{action:'query',list:'search',srsearch:required(p,'q'),format:'json',srlimit:'8',srprop:'snippet'})};
  if(kind==='food') {
    const code=required(p,'q',14);if(!/^\d{8,14}$/.test(code))throw new InputError('Enter an 8–14 digit barcode');
    return {kind,ttl:86400,url:endpoint('https://world.openfoodfacts.org',`/api/v2/product/${code}.json`,{fields:'code,product_name,brands,nutriments,nutrition_grades,ingredients_text,allergens,image_front_small_url'})};
  }
  if(kind==='trivia') {
    const category=p.get('category')||'9';if(!['9','17','18','22','23'].includes(category))throw new InputError('Unsupported quiz category');
    return {kind,ttl:0,url:endpoint('https://opentdb.com','/api.php',{amount:'5',type:'multiple',encode:'url3986',category})};
  }
  if(kind==='events')return {kind,ttl:3600,url:'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30&limit=24'};
  if(kind==='world') {
    const country=required(p,'country',3),indicator=required(p,'indicator',30);
    if(!['DEU','IND','USA','GBR','FRA','JPN','CHN','BRA','AUS','ZAF'].includes(country))throw new InputError('Unsupported country');
    if(!['EG.FEC.RNEW.ZS','SP.POP.TOTL','IT.NET.USER.ZS','NY.GDP.PCAP.CD'].includes(indicator))throw new InputError('Unsupported indicator');
    return {kind,ttl:86400,url:endpoint('https://api.worldbank.org',`/v2/country/${country}/indicator/${indicator}`,{format:'json',per_page:'100',date:'2010:'+new Date().getUTCFullYear()})};
  }
  if(kind==='meals') {
    const key=process.env.MEALDB_API_KEY || '1',mode=p.get('mode');
    if(!/^[A-Za-z0-9_-]{1,100}$/.test(key))throw new InputError('Invalid recipe service configuration');
    const base='https://www.themealdb.com/api/json/v1/'+key+'/';
    if(mode==='random')return {kind,ttl:0,url:base+'random.php'};
    const q=required(p,'q',80);
    if(mode==='search')return {kind,ttl:3600,url:base+'search.php?'+new URLSearchParams({s:q})};
    if(mode==='category'&&CATEGORIES.includes(q))return {kind,ttl:3600,url:base+'filter.php?'+new URLSearchParams({c:q})};
    if(mode==='lookup'&&/^\d{1,8}$/.test(q))return {kind,ttl:86400,url:base+'lookup.php?i='+q};
    throw new InputError('Invalid recipe request');
  }
  throw new InputError('Unknown data source');
}

function json(data,status=200,headers={}) {
  return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','Cache-Control':'no-store',...headers}});
}

export async function GET(request) {
  let upstream;
  try { upstream=upstreamFor(new URL(request.url).searchParams); }
  catch(error) { return json({error:error instanceof InputError?error.message:'Invalid request'},400); }
  try {
    const response=await fetch(upstream.url,{
      signal:AbortSignal.timeout(22000),redirect:'error',
      headers:{'Accept':'application/json','User-Agent':'AtlasEveryday/2.0 (self-hosted dashboard)'}
    });
    if(!response.ok){console.error('Upstream response',upstream.kind,response.status);return json({error:'Data source unavailable'},response.status===429?429:502);}
    const text=await response.text();if(text.length>3000000)throw new Error('Upstream response too large');
    const data=JSON.parse(text);
    if(upstream.kind==='trivia'&&data.response_code!==0)return json({error:data.response_code===5?'Please wait a few seconds before starting another quiz.':'Quiz source unavailable'},data.response_code===5?429:502);
    if(upstream.kind==='world'&&(!Array.isArray(data)||!Array.isArray(data[1])))throw new Error('Invalid statistics response');
    if(upstream.kind==='meals'&&Array.isArray(data.meals))data.meals=data.meals.slice(0,24);
    return json(data,200,upstream.ttl?{'Cache-Control':`public, max-age=0, s-maxage=${upstream.ttl}`} : {});
  } catch(error) {
    console.error('Upstream request failed',upstream.kind,error.name);
    return json({error:'Data source unavailable'},502);
  }
}
