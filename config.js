/* H3 settings. This is the only file most schools need to edit.
 * See the README for each option. */
window.H3_CONFIG = {
  // Where logins and marks are kept (see store.js):
  //   "local"     this browser only, no server. Good for trying H3 out.
  //   "supabase"  a Supabase project set up with supabase/setup.sql.
  //   "php"       server/api.php on your own web server (server/README.md).
  backend: "local",

  // For "php": where api.php is, from index.html. The default suits the
  // folder layout in this repository.
  apiUrl: "server/api.php",

  // For "supabase": Project Settings > API in your Supabase project.
  // The publishable (anon) key is safe to put here: the database only lets it
  // call H3's functions, never read the tables (see supabase/setup.sql).
  supabaseUrl: "",
  supabaseKey: "",

  // For "local": the staff key that opens the teacher view in this browser.
  localStaffKey: "teacher"
};
