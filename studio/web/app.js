// ACE Music Studio: the page. Talks to the ACE Music service through /api (see docs/API.md).
"use strict";

const $ = (id) => document.getElementById(id);
const TERMINAL = new Set(["complete", "stopped", "failed", "paused"]);
const FRAMES_PER_SECOND = 25;

const state = {
  current: null,        // song object from /api/sessions/{id}
  since: 0,
  events: { meta: null, stage: null, tokens: 0, decoded: 0, audioEnd: 0, abc: "", elapsed: 0, elapsedAt: 0, error: "" },
  follow: null,
  history: [],
  offset: 0,
  examples: [],
  ready: false,
  peaks: null,
  objectUrl: null,
};

// ---------- helpers ----------
function fmt(seconds) {
  if (!isFinite(seconds) || seconds < 0) seconds = 0;
  const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}
async function api(path, body) {
  const options = body === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  };
  const reply = await fetch(path, options);
  let data = null;
  try { data = await reply.json(); } catch { /* not JSON */ }
  if (!reply.ok) throw new Error((data && data.error) || `Request failed (${reply.status})`);
  return data;
}
let toastTimer;
function toast(text, isError) {
  const el = $("toast");
  el.textContent = text;
  el.className = "toast" + (isError ? " err" : "");
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), isError ? 6000 : 3000);
}
function esc(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---------- engine status ----------
async function pollEngine() {
  const dot = $("engineDot"), text = $("engineText");
  try {
    const info = await api("/api/info");
    state.ready = info.readiness === "ready";
    if (info.readiness === "ready") {
      dot.className = "dot " + (info.busy ? "warn" : "ok");
      const queued = (info.queued || []).length;
      text.textContent = info.busy
        ? `Making music${queued ? ` · ${queued} waiting` : ""}`
        : `Ready${info.flash_precision ? ` · ${info.flash_precision} model` : ""}`;
    } else if (info.readiness === "warming") {
      dot.className = "dot warn"; text.textContent = "Loading the models…";
    } else if (info.readiness === "cold") {
      dot.className = "dot warn"; text.textContent = "Models asleep · they load on the first song";
      state.ready = true;
    } else {
      dot.className = "dot bad"; text.textContent = "The models failed to load";
    }
  } catch (error) {
    state.ready = false;
    dot.className = "dot bad";
    text.textContent = "Service not running · start it with ~/ACE-Music/start.sh";
  }
  $("generateBtn").disabled = !state.ready;
}

// ---------- compose ----------
const KEYS = ["C", "C#", "D", "E♭", "E", "F", "F#", "G", "A♭", "A", "B♭", "B"];
function fillKeys() {
  const select = $("key");
  for (const mode of ["major", "minor"]) {
    const group = document.createElement("optgroup");
    group.label = mode === "major" ? "Major" : "Minor";
    for (const k of KEYS) {
      const option = document.createElement("option");
      option.value = option.textContent = `${k} ${mode}`;
      group.appendChild(option);
    }
    select.appendChild(group);
  }
}

function setDuration(seconds) {
  const auto = seconds === 0;
  $("duration").disabled = auto;
  if (!auto) $("duration").value = seconds;
  $("durationValue").textContent = auto ? "Auto" : fmt(Number($("duration").value));
  for (const chip of $("durationChips").children) {
    chip.classList.toggle("on", Number(chip.dataset.d) === (auto ? 0 : Number($("duration").value)));
  }
}
function durationSeconds() {
  return $("duration").disabled ? null : Number($("duration").value);
}

function syncInstrumental() {
  $("lyrics").disabled = $("instrumental").checked;
}

function fillForm(options) {
  $("caption").value = options.caption || "";
  $("lyrics").value = options.lyrics || "";
  $("instrumental").checked = !!options.instrumental || (options.lyrics !== undefined && !options.lyrics && options.instrumental !== false && options._fromSong);
  syncInstrumental();
  if (options.duration) setDuration(Math.min(600, Math.max(10, Math.round(options.duration / 5) * 5)));
  if (options.seed !== undefined && options._fromSong) $("seed").value = options.seed;
  if (options.bpm !== undefined) $("bpm").value = options.bpm || "";
  if (options.keyscale !== undefined) $("key").value = options.keyscale || "";
  if (options.timesignature !== undefined) $("timesig").value = options.timesignature || "";
  if (options.abc !== undefined) $("abc").checked = !!options.abc;
}

async function generate() {
  const caption = $("caption").value.trim();
  if (!caption) { $("caption").focus(); toast("Describe the song first.", true); return; }
  const body = { caption, abc: $("abc").checked };
  if (!$("instrumental").checked && $("lyrics").value.trim()) body.lyrics = $("lyrics").value.trim();
  const duration = durationSeconds();
  if (duration) body.duration = duration;
  if ($("seed").value !== "") body.seed = Number($("seed").value);
  if ($("bpm").value !== "") body.bpm = Number($("bpm").value);
  if ($("key").value) body.keyscale = $("key").value;
  if ($("timesig").value) body.timesignature = $("timesig").value;
  if ($("temperature").value) body.sampling = { music: { temperature: Number($("temperature").value) } };
  const batch = Number($("batch").value);
  if (batch > 1) body.batch = batch;

  $("generateBtn").disabled = true;
  $("generateLabel").textContent = "Starting…";
  try {
    const song = await api("/api/sessions", body);
    toast(batch > 1 ? `${batch} versions started.` : "Song started.");
    await refreshHistory();
    await select(song.id);
  } catch (error) {
    toast(error.message, true);
  } finally {
    $("generateLabel").textContent = "Generate song";
    $("generateBtn").disabled = !state.ready;
  }
}

// ---------- examples ----------
async function loadExamples() {
  if (state.examples.length) return state.examples;
  const data = await api("/examples.json");
  state.examples = Array.isArray(data) ? data : (data.examples || []);
  const langs = [...new Set(state.examples.map((e) => e.language).filter(Boolean))].sort();
  for (const lang of langs) {
    const option = document.createElement("option");
    option.value = option.textContent = lang;
    $("exLang").appendChild(option);
  }
  return state.examples;
}
function useExample(example) {
  fillForm({ caption: example.caption, lyrics: example.lyrics || "" });
  $("instrumental").checked = !example.lyrics;
  syncInstrumental();
  $("examplesDlg").close();
  toast(`Loaded example: ${example.style || example.id}`);
}
function renderExamples() {
  const q = $("exSearch").value.trim().toLowerCase();
  const lang = $("exLang").value;
  const rows = state.examples.filter((e) =>
    (!lang || e.language === lang) &&
    (!q || `${e.style} ${e.family} ${e.caption} ${e.language}`.toLowerCase().includes(q)));
  $("exList").innerHTML = rows.map((e, i) => `
    <button class="ex" data-i="${state.examples.indexOf(e)}">
      <div class="ex-top"><span class="ex-style">${esc(e.style || e.family || "Example " + e.id)}</span>
      <span class="tag">${esc(e.language || "")}</span>${e.lyrics ? "" : '<span class="tag">Instrumental</span>'}</div>
      <div class="ex-cap">${esc(e.caption)}</div>
    </button>`).join("") || '<div class="list-empty">No examples match.</div>';
}

// ---------- the current song ----------
function resetEvents() {
  state.since = 0;
  state.events = { meta: null, stage: null, tokens: 0, decoded: 0, audioEnd: 0, abc: "", elapsed: 0, elapsedAt: 0, error: "", done: {} };
}

async function select(id) {
  clearTimeout(state.follow);
  stopAudio();
  resetEvents();
  state.peaks = null;
  if (state.objectUrl) { URL.revokeObjectURL(state.objectUrl); state.objectUrl = null; }
  try {
    state.current = await api(`/api/sessions/${id}`);
  } catch (error) { toast(error.message, true); return; }
  $("emptyStage").hidden = true;
  $("song").hidden = false;
  $("player").hidden = true;
  $("downloads").hidden = true;
  renderSong();
  markHistory();
  follow();
}

async function follow() {
  const song = state.current;
  if (!song) return;
  const id = song.id;
  try {
    for (;;) {
      const page = await api(`/api/sessions/${id}/events?since=${state.since}`);
      if (!state.current || state.current.id !== id) return;
      for (const event of page.events) readEvent(event);
      const changed = song.status !== page.status;
      song.status = page.status;
      if (changed) refreshHistory();
      if (page.events.length < 256) break;
    }
  } catch (error) {
    if (!state.current || state.current.id !== id) return;
  }
  renderSong();
  if (TERMINAL.has(song.status)) {
    if (state.events.audioEnd > 0 || song.status === "complete") showAudio();
    return;
  }
  state.follow = setTimeout(follow, 1000);
}

function readEvent(event) {
  const e = state.events;
  state.since = Math.max(state.since, event.seq);
  if (typeof event.elapsed === "number") { e.elapsed = event.elapsed; e.elapsedAt = performance.now(); }
  switch (event.event) {
    case "metadata": e.meta = event.metadata; break;
    case "lm_progress": e.stage = event.stage; e.tokens = event.tokens; break;
    case "stage_end": e.done[event.stage] = true; if (event.stage === "music") e.tokens = event.tokens || e.tokens; break;
    case "abc": case "abc_final": e.abc = event.text; break;
    case "decoder": e.decoded = Math.max(e.decoded, event.end || 0); break;
    case "audio": e.audioEnd = Math.max(e.audioEnd, event.end || 0); break;
    case "error": e.error = event.message; break;
    case "status": if (event.seed !== undefined && state.current) state.current.options.seed = event.seed; break;
  }
}

function targetSeconds() {
  const e = state.events, o = state.current.options || {};
  return (e.meta && e.meta.duration) || o.duration || 0;
}

function renderSong() {
  const song = state.current;
  if (!song) return;
  const o = song.options || {}, e = state.events;
  $("cover").src = song.song && song.song.cover ? song.song.cover : "";
  $("songTitle").textContent = (song.song && song.song.title) || o.caption || "Untitled";
  $("songCaption").textContent = o.caption || "";
  const pill = $("statusPill");
  const labels = { created: "Waiting", queued: "Waiting in line", running: "Generating", pausing: "Pausing", paused: "Paused", stopped: "Stopped", complete: "Finished", failed: "Failed" };
  pill.textContent = labels[song.status] || song.status;
  pill.className = "status-pill " + song.status;
  $("likeBtn").textContent = song.song && song.song.rating === 1 ? "♥" : "♡";
  $("likeBtn").classList.toggle("liked", !!(song.song && song.song.rating === 1));

  const meta = e.meta || {};
  const tags = [];
  if (meta.bpm || o.bpm) tags.push(`${Math.round(meta.bpm || o.bpm)} BPM`);
  if (meta.keyscale || o.keyscale) tags.push(meta.keyscale || o.keyscale);
  if (meta.timesignature || o.timesignature) tags.push(`${meta.timesignature || o.timesignature} beats per bar`);
  if (meta.language && meta.language !== "unknown") tags.push(meta.language.toUpperCase());
  const length = e.audioEnd ? e.audioEnd / 48000 : targetSeconds();
  if (length) tags.push(fmt(length));
  if (o.seed !== undefined) tags.push(`Seed ${o.seed}`);
  $("songTags").innerHTML = tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("");

  // Progress
  const active = !TERMINAL.has(song.status);
  $("progress").hidden = !active;
  if (active) {
    const target = targetSeconds() * FRAMES_PER_SECOND;
    const write = e.done.music ? 1 : (e.stage === "music" && target ? Math.min(1, e.tokens / target) : 0);
    const render = target ? Math.min(1, e.decoded / target) : 0;
    const barW = $("barWrite"), barR = $("barRender");
    barW.classList.toggle("indet", song.status === "running" && (e.stage === "plan" || e.stage === "abc" || (!e.stage && !e.done.music)));
    barW.style.width = `${write * 100}%`;
    barR.style.width = `${render * 100}%`;
    let label = "Starting…";
    if (song.status === "queued" || song.status === "created") label = "Waiting for the song before it";
    else if (song.status === "pausing") label = "Pausing…";
    else if (e.decoded > 0 && write >= 1) label = `Rendering the audio · ${Math.round(render * 100)}%`;
    else if (e.stage === "music") label = `Writing the music · ${Math.round(write * 100)}%`;
    else if (e.stage === "abc") label = "Writing the score…";
    else if (e.stage === "plan") label = "Planning the song…";
    $("progressLabel").textContent = label;
    $("pauseBtn").textContent = song.status === "paused" ? "Resume" : "Pause";
  }
  if (song.status === "failed" && e.error) toast(`The song failed: ${e.error}`, true);
  renderTab();
}

function tickElapsed() {
  const song = state.current;
  if (song && !TERMINAL.has(song.status) && song.status !== "queued") {
    const e = state.events;
    const now = e.elapsed + (e.elapsedAt ? (performance.now() - e.elapsedAt) / 1000 : 0);
    $("progressTime").textContent = fmt(now);
  }
}

let currentTab = "lyrics";
function renderTab() {
  const song = state.current;
  if (!song) return;
  const o = song.options || {}, e = state.events;
  let text = "";
  if (currentTab === "lyrics") text = o.lyrics && o.lyrics !== "[Instrumental]" ? o.lyrics : "Instrumental: no lyrics.";
  else if (currentTab === "score") text = e.abc || (o.abc ? "The score appears here as it is written." : "No score for this song. Turn on “Write a score first” under Advanced settings.");
  else {
    const rows = [
      ["Song ID", song.id], ["Status", song.status], ["Seed", o.seed], ["Length asked", o.duration ? fmt(o.duration) : "Auto"],
      ["Tempo", e.meta && e.meta.bpm], ["Key", e.meta && e.meta.keyscale], ["Beats per bar", e.meta && e.meta.timesignature],
      ["Language", e.meta && e.meta.language], ["Time taken", e.elapsed ? fmt(e.elapsed) : ""],
    ];
    text = rows.filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => `${k.padEnd(14)} ${v}`).join("\n");
    if (e.meta && e.meta.caption) text += `\n\nThe model's plan\n${e.meta.caption}`;
  }
  $("tabBody").textContent = text;
}

