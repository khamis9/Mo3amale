// Keep local retrieval with the UI during development; reuse an existing healthy sidecar.
import { spawn } from 'node:child_process';
import path from 'node:path';
const children=new Set();
let stopping=false;
function start(args,label) {
  const child=spawn(process.execPath,args,{stdio:'inherit',cwd:process.cwd(),env:process.env});
  children.add(child);
  child.on('error',()=>console.error(`${label} could not start.`));
  child.on('exit',(code)=>{children.delete(child);if(label==='Next.js'&&!stopping) stop(code??1);else if(code&&!stopping) console.error('Legal index stopped. Barry will report limited source coverage. Run npm run rag:serve to reconnect.');});
  return child;
}
function stop(code=0) {
  if(stopping) return;stopping=true;
  for(const child of children) child.kill();
  process.exitCode=code;
}
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>stop());
const endpoint=process.env.RAG_RETRIEVAL_URL;
if(endpoint) {
  try {
    const url=new URL(endpoint);
    if(url.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username||url.password) throw new Error('Invalid local endpoint');
    const health=new URL('/health',url);
    const ready=await fetch(health,{signal:AbortSignal.timeout(1500)}).then(async response=>response.ok&&(await response.json()).ready===true).catch(()=>false);
    if(ready) console.log('Reusing the local legal index.');
    else if(url.port==='4318') start(['--env-file-if-exists=.env.local',path.join('scripts','rag-server.mts')],'Legal index');
    else console.warn('Custom local retrieval endpoint is offline. Start its service separately.');
  } catch { console.warn('Local retrieval configuration could not be checked. The UI will still start.'); }
}
start([path.join('node_modules','next','dist','bin','next'),'dev',...process.argv.slice(2)],'Next.js');
