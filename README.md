# H3, the Hallam Homework Hub

Self-marking maths homework for Years 7 to 10. Students sign in with their
school code, answer questions that are checked straight away, and get a
worked-example hint for each type of question. Finishing a chapter earns a
green note. Teachers see the whole class in one grid.

It is a static website: plain HTML, CSS and JavaScript, with nothing to build
or install. Any web server can host it.

## Quick start

1. Download or clone this repository.
2. Serve the folder with any web server, for example
   `python -m http.server 8000`, then open <http://localhost:8000>.
3. Sign in with the code **H3TEST**. The teacher view is at `#teacher`; in
   local mode the staff key is `teacher` (set in `config.js`).

Out of the box it runs in **local mode** (no server) with a small sample
question bank, so you can see how it works before setting anything up.

## Hosting it for a school

| Step | What to do |
|---|---|
| 1. Files | Put this folder on any web server, or GitHub Pages, Netlify, Azure Static Web Apps or an IIS site. It works at a domain root (`h3.example.edu.au`) or in a folder. |
| 2. Questions | Add the question banks (see below). |
| 3. Logins and marks | Pick a backend in `config.js` (see below). |
| 4. Address | Change `https://h3.hallamsc.vic.edu.au/` in `index.html` (link previews and search) if you use a different address. |

## Question banks

The full Years 7 to 10 banks are **not** in this public repository. The
school gets them separately. Put them next to `index.html`:

| File | Year |
|---|---|
| `bank-y7.js` | Year 7 (replaces the sample `bank.js` when it is there) |
| `bank-y8.js` | Year 8 |
| `bank-y9.js` | Year 9 |
| `bank-y10.js` | Year 10 |

All four are in `.gitignore`, so they cannot be pushed to this public
repository by accident. A missing file just means that year shows no sets. The hint panels
(`helps*.js`) are already here and match the real banks' question types.

Each bank is one JavaScript file that fills `window.H3_BANK.sets` with sets
of questions. The sample `bank.js` shows every field. Question `type` is one
of `numeric`, `text`, `choice`, `ordered`, `list`, `expression`, `brackets`,
`product`, `expanded`, `placevalue` or `qr`; `checker.js` explains how each
is marked. Maths in prompts is written in LaTeX between `$` signs and drawn
by MathJax.

## Logins and marks: backends

Everything H3 stores goes through one small object, made in `store.js` from
the settings in `config.js`. Four ways to run it:

### Local (no server)

`backend: "local"`. Everything is kept in the browser. Good for trying H3
out or for one shared classroom computer, but each browser has its own
students and marks, so a teacher only sees students who used that browser.

### Supabase (recommended)

A hosted database with a free tier that easily covers a school.

1. Create a project at [supabase.com](https://supabase.com).
2. In its SQL editor, run `supabase/setup.sql`. The last result is your first
   **staff key**: keep it safe.
3. In `config.js`, set `backend: "supabase"` and fill in `supabaseUrl` and
   `supabaseKey` (Project Settings > API, the publishable key).
4. Open the site, go to `#teacher`, enter the staff key and paste in your
   class lists from Excel (code, first name, last name, class). Or turn the
   Compass exports into SQL with `tools/roster-to-sql.html` and run it in the
   SQL editor.

The publishable key is meant to be public: the database only lets it call
H3's functions, never read the tables. `setup.sql` explains the security
model.

### Your own web server (PHP)

`backend: "php"`. Students' data stays on the school's own server, in a
single SQLite file or a MySQL database. Needs PHP 7.4 or later, which IIS,
Apache and nginx all run. Copy `server/config.sample.php` to
`server/config.php`, add the staff keys, and open `server/selftest.php` to
check everything. Full steps: [server/README.md](server/README.md).

### Something else

To use another platform (ASP.NET, Azure Functions, an existing student
system), answer the same seven calls:

`h3_signin`, `h3_save`, `h3_is_staff`, `h3_overview`, `h3_add_students`,
`h3_remove_student`, `h3_set_issued`

Their inputs and outputs are listed at the top of `store.js`. Either answer
`POST { call, args }` with `{ data, error }` exactly as `server/api.php` does
(then `backend: "php"` and `apiUrl` work as they are), or add an adapter to
`ADAPTERS` in `store.js`. `server/api.php` and `supabase/setup.sql` are both
working references, including how saving merges two devices' work.

## Testing locally

The `test/` folder checks the database setup on a real PostgreSQL without
installing one (it uses PGlite, PostgreSQL compiled to WebAssembly). It needs
[Node.js](https://nodejs.org) 18 or later.

```
cd test
npm install
npm test        # runs supabase/setup.sql and checks all 45 behaviours
npm run serve   # the whole site on http://localhost:8848, backed by that database
```

`npm test` runs every call the way a student's or teacher's browser would,
including the ones that must be refused (reading the tables directly, a
wrong staff key, saving to a code that is not on the roster). `npm run serve`
prints a staff key and keeps everything in memory until it stops.
`test/local-server.js` is also a small working example of the "your own
server" backend. None of `test/` is needed to host the site.

## Files

| File | What it does |
|---|---|
| `index.html` | The page |
| `config.js` | Settings: backend and keys |
| `store.js` | The backends (local, Supabase, PHP, or your own) |
| `h3.js` | Sign-in, sets, saving, teacher view, routes |
| `checker.js` | Marks every question type |
| `notes.js` | Green notes for finished chapters |
| `figures.js` | Draws diagrams for questions from a small spec |
| `helps*.js` | The "How do I work this out?" panels |
| `h3.css` | The look, light and dark |
| `deco/` | The faint background art for each chapter; `node deco/build-deco.js` rebuilds it |
| `supabase/setup.sql` | Database setup for the Supabase backend |
| `server/` | The PHP backend for a school's own web server (cPanel steps: `server/CPANEL-MYSQL.md`) |
| `tools/roster-to-sql.html` | Turns Compass class lists into SQL that adds the students (works offline) |
| `test/` | Database checks and a local test server (not needed to host) |

## Licence

Hallam Secondary College may use, host and change this freely: see
[LICENSE.md](LICENSE.md). The college's name and logos are its own.