// ---------- audio ----------
const audio = $("audio");
function stopAudio() {
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  $("playBtn").classList.remove("playing");
}

async function showAudio() {
  const song = state.current;
  const id = song.id;
  for (const [el, kind] of [["dlMp3", "mp3"], ["dlFlac", "flac"], ["dlWav", "wav"]]) {
    $(el).href = `/api/sessions/${id}/${kind}`;
    $(el).download = `${(song.song && song.song.title) || "song"}.${kind}`.replace(/[\\/:*?"<>|]/g, "_");
  }
  $("downloads").hidden = false;
  $("player").hidden = false;
  $("retakeBtn").hidden = song.status !== "complete" && song.status !== "stopped" && song.status !== "paused";
  try {
    const reply = await fetch(`/api/sessions/${id}/mp3`);
    if (!reply.ok) throw new Error("no audio yet");
    const blob = await reply.blob();
    if (!state.current || state.current.id !== id) return;
    state.objectUrl = URL.createObjectURL(blob);
    audio.src = state.objectUrl;           // never played until the user presses Play
    audio.volume = Number($("volume").value);
    await drawPeaks(await blob.arrayBuffer());
  } catch (error) {
    $("player").hidden = true;
  }
}

async function drawPeaks(buffer) {
  try {
    // An OfflineAudioContext only decodes: nothing reaches the speakers.
    const ctx = new OfflineAudioContext(2, 48000, 48000);
    const decoded = await ctx.decodeAudioData(buffer);
    const data = decoded.getChannelData(0);
    const n = 240, step = Math.floor(data.length / n) || 1;
    const peaks = [];
    for (let i = 0; i < n; i++) {
      let max = 0;
      for (let j = i * step; j < Math.min(data.length, (i + 1) * step); j += 16) max = Math.max(max, Math.abs(data[j]));
      peaks.push(max);
    }
    const top = Math.max(...peaks, 0.01);
    state.peaks = peaks.map((p) => p / top);
    $("totTime").textContent = fmt(decoded.duration);
  } catch { state.peaks = null; }
  drawWave();
}

function drawWave() {
  const canvas = $("wave");
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w) return;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const g = canvas.getContext("2d");
  g.scale(dpr, dpr);
  const peaks = state.peaks || new Array(240).fill(0.15);
  const progress = audio.duration ? audio.currentTime / audio.duration : 0;
  const bar = w / peaks.length;
  const grad = g.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, "#8b7bff"); grad.addColorStop(1, "#4fd1c5");
  peaks.forEach((p, i) => {
    const x = i * bar;
    const bh = Math.max(2, p * (h - 6));
    g.fillStyle = x / w <= progress ? grad : "#2c3140";
    g.fillRect(x + bar * 0.15, (h - bh) / 2, Math.max(1, bar * 0.7), bh);
  });
}

