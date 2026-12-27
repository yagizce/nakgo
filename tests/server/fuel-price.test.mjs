import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import fuel from '../../server/fuel-price.cjs';

const row = (brand, price, date = '2026-12-26', type = 'Motorin') => `<PetrolPiyasasiIllereGoreAkaryakitFiyatlari><Tarih>${date} 00:00:00.0</Tarih><YakitTipi>${type}</YakitTipi><FirmaMarkasi>${brand}</FirmaMarkasi><Fiyat>${price}</Fiyat></PetrolPiyasasiIllereGoreAkaryakitFiyatlari>`;
const now = Date.parse('2026-12-27T12:00:00+03:00');
const xml = `<return><X>${row('PO', 90)}${row('PO', 80, '2026-12-25')}${row('OPET', 89)}${row('SHELL', 99)}${row('ESKI', 10, '2026-11-01')}${row('PO', 77, '2026-12-26', 'Benzin')}</X></return>`;

test('EPDK motorin fiyatı: firma başına en yeni fiyatın ortancası', () => {
  const value = fuel.summarize(fuel.parse(xml, now));
  assert.equal(value.price, 90);
  assert.equal(value.date, '2026-12-26');
  assert.equal(fuel.summarize(fuel.parse(xml.replace(/</g, '&lt;').replace(/>/g, '&gt;'), now)).price, 90);
  assert.equal(fuel.summarize(fuel.parse('<html>bakım</html>', now)), null);
});

test('EPDK il kodları uygulamadaki illerle uyumlu', () => {
  const cities = vm.runInNewContext(fs.readFileSync(new URL('../../src/js/config.js', import.meta.url), 'utf8') + ';cities');
  assert.equal(fuel.PROVINCES.length, 81);
  assert.equal(fuel.codes('İzmir')[0], '35');
  assert.equal(fuel.codes('İstanbul').join(), '341,342');
  assert.equal(fuel.codes('Londra'), null);
  assert.ok(Object.values(cities).length > 0);
  for (const city of Array.isArray(cities) ? cities : Object.keys(cities)) assert.ok(fuel.codes(city), city);
});
