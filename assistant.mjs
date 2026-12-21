// A read-only, in-page JSON-RPC tool host. No remote MCP discovery.
export function host(api,graph){
 const specs=graph.tools.slice(1).map(t=>({name:t.name,description:t.function.description,inputSchema:t.function.parameters}));
 return ({jsonrpc,id,method,params})=>{
  const result=data=>({jsonrpc:'2.0',id,result:data});
  const error=(code,message)=>({jsonrpc:'2.0',id,error:{code,message}});
  if(jsonrpc!=='2.0'||!Number.isInteger(id))return error(-32600,'Invalid request');
  if(method==='initialize')return result({protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'passport',version:'1.0'}});
  if(method==='tools/list')return result({tools:structuredClone(specs)});
  if(method!=='tools/call')return error(-32601,'Unknown method');
  const a=params?.arguments, name=params?.name;
  if(!specs.some(s=>s.name===name)||!a||Object.keys(a).sort().join()!=='id,peer')return error(-32602,'Invalid tool or arguments');
  try{
   const d=api.evaluate(a.id,a.peer);
   const output={scout:{case:d.id,recordCount:api.records(d.id).length},verify:{case:d.id,state:d.state},shield:{case:d.id,eligible:!d.reason,reason:d.reason},vault:{case:d.id,fields:Object.keys(d.packet)}}[name];
   return result({content:[{type:'text',text:JSON.stringify(output)}]})
  }catch{return error(-32602,'Unknown case or recipient')}
 }
}
export function explain(rpc,ids,question,selected,peer){
 const explicit=question.toUpperCase().match(/\bE[- ]?\d+\b/g)?.map(s=>'E-'+s.slice(1).replace(/[- ]/g,''));
 if(explicit?.some(id=>!ids.includes(id)))throw Error('Choose a case from E-17 through E-21.');
 const all=/\b(all|which|every|list)\b/i.test(question);
 const chosen=explicit?[...new Set(explicit)]:all?ids:[selected];
 if(!explicit&&!all&&!/why|how|what|case|share|release|send|allow|field|hold|held|evidence|status|explain|verify|review/i.test(question))return 'Ask about evidence, sharing or a case ID.';
 const audience=/\bpublic\b/i.test(question)?'public':/\binternal\b/i.test(question)?'internal':peer;
 return chosen.map(id=>{
  const call=name=>JSON.parse(rpc({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:{id,peer:audience}}}).result.content[0].text);
  const v=call('verify'),s=call('shield'),f=call('vault');
  return id+' · '+audience+' · '+v.state+'. '+(s.reason||'You can approve '+f.fields.join(' and ')+'. Staff email and raw evidence stay private.')
 }).join('\n')
}
// Optional local OpenAI-compatible inference. Only enumerated cases and policy results leave this tab.
export async function localAnswer(rpc,model,context,write,fetcher=fetch){
 if(!/^[\w.:/-]{1,90}$/.test(model))throw Error('Enter the name of an installed model.');
 const defs=rpc({jsonrpc:'2.0',id:1,method:'tools/list'}).result.tools.map(t=>({type:'function',function:{name:t.name,description:t.description,parameters:t.inputSchema}}));
 const messages=[{role:'system',content:'Explain this fictional review in two plain sentences. Use only the supplied decisions. You have no write access. Do not claim any action occurred.'},{role:'user',content:context}];
 const signal=AbortSignal.timeout(25000);
 for(let turn=0;turn<2;turn++){
  const response=await fetcher('http://127.0.0.1:11434/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',redirect:'error',signal,body:JSON.stringify({model,messages,stream:true,max_tokens:220,...(turn?{}:{tools:defs})})});
  if(!response.ok)throw Error('Local model returned '+response.status);
  let buf='',text='',size=0,calls=[],done=false;
  for await(const bytes of response.body.pipeThrough(new TextDecoderStream())){
   size+=bytes.length;if(size>100000)throw Error('Stream limit');
   const lines=(buf+bytes).split('\n');buf=lines.pop();
   for(const line of lines){
    if(!line.startsWith('data:'))continue;
    const data=line.slice(5).trim();if(data==='[DONE]'){done=true;break}
    const delta=JSON.parse(data).choices?.[0]?.delta||{};
    if(delta.content){text+=delta.content;write(text)}
    for(const tc of delta.tool_calls||[]){
     if(turn||![0,1,2,3].includes(tc.index))throw Error('Tool limit');
     const item=calls[tc.index]??={type:'function',id:'',function:{name:'',arguments:''}};
     item.id+=tc.id||'';item.function.name+=tc.function?.name||'';item.function.arguments+=tc.function?.arguments||'';
    }
   }
   if(done)break;
  }
  if(!done)throw Error('Incomplete model response');
  if(!calls.length){if(!text.trim())throw Error('Empty response');return text}
  messages.push({role:'assistant',content:null,tool_calls:calls});
  for(const tc of calls){
   const reply=rpc({jsonrpc:'2.0',id:2,method:'tools/call',params:{name:tc.function.name,arguments:JSON.parse(tc.function.arguments)}});
   if(reply.error)throw Error('Rejected model request');
   messages.push({role:'tool',tool_call_id:tc.id,content:reply.result.content[0].text});
  }
 }
}
