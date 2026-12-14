const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const db = getFirestore();

function serializeDoc(doc) {
  const d = doc.data();
  Object.keys(d).forEach(k => {
    if (d[k]?.toDate) d[k] = d[k].toDate().toISOString();
  });
  return { ...d, id: doc.id };
}

async function fetchAuthor(authorId) {
  const snap = await db.collection('users').doc(authorId).get();
  if (!snap.exists) return { id: authorId, username: 'Deleted User', avatar: '', bio: '' };
  const d = snap.data();
  return { id: snap.id, username: d.username, avatar: d.avatar, bio: d.bio,
    createdAt: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : (typeof d.createdAt === 'string' ? d.createdAt : null) };
}

function readTime(content) {
  return Math.max(1, Math.ceil((content || '').split(/\s+/).length / 200));
}

function autoExcerpt(content) {
  return content.replace(/<[^>]*>/g, '').substring(0, 200) + '…';
}

const getArticles = async (req, res) => {
  try {
    const { tag, authorId, sort = 'newest', page = 1, limit = 9 } = req.query;
    const pageNum = Number(page);
    const requestedLimit = Number(limit);
    if (!['number', 'string'].includes(typeof page) || !['number', 'string'].includes(typeof limit) ||
        !Number.isSafeInteger(pageNum) || pageNum < 1 ||
        !Number.isSafeInteger(requestedLimit) || requestedLimit < 1 ||
        typeof sort !== 'string' ||
        [tag, authorId, req.query.search].some(v => v !== undefined && typeof v !== 'string')) {
      return res.status(400).json({ message: 'Invalid article query' });
    }
    const pageSize = Math.min(50, requestedLimit);
    let query = db.collection('articles');
    if (tag) query = query.where('tags', 'array-contains', tag);
    if (authorId) query = query.where('authorId', '==', authorId);
    query = query.orderBy('createdAt', 'desc');

    // Aggregate count avoids downloading every matching document ID.
    const total = typeof query.count === 'function'
      ? (await query.count().get()).data().count
      : (await query.select().get()).size;
    const pages = Math.ceil(total / pageSize);
    if (pageNum > pages) {
      return res.json({ articles: [], pagination: { total, page: pageNum, pages, limit: pageSize } });
    }
    const offset = (pageNum - 1) * pageSize;
    const dataQuery = offset ? query.offset(offset).limit(pageSize) : query.limit(pageSize);
    const snap = await dataQuery.get();
    let articles = snap.docs.map(serializeDoc);

    const search = (req.query.search || '').toLowerCase().trim();
    if (search) {
      articles = articles.filter(a =>
        a.title?.toLowerCase().includes(search) ||
        a.content?.toLowerCase().includes(search) ||
        a.excerpt?.toLowerCase().includes(search)
      );
    }

    const authorIds = [...new Set(articles.map(a => a.authorId))];
    const authorMap = Object.create(null);
    await Promise.all(authorIds.map(async id => {
      authorMap[id] = await fetchAuthor(id);
    }));
    const commentCounts = await Promise.all(articles.map(async a => {
      if (typeof a.commentCount === 'number') return a.commentCount;
      const cs = await db.collection('articles').doc(a.id).collection('comments').select('parentId').get();
      return cs.docs.filter(d => !d.data().parentId).length;
    }));

    articles = articles.map((a, i) => ({
      ...a,
      commentCount: commentCounts[i] || 0,
      author: authorMap[a.authorId] || null,
    }));

    if (sort === 'popular') {
      articles.sort((a, b) => (b.likeCount || 0) - (a.likeCount || 0));
    } else if (sort === 'trending') {
      const score = a => ((a.likeCount || 0) * 3) + ((a.commentCount || 0) * 5) + (a.views || 0);
      articles.sort((a, b) => score(b) - score(a));
    }

    res.json({
      articles,
      pagination: { total, page: pageNum, pages: Math.ceil(total / pageSize), limit: pageSize },
    });
  } catch (err) {
    console.error('Article operation failed:', err);
    res.status(500).json({ message: 'Unable to complete article request' });
  }
};

const getTags = async (req, res) => {
  try {
    const snap = await db.collection('articles').select('tags').get();
    const tagSet = new Set();
    snap.docs.forEach(d => (d.data().tags || []).forEach(t => tagSet.add(t)));
    res.json([...tagSet].sort());
  } catch (err) {
    console.error('Article operation failed:', err);
    res.status(500).json({ message: 'Unable to complete article request' });
  }
};

