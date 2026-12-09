<?php
/* H3 backend for a school's own web server: PHP with SQLite or MySQL.
 *
 * The page (store.js, backend "php") sends every call here as
 *   POST api.php   { "call": "h3_signin", "args": { "p_code": "ABC0012" } }
 * and gets back
 *   { "data": ..., "error": null }   or   { "data": null, "error": { "message": "..." } }
 * The seven calls and what they return are listed at the top of store.js;
 * supabase/setup.sql does the same jobs in SQL, and this file follows it.
 *
 * Setup: copy config.sample.php to config.php and fill it in (see the README
 * in this folder). Tables are created on the first call. Needs PHP 7.4 or
 * later with PDO and pdo_sqlite or pdo_mysql.
 */
declare(strict_types=1);

/** A problem to show the person using the page (wrong key, unknown code...). */
class H3Error extends Exception {}

const H3_MAX_SAVE = 1500000;    // characters of saved work per student
const H3_MAX_ROWS = 600;        // students per paste

function h3_code($s): string { return strtoupper(trim((string)$s)); }
function h3_cut(string $s, int $n): string {
  return function_exists('mb_substr') ? mb_substr($s, 0, $n, 'UTF-8') : substr($s, 0, $n);
}
function h3_now(): string { return gmdate('Y-m-d\TH:i:s\Z'); }

/** Open the database, creating the tables (and the H3TEST account) the first time. */
function h3_db(array $cfg): PDO {
  $db = new PDO($cfg['dsn'], $cfg['user'] ?? null, $cfg['password'] ?? null, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
  ]);
  if ($db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite') {
    // A whole class saving at once: wait up to 5 seconds for the file
    // instead of failing, and let reads carry on while someone writes.
    $db->exec('PRAGMA busy_timeout = 5000');
    try { $db->exec('PRAGMA journal_mode = WAL'); } catch (PDOException $e) { /* in-memory: fine */ }
  }
  try {
    $db->query('SELECT 1 FROM h3_roster LIMIT 1');
  } catch (PDOException $e) {
    // Plain SQL that SQLite and MySQL both accept.
    $db->exec("CREATE TABLE h3_roster (
      code VARCHAR(20) NOT NULL PRIMARY KEY,
      first_name VARCHAR(60) NOT NULL DEFAULT '',
      last_name VARCHAR(60) NOT NULL DEFAULT '',
      class VARCHAR(20) NOT NULL DEFAULT '',
      notes_issued INT NOT NULL DEFAULT 0,
      added_at VARCHAR(32) NOT NULL DEFAULT '')");
    $db->exec("CREATE TABLE h3_results (
      code VARCHAR(20) NOT NULL PRIMARY KEY,
      sets LONGTEXT NOT NULL,
      updated_at VARCHAR(32) NOT NULL DEFAULT '')");
    $st = $db->prepare("INSERT INTO h3_roster (code, first_name, last_name, class, added_at) VALUES ('H3TEST', 'Test', 'Student', 'TEST', ?)");
    $st->execute([h3_now()]);
  }
  return $db;
}

/** Is this one of the staff keys in config.php? Long keys only, compared in constant time. */
function h3_is_staff(array $cfg, $key): bool {
  $key = trim((string)$key);
  if (strlen($key) < 24) return false;
  foreach ((array)($cfg['staff_keys'] ?? []) as $k) {
    if (is_string($k) && strlen($k) >= 24 && hash_equals($k, $key)) return true;
  }
  return false;
}
function h3_need_staff(array $cfg, $key): void {
  if (!h3_is_staff($cfg, $key)) throw new H3Error('Not a staff key.');
}

/** The "t" (time) of one saved answer, or 0 if it is missing or junk. */
function h3_t($answer): float {
  $t = is_object($answer) && property_exists($answer, 't') ? $answer->t : null;
  if (is_int($t) || is_float($t)) return $t >= 0 ? (float)$t : 0.0;
  if (is_string($t) && preg_match('/^[0-9]{1,15}(\.[0-9]+)?$/', $t)) return (float)$t;
  return 0.0;
}

