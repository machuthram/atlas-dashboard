import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {fileURLToPath} from 'node:url';
test('local server opens the app on every system and serves nothing outside dist',{timeout:15000},async t=>{
 const probe=createServer().listen(0,'127.0.0.1');await once(probe,'listening');const {port}=probe.address();probe.close();
 const server=spawn(process.execPath,['scripts/dev.mjs','--port',String(port)],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,HOST:'127.0.0.1'}});
 t.after(()=>server.kill());await once(server.stdout,'data');
 const status=async path=>(await fetch(`http://127.0.0.1:${port}${path}`)).status;
 for(const path of ['/','/app.js','/style.css'])assert.equal(await status(path),200,path);
 assert.equal(await status('/..%2fpackage.json'),403);
 assert.notEqual(await status('/..%5cpackage.json'),200);
});
