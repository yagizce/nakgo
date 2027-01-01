import fuelPrice from '../../../server/fuel-price.cjs';
const fuel = fuelPrice.createHandler();
const host='nakgo-193-dev.yagizyedek8.workers.dev';
const project='https://axkotffqrsddbrazhcwj.supabase.co';
export default {
 async fetch(req,env){
  const u=new URL(req.url);
  const reply=(status,body={})=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  if(u.origin!=='https://'+host||env.NAKGO_ENV!=='dev'||env.SUPABASE_URL!==project)return reply(403);
  if(req.method!=='GET'&&req.method!=='HEAD')return reply(405);
  if(u.pathname==='/api/fuel-price'&&req.method==='GET')return fuel(req);
  if(u.pathname==='/api/auth/config'){
   if(!/^sb_publishable_[a-zA-Z0-9_-]{16,200}$/.test(env.SUPABASE_PUBLISHABLE_KEY||''))return reply(503);
   return reply(200,{surface:'app',api:'v0',enabled:true,marketplaceEnabled:true,url:project,publishableKey:env.SUPABASE_PUBLISHABLE_KEY});
  }
  if(u.pathname.startsWith('/api/'))return reply(404);
  return env.ASSETS.fetch(req);
 }
};
