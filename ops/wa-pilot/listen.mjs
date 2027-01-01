import {makeWASocket, useSqliteAuthState, DEFAULT_CONNECTION_CONFIG, DisconnectReason, proto} from 'baileys';
import {historyTest} from './history.mjs';
import qr from 'qrcode-terminal';
import {groupPilots} from './pilot.mjs';
import {writeFileSync} from 'node:fs';

const monitors = groupPilots();
const testOnly = process.argv.includes('--history-test');
const onDemand = proto.HistorySync.HistorySyncType.ON_DEMAND;
let history;
const receive = event => {
  for (const monitor of Object.values(monitors)) monitor.receive(event);
  if (event.type==='notify') void history?.start(event.messages);
};
const auth = await useSqliteAuthState({dbPath:':memory:'});
const logger = DEFAULT_CONNECTION_CONFIG.logger.child({}, {level:'silent'});
let allowed = new Set(), active, status, reconnects = 0, failures = 0;
function report(state = status) {
  status = state;
  const summary = {version:3,reviewRules:2,time:new Date().toISOString(),status,reconnects};
  for (const [name,m] of Object.entries(monitors)) summary[name]={...m.stats,reasons:m.diagnostics.counts};
  const recent = Object.fromEntries(Object.entries(monitors).map(([name,m])=>[name,m.diagnostics.recent]));
  const file = testOnly ? './history-test.local.json' : './counts-v3.local.json';
  writeFileSync(new URL(file,import.meta.url),JSON.stringify({...summary,recent,history:history?.summary}));
  if (status !== 'QR') console.log(JSON.stringify(summary));
}
function stop(reason) {
  report(reason);
  auth.close();
  process.exit(1);
}
process.on('uncaughtException',()=>stop('local_error'));
process.on('unhandledRejection',()=>stop('session_error'));
process.on('SIGINT',()=>stop('stopped'));
function connect() {
  report('connecting');
  let ready = false;
  const pending = [];
  const socket = makeWASocket({
    auth:auth.state, logger, markOnlineOnConnect:false, syncFullHistory:false,
    shouldSyncHistoryMessage:event=>testOnly && ready && event.syncType===onDemand,
    shouldIgnoreJid:jid=>!allowed.has(jid),
    getMessage:async()=>undefined
  });
  active = socket;
  if (testOnly) socket.ev.on('messaging-history.set',event=>{
    if (active===socket && ready && event.syncType===onDemand) return history.page(event.messages);
  });
  socket.ev.on('creds.update', auth.saveCreds);
  socket.ev.on('messages.upsert', event=>{
    if (active !== socket) return;
    if (ready) receive(event);
    else if (allowed.size) {
      const messages = event.messages.filter(m=>allowed.has(m.key?.remoteJid));
      if (messages.length) pending.push({type:event.type,messages});
    }
  });
  socket.ev.on('connection.update', async ({connection,lastDisconnect,qr:code})=>{
    if (active !== socket) return;
    if (code) {
      console.clear();
      report('QR');
      console.log('Ege + Nakgo V3 | Yayin kapali | Bagli cihazlar > Cihaz bagla');
      qr.generate(code,{small:true});
    }
    if (connection === 'open') {
      console.clear();
      report('checking_group');
      try {
        const groups = await socket.groupFetchAllParticipating();
        if (active !== socket) return;
        allowed = new Set(Object.values(monitors).map(m=>m.open(groups)));
        if (testOnly) history=historyTest(groups,socket.fetchMessageHistory);
        ready = true;
        for (const event of pending) receive(event);
        pending.length = 0;
        failures = 0;
        report('Ege_Nakgo_active');
      } catch {
        if (active === socket) stop('group_check_failed');
      }
    }
    if (connection === 'close') {
      active = null;
      const reason = lastDisconnect?.error?.output?.statusCode;
      if ([DisconnectReason.loggedOut,DisconnectReason.connectionReplaced,DisconnectReason.forbidden,DisconnectReason.badSession].includes(reason)) stop('session_closed');
      if (++failures > 6) stop('connection_failed');
      if (allowed.size) reconnects++;
      report('reconnecting');
      setTimeout(connect,Math.min(30000,1000*2**(failures-1)));
    }
  });
}
setInterval(()=>report(),15000);
process.stdin.on('data',data=>{
  if (status === 'Ege_Nakgo_active' && data.toString().trim() === 'test') active.ws.close();
});
connect();