// ---------- history ----------
async function refreshHistory(append) {
  if (!append) state.offset = 0;
  const q = encodeURIComponent($("search").value.trim());
  try {
    const data = await api(`/api/sessions?q=${q}&sort=${$("sort").value}&offset=${state.offset}`);
    state.history = append ? state.history.concat(data.sessions) : data.sessions;
    $("moreBtn").hidden = !data.more;
  } catch { state.history = append ? state.history : []; }
  renderHistory();
}
function renderHistory() {
  const list = $("list");
  if (!state.history.length) {
    list.innerHTML = '<div class="list-empty">No songs yet. Your songs will appear here.</div>';
    return;
  }
  list.innerHTML = state.history.map((s) => {
    const badge = s.status === "complete" ? "" :
      `<span class="badge ${s.status === "running" ? "running" : s.status === "failed" ? "failed" : ""}">${esc(s.status)}</span>`;
    return `<div class="item" data-id="${s.id}">
      <img src="${esc(s.cover || "")}" alt="" loading="lazy">
      <div style="min-width:0"><div class="item-title">${s.rating === 1 ? "♥ " : ""}${esc(s.title || s.caption || "Untitled")}</div>
      <div class="item-sub">${esc(s.caption || "")}</div></div>
      <div class="item-side">${badge || `<span class="item-time">${fmt(s.seconds || 0)}</span>`}
      <button class="item-del" data-del="${s.id}" title="Delete this song">Delete</button></div>
    </div>`;
  }).join("");
  markHistory();
}
function markHistory() {
  for (const item of $("list").querySelectorAll(".item")) {
    item.classList.toggle("on", !!state.current && item.dataset.id === state.current.id);
  }
}

