// 따라말해 — 유튜브 대사 쉐도잉 연습
{
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = t => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + s.toFixed(1).padStart(4, '0'); };
const setSt = (el, msg, cls = '') => { el.textContent = msg; el.className = 'status ' + cls; };

/* ---------- storage ---------- */
const KEY = 'ttm.v1';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { videos: {} }; } catch { return { videos: {} }; } };
const save = db => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {} };
let db = load();

/* ---------- youtube ---------- */
const parseId = u => {
  u = (u || '').trim();
  if (/^[\w-]{11}$/.test(u)) return u;
  const m = u.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/);
  return m ? m[1] : null;
};
let ytReady;
const ytApi = () => ytReady || (ytReady = new Promise(res => {
  window.onYouTubeIframeAPIReady = () => res(window.YT);
  const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
}));
async function makePlayer(elId, vid, onState) {
  const YT = await ytApi();
  return new Promise(res => {
    const p = new YT.Player(elId, {
      videoId: vid,
      playerVars: { playsinline: 1, rel: 0, modestbranding: 1, cc_load_policy: 0 },
      events: { onReady: () => res(p), onStateChange: e => onState && onState(e.data) }
    });
  });
}

/* ---------- transcript parsing ---------- */
const tsRe = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:\.\d+)?$/;
const toSec = m => (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]);
function parsePasted(txt) {
  const lines = txt.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const segs = []; let cur = null;
  for (const l of lines) {
    const only = l.match(tsRe);
    const lead = l.match(/^((?:\d{1,2}:)?\d{1,2}:\d{2})\s+(.+)$/);
    if (only) { cur = { s: toSec(only), t: '' }; segs.push(cur); }
    else if (lead) { cur = { s: toSec(lead[1].match(tsRe)), t: lead[2] }; segs.push(cur); }
    else if (/^\d+\s*(초|seconds?|분|minutes?)/.test(l)) continue; // YouTube 접근성 텍스트 ("3초")
    else if (cur) cur.t += (cur.t ? ' ' : '') + l;
    else { cur = { s: null, t: l }; segs.push(cur); }
  }
  const out = segs.filter(x => x.t.trim()).map(x => ({ s: x.s, t: x.t.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim() })).filter(x => x.t);
  out.forEach((x, i) => { const n = out[i + 1]; x.e = n && n.s != null ? n.s : (x.s != null ? x.s + 4 : null); });
  return out;
}
// 짧은 조각들을 문장 단위로 합치기
function toSentences(chunks) {
  const out = []; let cur = null;
  for (const c of chunks) {
    const t = c.t.trim(); if (!t) continue;
    if (!cur) cur = { s: c.s, e: c.e, t };
    else { cur.t += ' ' + t; cur.e = c.e; }
    const words = cur.t.split(/\s+/).length;
    if (/[.?!]["')\]]?$/.test(cur.t) || words >= 18) { out.push(cur); cur = null; }
  }
  if (cur) out.push(cur);
  return out;
}

/* ---------- scoring ---------- */
const NUM = ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen','twenty'];
const CONTR = { "i'm":"i am","you're":"you are","we're":"we are","they're":"they are","he's":"he is","she's":"she is","it's":"it is","that's":"that is","what's":"what is","there's":"there is","let's":"let us","don't":"do not","doesn't":"does not","didn't":"did not","can't":"can not","cannot":"can not","won't":"will not","isn't":"is not","aren't":"are not","wasn't":"was not","weren't":"were not","haven't":"have not","hasn't":"has not","i've":"i have","you've":"you have","we've":"we have","i'll":"i will","you'll":"you will","i'd":"i would","you'd":"you would","gonna":"going to","wanna":"want to","gotta":"got to","ok":"okay"};
function norm(s) {
  const toks = s.toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);
  const out = [];
  toks.forEach((w, i) => {
    w = w.replace(/^'+|'+$/g, '');
    if (/^\d+$/.test(w) && +w <= 20) w = NUM[+w];
    if (CONTR[w]) out.push(...CONTR[w].split(' ').map(x => [x, i]));
    else if (w) out.push([w, i]);
  });
  return out; // [normalized word, index of original token]
}
// LCS 정렬: 원문 단어 중 맞게 말한 것 표시
function compare(target, said) {
  const disp = target.split(/\s+/).filter(Boolean);
  const T = [];
  const FILL = /^(u+m+|u+h+|e+r+m*|h+m+|a+h+|o+h+|m+h*m+)$/; // 음, 어 같은 군말은 채점에서 빼요
  disp.forEach((w, i) => norm(w).forEach(([n]) => { if (!FILL.test(n)) T.push([n, i]); }));
  const S = norm(said).map(x => x[0]);
  const n = T.length, m = S.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    L[i][j] = T[i][0] === S[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const hit = new Set(); let i = 0, j = 0;
  while (i < n && j < m) { if (T[i][0] === S[j]) { hit.add(i); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  const okDisp = disp.map(() => true);
  T.forEach(([, di], k) => { if (!hit.has(k)) okDisp[di] = false; });
  const score = n ? Math.round(hit.size / n * 100) : 0;
  return { disp, okDisp, score };
}

/* ---------- share link (QR) ---------- */
const b64u = bytes => { let s = ''; bytes.forEach(b => s += String.fromCharCode(b)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); const bin = atob(s); return Uint8Array.from(bin, c => c.charCodeAt(0)); };
async function pack(obj) {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  if ('CompressionStream' in window) {
    const buf = await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
    return 'p=' + b64u(new Uint8Array(buf));
  }
  return 'j=' + b64u(raw);
}
async function unpack(h) {
  const [k, v] = [h.slice(0, 1), h.slice(2)];
  let bytes = unb64u(v);
  if (k === 'p') bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  return JSON.parse(new TextDecoder().decode(bytes));
}
const compact = v => ({ i: v.id, n: v.title || '', h: v.short ? 1 : 0, l: v.lines.map(x => [Math.round(x.s * 10) / 10, Math.round(x.e * 10) / 10, x.t]) });
const expand = o => ({ id: o.i, title: o.n, short: !!o.h, lines: o.l.map(([s, e, t]) => ({ s, e, t })), added: Date.now() });
const baseUrl = () => location.href.split('#')[0];

/* ---------- views ---------- */
const views = ['home', 'extract', 'scan', 'practice'];
function show(v) { views.forEach(x => $('#v-' + x).hidden = x !== v); scrollTo(0, 0); }
async function route() {
  const h = location.hash.slice(1);
  if (/^[pj]=/.test(h)) {
    try {
      const v = expand(await unpack(h));
      const old = db.videos[v.id];
      if (old) v.lines.forEach((x, i) => { const o = old.lines[i]; if (o && o.t === x.t) x.best = o.best; });
      db.videos[v.id] = v; save(db);
      history.replaceState(null, '', '#practice-' + v.id);
      return openPractice(v.id);
    } catch (e) { console.error(e); alertBox('링크가 잘렸거나 잘못됐어요. PC에서 QR을 다시 만들어 주세요.'); location.hash = 'home'; return; }
  }
  if (h.startsWith('practice-')) return openPractice(h.slice(9));
  if (h === 'extract') return show('extract');
  if (h === 'scan') return show('scan');
  renderSaved(); show('home');
}
function alertBox(msg) { const d = document.createElement('div'); d.className = 'card'; d.style.borderColor = 'var(--bad)'; d.textContent = msg; $('main').prepend(d); setTimeout(() => d.remove(), 6000); }
addEventListener('hashchange', route);

function renderSaved() {
  const vs = Object.values(db.videos).sort((a, b) => (b.added || 0) - (a.added || 0));
  $('#savedList').innerHTML = vs.length ? vs.map(v => {
    const done = v.lines.filter(x => x.best != null), avg = done.length ? Math.round(done.reduce((a, x) => a + x.best, 0) / done.length) : null;
    return `<a href="#practice-${esc(v.id)}"><span class="t">${esc(v.title || v.id)}</span><span class="pill">${done.length}/${v.lines.length}${avg != null ? ' · ' + avg + '점' : ''}</span></a>`;
  }).join('') : '<p class="mut">아직 없어요. PC에서 대사를 뽑아 QR로 보내면 여기에 쌓여요.</p>';
}
$('#goExtract').onclick = () => location.hash = 'extract';
$('#goScan').onclick = () => location.hash = 'scan';

/* ---------- EXTRACT ---------- */
let ex = { id: null, title: '', lines: [], player: null, state: -1 };
$('#ytLoad').onclick = async () => {
  const id = parseId($('#ytUrl').value);
  if (!id) return setSt($('#ytSt'), '유튜브 링크를 알아보지 못했어요. 주소를 다시 확인해 주세요.', 'err');
  setSt($('#ytSt'), '불러오는 중…');
  const isShort = /\/shorts\//.test($('#ytUrl').value);
  $('#exWrap').classList.toggle('v', isShort);
  $('#exBody').hidden = false;
  if (ex.player) { ex.player.cueVideoById(id); }
  else ex.player = await makePlayer('exPlayer', id, s => { ex.state = s; onExState(s); });
  ex.id = id; ex.short = isShort; ex.lines = [];
  setTimeout(() => { try { ex.title = ex.player.getVideoData().title || ''; } catch {} setSt($('#ytSt'), ex.title ? '불러왔어요: ' + ex.title : '불러왔어요.', 'ok'); }, 800);
  const prev = db.videos[id];
  if (prev) { ex.lines = prev.lines.map(x => ({ ...x })); renderEdit(); }
};
const tab = which => {
  $('#tabAuto').setAttribute('aria-selected', which === 'auto'); $('#tabPaste').setAttribute('aria-selected', which === 'paste');
  $('#paneAuto').hidden = which !== 'auto'; $('#panePaste').hidden = which !== 'paste';
};
$('#tabAuto').onclick = () => tab('auto'); $('#tabPaste').onclick = () => tab('paste');
const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
const useMic = isMobile || !navigator.mediaDevices?.getDisplayMedia;
if (useMic) {
  $('#autoPc').hidden = true; $('#autoMob').hidden = false;
  $('#autoGo').textContent = '🎤 마이크로 받아쓰기';
  $('#bigModel').closest('label').hidden = true; // 폰에는 큰 모델이 너무 무거워요
  if (!navigator.mediaDevices?.getUserMedia) { $('#autoGo').disabled = true; setSt($('#autoSt'), '이 브라우저는 마이크를 쓸 수 없어요. "붙여넣기" 탭을 써 주세요.', 'err'); }
}

$('#pasteGo').onclick = () => {
  const segs = parsePasted($('#pasteIn').value);
  if (!segs.length) return setSt($('#pasteSt'), '붙여 넣은 내용이 없어요.', 'err');
  const timed = segs.every(x => x.s != null);
  let lines;
  if (timed) lines = toSentences(segs);
  else { // 시간 정보가 없으면 문장으로 나누고 영상 길이에 고르게 배치
    const sents = segs.map(x => x.t).join(' ').match(/[^.?!]+[.?!]*["')]?/g).map(s => s.trim()).filter(Boolean);
    const dur = ex.player?.getDuration?.() || sents.length * 3;
    lines = sents.map((t, i) => ({ s: dur * i / sents.length, e: dur * (i + 1) / sents.length, t }));
  }
  ex.lines = lines;
  setSt($('#pasteSt'), `${lines.length}문장을 만들었어요.` + (timed ? '' : ' 시간 표시가 없어서 장면을 대략 나눴어요. ▶로 듣고 ±로 맞춰 주세요.'), 'ok');
  renderEdit();
};

function renderEdit() {
  $('#editCard').hidden = $('#sendCard').hidden = !ex.lines.length;
  $('#qrBox').hidden = true;
  $('#editList').innerHTML = ex.lines.map((x, i) => `<li data-i="${i}">
    <span class="tm"><button data-a="m" aria-label="0.5초 앞으로">−</button><span>${fmt(x.s)}</span><button data-a="p" aria-label="0.5초 뒤로">+</button></span>
    <input id="ln${i}" value="${esc(x.t)}" aria-label="문장 ${i + 1}">
    <span class="row" style="gap:4px;flex-wrap:nowrap"><button class="ib" data-a="play" aria-label="듣기">▶</button><button class="ib" data-a="del" aria-label="삭제">✕</button></span></li>`).join('');
}
$('#editList').addEventListener('input', e => { const li = e.target.closest('li'); if (li) ex.lines[+li.dataset.i].t = e.target.value; });
$('#editList').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const i = +b.closest('li').dataset.i, x = ex.lines[i];
  if (b.dataset.a === 'del') { ex.lines.splice(i, 1); return renderEdit(); }
  if (b.dataset.a === 'play') return playSeg(ex.player, x.s, x.e);
  const d = b.dataset.a === 'm' ? -0.5 : 0.5;
  x.s = Math.max(0, x.s + d); if (i > 0) ex.lines[i - 1].e = x.s;
  renderEdit();
});
$('#addLine').onclick = () => { const last = ex.lines[ex.lines.length - 1]; const s = last ? last.e : 0; ex.lines.push({ s, e: s + 3, t: '' }); renderEdit(); $('#ln' + (ex.lines.length - 1)).focus(); };

// 구간 재생: 시작에서 재생하고 끝에서 멈춤
let segTimer = null;
function playSeg(p, s, e, rate = 1, times = 1) {
  if (!p) return;
  clearInterval(segTimer);
  p.setPlaybackRate(rate); p.seekTo(s, true); p.playVideo();
  let n = times;
  segTimer = setInterval(() => {
    const t = p.getCurrentTime?.() || 0;
    if (t >= e - 0.05) {
      if (--n > 0) { p.seekTo(s, true); p.playVideo(); }
      else { p.pauseVideo(); clearInterval(segTimer); p.setPlaybackRate(1); }
    }
  }, 60);
}

/* --- 자동 받아쓰기: 탭 소리 캡처 + 브라우저 안 Whisper --- */
let rec = null;
function onExState(s) {
  if (!rec) return;
  rec.playing = s === 1;
  if (s === 0) finishRec();
}
// 소리를 16kHz 모노로 줄이기 (Whisper 입력)
function down16k(d, rate) {
  if (rate === 16000) return new Float32Array(d);
  const ratio = rate / 16000, n = Math.floor(d.length / ratio), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio), b = Math.min(d.length, Math.floor((i + 1) * ratio));
    let s = 0; for (let k = a; k < b; k++) s += d[k]; out[i] = s / Math.max(1, b - a);
  }
  return out;
}
$('#autoGo').onclick = async () => {
  if (!ex.player) return;
  const st = $('#autoSt');
  let at;
  if (useMic) {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 } });
      at = s.getAudioTracks()[0];
    } catch (e) { return setSt(st, e.name === 'NotAllowedError' ? '마이크 권한이 꺼져 있어요. 주소창 옆 설정에서 마이크를 허용해 주세요.' : '마이크를 켜지 못했어요: ' + e.message, 'err'); }
  } else {
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: false }, preferCurrentTab: true, selfBrowserSurface: 'include', systemAudio: 'include' });
    } catch (e) { return setSt(st, e.name === 'NotAllowedError' ? '공유를 취소했어요. 다시 눌러 "이 탭"을 골라 주세요.' : '이 브라우저에서는 탭 소리를 가져올 수 없어요. "붙여넣기" 탭을 써 주세요.', 'err'); }
    at = stream.getAudioTracks()[0];
    stream.getVideoTracks().forEach(t => t.stop());
    if (!at) return setSt(st, '소리가 함께 공유되지 않았어요. 공유 창에서 "탭 오디오도 공유"를 켜 주세요.', 'err');
  }
  const ctx = new AudioContext();
  try { await ctx.resume(); } catch {}
  const src = ctx.createMediaStreamSource(new MediaStream([at]));
  const proc = ctx.createScriptProcessor(4096, 1, 1), mute = ctx.createGain(); mute.gain.value = 0;
  rec = { ctx, at, proc, bufs: [], len: 0, playing: ex.state === 1 };
  proc.onaudioprocess = ev => { if (rec?.playing) { const d = down16k(ev.inputBuffer.getChannelData(0), ctx.sampleRate); rec.bufs.push(d); rec.len += d.length; } };
  src.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
  at.onended = () => rec && finishRec();
  ex.player.setPlaybackRate(1); ex.player.unMute(); ex.player.setVolume(100);
  ex.player.seekTo(0, true); ex.player.playVideo();
  $('#autoGo').disabled = true; $('#autoStop').hidden = false;
  setSt(st, '듣는 중… 영상이 끝나면 자동으로 받아쓰기 시작해요.');
  const t0 = Date.now();
  rec.tick = setInterval(() => {
    if (!rec) return;
    if (!rec.len && Date.now() - t0 > 2000) setSt(st, '영상이 시작되지 않았어요. 위 영상의 ▶를 직접 눌러 주세요. 처음부터 재생돼요.');
    else setSt(st, `듣는 중… ${fmt(rec.len / 16000)} 녹음됨. 영상이 끝나면 자동으로 받아써요.`);
  }, 500);
};
$('#autoStop').onclick = () => finishRec();
async function finishRec() {
  const r = rec; if (!r) return; rec = null;
  clearInterval(r.tick); try { ex.player.pauseVideo(); } catch {}
  r.at.stop(); r.proc.disconnect(); r.ctx.close();
  $('#autoStop').hidden = true;
  const audio = new Float32Array(r.len); let o = 0; r.bufs.forEach(b => { audio.set(b, o); o += b.length; });
  if (r.len < 16000) { $('#autoGo').disabled = false; return setSt($('#autoSt'), '들린 소리가 거의 없어요. 영상 소리를 켜고 다시 해 주세요.', 'err'); }
  const peak = audio.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  if (peak < 0.005) { $('#autoGo').disabled = false; return setSt($('#autoSt'), useMic ? '마이크에 소리가 거의 안 들렸어요. 폰 볼륨을 올리고 다시 해 주세요.' : '소리가 비어 있어요. "탭 오디오도 공유"가 켜져 있었는지 확인해 주세요.', 'err'); }
  try {
    const chunks = await transcribe(audio);
    ex.lines = toSentences(chunks);
    setSt($('#autoSt'), `${ex.lines.length}문장을 받아썼어요. 아래에서 확인해 주세요.`, 'ok');
    renderEdit();
  } catch (e) { console.error(e); setSt($('#autoSt'), '받아쓰기에 실패했어요: ' + (e.message || e), 'err'); }
  $('#autoGo').disabled = false; $('#autoBarW').hidden = true;
}
let worker = null;
function transcribe(audio) {
  const st = $('#autoSt'), bar = $('#autoBar');
  $('#autoBarW').hidden = false; bar.style.width = '0%';
  const model = $('#bigModel').checked ? 'Xenova/whisper-small.en' : 'Xenova/whisper-base.en';
  worker = worker || new Worker('whisper-worker.js', { type: 'module' });
  return new Promise((res, rej) => {
    const files = {};
    worker.onmessage = ({ data: m }) => {
      if (m.type === 'progress') {
        files[m.file] = [m.loaded || 0, m.total || 0];
        const [l, t] = Object.values(files).reduce((a, [x, y]) => [a[0] + x, a[1] + y], [0, 0]);
        bar.style.width = (t ? l / t * 100 : 0) + '%';
        setSt(st, `받아쓰기 모델 내려받는 중… ${(l / 1048576).toFixed(0)} / ${(t / 1048576).toFixed(0)} MB (처음 한 번만)`);
      } else if (m.type === 'ready') { setSt(st, '받아쓰는 중… 영상 길이에 따라 수십 초 걸려요.'); bar.style.width = '100%'; }
      else if (m.type === 'done') res(m.chunks);
      else if (m.type === 'error') rej(new Error(m.message));
    };
    worker.onerror = e => rej(new Error(e.message || '작업자 오류'));
    worker.postMessage({ audio, model }, [audio.buffer]);
  });
}

