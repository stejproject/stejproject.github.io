/* Database "dianggap berbahaya" Perisai Scan: pemuatan, validasi, CRUD, dan pencocokan.
   Dipakai bersama oleh STEJSCAN.html (pemindai) dan berbahaya.html (pengelola). */
(function (g) {
  'use strict';
  var KEY = 'stej-berbahaya-v1';
  var FILE = 'berbahaya.json';
  var JENIS = ['hash', 'domain', 'url', 'ip'];
  var TINGKAT = ['kritis', 'tinggi', 'sedang'];
  var MAX_ENTRI = 50000;

  function uid() {
    try { if (g.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
    return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function now() { return new Date().toISOString(); }
  function emptyDB() { return { skema: 'stej-berbahaya', versi: 1, diperbarui: now(), entri: [] }; }

  /* ---------- normalisasi nilai ---------- */
  function isIPv4(s) {
    var m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
    return !!m && m.slice(1).every(function (x) { return +x <= 255; });
  }
  function urlKey(u) {              /* host + jalur + query, tanpa skema, tanpa fragment, tanpa garis miring penutup */
    return (u.host + u.pathname + u.search).replace(/\/+$/, '');
  }
  function parseURL(v) {
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) v = 'https://' + v;
    var u = new URL(v);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Hanya http atau https.');
    return u;
  }
  function normalizeValue(jenis, raw) {
    var v = String(raw == null ? '' : raw).trim();
    if (!v) return { error: 'Nilai kosong.' };
    if (v.length > 2048) return { error: 'Nilai terlalu panjang.' };
    try {
      if (jenis === 'hash') {
        v = v.toLowerCase();
        if (!/^([a-f0-9]{32}|[a-f0-9]{40}|[a-f0-9]{64})$/.test(v)) return { error: 'Hash harus 32 (MD5), 40 (SHA-1), atau 64 (SHA-256) karakter heksadesimal.' };
        return { nilai: v };
      }
      if (jenis === 'ip') {
        if (!isIPv4(v)) return { error: 'Alamat IPv4 tidak valid (contoh 203.0.113.5).' };
        return { nilai: v };
      }
      if (jenis === 'domain') {
        var u = parseURL(v);
        var h = u.hostname.toLowerCase().replace(/\.$/, '');
        if (isIPv4(h)) return { error: 'Itu alamat IP. Pilih jenis "ip".' };
        if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h)) return { error: 'Nama domain tidak valid (contoh contoh-jahat.com).' };
        return { nilai: h };
      }
      if (jenis === 'url') {
        var uu = parseURL(v);
        if (!/\./.test(uu.hostname) && !/^\[/.test(uu.hostname)) return { error: 'URL tidak valid.' };
        return { nilai: uu.protocol + '//' + urlKey(uu) };
      }
    } catch (e) { return { error: 'Format tidak valid.' }; }
    return { error: 'Jenis tidak dikenal.' };
  }
  function detect(raw) {
    var v = String(raw || '').trim();
    if (!v) return null;
    if (/^([a-f0-9]{32}|[a-f0-9]{40}|[a-f0-9]{64})$/i.test(v)) return 'hash';
    if (isIPv4(v)) return 'ip';
    try {
      var u = parseURL(v);
      if (isIPv4(u.hostname)) return (u.pathname === '/' && !u.search) ? 'ip' : 'url';
      return (u.pathname === '/' && !u.search && !/[?#]/.test(v)) ? 'domain' : 'url';
    } catch (e) { return null; }
  }

  /* ---------- validasi seluruh database ---------- */
  function cleanText(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n); }
  function makeEntry(x) {
    if (!x || typeof x !== 'object') return { error: 'Bukan objek.' };
    var jenis = String(x.jenis || '').toLowerCase();
    if (JENIS.indexOf(jenis) < 0) return { error: 'Jenis tidak dikenal.' };
    var nv = normalizeValue(jenis, x.nilai);
    if (nv.error) return { error: nv.error };
    var tingkat = String(x.tingkat || 'tinggi').toLowerCase();
    if (TINGKAT.indexOf(tingkat) < 0) tingkat = 'tinggi';
    var ts = x.ditambahkan && !isNaN(Date.parse(x.ditambahkan)) ? new Date(x.ditambahkan).toISOString() : now();
    return { entry: {
      id: cleanText(x.id, 64) || uid(), jenis: jenis, nilai: nv.nilai, tingkat: tingkat,
      sumber: cleanText(x.sumber, 200), catatan: cleanText(x.catatan, 500), ditambahkan: ts
    } };
  }
  function normalizeDB(obj) {
    var list = Array.isArray(obj) ? obj : (obj && Array.isArray(obj.entri) ? obj.entri : []);
    var db = emptyDB(), seen = {}, ids = {}, ditolak = [], dup = 0;
    if (obj && !Array.isArray(obj) && obj.diperbarui && !isNaN(Date.parse(obj.diperbarui))) db.diperbarui = new Date(obj.diperbarui).toISOString();
    for (var i = 0; i < list.length && db.entri.length < MAX_ENTRI; i++) {
      var r = makeEntry(list[i]);
      if (r.error) { ditolak.push({ baris: i + 1, alasan: r.error }); continue; }
      var k = r.entry.jenis + '|' + r.entry.nilai;
      if (seen[k]) { dup++; continue; }
      if (ids[r.entry.id]) r.entry.id = uid();
      seen[k] = 1; ids[r.entry.id] = 1;
      db.entri.push(r.entry);
    }
    return { db: db, ditolak: ditolak, duplikat: dup };
  }

  /* ---------- CRUD (mengubah objek db yang diberikan) ---------- */
  function touch(db) { db.diperbarui = now(); }
  function find(db, jenis, nilai) {
    for (var i = 0; i < db.entri.length; i++) if (db.entri[i].jenis === jenis && db.entri[i].nilai === nilai) return db.entri[i];
    return null;
  }
  function add(db, f) {
    var r = makeEntry({ jenis: f.jenis, nilai: f.nilai, tingkat: f.tingkat, sumber: f.sumber, catatan: f.catatan });
    if (r.error) return { error: r.error };
    if (find(db, r.entry.jenis, r.entry.nilai)) return { error: 'Sudah ada di database.', duplikat: true };
    if (db.entri.length >= MAX_ENTRI) return { error: 'Database penuh (' + MAX_ENTRI + ' entri).' };
    db.entri.push(r.entry); touch(db);
    return { entry: r.entry };
  }
  function update(db, id, f) {
    var cur = null, i;
    for (i = 0; i < db.entri.length; i++) if (db.entri[i].id === id) cur = db.entri[i];
    if (!cur) return { error: 'Entri tidak ditemukan.' };
    var r = makeEntry({ id: id, jenis: f.jenis, nilai: f.nilai, tingkat: f.tingkat, sumber: f.sumber, catatan: f.catatan, ditambahkan: cur.ditambahkan });
    if (r.error) return { error: r.error };
    var other = find(db, r.entry.jenis, r.entry.nilai);
    if (other && other.id !== id) return { error: 'Nilai yang sama sudah ada di entri lain.', duplikat: true };
    for (i = 0; i < db.entri.length; i++) if (db.entri[i].id === id) db.entri[i] = r.entry;
    touch(db);
    return { entry: r.entry };
  }
  function remove(db, id) {
    var n = db.entri.length;
    db.entri = db.entri.filter(function (e) { return e.id !== id; });
    if (db.entri.length !== n) touch(db);
    return db.entri.length !== n;
  }
  function merge(db, other) {            /* menambahkan entri baru dari other ke db; mengembalikan jumlah */
    var added = 0, dup = 0;
    other.entri.forEach(function (e) {
      if (find(db, e.jenis, e.nilai)) { dup++; return; }
      if (db.entri.length >= MAX_ENTRI) return;
      db.entri.push(e); added++;
    });
    if (added) touch(db);
    return { ditambah: added, duplikat: dup };
  }
  function toJSON(db) { return JSON.stringify(db, null, 2) + '\n'; }

  /* ---------- penyimpanan ---------- */
  function readLocal() { try { var t = localStorage.getItem(KEY); return t ? JSON.parse(t) : null; } catch (e) { return null; } }
  function save(db) { try { localStorage.setItem(KEY, JSON.stringify(db)); return true; } catch (e) { return false; } }
  function clearLocal() { try { localStorage.removeItem(KEY); } catch (e) {} }
  function fetchRepo() {
    return fetch(FILE, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (j) { return normalizeDB(j).db; });
  }
  /* Salinan lokal (jika ada) dipakai lebih dulu; jika tidak, berbahaya.json dari repo. */
  function load() {
    var loc = readLocal();
    if (loc) return Promise.resolve({ db: normalizeDB(loc).db, sumber: 'lokal' });
    return fetchRepo().then(function (db) { return { db: db, sumber: 'repo' }; })
      .catch(function (e) { return { db: emptyDB(), sumber: 'kosong', error: e && e.message || 'gagal memuat' }; });
  }

  /* ---------- pencocokan ---------- */
  function buildIndex(db) {
    var ix = { hash: new Map(), ip: new Map(), domain: new Map(), url: [], total: db.entri.length };
    db.entri.forEach(function (e) {
      if (e.jenis === 'hash') ix.hash.set(e.nilai, e);
      else if (e.jenis === 'ip') ix.ip.set(e.nilai, e);
      else if (e.jenis === 'domain') ix.domain.set(e.nilai, e);
      else if (e.jenis === 'url') ix.url.push({ key: e.nilai.replace(/^https?:\/\//, ''), e: e });
    });
    return ix;
  }
  function matchHash(ix, h) { return ix ? (ix.hash.get(String(h).toLowerCase()) || null) : null; }
  function matchHost(ix, host) {
    if (!ix) return null;
    host = String(host).toLowerCase().replace(/\.$/, '');
    var e = ix.ip.get(host);
    if (e) return e;
    var p = host.split('.');
    for (var i = 0; i < p.length - 1; i++) {       /* domain persis atau subdomain dari domain terdaftar */
      e = ix.domain.get(p.slice(i).join('.'));
      if (e) return e;
    }
    return null;
  }
  function matchUrl(ix, href) {
    if (!ix || !ix.url.length) return null;
    var k;
    try { k = urlKey(new URL(href)); } catch (e) { return null; }
    for (var i = 0; i < ix.url.length; i++) {
      var u = ix.url[i];
      if (k === u.key) return u.e;
      if (k.indexOf(u.key) === 0 && /[\/?]/.test(k.charAt(u.key.length))) return u.e;
    }
    return null;
  }

  g.BDB = {
    KEY: KEY, FILE: FILE, JENIS: JENIS, TINGKAT: TINGKAT,
    uid: uid, emptyDB: emptyDB, detect: detect, normalizeValue: normalizeValue, normalizeDB: normalizeDB,
    add: add, update: update, remove: remove, merge: merge, find: find, toJSON: toJSON,
    load: load, save: save, clearLocal: clearLocal, fetchRepo: fetchRepo,
    buildIndex: buildIndex, matchHash: matchHash, matchHost: matchHost, matchUrl: matchUrl
  };
})(typeof window !== 'undefined' ? window : globalThis);
