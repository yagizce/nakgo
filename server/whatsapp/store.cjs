'use strict';
function createStore({env=process.env,fetchImpl=fetch}={}) {
  const project = env.VERCEL_ENV === 'production' ? 'fimlifldsivecezbxwuo' : 'axkotffqrsddbrazhcwj';
  const url = 'https://' + project + '.supabase.co';
  const token = env.WHATSAPP_WORKER_JWT;
  const key = env.SUPABASE_PUBLISHABLE_KEY;
  if (env.WHATSAPP_INTAKE_ENABLED !== 'true' || env.SUPABASE_URL !== url ||
      !key?.startsWith('sb_publishable_') || !token) throw Error('store_not_configured');
  // The API verifies the signature. Refuse a broad or wrong-project credential locally.
  const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
  if (claims.role !== 'nakgo_wa_worker' || claims.ref !== project ||
      !Number.isFinite(claims.exp) || claims.exp <= Date.now()/1000) throw Error('worker_identity');
  async function rpc(name,args) {
    const response = await fetchImpl(url+'/rest/v1/rpc/nakgo_wa_'+name,{
      method:'POST',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify(args),signal:AbortSignal.timeout(6000),redirect:'manual'
    });
    if (!response.ok) throw Error('queue_unavailable');
    const raw = await response.text();
    return raw ? JSON.parse(raw) : null;
  }
  return {
    async enqueue(messages) {
      for (let i=0;i<messages.length;i+=100) {
        const added = await rpc('ingest',{p_messages:messages.slice(i,i+100)});
        if (!Number.isInteger(added) || added < 0 || added > Math.min(100,messages.length-i)) throw Error('invalid_ack');
      }
    },
    claim:()=>rpc('claim',{}),
    complete:(id,lease,drafts)=>rpc('finish',{p_id:id,p_lease:lease,p_drafts:drafts}),
    fail:(id,lease)=>rpc('fail',{p_id:id,p_lease:lease})
  };
}
module.exports={createStore};