/* --- 저장 / QR --- */
function collectEx() {
  const lines = ex.lines.map(x => ({ s: x.s, e: x.e, t: x.t.trim() })).filter(x => x.t);
  try { ex.title = ex.player.getVideoData().title || ex.title; } catch {}
  const old = db.videos[ex.id];
  lines.forEach((x, i) => { const o = old?.lines[i]; if (o && o.t === x.t) x.best = o.best; });
  return { id: ex.id, title: ex.title, short: !!ex.short, lines, added: Date.now() };
}
$('#makeQr').onclick = async () => {
  const v = collectEx(); if (!v.lines.length) return;
  db.videos[v.id] = v; save(db);
  const url = baseUrl() + '#' + await pack(compact(v));
  ex.link = url;
  const box = $('#qrBox');
  if (url.length > 2300) { box.hidden = true; return setSt($('#sendSt'), `대사가 길어서 QR 하나에 다 담기지 않아요 (${url.length}자). "링크 복사"로 보내 주세요.`, 'err'); }
  const qr = qrcode(0, url.length > 1200 ? 'L' : 'M'); qr.addData(url); qr.make();
  box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  box.hidden = false;
  setSt($('#sendSt'), '폰 카메라로 QR을 비추고 뜨는 링크를 누르세요. 이 PC에도 저장했어요.', 'ok');
};
$('#copyLink').onclick = async () => {
  const v = collectEx(); if (!v.lines.length) return;
  db.videos[v.id] = v; save(db);
  const url = baseUrl() + '#' + await pack(compact(v));
  try { await navigator.clipboard.writeText(url); setSt($('#sendSt'), '링크를 복사했어요. 카카오톡 "나에게 보내기" 등으로 폰에 보내세요.', 'ok'); }
  catch { setSt($('#sendSt'), '복사가 막혔어요. 아래 링크를 길게 눌러 복사하세요: ' + url, 'err'); }
};
$('#practiceHere').onclick = () => { const v = collectEx(); if (!v.lines.length) return; db.videos[v.id] = v; save(db); location.hash = 'practice-' + v.id; };

