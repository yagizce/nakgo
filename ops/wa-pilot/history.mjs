import {groupPilots} from './pilot.mjs';

// One fixed six-hour sample per group. Only ask the paired phone for that
// group's preceding page, starting at an actual incoming message key.
export function historyTest(groups, fetchPage, clock=()=>Math.floor(Date.now()/1000)) {
  const end = clock();
  const monitors = groupPilots(()=>end,true);
  const state = new Map();
  const summary = {};
  for (const [name,monitor] of Object.entries(monitors)) {
    const id = monitor.open(groups);
    const stats = summary[name] = {status:'waiting_for_message',pages:0,counts:monitor.stats};
    state.set(id,{monitor,stats});
  }
  async function request(s,m) {
    s.stats.status='waiting_for_page';
    s.cursor=m.key.id;
    try {
      await fetchPage(50,m.key,Number(m.messageTimestamp)*1000);
    } catch { s.stats.status='partial_error'; }
  }
  async function start(messages) {
    for (const m of messages) {
      const s=state.get(m.key?.remoteJid);
      const ts=Number(m.messageTimestamp);
      if (s?.stats.status!=='waiting_for_message'||!m.key.id||!Number.isSafeInteger(ts)||ts<end||ts>clock()+60) continue;
      s.monitor.receive({type:'append',messages:[m]});
      await request(s,m);
    }
  }
  async function page(messages) {
    for (const [id,s] of state) {
      if (s.stats.status!=='waiting_for_page') continue;
      const batch=messages.filter(m=>m.key?.remoteJid===id && m.key.id &&
        Number.isSafeInteger(Number(m.messageTimestamp)) && Number(m.messageTimestamp)>0);
      if (!batch.length) continue;
      s.stats.pages++;
      s.monitor.receive({type:'append',messages:batch});
      const oldest=batch.reduce((a,b)=>Number(a.messageTimestamp)<Number(b.messageTimestamp)?a:b);
      if (Number(oldest.messageTimestamp)<=end-21600) s.stats.status='boundary_reached';
      else if (s.cursor===oldest.key.id||s.stats.pages>=20) s.stats.status='partial';
      else await request(s,oldest);
    }
  }
  return {start,page,summary:{end,...summary}};
}
