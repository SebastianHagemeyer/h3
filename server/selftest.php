<?php
/* H3 server self-test. Open it once in a browser after setting up:
 *   https://your-h3-address/server/selftest.php
 * It runs every call against a throwaway in-memory database (your real data
 * is never touched), then checks that config.php can reach your database.
 * Delete this file, or block it, once everything passes. */
declare(strict_types=1);
require __DIR__ . '/api.php';

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');

$results = [];
function check(string $name, bool $ok, string $detail = ''): void {
  global $results;
  $results[] = [$name, $ok, $detail];
}
function section(string $title): void {
  global $results;
  $results[] = [$title, null, ''];
}
/** One call, the way the page makes it: JSON in, JSON out, errors as messages. */
function call(PDO $db, array $cfg, string $name, array $args) {
  $obj = json_decode((string)json_encode($args));        // arrays become objects, as from the browser
  if (!is_object($obj)) $obj = new stdClass();
  try {
    $data = h3_dispatch($db, $cfg, $name, $obj);
    return ['data' => json_decode((string)json_encode($data), true), 'error' => null];
  } catch (H3Error $e) {
    return ['data' => null, 'error' => $e->getMessage()];
  }
}

section('PHP');
check('PHP 7.4 or later', version_compare(PHP_VERSION, '7.4.0', '>='), PHP_VERSION);
$drivers = class_exists('PDO') ? PDO::getAvailableDrivers() : [];
check('PDO with SQLite or MySQL', in_array('sqlite', $drivers, true) || in_array('mysql', $drivers, true), implode(', ', $drivers) ?: 'no PDO');

if (in_array('sqlite', $drivers, true)) {
  $key = bin2hex(random_bytes(16));
  $cfg = ['staff_keys' => [$key]];
  $db = h3_db(['dsn' => 'sqlite::memory:']);
  $bad = str_repeat('x', 32);

  section('Students sign in');
  $r = call($db, $cfg, 'h3_signin', ['p_code' => ' h3test ']);
  check('the test account signs in (any case, spaces trimmed)', ($r['data'][0]['code'] ?? '') === 'H3TEST');
  check('an unknown code gets nothing back', $r['error'] === null && call($db, $cfg, 'h3_signin', ['p_code' => 'NOBODY99'])['data'] === []);

  section('Staff keys');
  check('a wrong key is refused', call($db, $cfg, 'h3_is_staff', ['p_key' => $bad])['data'] === false);
  check('a short key is refused', call($db, $cfg, 'h3_is_staff', ['p_key' => 'abc'])['data'] === false);
  check('the real key works', call($db, $cfg, 'h3_is_staff', ['p_key' => " $key "])['data'] === true);

  section('Saving work (two devices cannot wipe each other)');
  check('an unknown code cannot save', (call($db, $cfg, 'h3_save', ['p_code' => 'NOBODY99', 'p_sets' => ['1a' => (object)[]]])['error'] ?? '') !== '');
  $r = call($db, $cfg, 'h3_save', ['p_code' => 'H3TEST', 'p_sets' => ['1a' => ['q1' => ['v' => '12', 'ok' => false, 'n' => 1, 't' => 1000]]]]);
  check('first answer saves', ($r['data']['1a']['q1']['v'] ?? '') === '12');
  $r = call($db, $cfg, 'h3_save', ['p_code' => 'H3TEST', 'p_sets' => ['1a' => ['q1' => ['v' => 'OLD', 'ok' => false, 'n' => 1, 't' => 500]]]]);
  check('an older answer does not overwrite a newer one', ($r['data']['1a']['q1']['v'] ?? '') === '12');
  $r = call($db, $cfg, 'h3_save', ['p_code' => 'h3test', 'p_sets' => ['1a' => ['q1' => ['v' => '13', 'ok' => true, 'n' => 2, 't' => 2000]]]]);
  check('a newer answer replaces it', ($r['data']['1a']['q1']['v'] ?? '') === '13');
  $r = call($db, $cfg, 'h3_save', ['p_code' => 'H3TEST', 'p_sets' => ['1a' => ['q2' => ['v' => '7', 't' => 3000]], '2b' => ['q1' => ['v' => 'x', 't' => 3000]]]]);
  check('other questions and sets are kept alongside', ($r['data']['1a']['q1']['v'] ?? '') === '13' && ($r['data']['2b']['q1']['v'] ?? '') === 'x');
  check('junk (a list, not an object) is refused', call($db, $cfg, 'h3_save', ['p_code' => 'H3TEST', 'p_sets' => [1, 2, 3]])['error'] !== null);
  check('a huge save is refused', call($db, $cfg, 'h3_save', ['p_code' => 'H3TEST', 'p_sets' => ['big' => ['q' => ['v' => str_repeat('x', 1600000), 't' => 1]]]])['error'] !== null);
  $r = call($db, $cfg, 'h3_signin', ['p_code' => 'H3TEST']);
  check('signing in again brings the work back', ($r['data'][0]['sets']['1a']['q2']['v'] ?? '') === '7');

  section('Teacher');
  $rows = [
    ['code' => 'abc0012', 'first_name' => '  Ava ', 'last_name' => 'Smith', 'class' => '7a'],
    ['code' => 'XYZ0034', 'first_name' => 'Liam', 'last_name' => 'Nguyen', 'class' => '7A'],
    ['code' => 'AB', 'first_name' => 'Too', 'last_name' => 'Short', 'class' => '7A'],
    ['code' => 'BAD-001', 'first_name' => 'Bad', 'last_name' => 'Code', 'class' => '7A'],
  ];
  check('a wrong key cannot add students', call($db, $cfg, 'h3_add_students', ['p_key' => $bad, 'p_rows' => $rows])['error'] === 'Not a staff key.');
  check('only valid codes are added (2 of 4)', call($db, $cfg, 'h3_add_students', ['p_key' => $key, 'p_rows' => $rows])['data'] === 2);
  $r = call($db, $cfg, 'h3_signin', ['p_code' => 'ABC0012']);
  check('codes and classes in capitals, names trimmed', ($r['data'][0]['class'] ?? '') === '7A' && ($r['data'][0]['first_name'] ?? '') === 'Ava');
  check('recording notes works', call($db, $cfg, 'h3_set_issued', ['p_key' => $key, 'p_code' => 'ABC0012', 'p_issued' => 4])['data'] === 4);
  check('notes are kept between 0 and 1000', call($db, $cfg, 'h3_set_issued', ['p_key' => $key, 'p_code' => 'XYZ0034', 'p_issued' => 5000])['data'] === 1000);
  check('notes for an unknown student are an error', call($db, $cfg, 'h3_set_issued', ['p_key' => $key, 'p_code' => 'NOBODY99', 'p_issued' => 1])['error'] !== null);
  call($db, $cfg, 'h3_add_students', ['p_key' => $key, 'p_rows' => [['code' => 'ABC0012', 'first_name' => 'Ava', 'last_name' => 'Smith-Jones', 'class' => '7A']]]);
  $r = call($db, $cfg, 'h3_overview', ['p_key' => $key]);
  $codes = array_map(function ($x) { return $x['code']; }, $r['data'] ?? []);
  check('a wrong key cannot see the class', call($db, $cfg, 'h3_overview', ['p_key' => $bad])['error'] === 'Not a staff key.');
  check('the class list is sorted by class, then surname', implode(',', $codes) === 'XYZ0034,ABC0012,H3TEST', implode(',', $codes));
  $ava = $r['data'][1] ?? [];
  check('re-adding a student updates the name but keeps their notes', ($ava['last_name'] ?? '') === 'Smith-Jones' && ($ava['notes_issued'] ?? -1) === 4);
  check('removing a student works', call($db, $cfg, 'h3_remove_student', ['p_key' => $key, 'p_code' => 'h3test'])['data'] === true);
  check('...and they can no longer sign in', call($db, $cfg, 'h3_signin', ['p_code' => 'H3TEST'])['data'] === []);
}

