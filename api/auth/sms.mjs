import {smsDev} from '../../server/sms/dev.mjs';
export const POST=smsDev(process.env).hook;
