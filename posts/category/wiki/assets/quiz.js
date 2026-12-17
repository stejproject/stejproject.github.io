(() => {
  'use strict';
  // Kuis pilihan ganda dari artikel wiki. Soal ada di assets/quiz.json.
  // Dipanggil dari app.js lewat rute #/Khusus:Kuis -> WikiQuiz.show({ render, lookup })
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

  let bank = null;
  const valid = x => x && typeof x.q === 'string' && Array.isArray(x.options) && x.options.length >= 2 &&
    Number.isInteger(x.answer) && x.answer >= 0 && x.answer < x.options.length;

  async function load() {
    if (bank) return bank;
    const r = await fetch('assets/quiz.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('quiz.json ' + r.status);
    const d = await r.json();
    bank = (d.questions || []).filter(valid);
    return bank;
  }

  function show(ctx) {
    ctx.render('Kuis wiki', '<div id="quiz"><p>Memuat soal…</p></div>', { special: true });
    const box = document.getElementById('quiz');
    let keyHandler = null;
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

    load().then(setup).catch(() => {
      box.innerHTML = '<div class="notice">Soal kuis belum bisa dimuat (<code>assets/quiz.json</code>).</div>';
    });

    function setup() {
      setKeys(null);
      const topics = [...new Set(bank.map(x => x.source).filter(Boolean))];
      const counts = [5, 10, 15].filter(n => n < bank.length);
      box.innerHTML = `
        <p>Uji pemahaman Anda dari isi artikel wiki ini. Tersedia <b>${bank.length}</b> soal pilihan ganda.</p>
        <form class="quiz-setup">
          <label>Artikel
            <select name="topic">
              <option value="">Semua artikel</option>
              ${topics.map(t => `<option value="${esc(t)}">${esc(t)} (${bank.filter(x => x.source === t).length})</option>`).join('')}
            </select>
          </label>
          <label>Jumlah soal
            <select name="count">
              ${counts.map(n => `<option value="${n}">${n} soal</option>`).join('')}
              <option value="0" ${counts.length ? '' : 'selected'}>Semua soal</option>
            </select>
          </label>
          <button type="submit" class="quiz-btn primary">Mulai kuis</button>
        </form>`;
      box.querySelector('form').onsubmit = e => {
        e.preventDefault();
        const f = e.target;
        let pool = bank.filter(x => !f.elements.topic.value || x.source === f.elements.topic.value);
        pool = shuffle(pool);
        const n = +f.elements.count.value;
        if (n && n < pool.length) pool = pool.slice(0, n);
        start(pool);
      };
    }

    function start(pool) {
      const qs = pool.map(x => ({
        ...x,
        opts: shuffle(x.options.map((t, i) => ({ t, ok: i === x.answer })))
      }));
      const st = { qs, i: 0, score: 0, wrong: [] };
      ask(st);
    }

    function ask(st) {
      const x = st.qs[st.i], n = st.qs.length;
      let done = false;
      box.innerHTML = `
        <div class="quiz-progress"><span>Soal ${st.i + 1} dari ${n}</span><span>Benar: ${st.score}</span></div>
        <div class="quiz-bar"><div style="width:${(st.i / n) * 100}%"></div></div>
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
        optBtns.forEach((b, j) => {
          b.disabled = true;
          if (x.opts[j].ok) b.classList.add('correct');
        });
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

  window.WikiQuiz = { show };
})();
