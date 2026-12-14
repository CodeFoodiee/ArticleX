const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');

const db = getFirestore();

// Best-effort per-instance write throttle. Not a distributed quota.
const writes = new Map();
const WINDOW = 60000;
const MAX_KEYS = 10000;
let nextSweep = 0;
function limitWrite(req, res) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return false;
  const now = Date.now();
  if (now >= nextSweep) {
    for (const [uid, item] of writes) if (item.until <= now) writes.delete(uid);
    nextSweep = now + WINDOW;
  }
  let item = writes.get(req.uid);
  if (!item || item.until <= now) {
    if (!item && writes.size >= MAX_KEYS) {
      res.set('Retry-After', '60');
      res.status(429).json({ message: 'Too many requests. Try again shortly.' });
      return true;
    }
    item = { count: 0, until: now + WINDOW };
    writes.set(req.uid, item);
  }
  if (item.count >= 60) {
    res.set('Retry-After', String(Math.max(1, Math.ceil((item.until - now) / 1000))));
    res.status(429).json({ message: 'Too many requests. Try again shortly.' });
    return true;
  }
  item.count++;
  return false;
}
function tokenFrom(req) {
  const header = req.headers.authorization;
  return typeof header === 'string' ? (/^Bearer ([^\s]+)$/i.exec(header)?.[1] || '') : '';
}
const invalidTokenCodes = new Set([
  'auth/argument-error', 'auth/invalid-argument', 'auth/invalid-id-token',
  'auth/id-token-expired', 'auth/id-token-revoked', 'auth/user-disabled', 'auth/user-not-found',
  'auth/invalid-user-token', 'auth/user-token-expired', 'auth/tenant-id-mismatch',
]);
const protect = async (req, res, next) => {
  const token = tokenFrom(req);
  if (!token) return res.status(401).json({ message: 'No valid bearer token provided' });
  let decoded;
  try {
    decoded = await getAuth().verifyIdToken(token, true);
  } catch (err) {
    if (invalidTokenCodes.has(err.code)) return res.status(401).json({ message: 'Token invalid or expired' });
    console.error('Token verification unavailable:', err.code || err.name);
    return res.status(503).json({ message: 'Authentication temporarily unavailable' });
  }
  req.uid = decoded.uid;
  if (limitWrite(req, res)) return;
  try {
    const ref = db.collection('users').doc(decoded.uid);
    let snap = await ref.get();
    if (!snap.exists) {
      const defaultName = `user_${decoded.uid.slice(0, 6)}`;
      const candidate = String(decoded.name || decoded.email?.split('@')[0] || defaultName).trim().slice(0, 30);
      try {
        await ref.create({ uid: decoded.uid, email: decoded.email || '',
          username: candidate.length >= 2 ? candidate : defaultName,
          avatar: decoded.picture || '', bio: '', bookmarks: [],
          createdAt: FieldValue.serverTimestamp() });
      } catch (err) {
        // Concurrent first requests must never overwrite a profile.
        if (![6, '6', 'already-exists', 'ALREADY_EXISTS'].includes(err.code)) throw err;
      }
      snap = await ref.get();
    }
    if (!snap.exists) throw new Error('Profile unavailable');
    req.userDoc = { ...snap.data(), id: decoded.uid, uid: decoded.uid };
  } catch (err) {
    console.error('Profile retrieval failed:', err.code || err.name);
    return res.status(503).json({ message: 'Profile temporarily unavailable' });
  }
  next();
};
const optionalAuth = async (req, res, next) => {
  const token = tokenFrom(req);
  if (token) {
    try {
      const decoded = await getAuth().verifyIdToken(token, true);
      const snap = await db.collection('users').doc(decoded.uid).get();
      req.uid = decoded.uid;
      if (snap.exists) req.userDoc = { ...snap.data(), id: decoded.uid, uid: decoded.uid };
    } catch { /* Public endpoints remain public. */ }
  }
  next();
};
module.exports = { protect, optionalAuth };
