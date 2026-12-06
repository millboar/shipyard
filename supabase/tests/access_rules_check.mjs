// Checks the access rules on an embedded Postgres, with stand-ins for Supabase sign-in.
// Run from this folder: npm install @electric-sql/pglite@0.2 && node access_rules_check.mjs
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
const A = '11111111-1111-1111-1111-111111111111', Bu = '22222222-2222-2222-2222-222222222222';
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;`);
await db.exec(fs.readFileSync(new URL('../migrations/20261206020000_cloud_library.sql', import.meta.url), 'utf8'));
console.log('migration applied');
await db.exec(`insert into auth.users values ('${A}', '{"full_name":"Riley"}'), ('${Bu}', '{}')`);
console.log('profiles:', (await db.query('select display_name from public.profiles order by id')).rows.map(r => r.display_name));
let pass = 0, fail = 0;
const as = async (who) => { await db.exec('reset role'); if (who === 'anon') { await db.exec("set role anon; select set_config('request.jwt.claim.sub','',false)"); } else { await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${who}',false)`); } };
const expect = async (label, who, sql, check) => {
  await as(who); let res, err;
  try { res = await db.query(sql); } catch (e) { err = e.message; }
  await db.exec('reset role');
  const ok = check(res, err); ok ? pass++ : fail++;
  console.log((ok ? 'PASS ' : 'FAIL ') + label + (err ? '  [' + err + ']' : res ? `  [rows ${res.rows.length}, affected ${res.affectedRows ?? '-'}]` : ''));
};
const rows = n => (r, e) => !e && r.rows.length === n, denied = (r, e) => !!e, affected = n => (r, e) => !e && (r.affectedRows ?? 0) === n;
await expect('A creates a private pack', A, `insert into public.packs (name) values ('Meridian Directorate') returning id`, rows(1));
const pack = (await db.query(`select id from public.packs`)).rows[0].id;
await expect('A files a design in it', A, `insert into public.designs (pack_id, name, ship_class, mass, points, data) values ('${pack}', 'Bastion', 'Heavy cruiser', 36, 16, '{"name":"Bastion"}') returning id`, rows(1));
await expect('A saves a fleet', A, `insert into public.fleets (name, data) values ('Home fleet', '{"units":[]}') returning id`, rows(1));
await expect('B cannot see A private pack', Bu, `select * from public.packs`, rows(0));
await expect('B cannot see A designs', Bu, `select * from public.designs`, rows(0));
await expect('B cannot see A fleets', Bu, `select * from public.fleets`, rows(0));
await expect('B cannot put a design in A pack', Bu, `insert into public.designs (pack_id, name, data) values ('${pack}', 'Spy', '{}')`, denied);
await expect('B cannot publish A pack', Bu, `update public.packs set visibility='public' where id='${pack}'`, affected(0));
await expect('B cannot report a private pack', Bu, `insert into public.reports (pack_id, reason) values ('${pack}', 'x')`, denied);
await expect('Visitor sees no private packs', 'anon', `select * from public.packs`, rows(0));
await expect('A publishes the pack', A, `update public.packs set visibility='public' where id='${pack}'`, affected(1));
console.log('published_at set:', (await db.query(`select published_at is not null as s from public.packs`)).rows[0].s);
await expect('B sees the public pack', Bu, `select * from public.packs`, rows(1));
await expect('B sees its designs', Bu, `select * from public.designs`, rows(1));
await expect('Visitor sees it in the browse view', 'anon', `select name, author, design_count from public.public_packs`, (r, e) => !e && r.rows.length === 1 && r.rows[0].author === 'Riley' && Number(r.rows[0].design_count) === 1);
await expect('Visitor cannot read fleets', 'anon', `select * from public.fleets`, denied);
await expect('Visitor cannot create packs', 'anon', `insert into public.packs (name) values ('x')`, denied);
await expect('B still cannot edit A design', Bu, `update public.designs set name='Hacked'`, affected(0));
await expect('B still cannot delete A pack', Bu, `delete from public.packs`, affected(0));
await expect('B reports the public pack', Bu, `insert into public.reports (pack_id, reason) values ('${pack}', 'Test report')`, affected(1));
await expect('B cannot report it twice', Bu, `insert into public.reports (pack_id, reason) values ('${pack}', 'Again')`, denied);
await expect('A cannot read B report', A, `select * from public.reports`, rows(0));
await expect('B cannot rename A profile', Bu, `update public.profiles set display_name='X' where id='${A}'`, affected(0));
await expect('B renames own profile', Bu, `update public.profiles set display_name='Kestrel Admiral' where id='${Bu}'`, affected(1));
await expect('Names over 40 characters refused', Bu, `update public.profiles set display_name=repeat('x',41) where id='${Bu}'`, denied);
await expect('A unpublishes; B loses sight of it', A, `update public.packs set visibility='private' where id='${pack}'`, affected(1));
await expect('B sees nothing again', Bu, `select * from public.designs`, rows(0));
await expect('A deletes the pack, designs go with it', A, `delete from public.packs where id='${pack}'`, affected(1));
console.log('designs left:', (await db.query('select count(*)::int n from public.designs')).rows[0].n);
console.log(`\n${pass} passed, ${fail} failed`);
