'use strict';
(() => {
  const mode = document.body.dataset.authMode;
  const signup = mode === 'signup';
  const $ = id => document.getElementById(id);
  const form = $(`${mode}-form`);
  const submit = $(`${mode}-btn`);
  const submitText = $(`${mode}-text`);
  const google = $('google-btn');
  const error = $('error-msg');
  const password = $('field-password');
  let busy = false;
  let ready = false;
  const requested = new URLSearchParams(location.search).get('redirect');
  // Only allow same-origin application destinations, never external redirects.
  const target = (() => {
    try {
      const url = new URL(requested || 'index.html', location.href);
      if (url.origin === location.origin && /^\/(?:index|write|profile|article|)(?:\.html)?$/.test(url.pathname)) return url.pathname + url.search + url.hash;
    } catch (_) {}
    return '/';
  })();
  const go = () => location.replace(target);
  $('auth-continue').href = target;
  if (requested) $('auth-switch-link').search = new URLSearchParams({redirect: target}).toString();
  if (IS_LOCAL_FIREBASE) $('auth-local').hidden = false;
  function showError(message) { error.textContent = message; error.hidden = false; }
  function clearError() { error.hidden = true; error.textContent = ''; }
  function setBusy(value, label) {
    busy = value;
    submit.disabled = google.disabled = value || !ready;
    submitText.textContent = label || (signup ? 'Create account' : 'Sign in');
  }
  function explain(err) {
    return ({
      'auth/invalid-credential': 'Incorrect email or password.',
      'auth/user-not-found': 'Incorrect email or password.',
      'auth/wrong-password': 'Incorrect email or password.',
      'auth/invalid-login-credentials': 'Incorrect email or password.',
      'auth/email-already-in-use': 'This email is already registered. Try signing in.',
      'auth/invalid-email': 'Enter a valid email address.',
      'auth/weak-password': 'Use at least six characters.',
      'auth/too-many-requests': 'Too many attempts. Try again later.',
      'auth/network-request-failed': IS_LOCAL_FIREBASE ? 'Cannot reach local Authentication. Check the emulator on port 9099.' : 'Network error. Check your connection.',
      'auth/popup-closed-by-user': 'Google sign-in was cancelled.',
      'auth/popup-blocked': 'Allow popups and try again.',
      'auth/operation-not-allowed': 'This sign-in method is not enabled.',
      'auth/user-disabled': 'This account is disabled.'
    })[err.code] || err.message || 'Something went wrong. Please try again.';
  }
  $('toggle-pass').addEventListener('click', () => {
    const visible = password.type === 'password';
    password.type = visible ? 'text' : 'password';
    $('toggle-pass').textContent = visible ? 'Hide' : 'Show';
    $('toggle-pass').setAttribute('aria-pressed', String(visible));
  });
  if (signup) password.addEventListener('input', () => {
    const v = password.value;
    const score = v.length < 6 ? (v.length ? 1 : 0) : 1 + Number(v.length >= 10) + Number(/[A-Z]/.test(v) && /[a-z]/.test(v)) + Number(/[0-9!@#$%^&*]/.test(v));
    $('password-strength').dataset.score = String(score);
    $('strength-text').textContent = ['', 'Weak', 'Fair', 'Good', 'Strong'][score];
  });
  setBusy(false);
  if (!fbAuth()) { showError('Firebase is not configured. Check firebase-config.js.'); return; }
  // Never redirect in the middle of signup/profile creation.
  onAuthReady(user => {
    ready = true;
    if (user && !busy) go();
    else if (!busy) setBusy(false);
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!ready || busy) return;
    const email = $('field-email').value.trim();
    const name = signup ? $('field-username').value.trim() : '';
    const bio = signup ? $('field-bio').value.trim() : '';
    if (signup && name.length < 2) { showError('Enter a display name with at least two characters.'); return; }
    clearError(); setBusy(true, signup ? 'Creating account…' : 'Signing in…');
    let created = false;
    try {
      if (signup) {
        const cred = await fbAuth().createUserWithEmailAndPassword(email, password.value);
        created = true;
        await cred.user.updateProfile({displayName: name});
        const profile = await apiRequest('/auth/me');
        await apiRequest('/auth/me', {method:'PUT', body:JSON.stringify({username:name, bio})});
        Auth.setProfile({...profile, username:name, bio});
        logAnalyticsEvent('sign_up', {method:'password'});
      } else {
        await fbAuth().signInWithEmailAndPassword(email, password.value);
        logAnalyticsEvent('login', {method:'password'});
      }
      go();
    } catch (err) {
      if (created) {
        showError('Your sign-in account was created, but profile setup failed: ' + explain(err) + ' You can continue signed in. Check the Functions emulator before publishing.');
        $('auth-continue').hidden = false;
        // Do not try to create the same account again.
        submitText.textContent = 'Account created';
        return;
      }
      showError(explain(err)); setBusy(false);
    }
  });
  google.addEventListener('click', async () => {
    if (busy || !ready) return;
    clearError(); setBusy(true, 'Connecting…');
    try {
      await fbAuth().signInWithPopup(new firebase.auth.GoogleAuthProvider());
      logAnalyticsEvent(signup ? 'sign_up' : 'login', {method:'google'});
      go();
    } catch (err) { showError(explain(err)); setBusy(false); }
  });
  $('forgot-link')?.addEventListener('click', async () => {
    const email = $('field-email');
    if (!email.value.trim() || !email.checkValidity()) { showError('Enter a valid email address first.'); email.focus(); return; }
    clearError();
    try {
      await fbAuth().sendPasswordResetEmail(email.value.trim());
      Toast.success(IS_LOCAL_FIREBASE ? 'Check the Authentication emulator terminal for the reset link.' : 'If the account exists, check your inbox for a reset link.');
    } catch (err) { showError(explain(err)); }
  });
})();
