import {engine} from './runtime.mjs'
import {host,explain,localAnswer} from './assistant.mjs'
import {resolveNetwork} from './resolve.mjs'
const load=async path=>(await fetch(path,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(8000)})).json();
const links=await load('links.json');
if(links.networks.passport.reviewer!=='./receipt')throw Error('Unapproved destination');
const graph=await resolveNetwork('./passport',location.href,load);
const receiver=await resolveNetwork(links.networks.passport.reviewer,location.href,load);
const cases=await load('cases.json');
const workerURL='peer.js';
// BEGIN UI
const api=engine(graph,cases),rpc=host(api,graph),ids=cases.map(c=>c.id),$=id=>document.getElementById(id);
let selected=cases[0],current,busy=false,model='',worker,sequence=0;
function node(tag,text,parent,style){const e=document.createElement(tag);e.textContent=text;if(style)e.className=style;parent.append(e);return e}
function send(packet,number){
 return new Promise((resolve,reject)=>{
  worker??=new Worker(workerURL);
  const nonce=crypto.randomUUID();
  worker.onmessage=({data})=>{if(data.nonce===nonce&&!$('timeout').checked)resolve(data)};
  worker.onerror=()=>{worker.terminate();worker=null;reject()};
  worker.postMessage({packet,number,nonce,receiver})
 })
}
const tabs=cases.map(c=>{
 const button=node('button','',document.querySelector('nav'));
 node('code',c.id,button);node('span',c.name,button);
 button.onclick=()=>{selected=c;show()};return button
});
function tick(){
 if(!current||busy)return;
 const left=Math.max(0,Math.ceil((current.expires-Date.now())/1000));
 $('timer').textContent=current.decision.reason?'':Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
 if(!left&&!current.decision.reason){
  $('status').textContent='Expired. Generate a new pass to continue.';$('verdict').textContent='Expired';
  $('release').hidden=true;$('again').hidden=false
 }
}
function show(){
 sequence++;$('answer').textContent='Try “Which findings can I share?” or “Explain E-19”.';
 current=api.prepare(selected.id,$('peer').value);
 const d=current.decision,records=api.records(d.id);
 tabs.forEach((b,i)=>{b.setAttribute('aria-pressed',cases[i]===selected);b.className=api.evaluate(cases[i].id,'internal').reason?'':'ok'});
 $('version').textContent=d.id+' / VERSION '+d.version;
 $('state').textContent=d.state;$('state').className=d.state==='Corroborated'?'ok':'';
 $('claim').textContent=selected.name+' contains a staff-only note';
 $('records').replaceChildren();
 for(const r of records){
  const e=node('div','',$('records'),'source');node('b',r.source,e);
  node('code',r.artifact+'  /  v'+r.version+'  /  09:'+r.minute,e);
  node('span',r.value==='staff'?'Visibility marked staff only':'Visibility marked public',e);
 }
 if(records.length<2)node('div','Awaiting a second source',$('records'),'source');
 $('change').hidden=d.id!=='E-18';
 $('why').textContent={Corroborated:'Two distinct artifacts agree on version 3.',Unverified:'One record alone cannot confirm this finding.',Duplicate:'Both reports trace back to '+records[0].artifact+'. A copy adds no independent evidence.',Disputed:'One source says staff only. The other says public.',Outdated:'The archive refers to version 2. The current file is version 3.'}[d.state]||'Check the record metadata.';
 $('serial').textContent='№ '+String(current.number).padStart(3,'0');
 $('scope').replaceChildren();
 for(const [k,label] of Object.entries({reference:'Reference',summary:'Summary',staffEmail:'Staff email',rawEvidence:'Raw evidence'})){
  const line=node('div','',$('scope'),d.packet[k]?'field':'field muted');
  node('span',label,line);node('b',d.packet[k]||'Withheld',line)
 }
 $('verdict').textContent=d.reason?'Release held':'Ready for review';
 $('status').textContent=d.reason||'Only the reference and summary will reach the local reviewer.';
 $('release').disabled=!!d.reason;$('again').hidden=true;$('release').hidden=$('deny').hidden=false;
 tick()
}
async function act(action){
 if(busy||!current)return;
 busy=true;
 const controls=[...tabs,$('peer'),$('mode'),$('timeout'),$('deny'),$('release'),$('log')];
 controls.forEach(x=>x.disabled=true);$('timer').textContent='';$('status').textContent='Waiting for reviewer…';
 try{
  const r=await api.finish(current.number,action,send,2000);
  $('verdict').textContent=r.outcome;
  $('status').textContent={Acknowledged:'The local reviewer acknowledged two fields. This pass has been used.',Unknown:'No acknowledgment arrived. Check before sending again. No automatic retry.',Denied:'Nothing was sent. The pass is closed.'}[r.outcome]
 }catch(e){$('verdict').textContent='Held';$('status').textContent=e.message}
 current=null;busy=false;controls.forEach(e=>e.disabled=false);
 $('release').hidden=$('deny').hidden=true;$('again').hidden=false;
 $('count').textContent=api.history().length
}
$('mode').onchange=()=>{api.change($('mode').value);show()};
$('peer').onchange=$('again').onclick=show;
$('release').onclick=()=>act('release');$('deny').onclick=()=>act('deny');
function modal(title){
 $('heading').textContent=title;$('body').replaceChildren();$('modal').showModal();return $('body')
}
$('close').onclick=()=>$('modal').close();
$('log').onclick=()=>{
 const root=modal('Session receipts'),rows=api.history();
 if(!rows.length)node('p','No decisions yet. Release or deny a pass to create a receipt.',root);
 for(const r of rows){
  const box=node('details','',root);box.open=r===rows[0];
  node('summary',r.id+' · '+r.peer+' · '+r.outcome,box);
  node('p','Request '+r.number+' at '+new Date(r.time).toLocaleTimeString()+' · '+r.state,box);
  node('p','Requested — '+r.requested.join(', '),box);node('p','Withheld by policy — '+r.withheld.join(', '),box);
  node('p','Authorized — '+(r.authorized.join(', ')||'None'),box);
  node('p','Attempted — '+(r.attempted?'Yes':'No')+' / Acknowledged — '+(r.acknowledged?'Yes':'No'),box);
  node('p','If the recipient had been '+(r.peer==='internal'?'public':'internal')+' — '+r.alternative,box)
 }
 if(rows.length)node('button','Export receipts as JSON',root).onclick=()=>{
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(rows,null,2)],{type:'application/json'}));a.download='passport-receipts.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 }
};
$('compare').onclick=()=>{
 const root=modal('Policy comparison');
 const held=cases.filter(c=>api.evaluate(c.id,'internal').reason);
 node('p','A recipient-only policy would allow all five internal requests. Passport holds '+held.length+' of them based on the current evidence. Both policies block all five public requests.',root);
 for(const c of cases){
  const d=api.evaluate(c.id,'internal');node('p',c.id+' · '+d.state+' → '+(d.reason?'Hold':'Eligible for review'),root)
 }
 node('p','These are simulated policy decisions. No releases are made.',root)
};
$('help').onclick=()=>{
 const root=modal('Review a finding');
 for(const s of ['1. Switch E-17 to Public board. The evidence still agrees, but no fields may leave.','2. In E-18, compare a copy with an independent capture. This changes fictional evidence in memory.','3. Choose Internal reviewer and release once. Open Receipts to inspect the acknowledgment.','4. Simulate a lost acknowledgment to see why a retry could duplicate a handoff.','The sample clock is 09:20. Records must be at most 15 minutes old, match version 3 and come from distinct sources and artifacts. Passes expire after two minutes. Reload to reset.'])node('p',s,root)
};
$('graph').onclick=()=>{
 const root=modal('Agent network');
 graph.tools.forEach(t=>node('p',t.name.toUpperCase()+' · '+t.instructions,root));
 node('p','These roles run as local JavaScript rules. The reviewer is a separate worker. Its receipt confirms local processing only. Source identity is simulated.',root);
 node('details','',root);const box=root.lastChild;node('summary','Network JSON',box);node('pre',JSON.stringify(graph,null,2),box)
};
$('settings').onclick=()=>{
 const root=modal('Model settings');
 node('p','Local tools work offline. Optional model explanations need an existing OpenAI-compatible server on 127.0.0.1:11434 with streaming and tool support. Only the derived case status and field names are sent. Leave blank to stay offline.',root);
 const label=node('label','Installed local model',root),input=node('input','',label);input.value=model;input.placeholder='Model name';
 const error=node('p','',root);
 node('button','Save for this session',root).onclick=()=>{
  if(input.value&&!/^[\w.:/-]{1,90}$/.test(input.value)){error.textContent='Enter a model name only.';return}
  model=input.value;sequence++;$('modelStatus').textContent=model?'Local model':'Local tools';$('modal').close()
 }
};
$('ask').onsubmit=async event=>{
 event.preventDefault();const seq=++sequence,answer=$('answer'),button=$('ask').querySelector('button');
 let facts='';
 try{
  facts=explain(rpc,ids,$('question').value,selected.id,$('peer').value);answer.textContent=facts;
  if(model){button.disabled=true;await localAnswer(rpc,model,facts,text=>{if(sequence===seq)answer.textContent=facts+'\n\nModel explanation · '+text})}
 }catch(e){if(sequence===seq)answer.textContent=facts?facts+'\nLocal model unavailable. Showing policy results only.':e.message}
 finally{button.disabled=false}
};
show();setInterval(tick,500);
