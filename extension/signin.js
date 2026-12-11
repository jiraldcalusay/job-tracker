/**
 * Jobsave extension: the end of Google sign-in (signin.html). Supabase sends the tab here
 * with ?code=… (or ?error=…); the background turns the code into a session (cloud.js,
 * jtCloudFinishSignIn), and the tab goes back to Jobsave's Settings > Account.
 */
(function () {
  if (window.top !== window) return; /* never inside another site's frame */
  var query = new URLSearchParams(location.search);
  var hash = new URLSearchParams(location.hash.slice(1));
  var get = function (k) { return query.get(k) || hash.get(k) || ''; };
  var answer = { code: get('code'), error: get('error'), error_description: get('error_description') };
  /* the one-time code leaves the address bar and history at once */
  history.replaceState(null, '', location.pathname);
  var back = function (how) { location.replace('app.html' + (how ? '?signin=' + how : '') + '#account'); };
  if (!answer.code && !answer.error) return back('');
  chrome.runtime.sendMessage({ type: 'cloud-finish-sign-in', answer: answer }).then(
    function (res) { back(res && !res.error ? 'done' : 'failed'); },
    function () { back('failed'); });
})();
