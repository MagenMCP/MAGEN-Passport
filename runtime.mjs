// "Prove all things; hold fast that which is good." 1 Thessalonians 5:21, KJV
const help={Unverified:'Obtain a second independent record.',Duplicate:'Find a different original artifact.',Outdated:'Capture both records on the current version.',Disputed:'Resolve the conflicting visibility labels.',Invalid:'Check the source metadata.'};
function verify(c){
 const [a,b]=c.records;
 if(!a||!b)return 'Unverified';
 if(c.records.length!==2||c.records.some(r=>!r.source||!r.artifact||r.object!==c.id||r.field!=='visibility'||!['staff','public'].includes(r.value)||!Number.isInteger(r.minute)||r.minute<0||r.minute>20))return 'Invalid';
 if(c.records.some(r=>r.version!==c.version||20-r.minute>15))return 'Outdated';
 if(a.source===b.source||a.artifact===b.artifact)return 'Duplicate';
 return a.value===b.value&&a.value==='staff'?'Corroborated':'Disputed';
}
export function engine(graph,fixtures,clock=Date.now){
 const names=['core','scout','verify','shield','vault'];
 const keys=(o,list)=>o && Object.keys(o).sort().join('|')===[...list].sort().join('|');
 if(!keys(graph,['metadata','tools'])||!keys(graph.metadata,['name','description','front_agent'])||
   graph.metadata.front_agent!=='core'||graph.metadata.name!=='passport'||!Array.isArray(graph.tools)||graph.tools.length!==5)throw Error('Invalid network');
 for(const [i,t] of graph.tools.entries()){
   const s=t.function?.parameters;
   if(!keys(t,['name','function','instructions','tools'])||!keys(t.function,['parameters','description'])||
     typeof t.instructions!=='string'||typeof t.function.description!=='string'||t.name!==names[i]||
     JSON.stringify(t.tools)!==JSON.stringify(i?[]:names.slice(1))||
     JSON.stringify(s)!==JSON.stringify({type:'object',properties:{id:{type:'string',enum:fixtures.map(c=>c.id)},peer:{type:'string',enum:['internal','public']}},required:['id','peer'],additionalProperties:false}))throw Error('Unsupported graph definition');
 }
 const order=[...graph.tools[0].tools];
 const cases=structuredClone(fixtures), history=[];
 const original=structuredClone(cases);
 for(const c of cases){
  if(!/^E-(17|18|19|20|21)$/.test(c.id)||!['Export','Attachment','Public summary','Archive','Preview'].includes(c.name)||c.version!==3||!Array.isArray(c.records)||c.records.some(r=>typeof r.source!=='string'||typeof r.artifact!=='string'))throw Error('Invalid sample');
 }
 if(new Set(cases.map(c=>c.id)).size!==5)throw Error('Invalid case index');
 let revision=0;
 function change(mode){
  if(!['original','copy','new'].includes(mode))throw Error('Invalid evidence');
  const c=cases.find(x=>x.id==='E-18');
  c.records=structuredClone(original.find(x=>x.id===c.id).records);
  if(mode!=='original')c.records.push({...c.records[0],minute:18,source:mode==='copy'?'Forwarded report':'Independent capture',artifact:mode==='copy'?c.records[0].artifact:'R-18-B'});
  c.mode=mode;revision++;pending=null;
 }
 let pending,serial=0;
 function evaluate(id,peer){
  const c=cases.find(x=>x.id===id);
  if(!c||!['internal','public'].includes(peer))throw Error('Unknown case or destination');
  let state,reason,packet;
  const stages={
   scout(){if(!Array.isArray(c.records))throw Error('Missing record list')},
   verify(){state=verify(c)},
   shield(){reason=help[state]||(peer!=='internal'?'Switch to internal review. Public sharing is outside scope.':'');
    packet=reason?{}:{reference:id,summary:c.name+' contains a staff-only note.'}},
   vault(){const requested=['reference','summary','staffEmail','rawEvidence'];
    return {id,version:c.version,revision,mode:c.mode||'original',peer,state,reason,packet,purpose:'Internal review',action:'submit_summary',requested,withheld:requested.filter(k=>!Object.hasOwn(packet,k))}}
  };
  let result;
  for(const step of order)result=stages[step]();
  return result;
 }
 function prepare(id,peer){
  pending=null;
  pending={decision:evaluate(id,peer),number:++serial,expires:clock()+120000};
  return structuredClone(pending);
 }
 async function finish(token,action,send,limit=3000){
  if(!pending||token!==pending.number||!['release','deny','revoke'].includes(action))throw Error('Inactive request');
  const {decision:d,expires}=pending;
  if(action==='release'&&(clock()>=expires||d.reason||JSON.stringify(evaluate(d.id,d.peer))!==JSON.stringify(d)))throw Error('Unavailable. Refresh the review.');
  pending=null;
  const release=action==='release';
  const row={...d,number:token,time:clock(),authorized:release?Object.keys(d.packet):[],attempted:false,acknowledged:false,outcome:action==='deny'?'Denied':'Revoked'};
  delete row.packet;
  row.expires=expires;
  row.alternative=evaluate(d.id,d.peer==='public'?'internal':'public').reason||'Eligible for approval';
  history.unshift(row);if(history.length>100)history.pop();
  if(release){
   row.attempted=true;row.outcome='Unknown';
   let timer;
   try{
    const ack=await Promise.race([send(structuredClone(d.packet),token),new Promise(resolve=>{timer=setTimeout(resolve,limit)})]);
    if(ack?.number===token&&ack?.reference===d.id&&ack?.accepted===true){row.outcome='Acknowledged';row.acknowledged=true}
   }catch{}finally{clearTimeout(timer)}
  }
  return structuredClone(row);
 }
 return {prepare,evaluate,finish,change,records:id=>structuredClone(cases.find(c=>c.id===id).records),history:()=>structuredClone(history)};
}