/** Merge saved work, keeping the newer answer for each question, so a phone
 *  and a laptop cannot wipe each other's work. Both are decoded JSON objects. */
function h3_merge($old, $new): stdClass {
  $out = is_object($old) ? $old : new stdClass();
  if (!is_object($new)) return $out;
  foreach ($new as $sid => $qs) {
    if (!is_object($qs)) continue;
    foreach ($qs as $qid => $answer) {
      if (!is_object($answer)) continue;
      if (!isset($out->$sid) || !is_object($out->$sid)) $out->$sid = new stdClass();
      $cur = $out->$sid->$qid ?? null;
      if ($cur === null || h3_t($answer) > h3_t($cur)) $out->$sid->$qid = $answer;
    }
  }
  return $out;
}

function h3_sets_from_db($json): stdClass {
  $sets = is_string($json) ? json_decode($json) : null;
  return is_object($sets) ? $sets : new stdClass();
}

/** Run one call. $args is the decoded JSON object the page sent. */
function h3_dispatch(PDO $db, array $cfg, string $call, stdClass $args) {
  $mysql = $db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql';
  switch ($call) {

    case 'h3_signin': {
      $st = $db->prepare('SELECT r.code, r.first_name, r.last_name, r.class, s.sets
        FROM h3_roster r LEFT JOIN h3_results s ON s.code = r.code WHERE r.code = ?');
      $st->execute([h3_code($args->p_code ?? '')]);
      $rows = [];
      foreach ($st->fetchAll() as $r) {
        $r['sets'] = h3_sets_from_db($r['sets']);
        $rows[] = $r;
      }
      return $rows;
    }

    case 'h3_save': {
      $code = h3_code($args->p_code ?? '');
      $sets = $args->p_sets ?? null;
      $st = $db->prepare('SELECT 1 FROM h3_roster WHERE code = ?');
      $st->execute([$code]);
      if (!$st->fetch()) throw new H3Error('That code is not on the H3 list.');
      if (!is_object($sets) || strlen((string)json_encode($sets)) > H3_MAX_SAVE) {
        throw new H3Error('That work could not be saved.');
      }
      $db->beginTransaction();
      try {
        $st = $db->prepare('SELECT sets FROM h3_results WHERE code = ?' . ($mysql ? ' FOR UPDATE' : ''));
        $st->execute([$code]);
        $row = $st->fetch();
        $merged = h3_merge($row ? h3_sets_from_db($row['sets']) : new stdClass(), $sets);
        $json = json_encode($merged, JSON_UNESCAPED_UNICODE);
        if ($row) {
          $db->prepare('UPDATE h3_results SET sets = ?, updated_at = ? WHERE code = ?')->execute([$json, h3_now(), $code]);
        } else {
          $db->prepare('INSERT INTO h3_results (code, sets, updated_at) VALUES (?, ?, ?)')->execute([$code, $json, h3_now()]);
        }
        $db->commit();
      } catch (Throwable $e) {
        $db->rollBack();
        throw $e;
      }
      return $merged;
    }

    case 'h3_is_staff':
      return h3_is_staff($cfg, $args->p_key ?? '');

    case 'h3_overview': {
      h3_need_staff($cfg, $args->p_key ?? '');
      $rows = [];
      $q = $db->query('SELECT r.code, r.first_name, r.last_name, r.class, r.notes_issued, s.sets, s.updated_at
        FROM h3_roster r LEFT JOIN h3_results s ON s.code = r.code
        ORDER BY r.class, r.last_name, r.first_name');
      foreach ($q->fetchAll() as $r) {
        $r['notes_issued'] = (int)$r['notes_issued'];
        $r['sets'] = h3_sets_from_db($r['sets']);
        $r['updated_at'] = $r['updated_at'] ?: null;
        $rows[] = $r;
      }
      return $rows;
    }

    case 'h3_add_students': {
      h3_need_staff($cfg, $args->p_key ?? '');
      $list = $args->p_rows ?? null;
      if (!is_array($list) || count($list) > H3_MAX_ROWS) {
        throw new H3Error('Send between 1 and ' . H3_MAX_ROWS . ' students at a time.');
      }
      $find = $db->prepare('SELECT 1 FROM h3_roster WHERE code = ?');
      $upd = $db->prepare('UPDATE h3_roster SET first_name = ?, last_name = ?, class = ? WHERE code = ?');
      $ins = $db->prepare('INSERT INTO h3_roster (code, first_name, last_name, class, added_at) VALUES (?, ?, ?, ?, ?)');
      $count = 0;
      $db->beginTransaction();
      try {
        foreach ($list as $r) {
          if (!is_object($r)) continue;
          $code = h3_code($r->code ?? '');
          if (!preg_match('/^[A-Z0-9]{3,20}$/', $code)) continue;
          $first = h3_cut(trim((string)($r->first_name ?? '')), 60);
          $last = h3_cut(trim((string)($r->last_name ?? '')), 60);
          $class = h3_cut(strtoupper(trim((string)($r->class ?? ''))), 20);
          $find->execute([$code]);
          if ($find->fetch()) $upd->execute([$first, $last, $class, $code]);   // notes_issued untouched
          else $ins->execute([$code, $first, $last, $class, h3_now()]);
          $count++;
        }
        $db->commit();
      } catch (Throwable $e) {
        $db->rollBack();
        throw $e;
      }
      return $count;
    }

    case 'h3_remove_student': {
      h3_need_staff($cfg, $args->p_key ?? '');
      $code = h3_code($args->p_code ?? '');
      $db->prepare('DELETE FROM h3_results WHERE code = ?')->execute([$code]);
      $st = $db->prepare('DELETE FROM h3_roster WHERE code = ?');
      $st->execute([$code]);
      return $st->rowCount() > 0;
    }

    case 'h3_set_issued': {
      h3_need_staff($cfg, $args->p_key ?? '');
      $code = h3_code($args->p_code ?? '');
      $n = max(0, min((int)($args->p_issued ?? 0), 1000));
      $st = $db->prepare('SELECT 1 FROM h3_roster WHERE code = ?');
      $st->execute([$code]);
      if (!$st->fetch()) throw new H3Error('No H3 student with that code.');
      $db->prepare('UPDATE h3_roster SET notes_issued = ? WHERE code = ?')->execute([$n, $code]);
      return $n;
    }
  }
  throw new H3Error('Unknown call: ' . $call);
}

/** Answer one web request. Only runs when this file is opened directly. */
function h3_http(): void {
  header('Content-Type: application/json; charset=utf-8');
  header('Cache-Control: no-store');
  header('X-Content-Type-Options: nosniff');
  $reply = function ($data, $error = null) {
    echo json_encode(['data' => $data, 'error' => $error === null ? null : ['message' => $error]], JSON_UNESCAPED_UNICODE);
    exit;
  };
  if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    http_response_code(405);
    $reply(null, 'H3 only answers POST requests.');
  }
  $cfgFile = __DIR__ . '/config.php';
  if (!is_file($cfgFile)) $reply(null, 'H3 is not set up yet: copy server/config.sample.php to server/config.php.');
  $cfg = require $cfgFile;
  if (!empty($cfg['allow_origin'])) header('Access-Control-Allow-Origin: ' . $cfg['allow_origin']);

  $raw = file_get_contents('php://input', false, null, 0, H3_MAX_SAVE + 100000);
  $body = json_decode((string)$raw);
  if (!is_object($body) || !isset($body->call) || !is_string($body->call)) $reply(null, 'Bad request.');
  $args = isset($body->args) && is_object($body->args) ? $body->args : new stdClass();

  try {
    $reply(h3_dispatch(h3_db($cfg), $cfg, $body->call, $args));
  } catch (H3Error $e) {
    $reply(null, $e->getMessage());
  } catch (Throwable $e) {
    error_log('H3: ' . $e->getMessage());           // the details go to the server log only
    $reply(null, "H3's server had a problem. Please try again.");
  }
}

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) h3_http();
