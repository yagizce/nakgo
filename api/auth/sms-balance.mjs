import {smsDev} from '../../server/sms/dev.mjs';
export const GET=smsDev(process.env).balance;