// ---------- wiring ----------
function wire() {
  fillKeys();
  $("duration").addEventListener("input", () => setDuration(Number($("duration").value)));
  $("durationChips").addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    const d = Number(b.dataset.d);
    if (d === 0) { $("duration").disabled = true; setDuration(0); } else { $("duration").disabled = false; setDuration(d); }
  });
  $("instrumental").addEventListener("change", syncInstrumental);
  $("generateBtn").addEventListener("click", generate);
  document.addEventListener("keydown", (ev) => {
    if ((ev.metaKey || ev.ctrlKey) && ev.key === "Enter" && !$("generateBtn").disabled) generate();
  });

  $("inspireBtn").addEventListener("click", async () => {
    try { const ex = await loadExamples(); useExample(ex[Math.floor(Math.random() * ex.length)]); }
    catch (error) { toast(error.message, true); }
  });
  $("examplesBtn").addEventListener("click", async () => {
    try { await loadExamples(); renderExamples(); $("examplesDlg").showModal(); }
    catch (error) { toast(error.message, true); }
  });
  $("examplesClose").addEventListener("click", () => $("examplesDlg").close());
  $("exSearch").addEventListener("input", renderExamples);
  $("exLang").addEventListener("change", renderExamples);
  $("exList").addEventListener("click", (ev) => {
    const b = ev.target.closest(".ex"); if (b) useExample(state.examples[Number(b.dataset.i)]);
  });

  // History
  let searchTimer;
  $("search").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => refreshHistory(), 250); });
  $("sort").addEventListener("change", () => refreshHistory());
  $("moreBtn").addEventListener("click", () => { state.offset += 20; refreshHistory(true); });
  $("list").addEventListener("click", async (ev) => {
    const del = ev.target.closest("[data-del]");
    if (del) {
      ev.stopPropagation();
      const song = state.history.find((s) => s.id === del.dataset.del);
      if (!confirm(`Delete “${song ? song.title || song.caption : "this song"}” for good? This cannot be undone.`)) return;
      try {
        await api("/api/library", { action: "delete_song", id: del.dataset.del });
        if (state.current && state.current.id === del.dataset.del) {
          stopAudio(); state.current = null; $("song").hidden = true; $("emptyStage").hidden = false;
        }
        toast("Song deleted.");
        refreshHistory();
      } catch (error) { toast(error.message, true); }
      return;
    }
    const item = ev.target.closest(".item");
    if (item) select(item.dataset.id);
  });

  // Song controls
  $("pauseBtn").addEventListener("click", async () => {
    const s = state.current; if (!s) return;
    try {
      await api(`/api/sessions/${s.id}/${s.status === "paused" ? "resume" : "pause"}`, {});
      if (s.status === "paused") { s.status = "running"; follow(); }
    } catch (error) { toast(error.message, true); }
  });
  $("stopBtn").addEventListener("click", async () => {
    const s = state.current; if (!s) return;
    try { await api(`/api/sessions/${s.id}/stop`, {}); toast("Stopping. What was made so far is kept."); }
    catch (error) { toast(error.message, true); }
  });
  $("likeBtn").addEventListener("click", async () => {
    const s = state.current; if (!s) return;
    const rating = s.song && s.song.rating === 1 ? 0 : 1;
    try { const entry = await api(`/api/sessions/${s.id}/song`, { rating }); s.song = { ...s.song, ...entry, rating }; renderSong(); refreshHistory(); }
    catch (error) { toast(error.message, true); }
  });
  $("renameBtn").addEventListener("click", () => {
    const t = $("songTitle");
    t.contentEditable = "true"; t.focus();
    document.getSelection().selectAllChildren(t);
  });
  $("songTitle").addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); ev.target.blur(); } });
  $("songTitle").addEventListener("blur", async () => {
    const t = $("songTitle"), s = state.current;
    if (t.contentEditable !== "true" || !s) return;
    t.contentEditable = "false";
    const title = t.textContent.trim();
    if (!title || title === (s.song && s.song.title)) { renderSong(); return; }
    try { await api(`/api/sessions/${s.id}/song`, { title }); s.song = { ...s.song, title }; toast("Renamed."); refreshHistory(); }
    catch (error) { toast(error.message, true); renderSong(); }
  });
  $("reuseBtn").addEventListener("click", () => {
    const o = state.current && state.current.options; if (!o) return;
    fillForm({ ...o, _fromSong: true, instrumental: !o.lyrics || o.lyrics === "[Instrumental]" });
    if (o.lyrics === "[Instrumental]") $("lyrics").value = "";
    toast("Prompt copied to Compose. Change the seed for a new take.");
  });
  $("retakeBtn").addEventListener("click", async () => {
    const s = state.current; if (!s) return;
    const at = Math.floor(audio.currentTime || 0);
    if (at < 1) { toast("Play or click the waveform to the moment you want to keep, then press Retake.", true); return; }
    if (!confirm(`Keep the first ${fmt(at)} and write the rest again as a new song?`)) return;
    try {
      const song = await api(`/api/sessions/${s.id}/retake`, { seconds: at, seed: Math.floor(Math.random() * 2 ** 31) });
      toast("Retake started."); await refreshHistory(); await select(song.id);
    } catch (error) { toast(error.message, true); }
  });
  for (const tab of document.querySelectorAll(".tab")) {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("on", t === tab));
      currentTab = tab.dataset.tab; renderTab();
    });
  }

  // Player
  $("playBtn").addEventListener("click", () => { if (!audio.src) return; audio.paused ? audio.play() : audio.pause(); });
  audio.addEventListener("play", () => $("playBtn").classList.add("playing"));
  audio.addEventListener("pause", () => $("playBtn").classList.remove("playing"));
  audio.addEventListener("timeupdate", () => { $("curTime").textContent = fmt(audio.currentTime); drawWave(); });
  audio.addEventListener("loadedmetadata", () => $("totTime").textContent = fmt(audio.duration));
  $("volume").addEventListener("input", () => (audio.volume = Number($("volume").value)));
  $("wave").addEventListener("click", (ev) => {
    if (!audio.duration) return;
    const r = ev.currentTarget.getBoundingClientRect();
    audio.currentTime = ((ev.clientX - r.left) / r.width) * audio.duration;
    drawWave();
  });
  window.addEventListener("resize", drawWave);
  document.addEventListener("keydown", (ev) => {
    if (ev.code === "Space" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !document.activeElement.isContentEditable && audio.src) {
      ev.preventDefault(); audio.paused ? audio.play() : audio.pause();
    }
  });
}

async function start() {
  wire();
  setDuration(60);
  $("abc").checked = true;
  await pollEngine();
  setInterval(pollEngine, 3000);
  setInterval(tickElapsed, 500);
  setInterval(() => { if (state.history.some((s) => !TERMINAL.has(s.status))) refreshHistory(); }, 5000);
  await refreshHistory();
  const running = state.history.find((s) => !TERMINAL.has(s.status));
  if (running) select(running.id);
}
start();
