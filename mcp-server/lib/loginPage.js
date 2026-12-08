// The small sign-in page served by `npm run login` (see ../login.js).

const FIREBASE_JS = 'https://www.gstatic.com/firebasejs/12.13.0';

export function loginPage({ config, state }) {
  const webConfig = JSON.stringify({ apiKey: config.apiKey, authDomain: config.authDomain, projectId: config.projectId, appId: config.appId });
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>SmartList MCP sign-in</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; max-width: 420px; margin: 48px auto; padding: 0 16px; color: #1f2933; background: #f7f7f5; }
  h1 { font-size: 22px; } button { font: inherit; padding: 10px 14px; border-radius: 8px; border: 1px solid #9aa5b1; background: #fff; cursor: pointer; width: 100%; margin: 6px 0; }
  button.primary { background: #2f6f4f; color: #fff; border-color: #2f6f4f; } input { font: inherit; padding: 9px; width: 100%; box-sizing: border-box; margin: 4px 0; border: 1px solid #9aa5b1; border-radius: 8px; }
  #status { margin-top: 16px; min-height: 1.5em; } .ok { color: #2f6f4f; font-weight: 600; } .err { color: #b42318; }
</style></head>
<body>
<h1>Connect Claude Desktop to SmartList</h1>
<p>Sign in with the account you use on the SmartList website. The MCP server on this Mac will act as you, with the same access as the website.</p>
<button class="primary" id="google">Sign in with Google</button>
<details><summary>Use email and password instead</summary>
  <form id="emailForm"><input id="email" type="email" placeholder="Email" autocomplete="email" required>
  <input id="password" type="password" placeholder="Password" autocomplete="current-password" required>
  <button type="submit">Sign in</button></form>
</details>
<div id="status"></div>
<script type="module">
  import { initializeApp } from '${FIREBASE_JS}/firebase-app.js';
  import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword, inMemoryPersistence, setPersistence } from '${FIREBASE_JS}/firebase-auth.js';
  const auth = getAuth(initializeApp(${webConfig}));
  await setPersistence(auth, inMemoryPersistence);
  const status = document.getElementById('status');
  const show = (msg, cls) => { status.textContent = msg; status.className = cls || ''; };
  async function finish(cred) {
    const user = cred.user;
    show('Saving sign-in…');
    const res = await fetch('/callback', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: ${JSON.stringify(state)}, uid: user.uid, email: user.email, refreshToken: user.refreshToken }) });
    if (!res.ok) throw new Error(await res.text());
    show('Signed in as ' + (user.email || user.uid) + '. You can close this tab and restart Claude Desktop.', 'ok');
  }
  const fail = (e) => show(e.message || String(e), 'err');
  document.getElementById('google').onclick = () => signInWithPopup(auth, new GoogleAuthProvider()).then(finish).catch(fail);
  document.getElementById('emailForm').onsubmit = (ev) => { ev.preventDefault();
    signInWithEmailAndPassword(auth, document.getElementById('email').value, document.getElementById('password').value).then(finish).catch(fail); };
</script>
</body></html>`;
}
