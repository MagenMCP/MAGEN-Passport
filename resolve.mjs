export async function resolveNetwork(ref,base,read){
 const url=new URL(ref,base);
 const local=['127.0.0.1','localhost','[::1]'].includes(url.hostname);
 if(url.origin!==new URL(base).origin||url.username||url.password||url.search||url.hash||
    !(url.protocol==='https:'||(local&&url.protocol==='http:')))throw Error('Peer origin outside scope');
 const name=url.pathname.split('/').pop();
 if(!['passport','receipt'].includes(name))throw Error('Unsupported network');
 const manifest=await read(new URL('agent-manifest.json',url));
 const entries=manifest.networks.filter(n=>n.name===name);
 const [entry]=entries;
 if(entries.length!==1||entry.hocon!==(name==='receipt'?'receipt.json':'passport.network.json')||
    entry.front_man!==(name==='receipt'?'reviewer':'core'))throw Error('Invalid manifest');
 const graph=await read(new URL(entry.hocon,url));
 if(graph.metadata.name!==name||graph.metadata.front_agent!==entry.front_man||
    graph.tools.some(t=>t.code||t.url||t.executable||!Array.isArray(t.tools)))throw Error('Invalid graph');
 return graph;
}
