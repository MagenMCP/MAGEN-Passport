// Dedicated offline receiver. A private worker channel ties replies to the browser session.
const received=new Set();
onmessage=({data})=>{
 const {packet,number,nonce,receiver}=data;
 if(receiver?.metadata?.name!=='receipt'||receiver.metadata.front_agent!=='reviewer'||
    receiver.tools?.length!==2||receiver.tools[0].name!=='reviewer'||receiver.tools[1].name!=='check_fields'||
    JSON.stringify(receiver.tools[0].tools)!=='["check_fields"]'||JSON.stringify(receiver.tools[1].tools)!=='[]')return;
 if(!Number.isSafeInteger(number)||received.has(number)||typeof nonce!=='string'||!packet||
    Object.keys(packet).sort().join()!=='reference,summary')return;
 const name={'E-17':'Export','E-18':'Attachment'}[packet.reference];
 if(!name||packet.summary!==name+' contains a staff-only note.')return;
 received.add(number);
 postMessage({nonce,accepted:true,number,reference:packet.reference});
};
