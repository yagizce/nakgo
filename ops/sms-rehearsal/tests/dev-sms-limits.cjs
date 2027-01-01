const {PGlite}=require('@electric-sql/pglite'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{const db=new PGlite();
await db.exec('create role anon;create role authenticated;create role service_role;create schema private');
await db.exec(fs.readFileSync('ops/dev/sms-guard.sql','utf8'));
async function reserve(i,tel){return (await db.query('select public.nakgo_sms_reserve($1,$2) v',[String(i).padStart(64,'0'),String(tel).padStart(64,'0')])).rows[0].v}
for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(reserve(1,1),{code:'42501'})}
await db.exec('set role service_role');
assert.deepEqual(await Promise.all([reserve(1,1),reserve(2,1)]),['reserved','blocked']);
assert.equal(await reserve(1,1),'blocked');
await db.exec("select public.nakgo_sms_accept(lpad('1',64,'0'))");
assert.equal(await reserve(1,1),'duplicate');
async function age(span){await db.exec("reset role;update private.sms_dev_slots set reserved_at=reserved_at-interval '"+span+"';set role service_role")}
for(let i=2;i<=3;i++){await age('61 seconds');assert.equal(await reserve(i,1),'reserved')}
await age('61 seconds');assert.equal(await reserve(4,1),'blocked');
await age('1 hour');for(let i=4;i<=5;i++){await age('61 seconds');assert.equal(await reserve(i,1),'reserved')}
await age('1 hour'); assert.equal(await reserve(6,1),'blocked');
for(let i=6;i<=20;i++)assert.equal(await reserve(i,i),'reserved');
assert.equal(await reserve(21,21),'blocked');await age('25 hours');assert.equal(await reserve(21,21),'reserved');
console.log('ACL + duplicate + cooldown + hourly/daily limits + recovery OK');await db.close()})().catch(e=>{console.error(e.message);process.exitCode=1})
