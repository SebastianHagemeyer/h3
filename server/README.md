# H3 on your own web server (PHP)

For schools that want students' data on their own systems instead of a cloud
database. Everything H3 stores goes through `api.php` in this folder.

**Needs:** a web server that runs PHP 7.4 or later (IIS with PHP, or Apache
or nginx with PHP), with the PDO extension and either `pdo_sqlite` (simplest:
no database server) or `pdo_mysql`.

## Set up

1. Put the whole H3 folder on the web server, `server/` included.
2. Copy `server/config.sample.php` to `server/config.php` and edit it:
   - **Database:** leave the SQLite line as it is, or switch to MySQL.
     For SQLite the web server needs permission to write to the folder the
     database lives in (`server/data/` by default). Moving it outside the
     website folder altogether is better still.
   - **Staff keys:** add one long random key per teacher (24+ characters).
     A key opens the teacher view: class results and adding students.
3. In `config.js` at the top of the site, set `backend: "php"`.
4. Open `https://your-h3-address/server/selftest.php`. It runs every call
   against a throwaway database (your real data is never touched), then
   checks your `config.php` can reach the database. When everything passes,
   delete `selftest.php` or block it.
5. Open the site, go to `#teacher`, enter a staff key and paste in your class
   lists from Excel (code, first name, last name, class). Or open
   `tools/roster-to-sql.html` (offline, nothing is uploaded), drop in the
   Compass exports and run the SQL it gives you in phpMyAdmin.

Step by step for cPanel with MySQL: [CPANEL-MYSQL.md](CPANEL-MYSQL.md).

The tables are created automatically on the first call, with one test student
(`H3TEST`) so you can try it straight away. Remove that student from the
teacher view when you no longer need it.

## Security

- `config.php` is never committed (it is in `.gitignore`). If requested from
  the web, PHP runs it and it prints nothing.
- `server/data/` is blocked from the web on Apache (`data/.htaccess`) and IIS
  (`web.config`). For nginx, add `location ^~ /server/data/ { deny all; }`.
- A student can only load and save the one code they type. Everything else
  needs a staff key, checked on the server in constant time.
- Student codes are guessable, so a determined student could answer as
  someone else. That is fine for self-check homework.
- Server errors are written to the PHP error log; students only ever see a
  plain "please try again".
- Use HTTPS.

## What it stores

Two tables: `h3_roster` (code, first name, last name, class, green notes
handed out) and `h3_results` (each student's answers as one JSON document,
and when they last saved). Nothing else: no passwords, no emails, no dates of
birth.

## Backups

SQLite: copy the database file (`server/data/h3.sqlite` by default) on your
usual schedule. MySQL: your usual dump.

## Other platforms

`api.php` is about 250 lines and follows `supabase/setup.sql` call for call.
To run H3 on something else (ASP.NET, Node, a student information system),
answer the same seven calls with the same JSON: `POST` a body of
`{ "call": "...", "args": { ... } }` and reply `{ "data": ..., "error": null }`.
The calls and their exact inputs and outputs are listed at the top of
`store.js`. `test/local-server.js` is a small working example in Node.
