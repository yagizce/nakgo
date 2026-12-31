import { randomBytes, createHmac } from 'node:crypto';
import worker from '../../server/whatsapp/worker.cjs';

export const reasons = {
  cancelled:'İptal veya kapanan iş',vehicle_options:'Birden fazla araç veya kasa seçeneği',
  copied_context:'İletilmiş veya alıntılı mesaj',
  district_only:'İlçe biliniyor, il belirsiz',route_ambiguous:'Birden fazla rota',
  weight_invalid:'Geçersiz tonaj',weight_review:'Tonaj sınır dışında',weight_uncertain:'Tonaj net değil',
  weight_ambiguous:'Birden fazla tonaj',cargo_ambiguous:'Birden fazla yük türü',
  timing_ambiguous:'Çelişkili tarih',note_conflict:'Çelişkili not',conditions_review:'Özel taşıma koşulu',
  vehicle_count_review:'Birden fazla araç',
  missing_phone:'Geçerli telefon yok', multiple_phones:'Birden fazla telefon',
  link_or_invite:'Bağlantı veya grup daveti', closed_or_request:'İptal, kapanmış iş veya yük arayışı',
  origin_missing:'Çıkış yeri eksik', route_incomplete:'Güzergâh eksik',
  kind_unknown:'Yük ve boş araç ifadeleri çelişiyor', vehicle_review:'Boş araç tipi belirsiz',
  contact_review:'İletişim belirsiz', route_order_review:'Güzergâh yönü belirsiz',
  location_alias_review:'Yer kısaltması belirsiz', truck_calendar_review:'Boş araç tarihi eksik',
  message_overflow_review:'30 aday sınırı', multi_stop:'Birden çok varış',
  same_city:'Aynı şehir', too_long:'Mesaj 4096 karakteri aşıyor'
};

export function selectGroup(groups, pinned, name='ege yük operasyon ağı') {
  if (!['ege yük operasyon ağı','nakgo'].includes(name)) throw Error('invalid_group');
  const matches = Object.values(groups).filter(group =>
    group.subject?.normalize('NFC').toLocaleLowerCase('tr-TR').replace(/[^\p{L}\p{N}]+/gu, ' ').trim() === name
    && group.id.endsWith('@g.us'));
  if (matches.length !== 1 || (pinned && matches[0].id !== pinned)) throw Error('group_mismatch');
  return matches[0].id;
}

function deduplicator(clock) {
  const key = randomBytes(32);
  const seen = new Map();
  return value=>{
    const now = clock();
    for (const [hash, until] of seen) {
      if (until > now) break;
      seen.delete(hash);
    }
    const hash = createHmac('sha256',key).update(value).digest('hex');
    if (seen.has(hash)) return true;
    seen.set(hash, now+21600);
    return false;
  };
}

export function groupPilots(clock = () => Math.floor(Date.now()/1000), history = false) {
  const duplicate = deduplicator(clock);
  return {ege:pilot(clock,'ege yük operasyon ağı',duplicate,history),nakgo:pilot(clock,'nakgo',duplicate,history)};
}

export function pilot(clock = () => Math.floor(Date.now()/1000), name='ege yük operasyon ağı', duplicate=deduplicator(clock), history=false, observe) {
  const stats = {messages:0, replay:0, offline:0, skipped:0, uncertain:0, candidates:0, similar:0, errors:0};
  const diagnostics = {counts:{},recent:[]};
  let start, group;
  function open(groups) {
    group = selectGroup(groups, group, name);
    start ??= clock()+1;
    return group;
  }
  function receive({messages,type}) {
    if (!group || !['append','notify'].includes(type)) return;
    for (const {key:k,messageTimestamp,message} of messages) {
      if (k?.remoteJid !== group || k.fromMe || !k.id || !message) continue;
      const ts = Number(messageTimestamp);
      const now = clock();
      if (!Number.isSafeInteger(ts) || ts <= now-21600 || ts > now+(history?0:60)) continue;
      if (!history && ts < start) continue;
      const body = message.conversation || message.extendedTextMessage?.text ||
        message.imageMessage?.caption || message.videoMessage?.caption;
      if (typeof body !== 'string' || !body.trim()) continue;
      if (duplicate('msg:'+group+':'+k.id)) { stats.replay++; continue; }
      stats.messages++;
      if (type === 'append') stats.offline++;
      try {
        const decisions = {};
        function explain(code) {
          const label = reasons[code] || 'Diğer kontrol';
          decisions[label] = (decisions[label] || 0)+1;
          diagnostics.counts[label] = (diagnostics.counts[label] || 0)+1;
        }
        const context = (message.extendedTextMessage || message.imageMessage || message.videoMessage)?.contextInfo;
        let items = [];
        if (context?.isForwarded || context?.forwardingScore > 0 || context?.quotedMessage || context?.stanzaId)
          explain('copied_context');
        else if (body.length > 4096) explain('too_long');
        else items = worker.reviewCandidates(body,explain);
        if (!items.length) stats.skipped++;
        for (const item of items) {
          // Compare normalized facts across groups. Keep uncertain variants separate.
          const facts=JSON.stringify([item.fields,item.contactPhones,item.issues,
            item.issues.some(code=>code!=='multiple_phones') ? item.fingerprint : null]);
          const repeated=duplicate('listing:'+facts);
          if(observe) observe(item,repeated,stats.messages);
          if (repeated) { stats.similar++; continue; }
          if (item.issues.length) {
            stats.uncertain++;
            for (const issue of new Set(item.issues)) {
              if (issue !== 'route_or_contact_review') explain(issue);
              else if (item.fields.destinations.length !== 1) explain('multi_stop');
              else if (item.fields.from.city === item.fields.destinations[0].city) explain('same_city');
              else explain('contact_review');
            }
          }
          else stats.candidates++;
        }
        if (Object.keys(decisions).length) {
          diagnostics.recent.push({sequence:stats.messages,decisions});
          if (diagnostics.recent.length > 25) diagnostics.recent.shift();
        }
      } catch { stats.errors++; }
    }
  }
  return {open,receive,stats,diagnostics};
}
