    const editId = new URLSearchParams(location.search).get('id');
    let coverUrl = ''; // final image URL (either uploaded or pasted)

    // ── Init ──────────────────────────────────────────────
    document.addEventListener('DOMContentLoaded', () => {
      initStudioViews();
      onAuthReady(async user => {
        if (!user) { window.location.href = 'login.html'; return; }

        if (editId) {
          document.getElementById('page-title').textContent = '✏️ Edit Story';
          document.getElementById('submit-text').textContent = '✓ Update';
          if (!await loadForEdit()) return;
        }

        loadTagSuggestions();
        setupCounters();
        setupUrlImagePreview();
        setupDragDrop();
        triggerAllCounters();
        initDraftAutosave(user);
      });
    });

    // ── Load article for editing ──────────────────────────
    async function loadForEdit() {
      try {
        const a = await apiRequest(`/articles/${editId}`);
        const profile = Auth.getProfile();
        if (profile && profile.id !== a.authorId) {
          Toast.error('You can only edit your own articles');
          setTimeout(() => window.location.href = 'index.html', 1500);
          return false;
        }
        document.getElementById('field-title').value   = a.title   || '';
        document.getElementById('field-excerpt').value = a.excerpt || '';
        document.getElementById('field-tags').value    = (a.tags   || []).join(', ');
        document.getElementById('field-content').value = a.content || '';
        if (a.image) {
          coverUrl = a.image;
          document.getElementById('field-image').value = a.image;
          showCoverPreview(a.image);
        }
        triggerAllCounters();
        return true;
      } catch (e) { Toast.error('Failed to load article: ' + e.message); return false; }
    }

    // ── Firebase Storage upload ───────────────────────────
    async function handleFileSelect(e) {
      const file = e.target.files[0];
      if (file) await uploadCover(file);
    }

    let studioImageBusy = false;
    async function uploadCover(file) {
      if (studioImageBusy || publishing) return Toast.info('Please finish the current operation.');
      studioImageBusy = true;
      const progressWrap = document.getElementById('upload-progress');
      const progressBar = document.getElementById('upload-progress-bar');
      const prompt = document.getElementById('upload-prompt');
      const input = document.getElementById('cover-file-input');
      input.disabled = true;
      progressWrap.hidden = false;
      prompt.classList.add('is-uploading');
      try {
        Toast.info('Preparing cover image…');
        coverUrl = await uploadImage(file, 'covers', pct => { progressBar.value = pct; });
        document.getElementById('field-image').value = coverUrl;
        showCoverPreview(coverUrl);
        scheduleDraft();
        Toast.success('Cover image uploaded!');
      } catch (err) { Toast.error('Upload failed: ' + err.message); }
      finally { studioImageBusy = false; input.disabled = false; input.value = ''; resetUploadZone(); }
    }

    function resetUploadZone() {
      document.getElementById('upload-progress').hidden = true;
      document.getElementById('upload-progress-bar').value = 0;
      document.getElementById('upload-prompt').classList.remove('is-uploading');
    }

    function showCoverPreview(url) {
      const preview = document.getElementById('cover-preview');
      document.getElementById('cover-preview-img').src = url;
      preview.hidden = false;
      document.getElementById('upload-zone').hidden = true;
    }

    function removeCover() {
      coverUrl = '';
      document.getElementById('field-image').value = '';
      document.getElementById('cover-preview').hidden = true;
      document.getElementById('upload-zone').hidden = false;
      document.getElementById('cover-file-input').value = '';
      scheduleDraft();
    }

    // Drag and drop
    function setupDragDrop() {
      const zone = document.getElementById('upload-zone');
      zone.addEventListener('dragover',  e => { e.preventDefault(); zone.classList.add('drag-over'); });
      zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
      zone.addEventListener('drop', e => {
        e.preventDefault();
        zone.classList.remove('drag-over');
        const file = e.dataTransfer.files[0];
        if (file && file.type.startsWith('image/')) uploadCover(file);
        else Toast.error('Please drop an image file');
      });
    }

    // URL paste preview
    function setupUrlImagePreview() {
      const input = document.getElementById('field-image');
      input.addEventListener('input', () => {
        const url = input.value.trim();
        coverUrl = url;
        if (!url) {
          document.getElementById('cover-preview').hidden = true;
          document.getElementById('upload-zone').hidden = false;
        }
        if (url) {
          const img = new Image();
          img.onload  = () => { if (input.value.trim() === url) showCoverPreview(url); };
          img.onerror = () => { };
          img.src = url;
        }
      });
    }

    // ── Tag suggestions ───────────────────────────────────
    async function loadTagSuggestions() {
      try {
        const tags = await apiRequest('/articles/tags');
        document.getElementById('tag-suggestions').innerHTML =
          tags.slice(0, 10).map(t =>
            `<button type="button" class="tag" onclick="addTag('${esc(t)}')">${esc(t)}</button>`
          ).join('');
      } catch (_) {}
    }

    function addTag(tag) {
      const input    = document.getElementById('field-tags');
      const existing = input.value.split(',').map(t => t.trim()).filter(Boolean);
      if (!existing.includes(tag) && existing.length < 8) {
        input.value = [...existing, tag].join(', ');
        scheduleDraft();
      }
    }

    // ── Character / word counters ─────────────────────────
    function setupCounters() {
      const cfg = [
        { id:'field-title',   cid:'title-count',   mode:'char', max:150 },
        { id:'field-excerpt', cid:'excerpt-count',  mode:'char', max:300 },
        { id:'field-content', cid:'content-count',  mode:'word' },
      ];
      cfg.forEach(({ id, cid, mode, max }) => {
        document.getElementById(id)?.addEventListener('input', () => {
          const el  = document.getElementById(id);
          const out = document.getElementById(cid);
          if (!out) return;
          if (mode === 'char') {
            out.textContent = `${el.value.length} / ${max}`;
            out.classList.toggle('char-limit-warn', el.value.length >= max * .9);
          } else {
            const w = el.value.trim().split(/\s+/).filter(Boolean).length;
            out.textContent = `${w} words · ~${Math.ceil(w / 200)} min read`;
          }
        });
      });
    }

    function triggerAllCounters() {
      ['field-title','field-excerpt','field-content'].forEach(id =>
        document.getElementById(id)?.dispatchEvent(new Event('input'))
      );
    }

    // ── Toolbar format insertion ──────────────────────────
    function fmt(before, after) {
      const ta  = document.getElementById('field-content');
      const s   = ta.selectionStart, e = ta.selectionEnd;
      const sel = ta.value.substring(s, e);
      ta.value  = ta.value.substring(0, s) + before + sel + after + ta.value.substring(e);
      ta.focus();
      ta.selectionStart = s + before.length;
      ta.selectionEnd   = s + before.length + sel.length;
      ta.dispatchEvent(new Event('input'));
    }

    function insertInlineImageUrl() {
      const url = prompt('Paste image URL');
      if (!url) return;
      fmt(`\n![image](${url})\n`, '');
    }

    function pickInlineImage() {
      document.getElementById('inline-image-input')?.click();
    }

    async function handleInlineImageUpload(e) {
      const file = e.target.files?.[0];
      if (!file) return;
      if (studioImageBusy || publishing) { e.target.value = ''; return Toast.info('Please finish the current operation.'); }
      studioImageBusy = true;
      e.target.disabled = true;
      try {
        Toast.info('Preparing inline image…');
        const url = await uploadImage(file, 'content-images');
        fmt(`\n![image](${url})\n`, '');
        Toast.success('Inline image uploaded');
      } catch (err) { Toast.error('Inline upload failed: ' + err.message); }
      finally { studioImageBusy = false; e.target.disabled = false; e.target.value = ''; }
    }

    // ── Writing views and safe, live Markdown preview ─────
    let studioMode = 'normal';
    let overlayOpen = false;
    let previewTimer;
    let previewReturnFocus;

    function initStudioViews() {
      document.getElementById('studio-focus-btn').addEventListener('click', () => {
        setStudioMode(studioMode === 'focus' ? 'normal' : 'focus');
      });
      document.getElementById('studio-split-btn').addEventListener('click', () => {
        setStudioMode(studioMode === 'split' ? 'normal' : 'split');
      });
      for (const id of ['field-title', 'field-content']) {
        document.getElementById(id).addEventListener('input', queuePreview);
      }
      // Reveal hidden settings if native form validation needs them.
      document.getElementById('article-form').addEventListener('invalid', event => {
        if (studioMode !== 'normal' && event.target.closest('.studio-sidebar')) {
          setStudioMode('normal');
          event.target.focus();
        }
      }, true);
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
          if (overlayOpen) hidePreview();
          else if (studioMode !== 'normal') setStudioMode('normal');
        }
      });
    }

    function setStudioMode(mode) {
      if (overlayOpen) hidePreview();
      studioMode = mode;
      document.body.dataset.studioMode = mode;
      const focus = document.getElementById('studio-focus-btn');
      const split = document.getElementById('studio-split-btn');
      focus.setAttribute('aria-pressed', String(mode === 'focus'));
      split.setAttribute('aria-pressed', String(mode === 'split'));
      focus.querySelector('span').textContent = mode === 'focus' ? 'Exit focus' : 'Focus';
      split.querySelector('span').textContent = mode === 'split' ? 'Close live preview' : 'Live preview';
      const section = document.getElementById('preview-section');
      section.hidden = mode !== 'split';
      document.getElementById('studio-preview-btn').disabled = mode === 'split';
      if (mode === 'split') renderPreview();
      if (mode === 'focus') document.getElementById('field-content').focus({ preventScroll: true });
      if (mode === 'normal' && section.contains(document.activeElement)) split.focus({ preventScroll: true });
    }

    function queuePreview() {
      if (!overlayOpen && studioMode !== 'split') return;
      clearTimeout(previewTimer);
      previewTimer = setTimeout(renderPreview, 120);
    }

    function renderPreview() {
      const section = document.getElementById('preview-section');
      if (section.hidden) return;
      document.getElementById('preview-title').textContent =
        document.getElementById('field-title').value.trim() || 'Untitled';
      const body = document.getElementById('preview-body');
      const text = document.getElementById('field-content').value;
      body.replaceChildren(renderMarkdown(text));
    }

    function togglePreview() {
      if (studioMode === 'split') return;
      if (overlayOpen) { hidePreview(); return; }
      previewReturnFocus = document.activeElement;
      overlayOpen = true;
      const section = document.getElementById('preview-section');
      section.hidden = false;
      section.setAttribute('role', 'dialog');
      section.setAttribute('aria-modal', 'true');
      for (const selector of ['.navbar', '.write-header', '.studio-editor', '.studio-sidebar', '.form-actions', '.studio-draft-banner']) {
        document.querySelectorAll(selector).forEach(el => el.inert = true);
      }
      renderPreview();
      document.getElementById('studio-close-preview').focus({ preventScroll: true });
    }

    function hidePreview() {
      if (!overlayOpen) {
        if (studioMode === 'split') setStudioMode('normal');
        return;
      }
      overlayOpen = false;
      const section = document.getElementById('preview-section');
      section.hidden = true;
      section.removeAttribute('role');
      section.removeAttribute('aria-modal');
      for (const selector of ['.navbar', '.write-header', '.studio-editor', '.studio-sidebar', '.form-actions', '.studio-draft-banner']) {
        document.querySelectorAll(selector).forEach(el => el.inert = false);
      }
      if (previewReturnFocus?.isConnected) previewReturnFocus.focus({ preventScroll: true });
    }

    // Build DOM nodes instead of injecting user-authored HTML. Supports the
    // editor toolbar's Markdown subset; raw HTML is displayed as plain text.
    function renderMarkdown(md) {
      const fragment = document.createDocumentFragment();
      function inline(parent, text) {
        const pattern = /!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
        let pos = 0;
        for (const match of text.matchAll(pattern)) {
          parent.append(document.createTextNode(text.slice(pos, match.index)));
          if (match[2]) {
            const img = document.createElement('img');
            img.src = match[2]; img.alt = match[1]; img.loading = 'lazy';
            img.className = 'studio-preview-image'; parent.append(img);
          } else {
            const node = document.createElement(match[3] !== undefined ? 'code' : match[4] !== undefined ? 'strong' : 'em');
            node.textContent = match[3] ?? match[4] ?? match[5]; parent.append(node);
          }
          pos = match.index + match[0].length;
        }
        parent.append(document.createTextNode(text.slice(pos)));
      }
      const lines = md.replace(/\r\n?/g, '\n').split('\n');
      let list = null, paragraph = [];
      function flush() {
        if (!paragraph.length) return;
        const p = document.createElement('p'); inline(p, paragraph.join(' ')); fragment.append(p); paragraph = [];
      }
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (/^\s*```/.test(line)) {
          flush(); list = null;
          const codeLines = [];
          while (++i < lines.length && !/^\s*```/.test(lines[i])) codeLines.push(lines[i]);
          const pre = document.createElement('pre'), code = document.createElement('code');
          code.textContent = codeLines.join('\n'); pre.append(code); fragment.append(pre); continue;
        }
        const item = line.match(/^\s*(-|\d+\.)\s+(.+)$/);
        if (item) {
          flush(); const type = item[1] === '-' ? 'UL' : 'OL';
          if (!list || list.tagName !== type) { list = document.createElement(type); fragment.append(list); }
          const li = document.createElement('li'); inline(li, item[2]); list.append(li); continue;
        }
        list = null;
        if (!line.trim()) { flush(); continue; }
        const heading = line.match(/^(#{1,3})\s+(.+)$/);
        const quote = line.match(/^>\s?(.*)$/);
        if (heading || quote || /^\s*---\s*$/.test(line)) {
          flush();
          const node = document.createElement(heading ? 'h' + heading[1].length : quote ? 'blockquote' : 'hr');
          if (heading || quote) inline(node, heading ? heading[2] : quote[1]);
          fragment.append(node);
        } else { paragraph.push(line); }
      }
      flush();
      if (!md.trim()) {
        const empty = document.createElement('p'); empty.className = 'studio-preview-empty';
        empty.textContent = 'Your story will appear here as you write.'; fragment.append(empty);
      }
      return fragment;
    }

    // ── Local draft autosave (per account and article) ─────
    const draftFields = ['title', 'excerpt', 'content', 'tags', 'image'];
    let draftKey = '', draftTimer = null, draftPending = null;
    let savedSnapshot = '', draftReady = false, publishing = false;

    function snapshotDraft() {
      return Object.fromEntries(draftFields.map(key => [key,
        document.getElementById(`field-${key}`).value]));
    }

    function draftStatus(state, message) {
      const el = document.getElementById('draft-status');
      el.dataset.state = state;
      el.textContent = message;
    }

    function initDraftAutosave(user) {
      if (draftReady) return;
      draftKey = `articlex_draft_v2:${user.uid}:${editId || 'new'}`;
      savedSnapshot = JSON.stringify(snapshotDraft());
      draftReady = true;
      document.getElementById('article-form').addEventListener('input', event => {
        if (draftFields.some(key => event.target.id === `field-${key}`)) scheduleDraft();
      });
      // Existing formatting controls dispatch non-bubbling input events.
      document.getElementById('field-content').addEventListener('input', scheduleDraft);
      loadDraft();
      document.addEventListener('keydown', event => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
          event.preventDefault();
          saveDraft();
        }
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flushDraft(false);
      });
      window.addEventListener('pagehide', () => flushDraft(false));
      window.addEventListener('beforeunload', event => {
        if (!draftReady || publishing || JSON.stringify(snapshotDraft()) === savedSnapshot) return;
        if (!flushDraft(false)) {
          event.preventDefault();
          event.returnValue = '';
        }
      });
    }

    function scheduleDraft() {
      if (!draftReady || publishing) return;
      clearTimeout(draftTimer);
      if (draftPending) {
        draftStatus('warning', 'Restore or discard previous draft first');
        return;
      }
      if (JSON.stringify(snapshotDraft()) === savedSnapshot) {
        draftStatus('idle', 'No unsaved changes');
        return;
      }
      draftStatus('saving', 'Saving draft…');
      draftTimer = setTimeout(() => flushDraft(false), 900);
    }

    function flushDraft(manual) {
      clearTimeout(draftTimer);
      if (!draftReady || publishing) return false;
      if (draftPending) {
        if (manual) Toast.info('Restore or discard the previous draft first.');
        return false;
      }
      const data = snapshotDraft();
      const serialized = JSON.stringify(data);
      if (!manual && serialized === savedSnapshot) return true;
      try {
        localStorage.setItem(draftKey, JSON.stringify({ ...data, savedAt: Date.now() }));
        savedSnapshot = serialized;
        draftStatus('saved', 'Saved on this device');
        if (manual) Toast.success('Draft saved!');
        return true;
      } catch (_) {
        draftStatus('error', 'Draft not saved — storage unavailable');
        if (manual) Toast.error('Could not save draft on this device.');
        return false;
      }
    }

    function saveDraft() { flushDraft(true); }

    function loadDraft() {
      try {
        let key = draftKey;
        let raw = localStorage.getItem(key);
        // Preserve drafts saved by older versions; offer explicit recovery.
        if (!raw && !editId) { key = 'articlex_draft'; raw = localStorage.getItem(key); }
        if (!raw) return;
        const data = JSON.parse(raw);
        if (!data || !draftFields.some(k => typeof data[k] === 'string' && data[k].trim())) return;
        draftPending = { key, data };
        const banner = document.createElement('div');
        banner.className = 'studio-draft-banner';
        banner.innerHTML = `
          <span class="studio-draft-message">${key === 'articlex_draft' ? 'Previous device draft available.' : 'A saved draft is available.'}</span>
          <div class="studio-draft-actions">
            <button type="button" class="btn btn-sm btn-primary" onclick="restoreDraft(this.closest('.studio-draft-banner'))">Restore</button>
            <button type="button" class="btn btn-sm btn-secondary" onclick="discardDraft(this.closest('.studio-draft-banner'))">Discard</button>
          </div>`;
        document.getElementById('article-form').prepend(banner);
        draftStatus('warning', 'Previous draft available');
      } catch (_) {
        draftStatus('error', 'Previous draft could not be read');
      }
    }

    function restoreDraft(banner) {
      if (!draftPending) return;
      if (JSON.stringify(snapshotDraft()) !== savedSnapshot && !confirm('Replace current edits with the saved draft?')) return;
      const { key, data } = draftPending;
      for (const field of draftFields) {
        document.getElementById(`field-${field}`).value = typeof data[field] === 'string' ? data[field] : '';
      }
      coverUrl = document.getElementById('field-image').value.trim();
      if (coverUrl) showCoverPreview(coverUrl);
      else removeCover();
      draftPending = null;
      banner.remove();
      triggerAllCounters();
      queuePreview();
      if (flushDraft(true) && key !== draftKey) {
        try { localStorage.removeItem(key); } catch (_) {}
      }
    }

    function discardDraft(banner) {
      if (!draftPending || !confirm('Discard the saved draft on this device?')) return;
      try { localStorage.removeItem(draftPending.key); }
      catch (_) { draftStatus('error', 'Could not discard saved draft'); return; }
      draftPending = null;
      banner.remove();
      draftStatus('idle', 'Draft discarded');
      scheduleDraft();
    }

    // ── Submit ────────────────────────────────────────────
    async function handleSubmit(e) {
      e.preventDefault();
      if (publishing || studioImageBusy) return Toast.info('Please finish the current operation.');

      const title   = document.getElementById('field-title').value.trim();
      const content = document.getElementById('field-content').value.trim();
      const excerpt = document.getElementById('field-excerpt').value.trim();
      const tags    = document.getElementById('field-tags').value.trim();
      const image   = coverUrl || document.getElementById('field-image').value.trim();
      const btn     = document.getElementById('submit-btn');

      if (!title || !content) return Toast.error('Title and content are required');
      if (content.length < 50) return Toast.error('Content too short (min 50 characters)');

      if (draftPending) return Toast.info('Restore or discard the previous draft before publishing.');
      flushDraft(false);
      publishing = true;
      clearTimeout(draftTimer);
      btn.disabled = true;
      document.getElementById('submit-text').textContent = editId ? '⏳ Updating…' : '⏳ Publishing…';

      try {
        const payload = { title, content, excerpt, image, tags };
        const result  = editId
          ? await apiRequest(`/articles/${editId}`, { method: 'PUT',  body: JSON.stringify(payload) })
          : await apiRequest('/articles',            { method: 'POST', body: JSON.stringify(payload) });
        logAnalyticsEvent(editId ? 'update_article' : 'publish_article', {
          article_id: result.id || result._id || editId || '',
          title: title || '',
        });

        try { if (draftKey) localStorage.removeItem(draftKey); } catch (_) {}
        savedSnapshot = JSON.stringify(snapshotDraft());
        draftStatus('saved', editId ? 'Story updated' : 'Story published');
        Toast.success(editId ? 'Article updated!' : 'Article published!');
        const id = result.id || result._id;
        setTimeout(() => window.location.href = `article.html?id=${id}`, 900);
      } catch (err) {
        publishing = false;
        scheduleDraft();
        Toast.error(err.message);
        btn.disabled = false;
        document.getElementById('submit-text').textContent = editId ? '✓ Update' : '🚀 Publish';
      }
    }
