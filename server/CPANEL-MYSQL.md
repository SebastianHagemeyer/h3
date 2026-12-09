# Setting up H3 on cPanel with MySQL

H3 (the Hallam Homework Hub) is a folder of website files plus a small PHP
backend. These steps put it on a cPanel host at **h3.hallamsc.vic.edu.au**
with the student data in MySQL. There is no SQL to import: H3 creates its two
tables itself the first time it runs.

You will need:

- the code: <https://github.com/SebastianHagemeyer/h3> (Code > Download ZIP)
- the question banks: `H3_question_banks_PRIVATE.zip` (sent separately, never put on GitHub)

---

## 1. Make the subdomain

1. In cPanel, open **Domains** (older cPanel: **Subdomains**).
2. Create `h3.hallamsc.vic.edu.au`.
3. Note the folder cPanel gives it as the document root, for example `public_html/h3`.

If the school's DNS is not managed in this cPanel (likely for a `.vic.edu.au`
address), whoever runs the DNS must point `h3` at this server's IP address.

## 2. Turn on HTTPS

1. Open **SSL/TLS Status**.
2. Run **AutoSSL** for the new subdomain.

## 3. Check PHP

1. **MultiPHP Manager**: set the subdomain to PHP 7.4 or newer (8.x is fine).
2. If there is a **Select PHP Version** page, make sure `pdo_mysql` (or `nd_pdo_mysql`) is ticked.

## 4. Upload the files

1. Download the code from GitHub: **Code > Download ZIP**.
2. In **File Manager**, open the subdomain's folder, **Upload** the zip, then right-click it and choose **Extract**.
3. This makes an `h3-main` folder. Move everything inside it up into the subdomain folder, so `index.html` sits directly in it. Delete the empty `h3-main` folder and the zip.
4. Upload `H3_question_banks_PRIVATE.zip` to the same folder and **Extract** it. The four files `bank-y7.js`, `bank-y8.js`, `bank-y9.js` and `bank-y10.js` must sit next to `index.html`. Delete that zip.
5. MySQL does not use the `server/data` folder, so it can be deleted.

## 5. Make the database

Open the **MySQL Database Wizard**:

1. **Database name:** `h3`. cPanel adds a prefix, so it becomes something like `cpuser_h3`.
2. **User:** for example `h3user`, which becomes `cpuser_h3user`. Use the password generator and save the password somewhere safe.
3. Tick **ALL PRIVILEGES**, then finish.

Write down the **full** database name, the **full** username and the password.

## 6. Make the staff keys

A staff key opens the teacher view (class results, adding students). Make one
per teacher:

- at least **24 characters**
- **letters and numbers only** (no quotes or backslashes)

Any password generator works. On a Windows PC, this PowerShell line makes one:

```powershell
-join ((48..57)+(97..122) | Get-Random -Count 32 | % {[char]$_})
```

## 7. Fill in the settings

1. In File Manager, open the `server` folder.
2. Right-click `config.sample.php`, choose **Copy**, and name the copy `config.php`.
3. Right-click `config.php` and choose **Edit**.
4. **Replace** the SQLite `'dsn'` line and the `'user'` and `'password'` lines with the database details from step 5. Delete the old lines rather than leaving both:

   ```php
   'dsn' => 'mysql:host=localhost;dbname=cpuser_h3;charset=utf8mb4',
   'user' => 'cpuser_h3user',
   'password' => 'the password from step 5',
   ```

5. Put the staff keys into `staff_keys`:

   ```php
   'staff_keys' => [
     'firstlongrandomkey0000000000000',
     'secondlongrandomkey000000000000',
   ],
   ```

6. Leave `allow_origin` empty, then **Save**.

## 8. Point the site at the PHP backend

1. In the main folder, edit `config.js`.
2. Change `backend: "local"` to `backend: "php"`, then save.

## 9. Run the self-test

1. Visit `https://h3.hallamsc.vic.edu.au/server/selftest.php`.
2. Every line should say **PASS**, including the last section: "can reach your database, tables ready".
3. If the database check fails, the message usually means:

   | Message | Fix |
   |---|---|
   | Access denied | The username or password is wrong |
   | Unknown database | The name is wrong (remember the cPanel prefix) |
   | could not find driver | `pdo_mysql` is off (step 3) |

4. When everything passes, **delete `selftest.php`**.

## 10. Add the students

Either way works. Both keep each student's green notes if they are added again.

**From the teacher view:** go to `https://h3.hallamsc.vic.edu.au/#teacher`,
enter a staff key and paste the class lists from Excel, with the columns
code, first name, last name, class.

**From phpMyAdmin with SQL:**

1. Open `tools/roster-to-sql.html` from the code on any computer. It works offline and nothing is uploaded.
2. Drop in the Compass enrolment exports (for example `Enrolments - 9IT1A.csv`), choose **MySQL**, and copy the SQL.
3. In **phpMyAdmin**, choose the `cpuser_h3` database, open the **SQL** tab, paste and press **Go**.

Students then sign in with their school code. Remove the test student
`H3TEST` from the teacher view when it is no longer needed.

## Backups

In **phpMyAdmin**, choose the `cpuser_h3` database and use **Export**, or make
sure it is included in the host's normal backups.

## Good to know

- `config.php` holds the staff keys and the database password. It is never part of the GitHub repository, so keep your own copy of the details.
- To add a teacher later, add another key to `staff_keys`. To remove a teacher's access, delete their key.
- More detail: `server/README.md` in the code.
