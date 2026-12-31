import webhook from '../../server/whatsapp/webhook.cjs';
import store from '../../server/whatsapp/store.cjs';
import worker from '../../server/whatsapp/worker.cjs';

export default {
  async fetch(request, env, ctx) {
    if (env.NAKGO_ENV !== 'dev' || env.SUPABASE_URL !== 'https://axkotffqrsddbrazhcwj.supabase.co' ||
        env.VERCEL_ENV || env.WHATSAPP_INTAKE_ENABLED !== 'true') {
      return new Response('Disabled', {status:503});
    }
    const path = new URL(request.url).pathname;
    if (path === '/api/whatsapp/worker') return worker.createWorker({env})(request);
    if (path !== '/api/whatsapp/webhook') return new Response(null,{status:404});
    const handle = webhook.createWebhook({
      env, groupsOnly:true,
      async ingest(messages) {
        const queue = store.createStore({env});
        await queue.enqueue(messages);
        // A durable queue survives disconnects. A separate authenticated drain recovers retries.
        ctx.waitUntil(worker.processBatch(queue, Math.min(messages.length,5)));
      }
    });
    return handle(request);
  }
};
