const path = require('node:path');
const fuel = require(path.join(__dirname, '..', '..', 'server', 'fuel-price.cjs'));

module.exports = ({run}) => {
  run('EPDK motorin fiyatı', (r, ok) => {
    const row = (brand, price, date = '2026-12-26', type = 'Motorin') => `<PetrolPiyasasiIllereGoreAkaryakitFiyatlari><Tarih>${date} 00:00:00.0</Tarih><YakitTipi>${type}</YakitTipi><FirmaMarkasi>${brand}</FirmaMarkasi><Fiyat>${price}</Fiyat></PetrolPiyasasiIllereGoreAkaryakitFiyatlari>`;
    const now = Date.parse('2026-12-27T12:00:00+03:00');
    const xml = `<return><X>${row('PO', 90)}${row('PO', 80, '2026-12-25')}${row('OPET', 89)}${row('SHELL', 99)}${row('ESKI', 10, '2026-11-01')}${row('PO', 77, '2026-12-26', 'Benzin')}</X></return>`;
    const value = fuel.summarize(fuel.parse(xml, now));
    ok(value.price === 90 && value.date === '2026-12-26', 'firma başına en yeni fiyatın ortancası; eski ve benzin satırı dışarıda');
    ok(fuel.summarize(fuel.parse(xml.replace(/</g, '&lt;').replace(/>/g, '&gt;'), now)).price === 90, 'kaçışlı metin');
    ok(fuel.summarize(fuel.parse('<html>bakım</html>', now)) === null, 'okunamayan cevapta fiyat yok');
    ok(fuel.PROVINCES.length === 81 && fuel.codes('İzmir')[0] === '35' && fuel.codes('Düzce')[0] === '81', 'plaka kodları');
    ok(fuel.codes('İstanbul').join() === '341,342' && fuel.codes('Londra') === null, 'İstanbul iki yaka, bilinmeyen il yok');
    ok(r('return cities').every(c => fuel.codes(c)), 'uygulamadaki her il tanınır');
  });
};
