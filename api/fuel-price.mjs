import fuelPrice from '../server/fuel-price.cjs';
// Çıkış ilinin EPDK motorin fiyatı; anahtar gerektirmez.
export const GET=fuelPrice.createHandler();