/* ---------- PRACTICE ---------- */
let pr = { v: null, i: 0, player: null, pid: null };
async function openPractice(id) {
  const v = db.videos[id];
  if (!v) { location.hash = 'home'; return; }
  show('practice');
  pr.v = v; pr.i = Math.max(0, v.lines.findIndex(x => x.best == null)); if (pr.i < 0) pr.i = 0;
  $('#prTitle').textContent = v.title || '';
  if (!pr.player) pr.player = await makePlayer('prPlayer', id);
  else if (pr.pid !== id) pr.player.cueVideoById(id);
  pr.pid = id;
  // 쇼츠는 세로 화면
  $('#prWrap').classList.toggle('v', !!v.short);
  renderPr();
}
function renderPr(result) {
  const v = pr.v, x = v.lines[pr.i];
  $('#prPos').textContent = `${pr.i + 1} / ${v.lines.length}`;
  if (result) {
    $('#prSent').innerHTML = result.disp.map((w, k) => `<span class="w ${result.okDisp[k] ? 'ok' : 'no'}">${esc(w)}</span>`).join(' ');
  } else $('#prSent').textContent = x.t;
  $('#prRes').hidden = !result;
  $('#prPrev').disabled = pr.i === 0;
  $('#prNext').textContent = pr.i === v.lines.length - 1 ? '처음으로 ↺' : '다음 →';
  $('#prList').innerHTML = v.lines.map((l, k) => {
    const c = l.best == null ? '' : l.best >= 85 ? 'g' : l.best >= 60 ? 'y' : 'r';
    return `<li data-k="${k}" class="${k === pr.i ? 'cur' : ''}"><span class="dot ${c}"></span><span class="tx">${esc(l.t)}</span><span class="pill">${l.best == null ? '–' : l.best + '점'}</span></li>`;
  }).join('');
}
const cur = () => pr.v.lines[pr.i];
$('#prPlay').onclick = () => playSeg(pr.player, cur().s, cur().e);
$('#prSlow').onclick = () => playSeg(pr.player, cur().s, cur().e, 0.75);
$('#prLoop').onclick = () => playSeg(pr.player, cur().s, cur().e, 1, 3);
$('#prPrev').onclick = () => { if (pr.i > 0) { pr.i--; renderPr(); setSt($('#prSt'), ''); } };
$('#prNext').onclick = () => { pr.i = (pr.i + 1) % pr.v.lines.length; renderPr(); setSt($('#prSt'), ''); playSeg(pr.player, cur().s, cur().e); };
$('#prList').onclick = e => { const li = e.target.closest('li'); if (!li) return; pr.i = +li.dataset.k; renderPr(); setSt($('#prSt'), ''); playSeg(pr.player, cur().s, cur().e); scrollTo({ top: 0, behavior: 'smooth' }); };
$('#prDel').onclick = () => {
  const b = $('#prDel');
  if (b.dataset.sure) { delete db.videos[pr.v.id]; save(db); location.hash = 'home'; return; }
  b.dataset.sure = 1; b.textContent = '정말 삭제할까요? 한 번 더 누르세요'; setTimeout(() => { delete b.dataset.sure; b.textContent = '이 영상 삭제'; }, 4000);
};

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
// 따라 말하기: 매번 새 인식기를 만들고, 끝 신호가 안 와도 스스로 마무리해요
let sr = null; // { r, finals, interim, done, timers }
function micUi(on) { const b = $('#prMic'); b.classList.toggle('on', on); b.textContent = on ? '듣고 있어요… 다 말하면 누르기' : '🎤 따라 말하기'; }
function finishSr(s) {
  if (!s || s.done) return;
  s.done = true; s.timers.forEach(clearTimeout);
  try { s.r.abort(); } catch {}
  if (sr === s) sr = null;
  micUi(false);
  let cands = [''];
  s.finals.forEach(alts => { cands = cands.flatMap(c => alts.map(a => (c + ' ' + a).trim())).slice(0, 9); });
  if (s.interim) cands = cands.map(c => (c + ' ' + s.interim).trim());
  if (!cands[0]) { $('#prRes').hidden = true; if (!s.err) setSt($('#prSt'), '말소리를 못 들었어요. 다시 눌러서 말해 보세요.', 'err'); return; }
  let best = null;
  cands.forEach(c => { const res = compare(cur().t, c); if (!best || res.score > best.score) best = { ...res, heard: c }; });
  const x = cur(); x.best = Math.max(x.best ?? 0, best.score); save(db);
  renderPr(best); setSt($('#prSt'), '');
  $('#prScore').textContent = best.score + '점'; $('#prScore').style.color = best.score >= 85 ? 'var(--ok)' : best.score >= 60 ? 'var(--warn)' : 'var(--bad)';
  $('#prHeard').textContent = best.heard;
  const miss = best.disp.filter((w, k) => !best.okDisp[k]);
  $('#prTip').textContent = best.score === 100 ? '완벽해요!' : miss.length ? '빨간 단어를 다시 들어 보세요: ' + miss.slice(0, 4).join(', ') : '';
}
$('#prMic').onclick = async () => {
  const st = $('#prSt');
  if (!SR) return setSt(st, '이 브라우저는 음성 인식을 지원하지 않아요. 폰의 크롬(안드로이드)이나 사파리(아이폰)에서 열어 주세요.', 'err');
  if (sr) { // 듣는 중에 누르면 멈추고 채점
    const s = sr; try { s.r.stop(); } catch {}
    s.timers.push(setTimeout(() => finishSr(s), 1200)); // 끝 신호가 안 오면 직접 마무리
    return;
  }
  clearInterval(segTimer); try { pr.player.pauseVideo(); } catch {}
  renderPr(); $('#prRes').hidden = true; setSt(st, '');
  micUi(true);
  await new Promise(r => setTimeout(r, 300)); // 영상 소리가 멈춘 뒤에 듣기 시작
  const r = new SR();
  const s = { r, finals: [], interim: '', done: false, timers: [], err: null };
  sr = s;
  r.lang = 'en-US'; r.interimResults = true; r.maxAlternatives = 3; r.continuous = false;
  r.onresult = e => {
    s.interim = '';
    for (let k = e.resultIndex; k < e.results.length; k++) {
      const res = e.results[k];
      if (res.isFinal) s.finals.push([...res].map(a => a.transcript));
      else s.interim += res[0].transcript;
    }
    $('#prRes').hidden = false; $('#prScore').textContent = '…'; $('#prScore').style.color = '';
    $('#prHeard').textContent = (s.finals.map(f => f[0]).join(' ') + ' ' + s.interim).trim(); $('#prTip').textContent = '';
  };
  r.onerror = e => {
    if (e.error === 'aborted') return;
    s.err = e.error;
    const m = { 'not-allowed': '마이크 권한이 꺼져 있어요. 주소창 옆 설정에서 마이크를 허용해 주세요.', 'no-speech': '말소리를 못 들었어요. 다시 눌러서 말해 보세요.', 'network': '음성 인식에 인터넷 연결이 필요해요.', 'audio-capture': '마이크를 쓰지 못했어요. 다른 앱이 마이크를 쓰고 있지 않은지 확인해 주세요.', 'busy': '음성 인식이 아직 바빠요. 잠시 뒤 다시 눌러 주세요.' }[e.error];
    setSt(st, m || '음성 인식 오류: ' + e.error, 'err');
  };
  r.onend = () => finishSr(s);
  // 너무 오래 들으면 알아서 멈추기 (문장 길이에 맞춰)
  const words = cur().t.split(/\s+/).length;
  s.timers.push(setTimeout(() => { if (!s.done) { try { r.stop(); } catch {} s.timers.push(setTimeout(() => finishSr(s), 1200)); } }, Math.min(30000, 6000 + words * 700)));
  try { r.start(); }
  catch (e) { s.err = 'start'; finishSr(s); setSt(st, '음성 인식을 시작하지 못했어요. 잠시 뒤 다시 눌러 주세요.', 'err'); }
};
// 다른 문장으로 넘어가면 듣던 것은 취소
const cancelSr = () => { if (sr) { const s = sr; s.finals = []; s.interim = ''; s.err = 'cancel'; finishSr(s); } };
['#prPrev', '#prNext', '#prPlay', '#prSlow', '#prLoop'].forEach(q => $(q).addEventListener('click', cancelSr, true));
$('#prList').addEventListener('click', cancelSr, true);

route();
}
