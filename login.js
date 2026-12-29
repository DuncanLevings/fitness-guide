const gate = document.querySelector('#gate');
const guide = document.querySelector('#guide');
const status = document.querySelector('#status');
const signInButton = document.querySelector('#sign-in');
const signOutButton = document.querySelector('#sign-out');
const retryButton = document.querySelector('#retry');
const safariLink = document.querySelector('#safari-link');
let objectUrl;
let generation = 0;

function closeGuide() {
  guide.hidden = true;
  gate.hidden = false;
  guide.removeAttribute('src');
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = undefined;
}

try {
  const [response, { initializeApp }, authSdk, dbSdk] = await Promise.all([
    fetch('./firebase-config.json', { cache: 'no-store' }),
    import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js'),
  ]);
  const { browserLocalPersistence, browserPopupRedirectResolver, browserSessionPersistence, getRedirectResult, GoogleAuthProvider, initializeAuth, inMemoryPersistence, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut } = authSdk;
  const { doc, getDocFromServer, initializeFirestore, memoryLocalCache } = dbSdk;
  if (!response.ok) throw new Error('Missing sign-in configuration');
  const { firebase } = await response.json();
  const sameOriginSignIn = location.hostname === firebase.authDomain;
  const isIPhoneOrIPad = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!sameOriginSignIn) {
    safariLink.hidden = false;
    if (location.hash === '#/progress') safariLink.hash = location.hash;
  }
  const app = initializeApp(firebase, 'fitness-guide');
  const auth = initializeAuth(app, {
    persistence: [browserLocalPersistence, browserSessionPersistence, inMemoryPersistence],
    popupRedirectResolver: browserPopupRedirectResolver,
  });
  const db = initializeFirestore(app, { localCache: memoryLocalCache() });
  const record = doc(db, 'privateFitness', 'basement-strength');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  async function openGuide(user) {
    const attempt = ++generation;
    closeGuide();
    signInButton.hidden = Boolean(user);
    signInButton.disabled = false;
    signOutButton.hidden = !user;
    retryButton.hidden = true;
    status.textContent = user ? 'Opening the guide…' : '';
    if (!user) return;
    try {
      const snapshot = await getDocFromServer(record);
      if (attempt !== generation) return;
      const data = snapshot.data();
      if (data?.format !== 1 || typeof data.html !== 'string') throw new Error('Guide unavailable');
      objectUrl = URL.createObjectURL(new Blob([data.html], { type: 'text/html;charset=utf-8' }));
      guide.src = objectUrl + (location.hash === '#/progress' ? '#/progress' : '');
      guide.hidden = false;
      gate.hidden = true;
    } catch (error) {
      if (attempt !== generation) return;
      const denied = error.code === 'permission-denied';
      status.textContent = denied ? 'This Google account does not have access. Sign out to switch accounts.' : 'The guide could not load. Check your connection and try again.';
      retryButton.hidden = denied;
    }
  }

  async function leaveGuide() {
    ++generation;
    closeGuide();
    status.textContent = 'Signing out…';
    try {
      await signOut(auth);
    } catch {
      status.textContent = 'Sign-out did not finish. Try again.';
    }
  }

  signInButton.addEventListener('click', async () => {
    signInButton.disabled = true;
    status.textContent = 'Opening Google sign-in…';
    try {
      if (sameOriginSignIn) await signInWithRedirect(auth, provider);
      else if (isIPhoneOrIPad) location.assign(safariLink.href);
      else await signInWithPopup(auth, provider);
    } catch (error) {
      status.textContent = sameOriginSignIn ? 'Google sign-in did not finish. Open this link in Safari and try again.' : 'Google sign-in did not finish. Try the iPhone / Safari sign-in link below.';
    } finally {
      signInButton.disabled = false;
    }
  });
  signOutButton.addEventListener('click', leaveGuide);
  retryButton.addEventListener('click', () => openGuide(auth.currentUser));
  window.addEventListener('message', event => {
    if (event.source !== guide.contentWindow || event.origin !== location.origin) return;
    if (event.data === 'fitness-guide:sign-out') leaveGuide();
    if (event.data?.type === 'fitness-guide:navigate') {
      const progress = event.data.hash === '#/progress' || event.data.hash === '#/log';
      if (progress && location.hash !== '#/progress') history.replaceState(null, '', '#/progress');
      if (!progress && location.hash === '#/progress') history.replaceState(null, '', location.pathname + location.search);
    }
  });
  window.addEventListener('hashchange', () => {
    if (!sameOriginSignIn) safariLink.hash = location.hash === '#/progress' ? location.hash : '';
    if (objectUrl && location.hash === '#/progress') guide.contentWindow.location.hash = '#/progress';
  });
  onAuthStateChanged(auth, openGuide);
  if (sameOriginSignIn) getRedirectResult(auth).catch(() => {
    status.textContent = 'Google sign-in did not finish. Open this link in Safari and try again.';
  });
} catch {
  status.textContent = 'Google sign-in could not start. Reload the page to try again.';
}
