// Applies the saved theme before first paint to avoid a light-mode flash.
// Loaded as a classic (blocking) script from <head>, before the stylesheets
// and app modules. It lives in its own file because the Content-Security-Policy
// in index.html doesn't allow inline scripts.
(function () {
  var setting = 'system';
  try { setting = localStorage.getItem('termwise:theme') || 'system'; } catch (e) {}
  var dark = setting === 'dark' || (setting === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
