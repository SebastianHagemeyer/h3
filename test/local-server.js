/* Runs the whole of H3 on this computer against a real PostgreSQL, so the
 * site can be tried end to end before a school sets up Supabase.
 *
 *   cd test && npm install && npm run serve
 *   then open http://localhost:8848
 *
 * The database is PGlite (PostgreSQL 17 in WebAssembly) with
 * supabase/setup.sql run in it. Data lives in memory and is gone when this
 * stops. The staff key is printed when it starts.
 *
 * It speaks exactly what server/api.php speaks (POST server/api.php with
 * { call, args }, reply { data, error }), and the page's config.js is swapped
 * for one with backend "php". So it tests the page's PHP adapter end to end,
 * with this database standing in for the PHP file, and it is a small working
 * example of "your own server" in another language. Each call runs as the
 * anon role, the way Supabase would run it. */
import { PGlite } from "@electric-sql/pglite";
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");
const PORT = Number(process.env.PORT) || 8848;

const db = new PGlite();
await db.exec("create role anon nologin; create role authenticated nologin;");
const setup = await db.exec(readFileSync(path.join(ROOT, "supabase", "setup.sql"), "utf8"));
const staffKey = setup[setup.length - 1].rows[0].your_staff_key;

// The calls the page may make, and the type of each argument.
const CALLS = {
  h3_signin: { p_code: "text" },
  h3_save: { p_code: "text", p_sets: "jsonb" },
  h3_is_staff: { p_key: "text" },
  h3_overview: { p_key: "text" },
  h3_add_students: { p_key: "text", p_rows: "jsonb" },
  h3_remove_student: { p_key: "text", p_code: "text" },
  h3_set_issued: { p_key: "text", p_code: "text", p_issued: "int" }
};
const RETURNS_ROWS = { h3_signin: true, h3_overview: true };

// One call at a time: PGlite is a single connection, and SET ROLE must not
// leak between two calls that overlap.
let queue = Promise.resolve();
function rpc(name, args) {
  const spec = CALLS[name];
  if (!spec) return Promise.resolve({ data: null, error: { message: "Unknown call: " + name } });
  const keys = Object.keys(spec);
  const params = keys.map((k) => (spec[k] === "jsonb" ? JSON.stringify(args[k] ?? null) : args[k] ?? null));
  const sql = `select * from ${name}(${keys.map((k, i) => `${k} => $${i + 1}::${spec[k]}`).join(", ")})`;
  const run = async () => {
    try {
      await db.exec("set role anon");
      const res = await db.query(sql, params);
      return { data: RETURNS_ROWS[name] ? res.rows : Object.values(res.rows[0] || {})[0], error: null };
    } catch (e) {
      return { data: null, error: { message: e.message } };
    } finally {
      await db.exec("reset role");
    }
  };
  const p = queue.then(run);
  queue = p.catch(() => {});
  return p;
}

const TEST_CONFIG = `/* Served by test/local-server.js in place of config.js. */
window.H3_CONFIG = { backend: "php", apiUrl: "server/api.php" };
`;

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".png": "image/png", ".webp": "image/webp", ".json": "application/json" };

createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (req.method === "POST" && url.pathname === "/server/api.php") {
    let body = "";
    for await (const chunk of req) body += chunk;
    let msg = {};
    try { msg = JSON.parse(body || "{}"); } catch (e) { /* treat as empty */ }
    const out = typeof msg.call === "string"
      ? await rpc(msg.call, msg.args && typeof msg.args === "object" ? msg.args : {})
      : { data: null, error: { message: "Bad request." } };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(out));
    return;
  }
  if (url.pathname === "/config.js") {
    res.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "no-store" });
    res.end(TEST_CONFIG);
    return;
  }
  const rel = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT) || rel.startsWith("test") || !existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404); res.end("Not found"); return;
  }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
  res.end(readFileSync(file));
}).listen(PORT, "127.0.0.1", () => {
  console.log(`H3 on a local PostgreSQL: http://localhost:${PORT}`);
  console.log(`Student code: H3TEST    Staff key: ${staffKey}`);
});