const getArticle = async (req, res) => {
  try {
    const snap = await db.collection('articles').doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ message: 'Article not found' });

    // Dashboard previews are read-only and must not count as article reads.
    if (req.query.summary === '1') {
      const article = serializeDoc(snap);
      const { id, title, excerpt, image, tags, authorId, createdAt, updatedAt,
        views, likeCount, commentCount, readTime } = article;
      return res.json({ id, title, excerpt, image, tags, authorId, createdAt, updatedAt,
        views, likeCount, commentCount, readTime, author: await fetchAuthor(authorId) });
    }

    await snap.ref.update({ views: FieldValue.increment(1) });

    const article = serializeDoc(snap);
    article.author   = await fetchAuthor(article.authorId);
    article.views    = (article.views || 0) + 1;

    const commentsSnap = await snap.ref.collection('comments')
      .orderBy('createdAt', 'asc').get();
    article.comments = commentsSnap.docs.map(serializeDoc);
    article.commentCount = article.comments.filter(c => !c.parentId).length;

    res.json(article);
  } catch (err) {
    console.error('Article operation failed:', err);
    res.status(500).json({ message: 'Unable to complete article request' });
  }
};

function validImage(value) {
  if (typeof value !== 'string' || value.length > 4096) return false;
  if (!value.trim()) return true;
  try { return ['http:', 'https:'].includes(new URL(value).protocol); }
  catch { return false; }
}
function articleInputError(body, creating = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Invalid article data';
  const { title, content, excerpt, image, tags } = body;
  if ((creating || title !== undefined) && (typeof title !== 'string' || !title.trim())) return 'Title is required';
  if ((creating || content !== undefined) && (typeof content !== 'string' || !content.trim())) return 'Content is required';
  if (typeof content === 'string' && Buffer.byteLength(content, 'utf8') > 500000) return 'Article content exceeds 500 KB';
  if (excerpt !== undefined && (typeof excerpt !== 'string' || excerpt.length > 300)) return 'Excerpt must be at most 300 characters';
  if (image !== undefined && !validImage(image)) return 'Cover image must be a valid HTTP(S) URL';
  if (tags !== undefined && (typeof tags !== 'string' || tags.length > 2000)) return 'Invalid tags';
  return null;
}

const createArticle = async (req, res) => {
  try {
    const error = articleInputError(req.body, true);
    if (error) return res.status(400).json({ message: error });
    const { title, content, excerpt, image, tags } = req.body;

    const tagArr = tags
      ? tags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean).slice(0, 8)
      : [];

    const data = {
      title:    title.trim().slice(0, 150),
      content,
      excerpt:  excerpt?.trim() || autoExcerpt(content),
      image:    image || '',
      tags:     tagArr,
      authorId: req.uid,
      likes:    [],
      likeCount:0,
      views:    0,
      commentCount: 0,
      readTime: readTime(content),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    const ref = await db.collection('articles').add(data);
    const created = { id: ref.id, ...data, author: req.userDoc,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };

    res.status(201).json(created);
  } catch (err) {
    console.error('Article operation failed:', err);
    res.status(500).json({ message: 'Unable to complete article request' });
  }
};

const updateArticle = async (req, res) => {
  try {
    const error = articleInputError(req.body);
    if (error) return res.status(400).json({ message: error });
    const snap = await db.collection('articles').doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ message: 'Article not found' });
    if (snap.data().authorId !== req.uid)
      return res.status(403).json({ message: 'Not authorized' });

    const { title, content, excerpt, image, tags } = req.body;
    const update = { updatedAt: FieldValue.serverTimestamp() };
    if (title   !== undefined) update.title   = title.trim().slice(0, 150);
    if (content !== undefined) { update.content = content; update.readTime = readTime(content); }
    if (excerpt !== undefined) update.excerpt = excerpt?.trim() || (content ? autoExcerpt(content) : snap.data().excerpt);
    if (image   !== undefined) update.image   = image;
    if (tags    !== undefined) update.tags    = tags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean).slice(0, 8);

    await snap.ref.update(update);
    const updated = await snap.ref.get();
    res.json({ id: updated.id, ...serializeDoc(updated), author: req.userDoc });
  } catch (err) {
    console.error('Article operation failed:', err);
    res.status(500).json({ message: 'Unable to complete article request' });
  }
};

const deleteArticle = async (req, res) => {
  try {
    const snap = await db.collection('articles').doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ message: 'Article not found' });
    if (snap.data().authorId !== req.uid)
      return res.status(403).json({ message: 'Not authorized' });

    const comments = await snap.ref.collection('comments').get();
    const batch = db.batch();
    comments.docs.forEach(c => batch.delete(c.ref));
    batch.delete(snap.ref);
    await batch.commit();

    res.json({ message: 'Article deleted' });
  } catch (err) {
    console.error('Article operation failed:', err);
    res.status(500).json({ message: 'Unable to complete article request' });
  }
};

// Keep the existing toggle API, with an optional explicit desired state.
const toggleLike = async (req, res) => {
  try {
    const desired = req.body?.liked;
    if (desired !== undefined && typeof desired !== 'boolean')
      return res.status(400).json({ message: 'liked must be a boolean' });
    const ref = db.collection('articles').doc(req.params.id);
    const result = await db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const likes = new Set(Array.isArray(snap.data().likes) ? snap.data().likes : []);
      const liked = desired ?? !likes.has(req.uid);
      if (liked) likes.add(req.uid); else likes.delete(req.uid);
      tx.update(ref, { likes: [...likes], likeCount: likes.size });
      return { liked, likeCount: likes.size };
    });
    if (!result) return res.status(404).json({ message: 'Article not found' });
    res.json(result);
  } catch (err) {
    console.error('Article operation failed:', err);
    res.status(500).json({ message: 'Unable to complete article request' });
  }
};

