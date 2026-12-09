/* Checks supabase/setup.sql on a real PostgreSQL, with nothing to install
 * beyond `npm install` in this folder. PGlite is PostgreSQL 17 compiled to
 * WebAssembly, so the SQL runs exactly as it would in a fresh Supabase
 * project.
 *
 *   cd test && npm install && npm test
 *
 * Supabase's browser key acts as the database role "anon", so every check
 * that matters runs as anon, the same as a student's browser would. */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SETUP = readFileSync(path.join(HERE, "..", "supabase", "setup.sql"), "utf8");

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log("  ok    " + name); }
  else { failed++; console.log("  FAIL  " + name + (detail ? "  (" + detail + ")" : "")); }
}
const section = (t) => console.log("\n" + t);

// Supabase makes these roles; a bare PostgreSQL does not have them.
async function freshDb() {
  const db = new PGlite();
  await db.exec("create role anon nologin; create role authenticated nologin;");
  return db;
}

// Call an H3 function as the browser does: as anon, with named arguments.
// Table functions give rows; the rest give one value. Errors come back as
// { error } like supabase-js, instead of throwing.
const CASTS = { p_sets: "jsonb", p_rows: "jsonb", p_old: "jsonb", p_new: "jsonb", p_issued: "int" };
async function rpc(db, name, args = {}) {
  const keys = Object.keys(args);
  const params = keys.map((k) => (CASTS[k] === "jsonb" ? JSON.stringify(args[k]) : args[k]));
  const call = `${name}(${keys.map((k, i) => `${k} => $${i + 1}::${CASTS[k] || "text"}`).join(", ")})`;
  try {
    await db.exec("set role anon");
    const set = await db.query(`select proretset from pg_proc where proname = $1`, [name]);
    const res = await db.query(`select * from ${call}`, params);
    const data = set.rows[0] && set.rows[0].proretset ? res.rows : res.rows[0] && Object.values(res.rows[0])[0];
    return { data, error: null };
  } catch (e) {
    return { data: null, error: { message: e.message } };
  } finally {
    await db.exec("reset role");
  }
}
async function asAnon(db, sql) {
  try { await db.exec("set role anon"); await db.query(sql); return null; }
  catch (e) { return e.message; }
  finally { await db.exec("reset role"); }
}

const db = await freshDb();

section("Setup");
const first = await db.exec(SETUP);
const key = first[first.length - 1].rows[0].your_staff_key;
check("setup.sql runs on a fresh database", true);
check("it makes a first staff key (32 characters)", typeof key === "string" && key.length === 32, key && key.length);
let again;
try { again = await db.exec(SETUP); } catch (e) { again = null; }
check("running it a second time is safe", Boolean(again));
check("...and shows the same staff key", again && again[again.length - 1].rows[0].your_staff_key === key);
const tables = await db.query("select relname, relrowsecurity from pg_class where relname in ('h3_roster','h3_results','h3_staff_keys') order by relname");
check("all three tables have row level security on", tables.rows.length === 3 && tables.rows.every((r) => r.relrowsecurity));

section("The public key cannot touch the tables");
for (const t of ["h3_roster", "h3_results", "h3_staff_keys"]) {
  const err = await asAnon(db, `select * from ${t}`);
  check(`cannot read ${t}`, err && /permission denied/i.test(err), err || "it could");
}
check("cannot add itself to the roster", /permission denied/i.test(await asAnon(db, "insert into h3_roster (code) values ('HACK001')") || ""));
check("cannot make itself a staff key", /permission denied/i.test(await asAnon(db, "insert into h3_staff_keys (key) values (repeat('x', 30))") || ""));
check("cannot call the internal merge function", /permission denied/i.test((await rpc(db, "h3_merge", { p_old: {}, p_new: {} })).error?.message || ""));

section("Students sign in");
let r = await rpc(db, "h3_signin", { p_code: " h3test " });
check("the test account signs in (any case, spaces trimmed)", r.data?.length === 1 && r.data[0].code === "H3TEST", JSON.stringify(r));
check("...with empty work to start", r.data && JSON.stringify(r.data[0].sets) === "{}");
r = await rpc(db, "h3_signin", { p_code: "NOBODY99" });
check("an unknown code gets nothing back", Array.isArray(r.data) && r.data.length === 0);

section("Staff keys");
check("a wrong key is refused", (await rpc(db, "h3_is_staff", { p_key: "x".repeat(32) })).data === false);
check("a short key is refused", (await rpc(db, "h3_is_staff", { p_key: "abc" })).data === false);
check("the real key works", (await rpc(db, "h3_is_staff", { p_key: key })).data === true);
check("the real key works with spaces round it", (await rpc(db, "h3_is_staff", { p_key: "  " + key + " " })).data === true);

