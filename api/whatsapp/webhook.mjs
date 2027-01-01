import webhook from '../../server/whatsapp/webhook.cjs';
import store from '../../server/whatsapp/store.cjs';
const handle = webhook.createWebhook({
  groupsOnly:true,
  ingest:messages=>store.createStore().enqueue(messages)
});
export const GET=handle;
export const POST=handle;
