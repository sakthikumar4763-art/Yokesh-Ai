(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = {
    sidebar: $('sidebar'), history: $('history'), newChat: $('newChat'),
    settingsBtn: $('settingsBtn'), menuBtn: $('menuBtn'), clearBtn: $('clearBtn'),
    messages: $('messages'), welcome: $('welcome'), input: $('input'),
    mic: $('mic'), send: $('send'), settings: $('settings'),
    closeSettings: $('closeSettings'), mode: $('mode'), apiKey: $('apiKey'),
    model: $('model'), saveSettings: $('saveSettings'), wipe: $('wipe'),
    modeBadge: $('modeBadge')
  };

  const KEY_CHATS = 'yokesh_chats';
  const KEY_SETTINGS = 'yokesh_settings';
  const DEFAULTS = { mode: 'offline', apiKey: '', model: 'gemini-2.5-flash' };

  const store = {
    get(k, fallback) {
      try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; }
      catch (e) { return fallback; }
    },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };

  let settings = Object.assign({}, DEFAULTS, store.get(KEY_SETTINGS, {}));
  let chats = store.get(KEY_CHATS, []);
  let currentId = null;
  let busy = false;

  /* ---------- helpers ---------- */
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const current = () => chats.find((c) => c.id === currentId);
  const save = () => store.set(KEY_CHATS, chats);

  function format(text) {
    const blocks = [];
    let out = esc(text).replace(/```(?:\w+)?\n?([\s\S]*?)```/g, (_, code) => {
      blocks.push('<pre><code>' + code.replace(/\n$/, '') + '</code></pre>');
      return '\u0000' + (blocks.length - 1) + '\u0000';
    });
    out = out
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
      .replace(/\n/g, '<br>');
    return out.replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[+i]);
  }

  function scrollDown() { el.messages.scrollTop = el.messages.scrollHeight; }

  function addBubble(role, text, isError) {
    const d = document.createElement('div');
    d.className = 'msg ' + (role === 'user' ? 'user' : 'bot') + (isError ? ' error' : '');
    if (role === 'user') d.textContent = text; else d.innerHTML = format(text);
    el.messages.appendChild(d);
    scrollDown();
    return d;
  }

  function showTyping() {
    const d = document.createElement('div');
    d.className = 'msg bot';
    d.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
    el.messages.appendChild(d);
    scrollDown();
    return d;
  }

  /* ---------- rendering ---------- */
  function renderBadge() {
    const online = settings.mode === 'online';
    el.modeBadge.textContent = online ? 'ONLINE' : 'OFFLINE';
    el.modeBadge.classList.toggle('online', online);
  }

  function renderHistory() {
    el.history.innerHTML = '';
    if (!chats.length) {
      const e = document.createElement('div');
      e.className = 'empty';
      e.textContent = 'No chats yet';
      el.history.appendChild(e);
      return;
    }
    chats.slice().reverse().forEach((c) => {
      const row = document.createElement('div');
      row.className = 'item' + (c.id === currentId ? ' active' : '');
      const t = document.createElement('span');
      t.textContent = c.title || 'New chat';
      const del = document.createElement('button');
      del.className = 'del';
      del.setAttribute('aria-label', 'Delete chat');
      del.textContent = '✕';
      del.addEventListener('click', (ev) => { ev.stopPropagation(); deleteChat(c.id); });
      row.append(t, del);
      row.addEventListener('click', () => { openChat(c.id); closeSidebar(); });
      el.history.appendChild(row);
    });
  }

  function renderMessages() {
    el.messages.innerHTML = '';
    const c = current();
    if (!c || !c.messages.length) {
      el.messages.appendChild(el.welcome);
      return;
    }
    c.messages.forEach((m) => addBubble(m.role, m.text, m.error));
  }

  /* ---------- chat management ---------- */
  function newChat() {
    currentId = null;
    renderMessages();
    renderHistory();
    el.input.focus();
  }

  function openChat(id) {
    currentId = id;
    renderMessages();
    renderHistory();
  }

  function deleteChat(id) {
    chats = chats.filter((c) => c.id !== id);
    save();
    if (currentId === id) currentId = null;
    renderMessages();
    renderHistory();
  }

  /* ---------- offline assistant ---------- */
  function safeCalc(expr) {
    const cleaned = expr.replace(/[x×]/gi, '*').replace(/÷/g, '/').replace(/\^/g, '**').replace(/,/g, '');
    if (!/^[\d\s+\-*/().%]+$/.test(cleaned) || !/\d/.test(cleaned) || !/[+\-*/%]/.test(cleaned)) return null;
    try {
      const v = Function('"use strict";return (' + cleaned + ')')();
      return typeof v === 'number' && isFinite(v) ? v : null;
    } catch (e) { return null; }
  }

  const TAMIL = {
    hello: 'வணக்கம் (vanakkam)', hi: 'வணக்கம் (vanakkam)', 'thank you': 'நன்றி (nandri)',
    thanks: 'நன்றி (nandri)', welcome: 'வரவேற்கிறோம் (varaverkirom)', 'good morning': 'காலை வணக்கம் (kaalai vanakkam)',
    'good night': 'இனிய இரவு (iniya iravu)', yes: 'ஆம் (aam)', no: 'இல்லை (illai)',
    water: 'தண்ணீர் (thanneer)', food: 'உணவு (unavu)', friend: 'நண்பன் (nanban)',
    'how are you': 'நீங்கள் எப்படி இருக்கிறீர்கள்? (neenga eppadi irukkeenga?)'
  };

  function offlineReply(text) {
    const t = text.trim();
    const l = t.toLowerCase();

    const mathMatch = l.match(/^(?:calculate|calc|what is|what's|solve)?\s*([\d\s+\-*/().%^x×÷,]+)\s*=?\s*\??$/i);
    if (mathMatch) {
      const r = safeCalc(mathMatch[1]);
      if (r !== null) return 'The answer is **' + (Number.isInteger(r) ? r : +r.toFixed(8)) + '**';
    }

    const tr = l.match(/translate\s+["']?(.+?)["']?\s+(?:in|into|to)\s+tamil/);
    if (tr) {
      const hit = TAMIL[tr[1].trim()];
      return hit ? '"' + tr[1] + '" in Tamil: **' + hit + '**'
        : 'I only know a few words offline. Switch to Online mode in Settings for full translation.';
    }

    if (/^(hi|hello|hey|vanakkam|hii+)\b/.test(l)) return 'Hello! 👋 How can I help you today?';
    if (/how are you|eppadi irukka/.test(l)) return "I'm doing great, thanks for asking! What would you like to do?";
    if (/who are you|your name|who made you/.test(l)) return "I'm **YOKESH AI**, a personal assistant app. In offline mode I'm a simple built-in helper; in Online mode I use the Gemini API.";
    if (/\btime\b/.test(l) && !/(timer|sometime)/.test(l)) return 'The time is **' + new Date().toLocaleTimeString() + '**.';
    if (/\b(date|today|day)\b/.test(l) && /(what|tell|today'?s)/.test(l)) return "Today is **" + new Date().toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) + '**.';
    if (/photosynthesis/.test(l)) return 'Photosynthesis is how plants make food. Using **sunlight**, **water** and **carbon dioxide**, leaves produce **glucose** (sugar for energy) and release **oxygen**. It happens in chloroplasts, which contain green chlorophyll.';
    if (/python/.test(l) && /(learn|start|help)/.test(l)) return 'A good way to start Python:\n1. Install Python and try `print("Hello")`\n2. Learn variables, `if`, loops and functions\n3. Build small projects (calculator, to-do list)\n\nFor detailed tutoring, switch to Online mode.';
    if (/story|idea|creative/.test(l)) return 'Story idea: a lighthouse keeper finds that every night the lamp shows a different city instead of the sea. One night, it shows his own home.';
    if (/\b(thanks|thank you|nandri)\b/.test(l)) return "You're welcome! 😊";
    if (/\b(help|what can you do)\b/.test(l)) return 'Offline I can: do **calculations** (e.g. `25*4+10`), tell the **time/date**, translate a few words to **Tamil**, and answer a few basics. For anything else, use **Online mode** in Settings.';

    return "I'm only a simple offline helper, so I can't answer that well. Open **Settings** and switch to **Online (Gemini API)** with your API key for full answers.";
  }

  /* ---------- online (Gemini) ---------- */
  async function onlineReply(messages) {
    if (!settings.apiKey) throw new Error('No API key set. Open Settings and paste your Gemini API key.');
    const model = (settings.model || DEFAULTS.model).trim();
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
    const contents = messages.filter((m) => !m.error).map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.text }]
    }));
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': settings.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: 'You are YOKESH AI, a friendly assistant. Reply in the language the user writes in (English, Tamil or Tanglish). Be clear and concise.' }] },
        contents
      })
    });
    let data = {};
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) throw new Error((data.error && data.error.message) || ('Request failed (' + res.status + ')'));
    const cand = data.candidates && data.candidates[0];
    const parts = cand && cand.content && cand.content.parts;
    const out = parts ? parts.map((p) => p.text || '').join('') : '';
    if (!out) throw new Error('The model returned an empty response.' + (data.promptFeedback ? ' (blocked by safety filters)' : ''));
    return out;
  }

  /* ---------- sending ---------- */
  async function send(text) {
    text = (text || '').trim();
    if (!text || busy) return;
    busy = true;
    el.send.disabled = true;
    el.input.value = '';
    autoGrow();

    let c = current();
    if (!c) {
      c = { id: uid(), title: text.slice(0, 40), messages: [] };
      chats.push(c);
      currentId = c.id;
      renderMessages();
    }
    if (el.welcome.parentNode === el.messages) el.messages.removeChild(el.welcome);

    c.messages.push({ role: 'user', text });
    addBubble('user', text);
    save();
    renderHistory();

    const typing = showTyping();
    try {
      let reply;
      if (settings.mode === 'online') {
        reply = await onlineReply(c.messages);
      } else {
        await new Promise((r) => setTimeout(r, 350));
        reply = offlineReply(text);
      }
      typing.remove();
      c.messages.push({ role: 'bot', text: reply });
      addBubble('bot', reply);
    } catch (e) {
      typing.remove();
      const msg = '⚠ ' + (e && e.message ? e.message : 'Something went wrong.') +
        (navigator.onLine === false ? ' (You appear to be offline.)' : '');
      c.messages.push({ role: 'bot', text: msg, error: true });
      addBubble('bot', msg, true);
    }
    save();
    busy = false;
    el.send.disabled = false;
    el.input.focus();
  }

  /* ---------- input ---------- */
  function autoGrow() {
    el.input.style.height = 'auto';
    el.input.style.height = Math.min(el.input.scrollHeight, 140) + 'px';
  }
  el.input.addEventListener('input', autoGrow);
  el.input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 800) {
      e.preventDefault();
      send(el.input.value);
    }
  });
  el.send.addEventListener('click', () => send(el.input.value));
  document.querySelectorAll('.suggestions button').forEach((b) =>
    b.addEventListener('click', () => send(b.dataset.prompt)));

  /* ---------- speech input ---------- */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  el.mic.addEventListener('click', () => {
    if (!SR) {
      alert('Speech input is not supported on this device or browser. You can use your keyboard\'s microphone button instead.');
      return;
    }
    if (rec) { rec.stop(); return; }
    rec = new SR();
    rec.lang = navigator.language || 'en-US';
    rec.interimResults = false;
    rec.onstart = () => el.mic.classList.add('listening');
    rec.onresult = (ev) => {
      const t = Array.from(ev.results).map((r) => r[0].transcript).join(' ');
      el.input.value = (el.input.value + ' ' + t).trim();
      autoGrow();
    };
    rec.onerror = () => {};
    rec.onend = () => { el.mic.classList.remove('listening'); rec = null; };
    try { rec.start(); } catch (e) { rec = null; }
  });

  /* ---------- sidebar ---------- */
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  document.querySelector('.app').appendChild(scrim);
  function closeSidebar() { el.sidebar.classList.remove('open'); }
  el.menuBtn.addEventListener('click', () => el.sidebar.classList.toggle('open'));
  scrim.addEventListener('click', closeSidebar);
  el.newChat.addEventListener('click', () => { newChat(); closeSidebar(); });
  el.clearBtn.addEventListener('click', () => {
    const c = current();
    if (!c) return;
    if (confirm('Delete this chat?')) deleteChat(c.id);
  });

  /* ---------- settings ---------- */
  function openSettings() {
    el.mode.value = settings.mode;
    el.apiKey.value = settings.apiKey;
    el.model.value = settings.model;
    closeSidebar();
    if (el.settings.showModal) el.settings.showModal(); else el.settings.setAttribute('open', '');
  }
  function closeDialog() {
    if (el.settings.close) el.settings.close(); else el.settings.removeAttribute('open');
  }
  el.settingsBtn.addEventListener('click', openSettings);
  el.closeSettings.addEventListener('click', closeDialog);
  el.saveSettings.addEventListener('click', () => {
    settings = {
      mode: el.mode.value,
      apiKey: el.apiKey.value.trim(),
      model: el.model.value.trim() || DEFAULTS.model
    };
    store.set(KEY_SETTINGS, settings);
    renderBadge();
    closeDialog();
  });
  el.wipe.addEventListener('click', () => {
    if (!confirm('Delete all chats and settings from this device?')) return;
    store.del(KEY_CHATS);
    store.del(KEY_SETTINGS);
    chats = [];
    currentId = null;
    settings = Object.assign({}, DEFAULTS);
    renderBadge();
    renderMessages();
    renderHistory();
    closeDialog();
  });

  /* ---------- service worker (browser installs only) ---------- */
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !window.Capacitor) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  /* ---------- init ---------- */
  renderBadge();
  renderMessages();
  renderHistory();
})();