section('Your settings (config.php)');
$cfgFile = __DIR__ . '/config.php';
if (!is_file($cfgFile)) {
  check('config.php exists', false, 'copy config.sample.php to config.php');
} else {
  $real = require $cfgFile;
  check('config.php exists', true);
  $keys = array_filter((array)($real['staff_keys'] ?? []), function ($k) { return is_string($k) && strlen($k) >= 24; });
  check('at least one staff key (24+ characters)', count($keys) > 0, count($keys) . ' found');
  try {
    $live = h3_db($real);
    $live->query('SELECT COUNT(*) FROM h3_roster')->fetchColumn();
    check('can reach your database, tables ready', true, $live->getAttribute(PDO::ATTR_DRIVER_NAME));
  } catch (Throwable $e) {
    check('can reach your database', false, $e->getMessage());
  }
}

$pass = count(array_filter($results, function ($r) { return $r[1] === true; }));
$fail = count(array_filter($results, function ($r) { return $r[1] === false; }));
?><!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>H3 self-test</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; max-width: 760px; margin: 32px auto; padding: 0 16px; color: #16213a; }
  h2 { font-size: 15px; text-transform: uppercase; letter-spacing: .06em; color: #5b6680; margin: 22px 0 6px; }
  .r { display: flex; gap: 10px; padding: 3px 0; } .ok { color: #137a4b; } .no { color: #c0352b; font-weight: 700; }
  .d { color: #5b6680; } .sum { font-size: 20px; font-weight: 700; margin-top: 24px; }
</style></head><body>
<h1>H3 self-test</h1>
<?php foreach ($results as [$name, $ok, $detail]): ?>
  <?php if ($ok === null): ?><h2><?= htmlspecialchars($name) ?></h2>
  <?php else: ?><div class="r"><span class="<?= $ok ? 'ok' : 'no' ?>"><?= $ok ? 'PASS' : 'FAIL' ?></span>
    <span><?= htmlspecialchars($name) ?><?php if ($detail !== ''): ?> <span class="d">(<?= htmlspecialchars($detail) ?>)</span><?php endif; ?></span></div>
  <?php endif; ?>
<?php endforeach; ?>
<p class="sum <?= $fail ? 'no' : 'ok' ?>"><?= $pass ?> passed, <?= $fail ?> failed</p>
<p class="d">Delete server/selftest.php (or block it) once everything passes.</p>
</body></html>
