const { PGlite } = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
  const db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role; create schema private');
    await db.exec(fs.readFileSync('ops/release/sms-guard.sql', 'utf8'));
    for (const role of ['anon', 'authenticated', 'service_role']) {
      await db.exec('set role ' + role);
      await assert.rejects(db.exec('update private.sms_launch set started_at=now()'), {code:'42501'});
      if (role !== 'service_role') {
        await assert.rejects(db.exec("select public.nakgo_sms_reserve('a','b')"), {code:'42501'});
      }
    }
    async function batch(start, end, expected) {
      const {rows} = await db.query(`select public.nakgo_sms_reserve(
        lpad(i::text,64,'0'),lpad(i::text,64,'0')) as result
        from generate_series($1::integer,$2::integer) i`, [start,end]);
      assert.equal(rows.length, end-start+1);
      for (const row of rows) assert.equal(row.result, expected);
    }
    await batch(1,500,'reserved');
    await batch(501,501,'blocked');
    await db.exec("reset role; update private.sms_launch set started_at=now()-interval '32 days'; set role service_role");
    await batch(501,501,'blocked');
    await db.exec("reset role; update private.sms_slots set reserved_at=now()-interval '25 hours'; set role service_role");
    await batch(501,700,'reserved');
    await batch(701,701,'blocked');
    console.log('SMS 500/501, rolling rollover, 200/201 and ACL OK');
  } finally { await db.close(); }
})().catch(error => { console.error(error.message); process.exitCode=1; });
