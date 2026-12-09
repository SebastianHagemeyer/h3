<?php
/* H3 server settings. Copy this file to config.php (same folder) and edit it.
 * config.php is in .gitignore, so your keys never end up in the repository. */
return [
  // Where students and their work are stored. Pick ONE.
  //
  // SQLite: a single file, no database server needed. The folder must be
  // writable by the web server, and should NOT be reachable from the web:
  // ideally outside the website folder altogether, for example
  //   'dsn' => 'sqlite:D:/h3-data/h3.sqlite',
  // The default below keeps it in server/data/, which .htaccess (Apache) and
  // web.config (IIS) both block from the web.
  'dsn' => 'sqlite:' . __DIR__ . '/data/h3.sqlite',
  'user' => null,
  'password' => null,

  // MySQL or MariaDB instead (create an empty database and a user first):
  // 'dsn' => 'mysql:host=localhost;dbname=h3;charset=utf8mb4',
  // 'user' => 'h3',
  // 'password' => 'a long password',

  // Staff keys: each one opens the teacher view (class results, adding
  // students). At least 24 characters each; make them long and random, one
  // per teacher, and remove a teacher's key to take their access away.
  // To make one in PowerShell:  -join ((48..57)+(97..122) | Get-Random -Count 32 | % {[char]$_})
  'staff_keys' => [
    // 'paste-a-long-random-key-here-000000',
  ],

  // Only if the page and this API are on DIFFERENT addresses: the page's
  // address, e.g. 'https://h3.hallamsc.vic.edu.au'. Leave empty otherwise.
  'allow_origin' => '',
];
