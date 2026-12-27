'use strict';
// Çıkış ilinin motorin fiyatı: EPDK'nın anahtarsız SOAP servisinden (genelSorgu 72) dağıtıcı bildirimleri alınır,
// her firmanın en yeni fiyatının ortancası döner. Sonuç 6 saat saklanır; servis yanıt vermezse fiyat verilmez.
const URL_ = 'https://lisansws.epdk.gov.tr/services/bildirimPetrolAkaryakitFiyatlari.bildirimPetrolAkaryakitFiyatlariHttpSoap11Endpoint';
const TTL = 6 * 3600 * 1000;
const MAX_AGE = 7 * 86400 * 1000;

// Sıra plaka koduna göredir.
const PROVINCES = ('Adana,Adıyaman,Afyonkarahisar,Ağrı,Amasya,Ankara,Antalya,Artvin,Aydın,Balıkesir,Bilecik,Bingöl,Bitlis,Bolu,Burdur,Bursa,Çanakkale,Çankırı,Çorum,Denizli,' +
  'Diyarbakır,Edirne,Elazığ,Erzincan,Erzurum,Eskişehir,Gaziantep,Giresun,Gümüşhane,Hakkari,Hatay,Isparta,Mersin,İstanbul,İzmir,Kars,Kastamonu,Kayseri,Kırklareli,Kırşehir,' +
  'Kocaeli,Konya,Kütahya,Malatya,Manisa,Kahramanmaraş,Mardin,Muğla,Muş,Nevşehir,Niğde,Ordu,Rize,Sakarya,Samsun,Siirt,Sinop,Sivas,Tekirdağ,Tokat,' +
  'Trabzon,Tunceli,Şanlıurfa,Uşak,Van,Yozgat,Zonguldak,Aksaray,Bayburt,Karaman,Kırıkkale,Batman,Şırnak,Bartın,Ardahan,Iğdır,Yalova,Karabük,Kilis,Osmaniye,Düzce').split(',');

// EPDK İstanbul'u iki yaka olarak verir: 341 Anadolu, 342 Avrupa.
function codes(city) {
  const i = PROVINCES.indexOf(city);
  if (i < 0) return null;
  return city === 'İstanbul' ? ['341', '342'] : [String(i + 1)];
}

const request = code => '<Envelope xmlns="http://schemas.xmlsoap.org/soap/envelope/"><Body>' +
  '<genelSorgu xmlns="http://genel.service.ws.epvys.g222.tubitak.gov.tr/">' +
  `<sorguNo xmlns="">72</sorguNo><parametreler xmlns="">${code}</parametreler></genelSorgu></Body></Envelope>`;

// Sonuç XML'i `return` alanında doğrudan ya da kaçışlı metin olarak gelebilir.
function parse(xml, now) {
  const text = String(xml).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const rows = [];
  for (const [, row] of text.matchAll(/<PetrolPiyasasiIllereGoreAkaryakitFiyatlari>([\s\S]*?)<\/PetrolPiyasasiIllereGoreAkaryakitFiyatlari>/g)) {
    const field = name => (new RegExp(`<${name}>([^<]*)</${name}>`).exec(row) || [])[1] || '';
    if (field('YakitTipi') !== 'Motorin') continue;
    const date = field('Tarih').slice(0, 10), price = Number(field('Fiyat'));
    const age = now - Date.parse(date + 'T00:00:00+03:00');
    if (price > 0 && price < 1000 && age < MAX_AGE) rows.push({brand: field('FirmaMarkasi'), date, price});
  }
  return rows;
}

function summarize(rows) {
  const latest = new Map();
  for (const r of rows) {
    const key = r.side + '|' + r.brand;
    if (!latest.has(key) || r.date > latest.get(key).date) latest.set(key, r);
  }
  const list = [...latest.values()];
  if (!list.length) return null;
  const prices = list.map(r => r.price).sort((a, b) => a - b), mid = prices.length >> 1;
  const price = prices.length % 2 ? prices[mid] : (prices[mid - 1] + prices[mid]) / 2;
  return {price: Math.round(price * 100) / 100, date: list.map(r => r.date).sort().at(-1)};
}

function createHandler({fetchImpl = (...a) => fetch(...a), now = () => Date.now()} = {}) {
  const cache = new Map();
  const reply = (status, body, cacheControl) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': cacheControl}});
  return async function handler(req) {
    const city = new URL(req.url).searchParams.get('city'), list = codes(city);
    if (!list) return reply(400, {error: 'city'}, 'no-store');
    let hit = cache.get(city);
    if (!hit || now() - hit.at >= TTL) {
      try {
        const rows = await Promise.all(list.map(async code => {
          const res = await fetchImpl(URL_, {method: 'POST', headers: {'content-type': 'text/xml; charset=utf-8', SOAPAction: '"genelSorgu"'}, body: request(code), signal: AbortSignal.timeout(8000)});
          if (!res.ok) throw new Error('EPDK ' + res.status);
          return parse(await res.text(), now()).map(r => ({...r, side: code}));
        }));
        const value = summarize(rows.flat());
        if (!value) throw new Error('EPDK: güncel motorin fiyatı yok');
        hit = {at: now(), value};
        cache.set(city, hit);
      } catch (e) {
        console.warn('fuel-price', city, e.message);
        return reply(503, {error: 'unavailable'}, 'no-store');
      }
    }
    return reply(200, {city, ...hit.value}, 'public, max-age=3600, s-maxage=21600');
  };
}

module.exports = {PROVINCES, codes, parse, summarize, createHandler};
