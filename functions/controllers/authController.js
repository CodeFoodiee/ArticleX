const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');

const db = getFirestore();

const getMe = (req, res) => {
  res.json(req.userDoc);
};

const updateMe = async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body))
      return res.status(400).json({ message: 'Invalid profile data' });
    const { username, bio, avatar } = req.body;
    if (bio !== undefined && (typeof bio !== 'string' || bio.length > 200))
      return res.status(400).json({ message: 'Bio must be at most 200 characters' });
    if (avatar !== undefined) {
      let valid = typeof avatar === 'string' && avatar.length <= 4096;
      if (valid && avatar.trim()) {
        try { valid = ['http:', 'https:'].includes(new URL(avatar).protocol); }
        catch { valid = false; }
      }
      if (!valid) return res.status(400).json({ message: 'Avatar must be a valid HTTP(S) URL' });
    }

    if (username !== undefined) {
      if (typeof username !== 'string' || username.trim().length < 2 || username.trim().length > 30) {
        return res.status(400).json({ message: 'Username must be 2–30 characters' });
      }
      const taken = await db.collection('users')
        .where('username', '==', username.trim())
        .limit(1).get();
      if (!taken.empty && taken.docs[0].id !== req.uid) {
        return res.status(400).json({ message: 'Username already taken' });
      }
    }

    const update = {};
    if (username !== undefined) update.username = username.trim();
    if (bio       !== undefined) update.bio      = bio.slice(0, 200);
    if (avatar    !== undefined) update.avatar   = avatar;
    update.updatedAt = FieldValue.serverTimestamp();

    await db.collection('users').doc(req.uid).update(update);
    const snap = await db.collection('users').doc(req.uid).get();
    res.json({ ...snap.data(), id: snap.id });
  } catch (err) {
    console.error('Profile update failed:', err);
    res.status(500).json({ message: 'Unable to update profile' });
  }
};

const deleteMe = async (req, res) => {
  const articles = await db.collection('articles').where('authorId', '==', req.uid).get();
  const batch = db.batch();
  articles.docs.forEach(doc => batch.delete(doc.ref));
  batch.delete(db.collection('users').doc(req.uid));
  await batch.commit();

  await getAuth().deleteUser(req.uid);

  res.json({ message: 'Account deleted' });
};

module.exports = { getMe, updateMe, deleteMe };
