import test from 'node:test';
import assert from 'node:assert/strict';
import {GET,upstreamFor} from '../api/data.js';
const params=s=>new URLSearchParams(s);
test('rejects arbitrary upstream URLs and invalid geographic inputs',()=>{
 for(const p of ['kind=https://evil.example','kind=weather&lat=91&lon=6','kind=air&lat=50&lon=181','kind=weather&lat=&lon=6','kind=weather&lat=NaN&lon=6'])assert.throws(()=>upstreamFor(params(p)));
});
test('search input is encoded and cannot inject upstream parameters',()=>{
 const r=upstreamFor(params('kind=books&q='+encodeURIComponent('a&limit=999')));const u=new URL(r.url);
 assert.equal(u.hostname,'openlibrary.org');assert.equal(u.searchParams.get('q'),'a&limit=999');assert.equal(u.searchParams.get('limit'),'12');
});
test('restricts currencies, recipes and years to supported values',()=>{
 for(const p of ['kind=rates&base=ZZZ','kind=holidays&year=9999&country=FR','kind=meals&mode=lookup&q=../x','kind=meals&mode=category&q=unknown'])assert.throws(()=>upstreamFor(params(p)));
 assert.equal(new URL(upstreamFor(params('kind=rates&base=INR')).url).searchParams.get('base'),'INR');
 assert.equal(upstreamFor(params('kind=meals&mode=random')).ttl,0);
});
test('returns input errors without fetching',async()=>{
 const r=await GET(new Request('https://atlas.test/api/data?kind=weather&lat=bad&lon=6'));
 assert.equal(r.status,400);assert.equal(r.headers.get('Cache-Control'),'no-store');
});
test('upstream failures stay failures, never empty successful data',async()=>{
 const previous=globalThis.fetch;
 try{globalThis.fetch=async()=>new Response('busy',{status:429});const r=await GET(new Request('https://atlas.test/api/data?kind=quakes'));assert.equal(r.status,429);assert.equal(r.headers.get('Cache-Control'),'no-store');}finally{globalThis.fetch=previous;}
});
test('successful feeds are cacheable and recipe lists are bounded',async()=>{
 const previous=globalThis.fetch;
 try{globalThis.fetch=async()=>Response.json({meals:Array.from({length:100},(_,i)=>({idMeal:String(i)}))});const r=await GET(new Request('https://atlas.test/api/data?kind=meals&mode=search&q=chicken'));assert.equal(r.status,200);assert.equal((await r.json()).meals.length,24);assert.match(r.headers.get('Cache-Control'),/s-maxage=3600/);}finally{globalThis.fetch=previous;}
});
test('new providers keep search and identifiers inside fixed upstreams',()=>{
 for(const [kind,host] of [['news','hn.algolia.com'],['papers','api.crossref.org'],['podcasts','itunes.apple.com'],['wiki','en.wikipedia.org']]){
  const u=new URL(upstreamFor(params('kind='+kind+'&q='+encodeURIComponent('energy&limit=999'))).url);assert.equal(u.hostname,host);assert.ok([...u.searchParams.values()].includes('energy&limit=999'));
 }
 for(const input of ['kind=food&q=https://evil.test','kind=world&country=DEU&indicator=../../x','kind=world&country=XXX&indicator=SP.POP.TOTL','kind=trivia&category=999'])assert.throws(()=>upstreamFor(params(input)));
 assert.match(upstreamFor(params('kind=food&q=3017620422003')).url,/\/product\/3017620422003\.json/);
 assert.equal(new URL(upstreamFor(params('kind=world&country=IND&indicator=SP.POP.TOTL')).url).searchParams.get('per_page'),'100');
});
test('quiz rate limits and malformed statistics cannot masquerade as successful data',async()=>{
 const previous=globalThis.fetch;
 try{
  globalThis.fetch=async()=>Response.json({response_code:5,results:[]});
  let r=await GET(new Request('https://atlas.test/api/data?kind=trivia'));assert.equal(r.status,429);assert.equal(r.headers.get('Cache-Control'),'no-store');
  globalThis.fetch=async()=>Response.json([{message:[{value:'Invalid indicator'}]}]);
  r=await GET(new Request('https://atlas.test/api/data?kind=world&country=DEU&indicator=SP.POP.TOTL'));assert.equal(r.status,502);
 }finally{globalThis.fetch=previous;}
});

test('holiday country is selected without permitting path injection',()=>{
 assert.equal(upstreamFor(params('kind=holidays&year=2026&country=FR')).url,'https://date.nager.at/api/v3/PublicHolidays/2026/FR');
 for(const country of ['../DE','US/','xx','A','FR?x=1'])assert.throws(()=>upstreamFor(new URLSearchParams({kind:'holidays',year:'2026',country})));
});
test('all provider kinds target approved public services, not any shared Atlas backend',()=>{
 const requests=[
 ['weather&lat=48&lon=2','api.open-meteo.com'],['air&lat=48&lon=2','air-quality-api.open-meteo.com'],['geocode&q=Paris','geocoding-api.open-meteo.com'],
 ['rates&base=USD','api.frankfurter.dev'],['holidays&year=2026&country=FR','date.nager.at'],['books&q=fiction','openlibrary.org'],['quakes','earthquake.usgs.gov'],
 ['news','hn.algolia.com'],['papers&q=design','api.crossref.org'],['podcasts&q=science','itunes.apple.com'],['wiki&q=ocean','en.wikipedia.org'],['food&q=3017620422003','world.openfoodfacts.org'],
 ['trivia','opentdb.com'],['events','eonet.gsfc.nasa.gov'],['world&country=USA&indicator=SP.POP.TOTL','api.worldbank.org'],['meals&mode=random','www.themealdb.com']
 ];
 for(const [query,host] of requests){const u=new URL(upstreamFor(params('kind='+query)).url);assert.equal(u.protocol,'https:');assert.equal(u.hostname,host);}
});
