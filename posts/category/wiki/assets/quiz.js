(() => {
  'use strict';
  // Kuis pilihan ganda yang SOALNYA DIBUAT OTOMATIS dari isi artikel wiki (tanpa bank soal manual).
  // Dipanggil dari app.js: WikiQuiz.show({ render, lookup, pages, urlOf })
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const rnd = a => a[Math.floor(Math.random() * a.length)];
  const lc = s => String(s).toLowerCase();
  const uniq = a => { const s = new Set(); return a.filter(x => { const k = lc(x); if (s.has(k)) return false; s.add(k); return true; }); };
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
  const TYPE_LABEL = {
    isian: 'Isian rumpang', tabel: 'Isi tabel', artikel: 'Asal kalimat', kategori: 'Kategori',
    bagian: 'Judul bagian', letak: 'Letak kalimat', tautan: 'Tautan antarhalaman'
  };
  const STOP = new Set(['setiap', 'semua', 'dengan', 'dalam', 'adalah', 'seperti', 'karena', 'sebuah', 'tetapi', 'namun',
    'sudah', 'belum', 'dapat', 'harus', 'bahwa', 'lainnya', 'tersebut', 'kemudian', 'sehingga', 'supaya', 'melalui',
    'antara', 'sebagai', 'apabila', 'hanya', 'lebih', 'banyak', 'berikut', 'bukan', 'masih', 'ketika', 'sedangkan',
    'secara', 'tanpa', 'yaitu', 'yakni', 'mereka', 'sangat', 'minimal', 'dibuat', 'ditampilkan']);

  // ---------- penguraian artikel ----------
  const cleanPlain = s => s
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/g, '$1$2')
    .replace(/\\(.)/g, '$1');
  // Merapikan Markdown, tetapi span `kode` dibiarkan utuh
  const cleanInline = s => s.split(/(`[^`]*`)/).map((x, i) => i % 2 ? x : cleanPlain(x)).join('').replace(/\s+/g, ' ').trim();
  const noCode = s => s.replace(/`[^`]*`/g, ' ');

  function splitSentences(s) {
    const out = []; let start = 0, inCode = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '`') { inCode = !inCode; continue; }
      if (inCode) continue;
      if ('.!?'.includes(ch) && /\s/.test(s[i + 1] || '')) {
        const rest = s.slice(i + 1).trimStart();
        if (!rest || /^[A-ZÀ-Ý"“(\[`*]/.test(rest)) { out.push(s.slice(start, i + 1).trim()); start = i + 1; }
      }
    }
    const tail = s.slice(start).trim(); if (tail) out.push(tail);
    return out;
  }

  function parseFront(md) {
    const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    const res = { cats: [], body: md };
    if (!m) return res;
    res.body = md.slice(m[0].length);
    const lines = m[1].split(/\r?\n/);
    const k = lines.findIndex(l => /^categories\s*:/.test(l));
    if (k >= 0) {
      const inline = lines[k].replace(/^categories\s*:/, '').trim();
      if (inline.startsWith('[')) res.cats = inline.replace(/^\[|\]$/g, '').split(',').map(x => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
      for (let i = k + 1; i < lines.length && /^\s*-\s+/.test(lines[i]); i++) res.cats.push(lines[i].replace(/^\s*-\s+/, '').trim().replace(/^["']|["']$/g, ''));
    }
    return res;
  }

  function parsePage(md) {
    const fm = parseFront(md);
    const lines = fm.body.split(/\r?\n/);
    const d = { cats: fm.cats, headings: [], sentences: [], rows: [], links: [], codes: [], bold: [] };
    let fence = false, heading = null, headers = null;
    const sepRow = l => l && /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/.test(l.trim());
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      if (/^(```|~~~)/.test(t)) { fence = !fence; continue; }
      if (fence || !t) continue;
      const hm = t.match(/^(#{1,6})\s+(.*?)\s*#*$/);
      if (hm) {
        headers = null;
        if (hm[1].length >= 2 && hm[1].length <= 4) { heading = cleanInline(hm[2]); d.headings.push(heading); }
        else heading = null;
        continue;
      }
      if (/^-{3,}/.test(t) || /^[*_]{3,}$/.test(t) || t[0] === '>' || t[0] === '<') continue;
      // tautan [[...]] di luar span kode
      for (const m of noCode(t).matchAll(/\[\[([^\]|\n]+)(?:\|[^\]\n]+)?\]\]/g)) d.links.push(m[1].trim());
      for (const m of t.matchAll(/`([^`\n]{2,24})`/g)) if (!/\\/.test(m[1])) d.codes.push('`' + m[1] + '`');
      for (const m of t.matchAll(/\*\*([^*\n]+)\*\*/g)) d.bold.push(cleanInline(m[1]));
      if (t[0] === '|') {
        const cells = t.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
        if (sepRow(t)) continue;
        if (sepRow(lines[i + 1])) { headers = cells.length === 2 ? cells.map(cleanInline) : null; continue; }
        if (cells.length === 2 && cells[0] && cells[1] && !/\\/.test(cells[0] + cells[1])) {
          d.rows.push({ a: cleanInline(cells[0]), b: cleanInline(cells[1]), h: headers });
        }
        continue;
      }
      const line = t.replace(/^([-*+]|\d+[.)])\s+/, '');
      for (const raw of splitSentences(line)) {
        const text = cleanInline(raw);
        const n = noCode(text).split(/\s+/).filter(Boolean).length;
        if (n >= 6 && n <= 32) d.sentences.push({ raw, text, n, heading });
      }
    }
    d.headings = uniq(d.headings);
    return d;
  }

  let cache = null;
  async function build(ctx) {
    if (cache) return cache;
    const pages = ctx.pages.slice(0, 80);
    const got = await Promise.all(pages.map(async p => {
      try {
        const r = await fetch(ctx.urlOf(p), { cache: 'no-cache' });
        if (!r.ok) return null;
        return { p, d: parsePage(await r.text()) };
      } catch (e) { return null; }
    }));
    const items = got.filter(Boolean);
    const words = [];
    items.forEach(({ d }) => d.sentences.forEach(s => (noCode(s.text).match(/[A-Za-zÀ-ÿ]{6,}/g) || []).forEach(w => { if (!STOP.has(lc(w))) words.push(w); })));
    cache = {
      items,
      titles: uniq(pages.map(p => p.title)),
      cats: uniq(items.flatMap(x => x.d.cats)),
      bold: uniq(items.flatMap(x => x.d.bold)),
      codes: uniq(items.flatMap(x => x.d.codes)),
      words: uniq(words),
      rows: items.flatMap(x => x.d.rows)
    };
    return cache;
  }

  // ---------- pembuat soal ----------
  // k pengecoh; byLen = pilih yang panjangnya paling mirip dengan jawaban
  function pick(pool, ans, k = 3, byLen = false) {
    let p = uniq(pool).filter(x => lc(x) !== lc(ans));
    if (p.length < k) return null;
    p = shuffle(p);
    if (byLen) { p.sort((a, b) => Math.abs(a.length - ans.length) - Math.abs(b.length - ans.length)); p = shuffle(p.slice(0, k * 2)); }
    return p.slice(0, k);
  }

  function numberWrongs(tok) {
    const pm = tok[0] === '±' ? '±' : '', n = parseInt(tok.replace('±', ''), 10);
    const c = uniq([n + 1, n - 1, n + 2, n - 2, n * 2, n + 5, n + 10].filter(x => x > 0 && x !== n).map(String));
    return c.length < 3 ? null : shuffle(c).slice(0, 3).map(x => pm + x);
  }

  function generate(C, ctx, topic) {
    const Q = [];
    const mk = (type, p, q, correct, wrongs, explain) => {
      if (!wrongs || wrongs.length < 3) return;
      Q.push({ type, source: p.title, q, options: [correct, ...wrongs.slice(0, 3)], answer: 0, explain });
    };
    const quote = s => /`/.test(s) ? s : '“' + s + '”';

    for (const { p, d } of C.items) {
      // Kategori
      if (d.cats.length) {
        const others = C.cats.filter(c => !d.cats.some(x => lc(x) === lc(c)));
        const wr = pick(others, '', 3);
        if (wr) mk('kategori', p, `Halaman “${p.title}” termasuk dalam kategori …`, rnd(d.cats), wr,
          `Halaman “${p.title}” berada di kategori: ${d.cats.join(', ')}.`);
      }
      // Judul bagian
      if (d.headings.length) {
        const others = C.items.filter(x => x.p !== p).flatMap(x => x.d.headings).filter(h => !d.headings.some(m => lc(m) === lc(h)));
        const wr = pick(others, '', 3);
        if (wr) mk('bagian', p, `Manakah yang merupakan judul bagian pada halaman “${p.title}”?`, rnd(d.headings), wr,
          `Judul bagian pada halaman ini: ${d.headings.join(', ')}.`);
      }
      // Tautan antarhalaman
      const targets = uniq(d.links.map(n => ctx.lookup(n)).filter(t => t && t !== p).map(t => t.title));
      if (targets.length) {
        const wr = pick(C.titles.filter(t => t !== p.title && !targets.includes(t)), '', 3);
        if (wr) mk('tautan', p, `Halaman “${p.title}” memuat tautan ke halaman …`, rnd(targets), wr,
          `Tautan pada halaman ini mengarah ke: ${targets.join(', ')}.`);
      }
      // Baris tabel (pasangan isi dua kolom)
      for (const r of d.rows) {
        const kind = v => v.includes('`') ? 'code' : 'text';
        const fwd = Math.random() < 0.5;
        const given = fwd ? r.a : r.b, ans = fwd ? r.b : r.a;
        const pool = C.rows.filter(x => x !== r).map(x => fwd ? x.b : x.a).filter(v => kind(v) === kind(ans));
        const wr = pick(pool, ans, 3);
        const q = r.h
          ? `Pada tabel di halaman “${p.title}”, apa isi kolom “${fwd ? r.h[1] : r.h[0]}” untuk ${quote(given)} (kolom “${fwd ? r.h[0] : r.h[1]}”)?`
          : `Pada tabel di halaman “${p.title}”, apa pasangan dari ${quote(given)}?`;
        mk('tabel', p, q, ans, wr, `Baris tabel: ${r.a} → ${r.b}`);
      }
      // Dari kalimat
      for (const s of d.sentences) {
        // Letak kalimat (bagian)
        if (s.heading && d.headings.length) {
          const near = shuffle(d.headings.filter(h => h !== s.heading));
          const far = shuffle(uniq(C.items.flatMap(x => x.d.headings)).filter(h => !d.headings.some(m => lc(m) === lc(h))));
          const wr = [...near, ...far].slice(0, 3);
          mk('letak', p, `Pada halaman “${p.title}”, kalimat berikut ada di bagian mana? “${s.text}”`, s.heading, wr,
            `Kalimat tersebut berada di bagian “${s.heading}”.`);
        }
        // Asal kalimat (halaman)
        if (!topic && s.n >= 8 && !C.titles.some(t => t !== p.title && lc(s.text).includes(lc(t)))) {
          mk('artikel', p, `Kalimat berikut berasal dari halaman mana? “${s.text}”`, p.title,
            pick(C.titles, p.title, 3), `Kalimat itu terdapat di halaman “${p.title}”.`);
        }
        // Isian rumpang
        const cands = [];
        for (const m of s.raw.matchAll(/\*\*([^*\n]+)\*\*/g)) cands.push({ k: 'bold', a: cleanInline(m[1]), w: 3 });
        for (const m of s.raw.matchAll(/`([^`\n]{2,24})`/g)) if (!/\\/.test(m[1])) cands.push({ k: 'code', a: '`' + m[1] + '`', w: 3 });
        const plain = noCode(cleanInline(s.raw.replace(/\[\[[^\]]*\]\]/g, ' ')));
        for (const tk of plain.split(/\s+/)) {
          const t = tk.replace(/^[(“"]+|[).,;:!?”"]+$/g, '');
          if (/^±?\d+$/.test(t)) cands.push({ k: 'num', a: t, w: 3 });
        }
        for (const w of plain.match(/[A-Za-zÀ-ÿ]{6,}/g) || []) if (!STOP.has(lc(w))) cands.push({ k: 'word', a: w, w: 1 });
        if (!cands.length) continue;
        const bag = cands.flatMap(c => Array(c.w).fill(c));
        const c = rnd(bag);
        const re = new RegExp('(^|[^\\wÀ-ÿ±])' + escRe(c.a) + '(?![\\wÀ-ÿ])');
        const blanked = s.text.replace(re, '$1_____');
        if (blanked === s.text) continue;
        let wr;
        if (c.k === 'bold') wr = pick(C.bold.filter(x => !lc(s.text).includes(lc(x))), c.a, 3, true);
        else if (c.k === 'code') wr = pick(C.codes.filter(x => !s.text.includes(x)), c.a, 3, true);
        else if (c.k === 'num') wr = numberWrongs(c.a);
        if (!wr) { // cadangan: kata lain dari artikel dengan bentuk huruf yang mirip
          if (c.k === 'code' || c.k === 'num') continue;
          const cap = /^[A-ZÀ-Ý]/.test(c.a);
          const have = new Set((plain.match(/[A-Za-zÀ-ÿ]+/g) || []).map(lc));
          wr = pick(C.words.filter(w => /^[A-ZÀ-Ý]/.test(w) === cap && !have.has(lc(w)) && Math.abs(w.length - c.a.length) <= 4), c.a, 3, true);
        }
        mk('isian', p, `Lengkapi kalimat dari halaman “${p.title}”: “${blanked}”`, c.a, wr, `Kalimat lengkapnya: “${s.text}”`);
      }
    }
    const seen = new Set();
    return Q.filter(x => !seen.has(x.q) && seen.add(x.q) && x.options.every(o => o && o.length < 120));
  }

  // Pilih n soal dengan jenis yang bergantian agar variatif
  function pickSet(pool, n) {
    const g = {};
    pool.forEach(q => (g[q.type] = g[q.type] || []).push(q));
    const types = shuffle(Object.keys(g));
    types.forEach(t => g[t] = shuffle(g[t]));
    const out = [];
    while (out.length < n && types.some(t => g[t].length)) {
      for (const t of types) if (g[t].length && out.length < n) out.push(g[t].pop());
    }
    return shuffle(out);
  }

  // ---------- tampilan ----------
  function show(ctx) {
    ctx.render('Kuis wiki', '<div id="quiz"><p>Membaca artikel dan menyusun soal…</p></div>', { special: true });
    const box = document.getElementById('quiz');
    let keyHandler = null, C = null;
    const setKeys = fn => {
      if (keyHandler) document.removeEventListener('keydown', keyHandler);
      keyHandler = fn ? e => {
        if (!document.body.contains(box)) { document.removeEventListener('keydown', keyHandler); return; }
        if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
        fn(e);
      } : null;
      if (keyHandler) document.addEventListener('keydown', keyHandler);
    };
    const srcLink = name => {
      const p = ctx.lookup(name);
      return p ? `<a href="#/${encodeURIComponent(p.slug)}">${esc(p.title)}</a>` : esc(name);
    };

    build(ctx).then(c => { C = c; setup(); }).catch(() => {
      box.innerHTML = '<div class="notice">Artikel wiki belum bisa dimuat untuk membuat soal.</div>';
    });

    function setup() {
      setKeys(null);
      const pool0 = generate(C, ctx, '');
      if (pool0.length < 4) {
        box.innerHTML = '<div class="notice">Isi artikel belum cukup untuk dibuat soal. Tambahkan konten pada halaman wiki, lalu coba lagi.</div>';
        return;
      }
      const bySrc = {};
      pool0.forEach(q => bySrc[q.source] = (bySrc[q.source] || 0) + 1);
      const topics = Object.keys(bySrc).sort((a, b) => a.localeCompare(b, 'id'));
      box.innerHTML = `
        <p>Soal dibuat <b>otomatis dari isi artikel wiki</b> setiap kali kuis dimulai, jadi setiap kuis bisa berbeda.</p>
        <form class="quiz-setup">
          <label>Artikel
            <select name="topic">
              <option value="">Semua artikel</option>
              ${topics.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}
            </select>
          </label>
          <label>Jumlah soal <select name="count"></select></label>
          <button type="submit" class="quiz-btn primary">Mulai kuis</button>
        </form>`;
      const f = box.querySelector('form');
      const fillCounts = () => {
        const total = f.elements.topic.value ? (bySrc[f.elements.topic.value] || 0) : pool0.length;
        const opts = [5, 10, 15, 20].filter(n => n < total);
        f.elements.count.innerHTML = opts.map(n => `<option value="${n}">${n} soal</option>`).join('') +
          `<option value="0" ${opts.length ? '' : 'selected'}>Semua (±${total})</option>`;
        if (opts.includes(10)) f.elements.count.value = '10';
      };
      fillCounts();
      f.elements.topic.onchange = fillCounts;
      f.onsubmit = e => {
        e.preventDefault();
        const topic = f.elements.topic.value;
        let pool = generate(C, ctx, topic);
        if (topic) pool = pool.filter(x => x.source === topic);
        const n = +f.elements.count.value;
        const set = pickSet(pool, n || pool.length);
        if (!set.length) { box.insertAdjacentHTML('beforeend', '<div class="notice">Belum ada soal yang bisa dibuat untuk pilihan ini.</div>'); return; }
        start(set);
      };
    }

    function start(pool) {
      const qs = pool.map(x => ({ ...x, opts: shuffle(x.options.map((t, i) => ({ t, ok: i === x.answer }))) }));
      ask({ qs, i: 0, score: 0, wrong: [] });
    }

    function ask(st) {
      const x = st.qs[st.i], n = st.qs.length;
      let done = false;
      box.innerHTML = `
        <div class="quiz-progress"><span>Soal ${st.i + 1} dari ${n}</span><span>Benar: ${st.score}</span></div>
        <div class="quiz-bar"><div style="width:${(st.i / n) * 100}%"></div></div>
        <div class="quiz-tag">${esc(TYPE_LABEL[x.type] || 'Soal')}</div>
        <h3 class="quiz-q">${fmt(x.q)}</h3>
        <div class="quiz-opts">
          ${x.opts.map((o, k) => `<button type="button" class="quiz-opt" data-k="${k}"><b>${LETTERS[k]}</b><span>${fmt(o.t)}</span></button>`).join('')}
        </div>
        <div class="quiz-fb" hidden></div>`;
      const fb = box.querySelector('.quiz-fb');
      const optBtns = [...box.querySelectorAll('.quiz-opt')];

      const pick = k => {
        if (done || !optBtns[k]) return;
        done = true;
        const ok = x.opts[k].ok;
        if (ok) st.score++; else st.wrong.push({ x, chosen: x.opts[k].t });
        optBtns.forEach((b, j) => { b.disabled = true; if (x.opts[j].ok) b.classList.add('correct'); });
        if (!ok) optBtns[k].classList.add('wrong');
        const last = st.i === n - 1;
        fb.hidden = false;
        fb.className = 'quiz-fb ' + (ok ? 'ok' : 'bad');
        fb.innerHTML = `
          <p><b>${ok ? 'Benar!' : 'Kurang tepat.'}</b> ${x.explain ? fmt(x.explain) : ''}</p>
          ${x.source ? `<p class="quiz-src">Sumber: ${srcLink(x.source)}</p>` : ''}
          <button type="button" class="quiz-btn primary" id="quiz-next">${last ? 'Lihat hasil' : 'Soal berikutnya'}</button>`;
        const next = () => { st.i++; last ? finish(st) : ask(st); };
        fb.querySelector('#quiz-next').onclick = next;
        fb.querySelector('#quiz-next').focus();
        setKeys(e => { if (e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); next(); } });
      };

      optBtns.forEach(b => b.onclick = () => pick(+b.dataset.k));
      setKeys(e => {
        const k = e.key.toUpperCase();
        const idx = /^[1-9]$/.test(k) ? +k - 1 : LETTERS.indexOf(k);
        if (idx >= 0 && idx < optBtns.length) pick(idx);
      });
    }

    function finish(st) {
      setKeys(null);
      const n = st.qs.length, pct = Math.round((st.score / n) * 100);
      const msg = pct === 100 ? 'Sempurna!' : pct >= 80 ? 'Bagus sekali.' : pct >= 60 ? 'Lumayan, terus belajar.' : 'Baca lagi artikelnya, lalu coba lagi.';
      box.innerHTML = `
        <div class="quiz-result">
          <div class="quiz-score">${st.score}<small> / ${n}</small></div>
          <div>${pct}% benar. ${msg}</div>
        </div>
        <div class="quiz-actions">
          <button type="button" class="quiz-btn primary" id="q-again">Ulangi kuis ini</button>
          <button type="button" class="quiz-btn" id="q-new">Kuis baru</button>
        </div>
        ${st.wrong.length ? `<h2>Yang perlu dipelajari lagi</h2>
          <ol class="quiz-review">${st.wrong.map(w => `
            <li>
              <div class="quiz-q">${fmt(w.x.q)}</div>
              <div class="quiz-mine">Jawaban Anda: ${fmt(w.chosen)}</div>
              <div class="quiz-right">Jawaban benar: ${fmt(w.x.options[w.x.answer])}</div>
              <div class="quiz-why">${w.x.explain ? fmt(w.x.explain) + ' ' : ''}${w.x.source ? '(' + srcLink(w.x.source) + ')' : ''}</div>
            </li>`).join('')}</ol>` : '<p>Semua jawaban benar. Tidak ada yang perlu diulang.</p>'}`;
      box.querySelector('#q-again').onclick = () => start(shuffle(st.qs));
      box.querySelector('#q-new').onclick = setup;
      scrollTo(0, 0);
    }
  }

  window.WikiQuiz = { show, _test: { parsePage, generate, pickSet, build } };
})();