const toggleBookmark = async (req, res) => {
  try {
    const desired = req.body?.bookmarked;
    if (desired !== undefined && typeof desired !== 'boolean')
      return res.status(400).json({ message: 'bookmarked must be a boolean' });
    const userRef = db.collection('users').doc(req.uid);
    const articleRef = db.collection('articles').doc(req.params.id);
    const result = await db.runTransaction(async tx => {
      const snap = await tx.get(userRef);
      if (!snap.exists) return { status: 404, message: 'Profile not found' };
      const bookmarks = new Set(Array.isArray(snap.data().bookmarks) ? snap.data().bookmarks : []);
      const bookmarked = desired ?? !bookmarks.has(req.params.id);
      if (bookmarked) {
        const article = await tx.get(articleRef);
        if (!article.exists) return { status: 404, message: 'Article not found' };
        bookmarks.add(req.params.id);
      } else bookmarks.delete(req.params.id);
      tx.update(userRef, { bookmarks: [...bookmarks] });
      return { bookmarked };
    });
    if (result.status) return res.status(result.status).json({ message: result.message });
    res.json(result);
  } catch (err) {
    console.error('Article operation failed:', err);
    res.status(500).json({ message: 'Unable to complete article request' });
  }
};

const addComment = async (req, res) => {
  try {
    const { content } = req.body || {};
    if (typeof content !== 'string' || !content.trim()) return res.status(400).json({ message: 'Comment cannot be empty' });

    const articleSnap = await db.collection('articles').doc(req.params.id).get();
    if (!articleSnap.exists) return res.status(404).json({ message: 'Article not found' });

    const comment = {
      content:   content.trim().slice(0, 500),
      authorId:  req.uid,
      username:  req.userDoc?.username || 'Anonymous',
      avatar:    req.userDoc?.avatar   || '',
      parentId:  null,
      createdAt: FieldValue.serverTimestamp(),
    };

    const ref = articleSnap.ref.collection('comments').doc();
    const batch = db.batch();
    batch.set(ref, comment);
    batch.update(articleSnap.ref, { commentCount: FieldValue.increment(1) });
    await batch.commit();
    res.status(201).json({ id: ref.id, ...comment, createdAt: new Date().toISOString() });
  } catch (err) {
    console.error('Article operation failed:', err);
    res.status(500).json({ message: 'Unable to complete article request' });
  }
};

const addReply = async (req, res) => {
  try {
    const { content } = req.body || {};
    if (typeof content !== 'string' || !content.trim()) return res.status(400).json({ message: 'Reply cannot be empty' });

    const articleRef = db.collection('articles').doc(req.params.id);
    const articleSnap = await articleRef.get();
    if (!articleSnap.exists) return res.status(404).json({ message: 'Article not found' });

    const parentRef = articleRef.collection('comments').doc(req.params.commentId);
    const parentSnap = await parentRef.get();
    if (!parentSnap.exists) return res.status(404).json({ message: 'Parent comment not found' });
    if (parentSnap.data().parentId) return res.status(400).json({ message: 'Cannot reply to a reply' });

    const reply = {
      content: content.trim().slice(0, 500),
      authorId: req.uid,
      username: req.userDoc?.username || 'Anonymous',
      avatar: req.userDoc?.avatar || '',
      parentId: req.params.commentId,
      createdAt: FieldValue.serverTimestamp(),
    };

    const ref = await articleRef.collection('comments').add(reply);
    res.status(201).json({ id: ref.id, ...reply, createdAt: new Date().toISOString() });
  } catch (err) {
    console.error('Article operation failed:', err);
    res.status(500).json({ message: 'Unable to complete article request' });
  }
};

const deleteComment = async (req, res) => {
  try {
    const commentRef = db.collection('articles').doc(req.params.id)
      .collection('comments').doc(req.params.commentId);
    const snap = await commentRef.get();
    if (!snap.exists) return res.status(404).json({ message: 'Comment not found' });
    if (snap.data().authorId !== req.uid)
      return res.status(403).json({ message: 'Not authorized' });

    const batch = db.batch();
    batch.delete(commentRef);
    if (!snap.data().parentId) {
      const replies = await db.collection('articles').doc(req.params.id)
        .collection('comments').where('parentId', '==', req.params.commentId).get();
      replies.docs.forEach(r => batch.delete(r.ref));
      batch.update(db.collection('articles').doc(req.params.id), {
        commentCount: FieldValue.increment(-1),
      });
    }
    await batch.commit();
    res.json({ message: 'Comment deleted' });
  } catch (err) {
    console.error('Article operation failed:', err);
    res.status(500).json({ message: 'Unable to complete article request' });
  }
};

module.exports = {
  getArticles, getTags, getArticle,
  createArticle, updateArticle, deleteArticle,
  toggleLike, toggleBookmark,
  addComment, addReply, deleteComment,
};
