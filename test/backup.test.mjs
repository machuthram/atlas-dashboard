import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const context=vm.createContext({Intl,URL,renderSaved(){},document:{addEventListener(){}},$:()=>({addEventListener(){},innerHTML:''})});
vm.runInContext(readFileSync(new URL('../dist/features.js',import.meta.url),'utf8'),context);
const valid=()=>({app:'atlas',version:1,saved:[],tasks:[{id:'one',text:'Read a paper',done:false}],location:{name:'Paris',country_code:'FR',latitude:48.8566,longitude:2.3522,timezone:'Europe/Paris'}});
test('backup imports reject corrupt structure and invalid locations before mutation',()=>{
 for(const data of [{}, {...valid(),version:2},{...valid(),tasks:[{id:'x',text:4,done:false}]},{...valid(),location:{...valid().location,latitude:91}},{...valid(),location:{...valid().location,timezone:'not-a-zone'}}])assert.throws(()=>context.validateBackup(data));
 assert.equal(context.validateBackup(valid()).tasks[0].text,'Read a paper');
});
test('backup items retain matching IDs and supported content types',()=>{
 const d=valid();d.saved=[{type:'papers',id:'10.1/test',data:{id:'10.1/test',title:'A useful paper',url:'https://doi.org/10.1/test'}}];assert.equal(context.validateBackup(d).saved.length,1);
 d.saved[0].id='mismatched';assert.throws(()=>context.validateBackup(d));
 d.saved=[{type:'book',id:'/works/OL1W',data:{key:'/works/OL1W',title:'Example',author_name:{unsafe:1}}}];assert.throws(()=>context.validateBackup(d));
});
test('saved links reject executable URL schemes',()=>{
 for(const u of ['javascript:alert(1)','data:text/html,x','https://user:pass@example.com/'])assert.equal(context.safeURL(u),'');
 assert.equal(context.safeURL('https://example.com/paper'),'https://example.com/paper');
});
