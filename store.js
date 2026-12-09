/* H3 store: where logins and marks are kept.
 *
 * h3.js talks to its backend through one method only:
 *
 *   db.rpc(name, args)  ->  Promise of { data, error }
 *
 * error is null on success, or an object with a .message to show. There are
 * seven calls. A backend is anything that answers them:
 *
 *   h3_signin({ p_code })
 *     -> [ { code, first_name, last_name, class, sets } ]   or [] if unknown
 *   h3_save({ p_code, p_sets })
 *     -> sets, after merging p_sets into what is stored (keep the answer with
 *        the larger "t" for each question, so two devices cannot wipe each
 *        other's work). Error if the code is not on the roster.
 *   h3_is_staff({ p_key })
 *     -> true or false
 *   h3_overview({ p_key })                            (staff only)
 *     -> [ { code, first_name, last_name, class, notes_issued, sets, updated_at } ]
 *   h3_add_students({ p_key, p_rows: [{ code, first_name, last_name, class }] })
 *     -> how many were added or updated (staff only; never resets notes_issued)
 *   h3_remove_student({ p_key, p_code })              -> true or false (staff only)
 *   h3_set_issued({ p_key, p_code, p_issued })        -> the new count (staff only)
 *
 * "sets" is the page's own shape: { setId: { questionId: { v, ok, n, t } } }
 * (value typed, correct, attempts, time in ms). Store it as it comes.
 * Codes are compared in upper case.
 *
 * Three backends are built in, picked by config.js:
 *   "supabase"  the functions in supabase/setup.sql, called with supabase-js
 *   "php"       server/api.php on the school's own web server (SQLite or
 *               MySQL); see server/README.md
 *   "local"     everything in this browser's localStorage: no server at all.
 *               For trying H3 out, or one shared classroom computer. The
 *               teacher view only sees students who used THIS browser.
 * To use your own server instead, add an adapter to ADAPTERS below (or set
 * window.H3_CONFIG.adapter to an object with an rpc method) and point it at
 * your API. Nothing in h3.js needs to change.
 */
(function () {
  "use strict";

  const ok = (data) => Promise.resolve({ data, error: null });
  const fail = (message) => Promise.resolve({ data: null, error: { message } });

  // Newest answer wins for each question (the same rule as h3_merge in SQL).
  function mergeSets(oldSets, newSets) {
    const out = JSON.parse(JSON.stringify(oldSets || {}));
    const t = (a) => (a && typeof a.t === "number" ? a.t : Number(a && a.t) || 0);
    Object.keys(newSets || {}).forEach((sid) => {
      const qs = newSets[sid];
      if (!qs || typeof qs !== "object") return;
      out[sid] = out[sid] || {};
      Object.keys(qs).forEach((qid) => {
        const inc = qs[qid], cur = out[sid][qid];
        if (inc && typeof inc === "object" && (!cur || t(inc) > t(cur))) out[sid][qid] = inc;
      });
    });
    return out;
  }

  const ADAPTERS = {
    // ---- Supabase: run supabase/setup.sql in your project first ------------
    supabase(cfg) {
      if (!window.supabase || !cfg.supabaseUrl || !cfg.supabaseKey) return null;
      const client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
        // H3 keeps its own tiny session (the student row), not a Supabase login.
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
      });
      return { rpc: (name, args) => client.rpc(name, args) };
    },

    // ---- PHP: server/api.php on the school's own web server -----------------
    php(cfg) {
      const url = cfg.apiUrl || "server/api.php";
      return {
        rpc: (name, args) => fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ call: name, args: args || {} })
        })
          .then((r) => r.json())
          .catch(() => ({ data: null, error: { message: "H3 can't reach its server right now." } }))
      };
    },

    // ---- Local: this browser only ------------------------------------------
    local(cfg) {
      const KEY = "h3-local-db";
      const staffKey = String(cfg.localStaffKey || "teacher");
      const load = () => {
        let d;
        try { d = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { d = null; }
        d = d || { roster: {}, results: {} };
        // A test account, so the page can be tried before any class is added.
        if (!d.roster.H3TEST) d.roster.H3TEST = { first_name: "Test", last_name: "Student", class: "TEST", notes_issued: 0 };
        return d;
      };
      const save = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* full or private */ } };
      const up = (c) => String(c || "").trim().toUpperCase();
      const isStaff = (k) => String(k || "").trim() === staffKey;
      const row = (d, code) => Object.assign({ code }, d.roster[code], { sets: (d.results[code] || {}).sets || {} });

      const calls = {
        h3_signin({ p_code }) {
          const d = load(), code = up(p_code);
          return ok(d.roster[code] ? [row(d, code)] : []);
        },
        h3_save({ p_code, p_sets }) {
          const d = load(), code = up(p_code);
          if (!d.roster[code]) return fail("That code is not on the H3 list.");
          const merged = mergeSets((d.results[code] || {}).sets, p_sets);
          d.results[code] = { sets: merged, updated_at: new Date().toISOString() };
          save(d);
          return ok(merged);
        },
        h3_is_staff({ p_key }) { return ok(isStaff(p_key)); },
        h3_overview({ p_key }) {
          if (!isStaff(p_key)) return fail("Not a staff key.");
          const d = load();
          const rows = Object.keys(d.roster).map((code) => Object.assign(row(d, code), {
            notes_issued: d.roster[code].notes_issued || 0,
            updated_at: (d.results[code] || {}).updated_at || null
          }));
          rows.sort((a, b) => (a.class + a.last_name + a.first_name).localeCompare(b.class + b.last_name + b.first_name));
          return ok(rows);
        },
        h3_add_students({ p_key, p_rows }) {
          if (!isStaff(p_key)) return fail("Not a staff key.");
          const d = load();
          let n = 0;
          (p_rows || []).forEach((r) => {
            const code = up(r.code);
            if (!/^[A-Z0-9]{3,20}$/.test(code)) return;
            const keep = d.roster[code] ? d.roster[code].notes_issued || 0 : 0;
            d.roster[code] = {
              first_name: String(r.first_name || "").trim().slice(0, 60),
              last_name: String(r.last_name || "").trim().slice(0, 60),
              class: String(r.class || "").trim().toUpperCase().slice(0, 20),
              notes_issued: keep
            };
            n++;
          });
          save(d);
          return ok(n);
        },
        h3_remove_student({ p_key, p_code }) {
          if (!isStaff(p_key)) return fail("Not a staff key.");
          const d = load(), code = up(p_code), had = Boolean(d.roster[code]);
          delete d.roster[code]; delete d.results[code];
          save(d);
          return ok(had);
        },
        h3_set_issued({ p_key, p_code, p_issued }) {
          if (!isStaff(p_key)) return fail("Not a staff key.");
          const d = load(), code = up(p_code);
          if (!d.roster[code]) return fail("No H3 student with that code.");
          const n = Math.max(0, Math.min(Number(p_issued) || 0, 1000));
          d.roster[code].notes_issued = n;
          save(d);
          return ok(n);
        }
      };
      return { rpc: (name, args) => (calls[name] ? calls[name](args || {}) : fail("Unknown call: " + name)) };
    }
  };

  window.H3Store = {
    mergeSets,
    connect(cfg) {
      cfg = cfg || {};
      if (cfg.adapter && typeof cfg.adapter.rpc === "function") return cfg.adapter;
      const make = ADAPTERS[cfg.backend || "local"];
      try { return make ? make(cfg) : null; } catch (e) { return null; }
    }
  };
})();