section("Saving work (two devices can't wipe each other)");
r = await rpc(db, "h3_save", { p_code: "NOBODY99", p_sets: { "1a": {} } });
check("an unknown code cannot save", /not on the H3 list/.test(r.error?.message || ""), r.error?.message);
r = await rpc(db, "h3_save", { p_code: "H3TEST", p_sets: { "1a": { q1: { v: "12", ok: false, n: 1, t: 1000 } } } });
check("first answer saves", r.data?.["1a"]?.q1?.v === "12", JSON.stringify(r));
r = await rpc(db, "h3_save", { p_code: "H3TEST", p_sets: { "1a": { q1: { v: "OLD", ok: false, n: 1, t: 500 } } } });
check("an OLDER answer from another device does not overwrite it", r.data?.["1a"]?.q1?.v === "12");
r = await rpc(db, "h3_save", { p_code: "h3test", p_sets: { "1a": { q1: { v: "13", ok: true, n: 2, t: 2000 } } } });
check("a NEWER answer replaces it", r.data?.["1a"]?.q1?.v === "13" && r.data["1a"].q1.ok === true);
r = await rpc(db, "h3_save", { p_code: "H3TEST", p_sets: { "1a": { q2: { v: "7", ok: true, n: 1, t: 3000 } }, "2b": { q1: { v: "x", ok: false, n: 1, t: 3000 } } } });
check("other questions and sets are added alongside", r.data?.["1a"]?.q1?.v === "13" && r.data["1a"].q2?.v === "7" && r.data["2b"]?.q1?.v === "x");
r = await rpc(db, "h3_save", { p_code: "H3TEST", p_sets: [1, 2, 3] });
check("junk (not an object) is refused", Boolean(r.error));
r = await rpc(db, "h3_save", { p_code: "H3TEST", p_sets: { big: { q: { v: "x".repeat(1600000), t: 1 } } } });
check("a huge save is refused", Boolean(r.error));
r = await rpc(db, "h3_signin", { p_code: "H3TEST" });
check("signing in again brings the saved work back", r.data?.[0]?.sets?.["1a"]?.q2?.v === "7");

section("Teacher: adding students");
const rows = [
  { code: "abc0012", first_name: "  Ava ", last_name: "Smith", class: "7a" },
  { code: "XYZ0034", first_name: "Liam", last_name: "Nguyen", class: "7A" },
  { code: "AB", first_name: "Too", last_name: "Short", class: "7A" },
  { code: "BAD-001", first_name: "Bad", last_name: "Code", class: "7A" },
  { code: "", first_name: "No", last_name: "Code", class: "7A" }
];
r = await rpc(db, "h3_add_students", { p_key: "x".repeat(32), p_rows: rows });
check("a wrong key cannot add students", /Not a staff key/.test(r.error?.message || ""));
r = await rpc(db, "h3_add_students", { p_key: key, p_rows: rows });
check("only the valid codes are added (2 of 5)", r.data === 2, JSON.stringify(r));
r = await rpc(db, "h3_signin", { p_code: "ABC0012" });
check("codes and classes are stored in capitals, names trimmed", r.data?.[0]?.code === "ABC0012" && r.data[0].class === "7A" && r.data[0].first_name === "Ava");
r = await rpc(db, "h3_add_students", { p_key: key, p_rows: Array.from({ length: 601 }, (_, i) => ({ code: "S" + (1000 + i) })) });
check("more than 600 at once is refused", Boolean(r.error));

section("Teacher: green notes");
check("recording 3 notes works", (await rpc(db, "h3_set_issued", { p_key: key, p_code: "ABC0012", p_issued: 3 })).data === 3);
check("a negative number becomes 0", (await rpc(db, "h3_set_issued", { p_key: key, p_code: "ABC0012", p_issued: -5 })).data === 0);
check("a silly number is capped at 1000", (await rpc(db, "h3_set_issued", { p_key: key, p_code: "ABC0012", p_issued: 5000 })).data === 1000);
await rpc(db, "h3_set_issued", { p_key: key, p_code: "ABC0012", p_issued: 4 });
check("an unknown student is an error", Boolean((await rpc(db, "h3_set_issued", { p_key: key, p_code: "NOBODY99", p_issued: 1 })).error));
check("a wrong key cannot record notes", Boolean((await rpc(db, "h3_set_issued", { p_key: "x".repeat(32), p_code: "ABC0012", p_issued: 1 })).error));
await rpc(db, "h3_add_students", { p_key: key, p_rows: [{ code: "ABC0012", first_name: "Ava", last_name: "Smith-Jones", class: "7A" }] });
r = await rpc(db, "h3_overview", { p_key: key });
const ava = r.data?.find((x) => x.code === "ABC0012");
check("re-adding a student updates the name but keeps their notes", ava?.last_name === "Smith-Jones" && ava.notes_issued === 4, JSON.stringify(ava));

section("Teacher: class overview");
check("a wrong key cannot see the class", /Not a staff key/.test((await rpc(db, "h3_overview", { p_key: "x".repeat(32) })).error?.message || ""));
check("the real key sees everyone (3 students)", r.data?.length === 3, r.data?.length);
check("...sorted by class, then surname", r.data && r.data.map((x) => x.code).join(",") === "XYZ0034,ABC0012,H3TEST", r.data && r.data.map((x) => x.code).join(","));
check("...with their saved work", r.data?.find((x) => x.code === "H3TEST")?.sets?.["2b"]?.q1?.v === "x");

section("Teacher: removing a student");
check("a wrong key cannot remove anyone", Boolean((await rpc(db, "h3_remove_student", { p_key: "x".repeat(32), p_code: "H3TEST" })).error));
check("removing works", (await rpc(db, "h3_remove_student", { p_key: key, p_code: "h3test" })).data === true);
check("their saved work goes with them", (await db.query("select count(*)::int as n from h3_results where code = 'H3TEST'")).rows[0].n === 0);
check("they can no longer sign in", (await rpc(db, "h3_signin", { p_code: "H3TEST" })).data?.length === 0);
check("removing them again just says no", (await rpc(db, "h3_remove_student", { p_key: key, p_code: "H3TEST" })).data === false);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
