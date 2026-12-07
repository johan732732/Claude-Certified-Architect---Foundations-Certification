(function () {
  const C = window.CCARF;
  const app = document.getElementById("app");
  const STORE = "ccarf-study-v1";
  const LIVE = "ccarf-live-v1";

  const LANG_KEY = "ccarf-lang";
  let lang = loadLang();

  function loadLang() {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === "en" || saved === "es") return saved;
    } catch (error) {
      return "es";
    }
    return String(navigator.language || "").toLowerCase().startsWith("en") ? "en" : "es";
  }

  function pack() {
    return (C && C.ui && (C.ui[lang] || C.ui.es)) || {};
  }

  function t(key, vars) {
    const current = pack();
    const fallback = (C && C.ui && C.ui.es) || {};
    let text = current[key] != null ? current[key] : (fallback[key] != null ? fallback[key] : key);
    if (vars) {
      Object.keys(vars).forEach((name) => {
        text = String(text).split("{" + name + "}").join(vars[name]);
      });
    }
    return text;
  }

  function tx(value) {
    if (lang !== "en" || typeof value !== "string") return value;
    const dict = C && C.en;
    if (dict && Object.prototype.hasOwnProperty.call(dict, value)) return dict[value];
    return value;
  }

  function raw(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));
  }

  function tt(key, vars) {
    return raw(t(key, vars));
  }

  if (!C || !C.lessons || !C.questions || !C.ui) {
    app.textContent = t("loadError");
    return;
  }

  const state = loadState();
  let live = loadLive();
  let ui = { q: "", deck: "due", practiceDomain: "all", practiceCount: "10", practiceMode: "study", accountOpen: false };
  let cardBack = false;
  let cardQueue = [];
  let pair = null;
  let timerHandle = 0;

  function loadState() {
    try {
      return Object.assign(
        { lessons: {}, cards: {}, checklist: {}, history: [], misses: {}, notes: {}, answers: {} },
        JSON.parse(localStorage.getItem(STORE) || "{}")
      );
    } catch (error) {
      return { lessons: {}, cards: {}, checklist: {}, history: [], misses: {}, notes: {}, answers: {} };
    }
  }

  const BASE_KEY = "ccarf-sync-base-v1";
  const OWNER_KEY = "ccarf-sync-owner-v1";
  const SUPABASE_SRC = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/dist/umd/supabase.js";
  let syncClient = null;
  let syncSession = null;
  let syncReady = null;
  let pulling = false;
  let pushQueued = false;
  let pushTimer = 0;
  let pullChain = Promise.resolve();
  let account = { phase: "out", email: "", name: "", avatar: "", noteKey: "" };

  function profileOf(user) {
    const meta = (user && user.user_metadata) || {};
    return {
      email: (user && user.email) || "",
      name: String(meta.full_name || meta.name || "").trim(),
      avatar: String(meta.avatar_url || meta.picture || "").trim(),
    };
  }

  function signedInAccount(user) {
    const profile = profileOf(user);
    return { phase: "in", email: profile.email, name: profile.name, avatar: profile.avatar, noteKey: "" };
  }

  function blankAccount() {
    return { phase: "out", email: "", name: "", avatar: "", noteKey: "" };
  }

  function saveState() {
    localStorage.setItem(STORE, JSON.stringify(state));
    schedulePush();
  }

  function syncConfig() {
    const cfg = window.CCARF_SYNC || {};
    const url = String(cfg.url || "").trim();
    const anonKey = String(cfg.anonKey || "").trim();
    if (!/^https:\/\/.+\.supabase\.co\/?$/.test(url) || anonKey.length < 20) return null;
    return { url: url.replace(/\/$/, ""), anonKey: anonKey };
  }

  function emptyProgress() {
    return { lessons: {}, cards: {}, checklist: {}, history: [], misses: {}, notes: {}, answers: {} };
  }

  function snapshot() {
    return {
      lessons: state.lessons || {},
      cards: state.cards || {},
      checklist: state.checklist || {},
      history: state.history || [],
      misses: state.misses || {},
      notes: state.notes || {},
      answers: state.answers || {},
    };
  }

  function stable(value) {
    if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
    if (value && typeof value === "object") {
      return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + stable(value[key])).join(",") + "}";
    }
    return JSON.stringify(value);
  }

  function sameValue(left, right) {
    return stable(left) === stable(right);
  }

  function baseStorageKey() {
    const id = syncSession && syncSession.user && syncSession.user.id;
    return id ? BASE_KEY + ":" + id : BASE_KEY;
  }

  function loadBase() {
    try {
      const parsed = JSON.parse(localStorage.getItem(baseStorageKey()) || "null");
      if (parsed && typeof parsed === "object") return parsed;
    } catch (error) {
      return null;
    }
    return null;
  }

  function rememberBase(data) {
    localStorage.setItem(baseStorageKey(), JSON.stringify(data));
  }

  function clearSyncMeta() {
    const keys = [];
    for (let index = 0; index < localStorage.length; index += 1) keys.push(localStorage.key(index));
    keys.forEach((key) => {
      if (key && key.indexOf(BASE_KEY) === 0) localStorage.removeItem(key);
    });
    localStorage.removeItem(OWNER_KEY);
  }

  function replaceProgress(data) {
    const next = data || emptyProgress();
    state.lessons = next.lessons || {};
    state.cards = next.cards || {};
    state.checklist = next.checklist || {};
    state.history = next.history || [];
    state.misses = next.misses || {};
    state.notes = next.notes || {};
    state.answers = next.answers || {};
    localStorage.setItem(STORE, JSON.stringify(state));
  }

  function preferValue(kind, local, remote) {
    if (local === undefined) return remote;
    if (remote === undefined) return local;
    if (kind === "cards") {
      const reps = (remote.reps || 0) - (local.reps || 0);
      if (reps !== 0) return reps > 0 ? remote : local;
      return String(remote.due || "") > String(local.due || "") ? remote : local;
    }
    if (kind === "misses") {
      if ((remote.wrong || 0) !== (local.wrong || 0)) return (remote.wrong || 0) > (local.wrong || 0) ? remote : local;
      return String(remote.last || "") > String(local.last || "") ? remote : local;
    }
    if (kind === "lessons") return String(local) <= String(remote) ? local : remote;
    if (kind === "notes") return String(local).length >= String(remote).length ? local : remote;
    if (kind === "answers") return String(local.at || "") >= String(remote.at || "") ? local : remote;
    return local;
  }

  function pickValue(kind, base, local, remote) {
    const localSame = sameValue(local, base);
    const remoteSame = sameValue(remote, base);
    if (localSame) return remote;
    if (remoteSame) return local;
    return preferValue(kind, local, remote);
  }

  function pickMap(kind, baseMap, localMap, remoteMap) {
    const base = baseMap || {};
    const local = localMap || {};
    const remote = remoteMap || {};
    const keys = new Set(Object.keys(base).concat(Object.keys(local), Object.keys(remote)));
    const out = {};
    keys.forEach((key) => {
      const hasBase = Object.prototype.hasOwnProperty.call(base, key);
      const hasLocal = Object.prototype.hasOwnProperty.call(local, key);
      const hasRemote = Object.prototype.hasOwnProperty.call(remote, key);
      const chosen = pickValue(kind, hasBase ? base[key] : undefined, hasLocal ? local[key] : undefined, hasRemote ? remote[key] : undefined);
      if (chosen !== undefined) out[key] = chosen;
    });
    return out;
  }

  function mergeHistory(local, remote) {
    const rows = [];
    const seen = new Set();
    [remote || [], local || []].forEach((list) => {
      list.forEach((row) => {
        if (!row || !row.id || seen.has(row.id)) return;
        seen.add(row.id);
        rows.push(row);
      });
    });
    rows.sort((left, right) => String(right.at || "").localeCompare(String(left.at || "")));
    return rows.slice(0, 30);
  }

  function mergeProgress(base, local, remote) {
    const prior = base || {};
    return {
      lessons: pickMap("lessons", prior.lessons, local.lessons, remote.lessons),
      cards: pickMap("cards", prior.cards, local.cards, remote.cards),
      checklist: pickMap("checklist", prior.checklist, local.checklist, remote.checklist),
      misses: pickMap("misses", prior.misses, local.misses, remote.misses),
      notes: pickMap("notes", prior.notes, local.notes, remote.notes),
      answers: pickMap("answers", prior.answers, local.answers, remote.answers),
      history: mergeHistory(local.history, remote.history),
    };
  }

  function loadSupabase() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve(window.supabase);
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SUPABASE_SRC;
      script.onload = () => {
        if (window.supabase && window.supabase.createClient) resolve(window.supabase);
        else reject(new Error("supabase"));
      };
      script.onerror = () => reject(new Error("supabase"));
      document.head.appendChild(script);
    });
  }

  function ensureClient() {
    const cfg = syncConfig();
    if (!cfg) return Promise.resolve(null);
    if (syncClient) return Promise.resolve(syncClient);
    if (!syncReady) {
      syncReady = loadSupabase().then((library) => {
        syncClient = library.createClient(cfg.url, cfg.anonKey, {
          auth: { flowType: "pkce", detectSessionInUrl: true, persistSession: true },
        });
        syncClient.auth.onAuthStateChange((event, next) => {
          if (event === "SIGNED_OUT") {
            syncSession = null;
            ui.accountOpen = false;
            account = blankAccount();
            render();
            return;
          }
          if ((event === "INITIAL_SESSION" || event === "SIGNED_IN") && next) {
            syncSession = next;
            ui.accountOpen = false;
            account = signedInAccount(next.user);
            render();
            pullAndMerge();
          }
        });
        return syncClient;
      }).catch((error) => {
        syncReady = null;
        throw error;
      });
    }
    return syncReady;
  }

  function schedulePush() {
    if (!syncSession) return;
    if (pulling) {
      pushQueued = true;
      return;
    }
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushSoon();
    }, 800);
  }

  async function pushNow() {
    if (!syncClient || !syncSession) return;
    const data = snapshot();
    const { error } = await syncClient.from("progress").upsert({
      user_id: syncSession.user.id,
      data: data,
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;
    rememberBase(data);
  }

  async function pushSoon() {
    try {
      await pushNow();
      if (account.noteKey === "accountError") {
        account.noteKey = "";
        account.phase = "in";
        render();
      }
    } catch (error) {
      account.phase = "error";
      account.noteKey = "accountError";
      render();
    }
  }

  function pullAndMerge() {
    pullChain = pullChain.then(doPull, doPull);
    return pullChain;
  }

  async function doPull() {
    if (!syncClient || !syncSession) return;
    pulling = true;
    clearTimeout(pushTimer);
    try {
      const { data, error } = await syncClient.from("progress").select("data").eq("user_id", syncSession.user.id).maybeSingle();
      if (error) throw error;
      const remote = data && data.data ? data.data : null;
      const owner = localStorage.getItem(OWNER_KEY);
      const mine = !owner || owner === syncSession.user.id;
      let next;
      if (!mine) next = remote || emptyProgress();
      else if (!remote) next = snapshot();
      else next = mergeProgress(loadBase(), snapshot(), remote);
      if (!next.lessons) next.lessons = {};
      fillStudied(next.lessons, next.answers);
      const changedLocal = stable(next) !== stable(snapshot());
      replaceProgress(next);
      localStorage.setItem(OWNER_KEY, syncSession.user.id);
      if (!remote || stable(next) !== stable(remote)) await pushNow();
      else rememberBase(next);
      account = signedInAccount(syncSession.user);
      if (changedLocal) render();
    } catch (error) {
      account.phase = "error";
      account.noteKey = "accountError";
      render();
    } finally {
      pulling = false;
      if (pushQueued) {
        pushQueued = false;
        schedulePush();
      }
    }
  }

  function signIn() {
    const cfg = syncConfig();
    if (!cfg) {
      account = { phase: "error", email: "", name: "", avatar: "", noteKey: "accountNeedsConfig" };
      render();
      return;
    }
    account.phase = "working";
    account.noteKey = "";
    render();
    ensureClient().then((client) => {
      if (!client) throw new Error("config");
      return client.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: location.origin + location.pathname,
          queryParams: { prompt: "select_account" },
        },
      });
    }).then((result) => {
      if (result && result.error) throw result.error;
    }).catch(() => {
      account = { phase: "error", email: "", name: "", avatar: "", noteKey: "accountError" };
      render();
    });
  }

  function signOut() {
    ui.accountOpen = false;
    if (!syncClient) {
      syncSession = null;
      account = blankAccount();
      render();
      return;
    }
    account.phase = "working";
    account.noteKey = "";
    render();
    syncClient.auth.signOut().catch(() => {
      account.phase = "error";
      account.noteKey = "accountError";
      render();
    });
  }

  function accountLetter() {
    const source = (account.name || account.email || "?").trim();
    return source.charAt(0).toLocaleUpperCase();
  }

  function accountMenuHtml() {
    const name = account.name || account.email;
    const mail = account.name && account.email ? '<span>' + raw(account.email) + "</span>" : "";
    return '<div class="account-pop" role="menu"><p class="account-id"><b>' + raw(name) + "</b>" + mail + '</p><button type="button" role="menuitem" data-act="sign-out">' + raw(t("accountOut")) + "</button></div>";
  }

  function accountControl() {
    const note = account.noteKey ? '<p class="account-note">' + tt(account.noteKey) + "</p>" : "";
    if (!syncSession) {
      const disabled = account.phase === "working" ? " disabled" : "";
      const title = account.noteKey ? t(account.noteKey) : t("accountInTitle");
      return '<button type="button" class="chip account" data-act="account"' + disabled + ' title="' + raw(title) + '">' + raw(t("accountIn")) + "</button>" + note;
    }
    const disabled = account.phase === "working" ? " disabled" : "";
    const expanded = ui.accountOpen ? "true" : "false";
    const photo = account.avatar
      ? '<img src="' + raw(account.avatar) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">'
      : "";
    const menu = ui.accountOpen ? accountMenuHtml() : "";
    return '<div class="account-slot' + (ui.accountOpen ? " open" : "") + '"><button type="button" class="account-avatar" data-act="account-menu" aria-haspopup="menu" aria-expanded="' + expanded + '" aria-label="' + tt("accountMenu") + '" title="' + raw(account.name || account.email) + '"' + disabled + ">" + photo + "<span>" + raw(accountLetter()) + "</span></button>" + menu + "</div>" + note;
  }

  function bootSync() {
    if (!syncConfig()) return;
    ensureClient().catch(() => {
      account = { phase: "error", email: "", name: "", avatar: "", noteKey: "accountError" };
      render();
    });
  }

  function loadLive() {
    try {
      return JSON.parse(sessionStorage.getItem(LIVE) || "null");
    } catch (error) {
      return null;
    }
  }

  function saveLive() {
    if (live) sessionStorage.setItem(LIVE, JSON.stringify(live));
    else sessionStorage.removeItem(LIVE);
  }

  function esc(value) {
    return raw(tx(value));
  }

  function domain(id) {
    return C.domains.find((item) => item.id === id);
  }

  function lesson(id) {
    return C.lessons.find((item) => item.id === id);
  }

  function question(id) {
    return C.questions.find((item) => item.id === id);
  }

  function shuffle(list) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const swap = copy[i];
      copy[i] = copy[j];
      copy[j] = swap;
    }
    return copy;
  }

  // Unanswered questions get a new choice order on each page load.
  // The stored pick is still the original index, so grading does not move.
  const choiceOrders = {};

  function choiceOrder(id, locked) {
    const q = question(id);
    if (!q) return [];
    if (choiceOrders[id]) return choiceOrders[id];
    const canonical = q.choices.map((_, index) => index);
    if (locked) return canonical;
    choiceOrders[id] = shuffle(canonical);
    return choiceOrders[id];
  }

  function renderChoices(q, picked, shown, act) {
    return choiceOrder(q.id, shown).map((index) => {
      let cls = "choice";
      if (picked.includes(index)) cls += " selected";
      if (shown && q.answer.includes(index)) cls += " right";
      if (shown && picked.includes(index) && !q.answer.includes(index)) cls += " wrong";
      return '<button class="' + cls + '" data-act="' + act + '" data-q="' + q.id + '" data-index="' + index + '">' + esc(q.choices[index]) + "</button>";
    }).join("");
  }

  function todayKey(date) {
    const value = date || new Date();
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return value.getFullYear() + "-" + month + "-" + day;
  }

  function addDays(days) {
    const value = new Date();
    value.setDate(value.getDate() + days);
    return todayKey(value);
  }

  function parseRoute() {
    const parts = (location.hash.replace(/^#/, "") || "/").split("/").filter(Boolean);
    return { name: parts[0] || "inicio", arg: parts[1] ? decodeURIComponent(parts[1]) : "" };
  }

  function go(hash) {
    location.hash = hash;
  }

  function allCards() {
    const distinctions = C.distinctions.map((row, index) => ({
      id: "dist-" + index,
      lesson: "",
      domain: "",
      front: tx(row[0]) + "  vs  " + tx(row[1]),
      back: tx(row[2]),
    }));
    return C.cards.concat(distinctions);
  }

  function cardDue(card) {
    const record = state.cards[card.id];
    if (!record) return true;
    return record.due <= todayKey();
  }

  function dueCount() {
    return allCards().filter(cardDue).length;
  }

  function readCount() {
    return C.lessons.filter((item) => state.lessons[item.id]).length;
  }

  function lessonAnswersComplete(answers, lessonId) {
    const questions = C.questions.filter((q) => q.lesson === lessonId);
    if (!questions.length) return false;
    return questions.every((q) => {
      const row = answers[q.id];
      return Boolean(row && Array.isArray(row.picked) && row.picked.length);
    });
  }

  // A lesson with every check question already answered is studied.
  // A key left as "" is an explicit unmark, so it is not filled again.
  function fillStudied(lessons, answers) {
    const map = lessons || {};
    let changed = false;
    C.lessons.forEach((item) => {
      if (Object.prototype.hasOwnProperty.call(map, item.id)) return;
      if (!lessonAnswersComplete(answers || {}, item.id)) return;
      map[item.id] = new Date().toISOString();
      changed = true;
    });
    return changed;
  }

  function paintStudyProgress(lessonId) {
    const ring = document.querySelector(".study-ring");
    if (ring) ring.outerHTML = studyRing();
    const pill = document.querySelector(".progress-pill");
    if (pill) pill.innerHTML = tt("progressPill", { read: readCount(), due: dueCount() });
    if (!lessonId || !state.lessons[lessonId]) return;
    const button = document.querySelector('[data-act="mark"][data-id="' + lessonId + '"]');
    if (!button) return;
    button.className = "btn good";
    button.setAttribute("aria-pressed", "true");
    button.innerHTML = '<span class="check" aria-hidden="true">✓</span>' + tt("studied");
  }

  function studyRing() {
    const done = readCount();
    const total = C.lessons.length || 1;
    const pct = Math.round((100 * done) / total);
    const radius = 14;
    const length = 2 * Math.PI * radius;
    const drawn = ((length * pct) / 100).toFixed(2);
    const arc = pct
      ? '<circle class="ring-value" cx="18" cy="18" r="' + radius + '" stroke-dasharray="' + drawn + " " + length.toFixed(2) + '"></circle>'
      : "";
    const label = t("studyRing", { pct: pct, done: done, total: total });
    return '<span class="study-ring" role="img" aria-label="' + raw(label) + '" title="' + raw(label) + '"><svg viewBox="0 0 36 36" aria-hidden="true"><circle class="ring-track" cx="18" cy="18" r="' + radius + '"></circle>' + arc + '</svg><b>' + pct + '%</b></span>';
  }

  function sectionPlan() {
    return [
      ["que", t("secWhatShort"), t("secWhat"), 2],
      ["flujo", t("secFlowShort"), t("secFlow"), 2],
      ["reglas", t("secRulesShort"), t("secRules"), 4],
      ["caso", t("secCaseShort"), t("secCase"), 1],
      ["check", t("secCheckShort"), t("secCheck"), 2],
    ];
  }

  function sectionMinutes(total) {
    const plan = sectionPlan();
    const weights = plan.map((row) => row[3]);
    const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
    const exact = weights.map((weight) => (total * weight) / weightSum);
    const minutes = exact.map((value) => Math.floor(value));
    let left = total - minutes.reduce((sum, value) => sum + value, 0);
    const order = exact
      .map((value, index) => ({ index: index, frac: value - Math.floor(value) }))
      .sort((a, b) => b.frac - a.frac || a.index - b.index);
    for (let index = 0; index < left; index += 1) minutes[order[index].index] += 1;
    return plan.map((row, index) => ({
      key: row[0],
      short: row[1],
      title: row[2],
      minutes: minutes[index],
    }));
  }

  function formatStudy(minutes) {
    const amount = Math.max(0, Math.round(minutes));
    if (amount < 60) return amount + "\u00a0min";
    const hours = Math.floor(amount / 60);
    const rest = amount % 60;
    return rest ? hours + "\u00a0h " + rest + "\u00a0min" : hours + "\u00a0h";
  }

  function studyPace() {
    const total = C.lessons.reduce((sum, item) => sum + item.minutes, 0);
    const done = C.lessons.reduce((sum, item) => sum + (state.lessons[item.id] ? item.minutes : 0), 0);
    return { total: total, done: done, left: total - done };
  }

  // Where you stand inside the current domain (section 1 = d1, etc.).
  function sectionProgress(item) {
    const peers = C.lessons.filter((row) => row.domain === item.domain);
    const at = peers.findIndex((row) => row.id === item.id) + 1;
    const total = peers.length || 1;
    const after = Math.max(0, total - at);
    const leftIncl = after + 1;
    const pctDone = Math.round((100 * at) / total);
    const pctLeft = Math.round((100 * after) / total);
    const minutesLeft = peers.slice(at - 1).reduce((sum, row) => sum + row.minutes, 0);
    const domainIndex = C.domains.findIndex((row) => row.id === item.domain);
    const nextDomain = domainIndex >= 0 ? C.domains[domainIndex + 1] : null;
    let feel = "sectionFeelLess";
    if (at <= 1) feel = "sectionFeelStart";
    else if (after === 0) feel = "sectionFeelLast";
    else if (pctDone < 50) feel = "sectionFeelMost";
    else if (pctDone === 50) feel = "sectionFeelHalf";
    return {
      domain: domain(item.domain),
      at: at,
      total: total,
      after: after,
      leftIncl: leftIncl,
      pctDone: pctDone,
      pctLeft: pctLeft,
      minutesLeft: minutesLeft,
      nextDomain: nextDomain,
      feel: feel,
    };
  }

  function sectionMeter(item) {
    const progress = sectionProgress(item);
    const d = progress.domain;
    if (!d) return "";
    const trail = progress.after === 0
      ? (progress.nextDomain
        ? tt("sectionTrailLast", { n: d.n, next: progress.nextDomain.n })
        : tt("sectionTrailCourse"))
      : (progress.nextDomain
        ? tt("sectionTrail", {
          left: progress.after,
          n: d.n,
          next: progress.nextDomain.n,
          time: formatStudy(progress.minutesLeft),
        })
        : tt("sectionTrailEnd", {
          left: progress.after,
          n: d.n,
          time: formatStudy(progress.minutesLeft),
        }));
    const label = tt("sectionAria", {
      n: d.n,
      at: progress.at,
      total: progress.total,
      pct: progress.pctDone,
    });
    return '<div class="section-meter" style="--section:' + domainStripe(d.id) + '">' +
      '<div class="section-meter-top"><span>' + tt("sectionPos", { n: d.n, at: progress.at, total: progress.total }) +
      '</span><strong><b class="section-pct">' + tt("sectionPct", { pct: progress.pctDone }) +
      "</b> · " + tt(progress.feel) + "</strong></div>" +
      '<div class="section-meter-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' +
      progress.pctDone + '" aria-label="' + label + '"><i style="width:' + progress.pctDone + '%"></i></div>' +
      '<p class="small muted">' + trail + "</p></div>";
  }

  function paceBox(pace) {
    return '<section class="pace"><p class="kicker">' + tt("paceKicker") + '</p><div class="pace-nums"><div><b>' +
      formatStudy(pace.done) + '</b><span>' + tt("paceDone") + '</span></div><div><b>' +
      formatStudy(pace.left) + '</b><span>' + tt("paceLeft") + '</span></div><div><b>' +
      formatStudy(pace.total) + '</b><span>' + tt("paceTotal") + '</span></div></div><p class="small muted">' +
      tt("paceNote", { done: readCount(), total: C.lessons.length }) + '</p><p class="account-hint">' +
      tt("accountHint") + "</p></section>";
  }

  function stepTitle(index, section) {
    return '<h3 class="step-title"><span>' + index + "</span>" + esc(section.title) + "<em>" + section.minutes + " min</em></h3>";
  }

  function nextLesson() {
    return C.lessons.find((item) => !state.lessons[item.id]) || C.lessons[0];
  }

  function grade(q, selected) {
    const want = (q.answer || []).slice().sort().join(",");
    const got = (selected || []).slice().sort().join(",");
    return want === got && want.length > 0;
  }

  const MISS_STEPS = [1, 3, 7];
  const CONFIDENCE = [["se", "confKnow"], ["creo", "confBelieve"], ["adivino", "confGuess"]];

  function rememberNote(questionId, text) {
    const clean = String(text || "").trim();
    if (!clean) return;
    if (!state.notes) state.notes = {};
    state.notes[questionId] = clean.slice(0, 600);
  }

  function advanceMiss(row) {
    if (!row || row.resolved) return;
    const step = row.step || 0;
    if (step >= MISS_STEPS.length) {
      row.resolved = true;
      row.last = new Date().toISOString();
      return;
    }
    row.due = addDays(MISS_STEPS[step]);
    row.step = step + 1;
    row.reason = "review";
    row.last = new Date().toISOString();
  }

  // A wrong answer comes back today, then after 1, 3 and 7 days.
  // A correct guess stays pending and comes back tomorrow.
  function recordAnswer(questionId, selected, confidence) {
    const q = question(questionId);
    if (!q || !selected || !selected.length) return;
    if (!state.answers) state.answers = {};
    state.answers[questionId] = {
      picked: selected.slice(),
      confidence: confidence || "",
      at: new Date().toISOString(),
    };
    const known = state.misses[questionId];
    const active = known && !known.resolved ? known : null;
    if (grade(q, selected) && confidence !== "adivino") {
      advanceMiss(active);
      return;
    }
    if (grade(q, selected)) {
      state.misses[questionId] = {
        lesson: q.lesson,
        wrong: known ? known.wrong : 0,
        last: new Date().toISOString(),
        resolved: false,
        step: active ? active.step || 0 : 0,
        due: addDays(1),
        reason: "guess",
      };
      return;
    }
    state.misses[questionId] = {
      lesson: q.lesson,
      wrong: (known ? known.wrong : 0) + 1,
      last: new Date().toISOString(),
      resolved: false,
      step: 0,
      due: todayKey(),
      reason: "wrong",
    };
  }

  function pendingMisses() {
    return Object.keys(state.misses).filter((id) => !state.misses[id].resolved && question(id));
  }

  function dueMisses() {
    return pendingMisses().filter((id) => {
      const due = state.misses[id].due;
      return !due || due <= todayKey();
    });
  }

  function missBadgeHtml() {
    const due = dueMisses().length;
    const pending = pendingMisses().length;
    if (due) return ' <span class="count">' + due + "</span>";
    if (pending) return ' <span class="count later">' + pending + "</span>";
    return "";
  }

  function formatDay(key) {
    if (!key || key <= todayKey()) return t("today");
    const parts = key.split("-");
    const months = pack().months || [];
    return Number(parts[2]) + " " + months[Number(parts[1]) - 1];
  }

  function missPace(row) {
    if (row.due && row.due > todayKey()) return t("missFuture", { day: formatDay(row.due) });
    const step = row.step || 0;
    if (step >= MISS_STEPS.length) return t("missLast");
    const days = MISS_STEPS[step];
    return t("missNext", { when: t(days === 1 ? "dayOne" : "dayMany", { n: days }) });
  }

  function missStatus(row) {
    if (row.reason === "guess" && !row.wrong) return t("missGuess");
    const times = row.wrong || 1;
    return t(times === 1 ? "missWrongOne" : "missWrongMany", { n: times });
  }

  function confidenceControls(selected, act, questionId) {
    const extra = questionId ? ' data-q="' + questionId + '"' : "";
    const chips = CONFIDENCE.map(([id, label]) => '<button type="button" class="chip' + (selected === id ? " active" : "") + '" data-act="' + act + '" data-level="' + id + '"' + extra + ">" + tt(label) + "</button>").join("");
    return '<div class="conf"><p class="small muted">' + tt("confPrompt") + '</p><div class="row">' + chips + "</div></div>";
  }

  function whyField(value, attrs, prompt, placeholder) {
    return '<label class="why"><span class="small muted">' + raw(prompt || t("whyPrompt")) + '</span><textarea rows="3" ' + attrs + ' placeholder="' + raw(placeholder || t("whyPlaceholder")) + '">' + raw(value || "") + "</textarea></label>";
  }

  function byLessonOrder(a, b) {
    const order = (id) => C.lessons.findIndex((item) => item.id === question(id).lesson);
    return order(a) - order(b) || state.misses[b].wrong - state.misses[a].wrong;
  }

  function scoreLive() {
    const byDomain = {};
    C.domains.forEach((item) => {
      byDomain[item.id] = { correct: 0, total: 0 };
    });
    let correct = 0;
    live.questionIds.forEach((id) => {
      const q = question(id);
      if (!q) return;
      byDomain[q.domain].total += 1;
      if (grade(q, live.answers[id])) {
        correct += 1;
        byDomain[q.domain].correct += 1;
      }
    });
    return { correct, total: live.questionIds.length, byDomain };
  }

  function advice(percent, byDomain) {
    const weak = C.domains
      .filter((item) => byDomain[item.id].total > 0)
      .map((item) => ({
        item,
        pct: Math.round((100 * byDomain[item.id].correct) / byDomain[item.id].total),
      }))
      .filter((row) => row.pct < 75)
      .sort((a, b) => a.pct - b.pct);
    if (percent >= 85 && weak.length === 0) return t("adviceHigh");
    if (percent >= 70) {
      const names = weak.map((row) => row.item.name).join(", ");
      return names ? t("adviceMid", { names: names }) : t("adviceMidOk");
    }
    return t("adviceLow");
  }

  function finishLive() {
    if (!live || live.finished) return;
    const result = scoreLive();
    const confidence = live.confidence || {};
    const notes = live.notes || {};
    live.questionIds.forEach((id) => {
      recordAnswer(id, live.answers[id], confidence[id]);
      rememberNote(id, notes[id]);
    });
    const record = {
      id: "r" + Date.now(),
      at: new Date().toISOString(),
      kind: live.kind,
      mode: live.mode,
      questionIds: live.questionIds,
      answers: live.answers,
      confidence,
      notes,
      correct: result.correct,
      total: result.total,
      byDomain: result.byDomain,
    };
    state.history.unshift(record);
    state.history = state.history.slice(0, 30);
    fillStudied(state.lessons, state.answers);
    saveState();
    live = null;
    saveLive();
    clearInterval(timerHandle);
    go("/resultado/" + record.id);
  }

  function armTimer() {
    clearInterval(timerHandle);
    if (!live || !live.deadline) return;
    timerHandle = setInterval(() => {
      const node = document.querySelector("[data-timer]");
      if (!live || !node) return;
      const left = live.deadline - Date.now();
      if (left <= 0) {
        finishLive();
        return;
      }
      node.textContent = formatLeft(left);
      node.classList.toggle("low", left < 10 * 60 * 1000);
    }, 500);
  }

  function formatLeft(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const minutes = String(Math.floor(total / 60)).padStart(2, "0");
    const seconds = String(total % 60).padStart(2, "0");
    return minutes + ":" + seconds;
  }

  function startQuiz(kind, ids, mode, minutes) {
    live = {
      kind,
      mode,
      questionIds: ids,
      index: 0,
      answers: {},
      confidence: {},
      notes: {},
      flags: {},
      startedAt: Date.now(),
      deadline: minutes ? Date.now() + minutes * 60 * 1000 : 0,
      picked: [],
    };
    saveLive();
    go(kind === "mock" ? "/simulacro/examen" : "/practica/examen");
  }

  function buildMockIds() {
    const ids = [];
    C.domains.forEach((item) => {
      const pool = shuffle(C.questions.filter((q) => q.domain === item.id));
      pool.slice(0, item.mock).forEach((q) => ids.push(q.id));
    });
    return shuffle(ids);
  }

  function currentQuestion() {
    if (!live) return null;
    return question(live.questionIds[live.index]);
  }

  function shell(title, body, wide) {
    const route = parseRoute();
    const links = [
      ["inicio", tt("navHome")],
      ["ruta", tt("navPath")],
      ["mapa", tt("navMap")],
      ["tarjetas", tt("navCards")],
      ["practica", tt("navPractice")],
      ["fallos", tt("navMisses") + missBadgeHtml()],
      ["simulacro", tt("navMock")],
      ["escenarios", tt("navScenarios")],
    ];
    const nav = links.map(([id, label]) => {
      const active = route.name === id ? " active" : "";
      return '<a class="' + active.trim() + '" href="#/' + id + '">' + label + "</a>";
    }).join("");
    const langSwitch = '<div class="lang-switch" role="group" aria-label="' + tt("langLabel") + '">' +
      '<button type="button" class="chip' + (lang === "es" ? " active" : "") + '" data-act="lang" data-lang="es">ES</button>' +
      '<button type="button" class="chip' + (lang === "en" ? " active" : "") + '" data-act="lang" data-lang="en">EN</button></div>';
    document.documentElement.lang = lang;
    document.title = t("docTitle");
    app.innerHTML =
      '<div class="shell"><header class="topbar"><a class="brand" href="#/inicio"><strong>CCAR-F</strong><span>Architect Foundations</span></a><nav class="nav">' +
      nav +
      '</nav><div class="top-tools"><div class="bar-meta">' + langSwitch + '<div class="study-mini">' + studyRing() + '<div class="progress-pill">' +
      tt("progressPill", { read: readCount(), due: dueCount() }) +
      '</div></div></div>' + accountControl() + '</div></header><main class="page' +
      (wide ? "" : " narrow") +
      '">' +
      body +
      '<footer class="site-foot"><p>' + tt("repoNote") + '</p><p><a href="https://github.com/johan732732/Claude-Certified-Architect---Foundations-Certification"><svg class="gh-mark" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>' + tt("repoLink") + "</a></p></footer></main></div>";
    const current = app.querySelector(".nav a.active");
    const menu = app.querySelector(".nav");
    if (current) current.scrollIntoView({ inline: "nearest", block: "nearest" });
    if (menu) {
      const paintMenu = () => {
        const moreLeft = menu.scrollLeft > 8;
        const moreRight = menu.scrollLeft + menu.clientWidth < menu.scrollWidth - 8;
        menu.classList.toggle("more-left", moreLeft);
        menu.classList.toggle("more-right", moreRight);
      };
      paintMenu();
      menu.addEventListener("scroll", paintMenu, { passive: true });
    }
    const box = app.querySelector(".search");
    if (box && ui.q) {
      box.focus();
      box.setSelectionRange(ui.q.length, ui.q.length);
    }
    armTimer();
  }

  function domainStripe(id) {
    return "var(--" + (id || "d1") + ")";
  }

  function renderHome() {
    const next = nextLesson();
    const last = state.history[0];
    const resume = live
      ? '<p class="callout"><strong>' + tt("resumeStrong") + '</strong> <a href="#/' + (live.kind === "mock" ? "simulacro/examen" : "practica/examen") + '">' + tt("resumeLink", { n: live.index + 1 }) + "</a></p>"
      : "";
    const pace = studyPace();
    const domains = C.domains.map((item) => {
      const lessons = C.lessons.filter((row) => row.domain === item.id);
      const done = lessons.filter((row) => state.lessons[row.id]).length;
      const left = lessons.reduce((sum, row) => sum + (state.lessons[row.id] ? 0 : row.minutes), 0);
      return (
        '<a class="card domain-card" href="#/ruta/' + item.id + '"><i style="background:' + domainStripe(item.id) + '"></i><div class="kicker">' +
        tt("domainKicker", { n: item.n, weight: item.weight }) + '</div><div class="weight">' + done + '<span class="small muted">/' + lessons.length + '</span></div><h3>' +
        esc(item.name) + '</h3><p class="small muted">' + tt(left ? "lessonsOpen" : "lessonsReady", { done: done, total: lessons.length, time: formatStudy(left) }) + " · " +
        esc(item.blurb) + "</p></a>"
      );
    }).join("");
    const pieces = C.fourPieces.map((row) => "<tr><th>" + esc(row[0]) + "</th><td>" + esc(row[1]) + "</td></tr>").join("");
    const lastBlock = last
      ? "<p>" + tt("lastSet", { score: last.correct + "/" + last.total, percent: Math.round((100 * last.correct) / last.total) }) + ' <a href="#/resultado/' + last.id + '">' + tt("seeResult") + "</a></p>"
      : '<p class="muted">' + tt("noSet") + "</p>";
    const how = (pack().howSteps || []).map((step) => "<li>" + raw(step) + "</li>").join("");
    shell(
      t("navHome"),
      '<p class="kicker">' + tt("homeKicker") + "</p><h1>" + tt("homeTitle") + '</h1><p class="lede">' + tt("homeLede") + '</p><div class="row" style="margin:18px 0"><a class="btn" href="#/leccion/' +
        next.id + '">' + tt("continueBtn", { id: next.id, title: tx(next.title) }) + '</a><a class="btn secondary" href="#/tarjetas">' + tt("todayCards") + '</a><a class="btn secondary" href="#/simulacro">' + tt("openMock") + "</a></div>" +
        paceBox(pace) + '<div class="grid domains">' +
        domains +
        '</div><div class="grid two"><section class="panel"><h2>' + tt("fourTitle") + '</h2><p class="muted">' + tt("fourNote") + "</p><table>" +
        pieces +
        '</table><p class="small" style="margin-top:12px"><a href="#/distinciones">' + tt("linkDist", { n: C.distinctions.length }) + '</a> · <a href="#/pares">' + tt("linkPairs") + '</a> · <a href="#/glosario">' + tt("linkGlossary") + '</a> · <a href="#/logistica">' + tt("linkLogistics") + '</a> · <a href="#/fuera">' + tt("linkOut") + '</a></p></section><section class="panel"><h2>' + tt("howTitle") + "</h2><ol>" + how + "</ol>" +
        resume + lastBlock +
        '<p class="small muted">' + tt("disclaimer") + "</p></section></div>",
      true
    );
  }

  function renderPath() {
    const route = parseRoute();
    const query = ui.q.trim().toLowerCase();
    const groups = C.domains
      .filter((item) => !route.arg || item.id === route.arg)
      .map((item) => {
        const lessons = C.lessons.filter((row) => {
          if (row.domain !== item.id) return false;
          if (!query) return true;
          return (row.id + " " + row.title + " " + tx(row.title)).toLowerCase().includes(query);
        });
        if (!lessons.length) return "";
        const domainLessons = C.lessons.filter((row) => row.domain === item.id);
        const domainLeft = domainLessons.reduce((sum, row) => sum + (state.lessons[row.id] ? 0 : row.minutes), 0);
        const rows = lessons.map((row) => {
          const on = state.lessons[row.id] ? " on" : "";
          return '<a class="lesson-link" href="#/leccion/' + row.id + '"><span class="id">' + esc(row.id) + '</span><span><strong>' + esc(row.title) + '</strong><br><span class="small muted">' + tt("minutes", { n: row.minutes }) + '</span></span><span class="done-dot' + on + '"></span></a>';
        }).join("");
        return '<section style="margin:22px 0"><p class="kicker">' + tt(domainLeft ? "domainOpen" : "domainReady", { n: item.n, weight: item.weight, time: formatStudy(domainLeft) }) + '</p><h2>' + esc(item.name) + '</h2><p class="muted">' + esc(item.blurb) + '</p><div class="lesson-list">' + rows + "</div></section>";
      }).join("");
    shell(
      "Ruta",
      '<p class="kicker">' + tt("pathKicker", { count: C.lessons.length, total: formatStudy(studyPace().total), left: formatStudy(studyPace().left) }) + '</p><h1>' + tt("pathTitle") + '</h1><input class="search" placeholder="' + tt("searchLesson") + '" value="' + raw(ui.q) + '">' +
        '<div class="row" style="margin:12px 0">' +
        '<a class="chip' + (route.arg ? "" : " active") + '" href="#/ruta">' + tt("allChip") + "</a>" +
        C.domains.map((item) => '<a class="chip' + (route.arg === item.id ? " active" : "") + '" href="#/ruta/' + item.id + '">' + item.n + "</a>").join("") +
        "</div>" + groups,
      true
    );
  }

  function diagramNode(node) {
    if (!node) return "";
    const tone = node.tone ? " " + node.tone : "";
    return '<div class="d-node' + tone + '"><strong>' + esc(node.label) + "</strong>" +
      (node.note ? "<span>" + esc(node.note) + "</span>" : "") + "</div>";
  }

  function renderProgram(diagram) {
    let stepNumber = 0;
    const items = diagram.steps.map((step) => {
      if (step.kind === "ask") {
        const paths = (step.paths || []).map((path) => {
          const follow = path.continues
            ? '<em class="d-follows">' + tt("follows") + "</em>"
            : (path.end ? '<em class="d-follows">' + tt("branchEnds") + "</em>" : "");
          return '<div class="d-path ' + esc(path.tone || "") + '" data-act="path-reveal"><b>' + esc(path.when) + '</b><div class="d-out"><span>' + esc(path.next) + "</span>" + follow + '</div><small class="d-hidden">' + tt("tapPath") + "</small></div>";
        }).join("");
        return '<li class="d-ask"><i>?</i><div><strong>' + esc(step.q) + "</strong>" +
          (step.note ? "<em>" + esc(step.note) + "</em>" : "") +
          '<div class="d-paths">' + paths + "</div></div></li>";
      }
      if (step.kind === "back") {
        return '<li class="d-back"><i>↻</i><div><strong>' + esc(step.label) + "</strong>" +
          (step.note ? "<span>" + esc(step.note) + "</span>" : "") + "</div></li>";
      }
      stepNumber += 1;
      return '<li class="d-do"><i>' + stepNumber + "</i><div><strong>" + esc(step.label) + "</strong>" +
        (step.code ? "<code>" + esc(step.code) + "</code>" : "") +
        (step.note ? "<span>" + esc(step.note) + "</span>" : "") + "</div></li>";
    }).join("");
    return '<ol class="d-program">' + items + "</ol>";
  }

  function renderDiagram(diagram) {
    const arrow = '<span class="d-arrow" aria-hidden="true"></span>';
    let body = "";
    if (diagram.layout === "program") {
      body = renderProgram(diagram);
    } else if (diagram.layout === "flow") {
      body = '<div class="d-flow">' + diagram.steps.map(diagramNode).join(arrow) + "</div>";
      if (diagram.loop) body += '<p class="d-loop">' + esc(diagram.loop) + "</p>";
    } else if (diagram.layout === "split") {
      body = '<div class="d-split">' + diagramNode(diagram.root) +
        '<span class="d-arrow down" aria-hidden="true"></span>' +
        '<div class="d-branches">' + diagram.branches.map(diagramNode).join("") + "</div></div>";
    } else if (diagram.layout === "hub") {
      body = '<div class="d-hub">' + diagramNode(diagram.center) +
        '<div class="d-spokes">' + diagram.spokes.map(diagramNode).join("") + "</div></div>";
    } else if (diagram.layout === "stack") {
      body = '<div class="d-stack">' + diagram.layers.map(diagramNode).join(arrow) + "</div>";
    } else if (diagram.layout === "columns") {
      body = '<div class="d-columns">' + diagram.columns.map((column) => {
        const items = (column.items || []).map((item) => "<li>" + esc(item) + "</li>").join("");
        return '<section class="d-col ' + esc(column.tone || "") + '"><h4>' + esc(column.title) + "</h4><ul>" + items + "</ul></section>";
      }).join("") + "</div>";
    }
    const test = diagram.layout === "program"
      ? '<button class="btn secondary d-test" data-act="diagram-test">' + tt("testMe") + "</button>"
      : "";
    return '<figure class="diagram"><div class="spread"><figcaption>' + esc(diagram.title) + "</figcaption>" + test + "</div>" +
      (test ? '<p class="d-help">' + tt("diagramHelp") + "</p>" : "") + body +
      (diagram.caption ? '<p class="d-caption">' + esc(diagram.caption) + "</p>" : "") + "</figure>";
  }

  function traceParts(trace) {
    const good = (trace.good && trace.good.steps) || [];
    const bad = (trace.bad && trace.bad.steps) || [];
    const firstBack = good.findIndex((step) => step.dir === "back");
    let cut = Number.isInteger(trace.askAfter) ? trace.askAfter : firstBack;
    if (cut < 0) cut = 0;
    if (cut >= good.length) cut = Math.max(good.length - 1, 0);
    const opening = good.slice(0, cut + 1);
    return {
      opening: opening.length ? opening : good.slice(0, 1),
      rest: good.slice(cut + 1),
      bad: bad,
    };
  }

  function flowState(lessonId) {
    if (!ui.flow || ui.flow.lesson !== lessonId) {
      ui.flow = { lesson: lessonId, seen: 1, branch: null, seenBranch: 0 };
    }
    return ui.flow;
  }

  function flowLines(value, max) {
    const words = String(tx(value) || "").split(/\s+/).filter(Boolean);
    const lines = [];
    let line = "";
    words.forEach((word) => {
      const next = line ? line + " " + word : word;
      if (next.length > max && line) {
        lines.push(line);
        line = word;
      } else line = next;
    });
    if (line) lines.push(line);
    return lines;
  }

  function flowClip(lines, maxLines) {
    if (lines.length <= maxLines) return lines;
    const cut = lines.slice(0, maxLines);
    cut[maxLines - 1] = cut[maxLines - 1].replace(/[.…]+$/, "") + "…";
    return cut;
  }

  function flowEdge(d, state, tone) {
    const toneCls = tone && state !== "future" ? " e-" + tone : "";
    const stateCls = state === "now" ? " e-now" : state === "past" ? " e-past" : "";
    return '<path class="e' + stateCls + toneCls + '" d="' + d + '" marker-end="url(#fc-head)"/>';
  }

  function flowLabelKey(step) {
    if (step.dir === "send" || step.dir === "back") return "trace_" + (step.via || "run") + "_" + step.dir;
    return "trace_" + step.dir;
  }

  function flowNode(x, y, w, h, label, mode, dir) {
    const rx = dir === "stop" || dir === "fail" ? h / 2 : 6;
    const tight = String(label).length > 18 ? " n-tight" : "";
    return '<g class="n n-' + mode + " n-" + dir + tight + '"><rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + rx + '"/>' +
      '<text x="' + (x + w / 2) + '" y="' + (y + h / 2) + '" text-anchor="middle" dominant-baseline="central">' + raw(label) + "</text></g>";
  }

  function flowLabel(x, y, w, h, lines, branch, atAsk, selected) {
    const act = atAsk ? ' data-act="flow-branch" data-branch="' + branch + '"' : "";
    const text = lines.map((line, index) => {
      const ty = y + 8 + index * 14 + 7;
      return '<text x="' + (x + w / 2) + '" y="' + ty + '" text-anchor="middle" dominant-baseline="central">' + raw(line) + "</text>";
    }).join("");
    return '<g class="fc-label ' + branch + (selected ? " on" : "") + (atAsk ? "" : " off") + '"' + act + ">" +
      '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="8"/>' + text + "</g>";
  }

  function renderTrace(trace, lessonId) {
    const flow = flowState(lessonId);
    const parts = traceParts(trace);
    const openingLen = Math.max(parts.opening.length, 1);
    if (flow.seen > openingLen + 1) flow.seen = openingLen + 1;
    if (flow.seen < 1) flow.seen = 1;
    const atAsk = flow.seen > openingLen;
    const branchSteps = flow.branch === "bad" ? parts.bad : flow.branch === "good" ? parts.rest : [];
    if (flow.branch && flow.seenBranch < 1) flow.seenBranch = 1;
    if (flow.branch && flow.seenBranch > branchSteps.length) flow.seenBranch = Math.max(branchSteps.length, 1);

    const NW = 188;
    const NH = 40;
    const DW = 210;
    const DH = 118;
    const GAP = 28;
    const COL = 228;
    const cx = 12 + COL + NW / 2;
    const width = cx + COL + NW / 2 + 12;
    const lx = cx - COL;
    const rx = cx + COL;

    const openingMode = (index) => {
      if (index < flow.seen - 1) return "past";
      if (index === flow.seen - 1 && !atAsk) return "now";
      if (index < openingLen && atAsk) return "past";
      return "future";
    };
    const stepMode = (branch, index) => {
      if (flow.branch !== branch) return "future";
      if (index < flow.seenBranch - 1) return "past";
      if (index === flow.seenBranch - 1) return "now";
      return "future";
    };
    const exitState = (branch) => {
      if (!atAsk) return "future";
      if (!flow.branch) return "now";
      return flow.branch === branch ? "past" : "future";
    };

    let y = 14;
    const shapes = [];
    const edges = [];
    parts.opening.forEach((step, index) => {
      const mode = openingMode(index);
      shapes.push(flowNode(cx - NW / 2, y, NW, NH, t(flowLabelKey(step)), mode, step.dir));
      if (index) edges.push(flowEdge("M " + cx + " " + (y - GAP) + " L " + cx + " " + y, mode, ""));
      y += NH + GAP;
    });

    const diamondTop = y;
    const cy = diamondTop + DH / 2;
    const diamondMode = !atAsk ? "future" : flow.branch ? "past" : "now";
    if (parts.opening.length) {
      edges.push(flowEdge("M " + cx + " " + (diamondTop - GAP) + " L " + cx + " " + diamondTop, diamondMode, ""));
    }
    const forkLines = flowClip(flowLines(trace.fork || t("flowAsk"), 16), 4);
    const forkText = forkLines.map((line, index) => {
      const start = cy - ((forkLines.length - 1) * 14) / 2;
      return '<text x="' + cx + '" y="' + (start + index * 14) + '" text-anchor="middle" dominant-baseline="central">' + raw(line) + "</text>";
    }).join("");
    const diamond = '<g class="n n-' + diamondMode + ' n-ask"><polygon points="' +
      [cx, diamondTop, cx + DW / 2, cy, cx, diamondTop + DH, cx - DW / 2, cy].join(",") +
      '"/>' + forkText + "</g>";
    y = diamondTop + DH + GAP;

    const goodLines = flowClip(flowLines(atAsk ? (trace.goodWhen || t("traceGood")) : t("flowExit"), 22), 4);
    const badLines = flowClip(flowLines(atAsk ? (trace.badWhen || t("traceBad")) : t("flowExit"), 22), 4);
    const labelH = Math.max(40, 12 + Math.max(goodLines.length, badLines.length) * 14);
    const labelY = y;
    edges.push(flowEdge("M " + (cx - DW / 2) + " " + cy + " L " + lx + " " + cy + " L " + lx + " " + labelY, exitState("good"), "good"));
    edges.push(flowEdge("M " + (cx + DW / 2) + " " + cy + " L " + rx + " " + cy + " L " + rx + " " + labelY, exitState("bad"), "bad"));
    shapes.push(flowLabel(lx - NW / 2, labelY, NW, labelH, goodLines, "good", atAsk, flow.branch === "good"));
    shapes.push(flowLabel(rx - NW / 2, labelY, NW, labelH, badLines, "bad", atAsk, flow.branch === "bad"));
    y += labelH + GAP;

    const drawBranch = (branch, steps, center) => {
      steps.forEach((step, index) => {
        const mode = stepMode(branch, index);
        const top = y + index * (NH + GAP);
        shapes.push(flowNode(center - NW / 2, top, NW, NH, t(flowLabelKey(step)), mode, step.dir));
        const fromY = index ? top - GAP : labelY + labelH;
        edges.push(flowEdge("M " + center + " " + fromY + " L " + center + " " + top, mode, branch));
      });
    };
    drawBranch("good", parts.rest, lx);
    drawBranch("bad", parts.bad, rx);
    const rows = Math.max(parts.rest.length, parts.bad.length, 0);
    const height = (rows ? y + rows * (NH + GAP) - GAP : y) + 16;

    const ask = atAsk && !flow.branch;
    let panel;
    if (ask) {
      panel = '<aside class="fc-console fc-ask"><b>' + tt("flowAsk") + "</b><p>" + esc(trace.fork || t("flowAsk")) + "</p>" +
        '<div class="fc-picks"><button type="button" class="good" data-act="flow-branch" data-branch="good">' + esc(trace.goodWhen || t("traceGood")) + "</button>" +
        '<button type="button" class="bad" data-act="flow-branch" data-branch="bad">' + esc(trace.badWhen || t("traceBad")) + "</button></div></aside>";
    } else {
      const step = flow.branch ? branchSteps[flow.seenBranch - 1] : parts.opening[flow.seen - 1];
      panel = step
        ? '<aside class="fc-console fc-' + esc(step.dir) + '"><b>' + tt(flowLabelKey(step)) + "</b>" +
          (step.code ? "<pre>" + esc(step.code) + "</pre>" : "") +
          (step.note ? "<p>" + esc(step.note) + "</p>" : "") + "</aside>"
        : "";
    }

    const moreOpening = !flow.branch && flow.seen <= openingLen;
    const moreBranch = Boolean(flow.branch && flow.seenBranch < branchSteps.length);
    const canBack = flow.seen > 1 || Boolean(flow.branch);
    const back = '<button type="button" class="btn secondary" data-act="flow-back"' + (canBack ? "" : " disabled") + ">" + tt("flowBack") + "</button>";
    const next = moreOpening || moreBranch
      ? '<button type="button" class="btn" data-act="flow-next">' + tt("flowNext") + "</button>"
      : "";
    const hint = ask
      ? '<p class="small muted">' + tt("flowPick") + "</p>"
      : (!moreOpening && !moreBranch && flow.branch ? '<p class="small muted">' + tt("flowDone") + "</p>" : "");
    const shown = Math.min(flow.seen, openingLen) + (flow.branch ? Math.min(flow.seenBranch, branchSteps.length) : 0);
    const total = openingLen + (flow.branch ? branchSteps.length : 0);
    return '<figure class="trace"><figcaption>' + esc(trace.title) + '</figcaption>' +
      '<div class="fc-run"><svg class="fc-svg" viewBox="0 0 ' + width + " " + height + '" role="img">' +
      '<defs><marker id="fc-head" markerUnits="userSpaceOnUse" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="context-stroke"/></marker></defs>' +
      edges.join("") + diamond + shapes.join("") + "</svg>" + panel + "</div>" +
      '<div class="fc-controls">' + back + next + '<button type="button" class="btn secondary" data-act="flow-reset">' + tt("flowReset") + '</button><span class="small">' + tt("flowStep", { n: shown, total: total }) + "</span></div>" +
      hint + "</figure>";
  }

  function holdView(draw, after) {
    const x = window.scrollX;
    const y = window.scrollY;
    const code = app.querySelector(".dbg-code");
    const vars = app.querySelector(".dbg-vars");
    const codeTop = code ? code.scrollTop : 0;
    const codeLeft = code ? code.scrollLeft : 0;
    const varsTop = vars ? vars.scrollTop : 0;
    draw();
    window.scrollTo(x, y);
    const next = app.querySelector(".dbg-code");
    if (next) {
      next.scrollTop = codeTop;
      next.scrollLeft = codeLeft;
    }
    const nextVars = app.querySelector(".dbg-vars");
    if (nextVars) nextVars.scrollTop = varsTop;
    if (after) after();
  }

  function revealIn(container, el) {
    if (!container || !el) return;
    const box = container.getBoundingClientRect();
    const row = el.getBoundingClientRect();
    if (row.top < box.top + 4) container.scrollTop -= box.top + 4 - row.top;
    else if (row.bottom > box.bottom - 4) container.scrollTop += row.bottom - (box.bottom - 4);
    if (row.left < box.left + 28) container.scrollLeft -= box.left + 28 - row.left;
    else if (row.right > box.right - 8) container.scrollLeft += row.right - (box.right - 8);
  }

  function dbgState(lessonId) {
    if (!ui.dbg || ui.dbg.lesson !== lessonId) ui.dbg = { lesson: lessonId, line: 0, fold: {} };
    if (!ui.dbg.fold) ui.dbg.fold = {};
    return ui.dbg;
  }

  function renderSequence(seq) {
    const actors = seq.actors || [];
    const index = {};
    actors.forEach((actor, i) => { index[actor.id] = i + 1; });
    const cols = actors.length || 1;
    const arrow = (step) => {
      const from = index[step.from];
      const to = index[step.to];
      if (!from || !to || from === to) return "";
      const start = Math.min(from, to);
      const span = Math.abs(to - from) + 1;
      const dir = from < to ? "right" : "left";
      const back = step.back ? " back" : "";
      return '<div class="seq-arrow ' + dir + back + '" style="grid-column:' + start + " / span " + span + ";--n:" + span + '"><span>' + esc(step.text) + "</span></div>";
    };
    const rows = (seq.steps || []).map((step) => {
      if (!step.par) return arrow(step);
      const inner = (step.steps || []).map(arrow).join("");
      return '<div class="seq-par" style="grid-column:1 / -1"><b>' + esc(step.par) + '</b><div class="seq-board" style="--cols:' + cols + '">' + inner + "</div></div>";
    }).join("");
    const heads = actors.map((actor) => '<div class="seq-head" style="grid-column:' + index[actor.id] + '">' + esc(actor.name) + "</div>").join("");
    const lives = actors.map((actor) => "<i></i>").join("");
    return '<figure class="seq"><figcaption>' + esc(seq.title) + '</figcaption><p class="t-help">' + tt("sequenceHelp") + '</p><div class="seq-scroll"><div class="seq-board" style="--cols:' + cols + '"><div class="seq-lives" aria-hidden="true">' + lives + "</div>" + heads + rows + "</div></div></figure>";
  }

  function renderFlowTabs(trace, debug, section, lessonId) {
    const title = stepTitle(2, section);
    const sequence = lessonId && C.sequences && C.sequences[lessonId] ? renderSequence(C.sequences[lessonId]) : "";
    if (!trace && !debug && !sequence) return "";
    if (!trace && !debug) return title + sequence;
    const hasSeq = Boolean(sequence);
    const tab = ui.flowTab === "code" ? "code" : ui.flowTab === "sequence" && hasSeq ? "sequence" : "diagram";
    const button = (id, label) => '<button type="button" class="flow-tab' + (tab === id ? " on" : "") + '" role="tab" aria-selected="' + (tab === id ? "true" : "false") + '" data-act="flow-tab" data-tab="' + id + '">' + label + "</button>";
    const seqTab = hasSeq ? button("sequence", tt("tabSequence")) : "";
    const seqPane = hasSeq ? '<div class="flow-pane" role="tabpanel"' + (tab === "sequence" ? "" : " hidden") + ">" + sequence + "</div>" : "";
    return title + '<div class="flow-tabs"><div class="flow-tablist" role="tablist" aria-label="' + tt("flowTabs") + '">' +
      button("diagram", tt("tabDiagram")) + seqTab + button("code", tt("tabCode")) + "</div>" +
      '<div class="flow-pane" role="tabpanel"' + (tab === "diagram" ? "" : " hidden") + ">" + trace + "</div>" +
      seqPane +
      '<div class="flow-pane" role="tabpanel"' + (tab === "code" ? "" : " hidden") + ">" + debug + "</div></div>";
  }

  function watchParts(key) {
    const parts = [];
    let i = 0;
    while (i < key.length) {
      if (key[i] === ".") {
        i += 1;
        continue;
      }
      if (key[i] === "[") {
        const end = key.indexOf("]", i);
        const inner = key.slice(i + 1, end).trim().replace(/^['"]|['"]$/g, "");
        parts.push(/^\d+$/.test(inner) ? Number(inner) : inner);
        i = end + 1;
        continue;
      }
      const start = i;
      let depth = 0;
      while (i < key.length) {
        const ch = key[i];
        if (ch === "(") depth += 1;
        else if (ch === ")") depth -= 1;
        else if (depth === 0 && (ch === "." || ch === "[")) break;
        i += 1;
      }
      parts.push(key.slice(start, i));
    }
    return parts.filter((part) => part !== "");
  }

  function watchNode() {
    return { kids: new Map(), value: "", has: false, changed: false };
  }

  function watchTree(vars, focus) {
    const root = watchNode();
    Object.keys(vars).forEach((key) => {
      const parts = watchParts(key);
      let cur = root;
      parts.forEach((part, index) => {
        if (!cur.kids.has(part)) cur.kids.set(part, watchNode());
        cur = cur.kids.get(part);
        if (index === parts.length - 1) {
          cur.value = String(vars[key]);
          cur.has = true;
          cur.changed = focus.has(key);
        }
      });
    });
    return root;
  }

  function watchRow(indent, html, changed, pairs, selected) {
    return '<div class="' + (changed ? "chg" : "") + '" data-pairs="' + pairs.join(" ") + '">' +
      "  ".repeat(indent) + html + "</div>";
  }

  function watchKey(name) {
    return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) ? name : '"' + name + '"';
  }

  function watchDense(entries) {
    return entries.length > 0 && entries.every(([name], index) => name === index);
  }

  function nodeChanged(node) {
    return node.changed || [...node.kids.values()].some(nodeChanged);
  }

  function nodeSummary(node) {
    if (!node.kids.size) return String(node.value);
    const entries = [...node.kids.entries()].filter(([name]) => name !== "length");
    if (watchDense(entries)) return "[" + entries.length + "]";
    const keys = entries.filter(([name]) => typeof name !== "number").map(([name]) => watchKey(String(name)));
    return "{" + keys.slice(0, 3).join(", ") + (keys.length > 3 ? ", …" : "") + "}";
  }

  function flatSummary(sub, root) {
    const indexes = new Set();
    const fields = [];
    Object.keys(sub).forEach((key) => {
      if (key === root) return;
      if (key.charAt(0) === "[") indexes.add(key.slice(1, key.indexOf("]")));
      else {
        const name = key.split(/[.\[]/)[0];
        if (fields.indexOf(name) < 0) fields.push(name);
      }
    });
    if (indexes.size && !fields.length) return "[" + indexes.size + "]";
    if (!fields.length) return "";
    return "{" + fields.slice(0, 3).join(", ") + (fields.length > 3 ? ", …" : "") + "}";
  }

  function foldButton(path, open, changed) {
    return '<button type="button" class="dbg-fold" data-act="dbg-fold" data-path="' + esc(path) + '" data-open="' + (open ? "1" : "0") + '" data-changed="' + (changed ? "1" : "0") + '">' + (open ? "▾" : "▸") + "</button>";
  }

  function renderWatch(vars, focus, selected, pairPrefix, folds) {
    const lines = [];
    const open = [];
    let pair = 0;
    const pairId = (n) => (pairPrefix ? pairPrefix + "-" : "") + n;
    const brace = (ch, closing, label) => {
      const id = closing ? open.pop() : (pair += 1);
      if (!closing) open.push(id);
      const token = pairId(id);
      const on = String(selected) === String(token) ? " on" : "";
      const name = label ? ' data-name="' + esc(label) + '"' : "";
      const note = closing && label ? '<em class="dbg-owner">' + esc(label) + "</em>" : "";
      return '<span class="dbg-brace' + on + '" role="button" tabindex="0" data-act="dbg-brace" data-pair="' + token + '"' + name + ">" + ch + "</span>" + note;
    };
    const row = (indent, html, changed, pairs) => lines.push(watchRow(indent, html, changed, pairs || open.slice(), selected));
    const openRow = (indent, before, ch, label) => {
      row(indent, before + brace(ch, false, label), false);
    };
    const closeRow = (indent, ch, label, withComma) => {
      const id = open[open.length - 1];
      row(indent, brace(ch, true, label) + (withComma ? "," : ""), false, open.concat(id));
    };
    const tail = (withComma) => (withComma ? "," : "");
    const isOpen = (path, node) => nodeChanged(node) || (folds && folds[path] === true);
    const emitElement = (node, indent, path, withComma, visible) => {
      const head = visible ? esc(visible) + " " : "";
      if (!node.kids.size) {
        row(indent, head + esc(node.value) + tail(withComma), node.changed);
        return;
      }
      const entries = [...node.kids.entries()].filter(([name]) => name !== "length");
      const changed = nodeChanged(node);
      const open = isOpen(path, node);
      if (!open) {
        row(indent, foldButton(path, false, false) + head + esc(nodeSummary(node)) + tail(withComma), false);
        return;
      }
      if (watchDense(entries)) {
        openRow(indent, foldButton(path, true, changed) + head, "[", path);
        entries.forEach(([, child], index) => emitElement(child, indent + 1, path + "[" + index + "]", index < entries.length - 1, "[" + index + "]"));
        closeRow(indent, "]", path, withComma);
        return;
      }
      openRow(indent, foldButton(path, true, changed) + head, "{", path);
      emitFields(node, indent + 1, path);
      closeRow(indent, "}", path, withComma);
    };
    const emitNamed = (label, node, indent, withComma, path) => {
      const entries = [...node.kids.entries()];
      const length = node.kids.get("length");
      const rest = entries.filter(([name]) => name !== "length");
      if (length && length.has && !length.kids.size) {
        const more = rest.length > 0 || node.has;
        row(indent, esc(label + ".length: " + length.value) + tail(more || withComma), length.changed);
      }
      if (!rest.length) {
        if (node.has) row(indent, esc(label + ": " + node.value) + tail(withComma), node.changed);
        return;
      }
      const changed = nodeChanged(node);
      const open = isOpen(path, node);
      if (!open) {
        row(indent, foldButton(path, false, false) + esc(label + ": " + nodeSummary(node)) + tail(withComma), false);
        return;
      }
      if (watchDense(rest)) {
        openRow(indent, foldButton(path, true, changed) + esc(label + ": "), "[", path);
        rest.forEach(([, child], index) => emitElement(child, indent + 1, path + "[" + index + "]", index < rest.length - 1, "[" + index + "]"));
        closeRow(indent, "]", path, withComma);
        return;
      }
      const fields = rest.filter(([name]) => typeof name !== "number");
      const indexes = rest.filter(([name]) => typeof name === "number");
      if (fields.length) {
        openRow(indent, foldButton(path, true, changed) + esc(label + ": "), "{", path);
        fields.forEach(([name, child], index) => emitNamed(watchKey(String(name)), child, indent + 1, index < fields.length - 1, path + "." + name));
        closeRow(indent, "}", path, indexes.length > 0 || withComma);
      }
      indexes.forEach(([name, child], index) => emitNamed(label + "[" + name + "]", child, indent, index < indexes.length - 1 || withComma, path + "[" + name + "]"));
    };
    const emitFields = (node, indent, path) => {
      const entries = [...node.kids.entries()].filter(([name]) => name !== "length");
      entries.forEach(([name, child], index) => {
        emitNamed(watchKey(String(name)), child, indent, index < entries.length - 1, path + "." + name);
      });
    };
    const tree = watchTree(vars, focus);
    const entries = [...tree.kids.entries()].filter(([name]) => name !== "length");
    const rootLabel = pairPrefix || "";
    if (watchDense(entries)) {
      const rootOpen = brace("[", false, rootLabel);
      entries.forEach(([, child], index) => emitElement(child, 1, rootLabel + "[" + index + "]", index < entries.length - 1, "[" + index + "]"));
      const rootId = open[open.length - 1];
      const rootClose = brace("]", true, rootLabel);
      return '<div class="dbg-json">' + watchRow(0, rootOpen, false, [rootId], selected) + lines.join("") + watchRow(0, rootClose, false, [rootId], selected) + "</div>";
    }
    const rootOpen = brace("{", false, rootLabel);
    entries.forEach(([name, child], index) => emitNamed(watchKey(String(name)), child, 1, index < entries.length - 1, rootLabel + "." + name));
    const rootId = open[open.length - 1];
    const rootClose = brace("}", true, rootLabel);
    return '<div class="dbg-json">' + watchRow(0, rootOpen, false, [rootId], selected) + lines.join("") + watchRow(0, rootClose, false, [rootId], selected) + "</div>";
  }

  function plainWatch(value) {
    const text = String(value);
    if (text.length >= 2 && text[0] === '"' && text[text.length - 1] === '"') {
      try { return JSON.parse(text); } catch (err) { return text; }
    }
    return text;
  }

  function renderVarCards(flat, focus, selected, done, raw, folds, turn) {
    const roots = [];
    Object.keys(flat).forEach((key) => {
      const root = watchRoot(key);
      if (roots.indexOf(root) === -1) roots.push(root);
    });
    const outcome = done ? roots.filter((root) => root === "returned" || root === "error") : [];
    const cards = roots.filter((root) => outcome.indexOf(root) === -1).map((root) => {
      const sub = {};
      const subFocus = new Set();
      Object.keys(flat).forEach((key) => {
        if (watchRoot(key) !== root) return;
        if (focus.has(key)) subFocus.add(key === root ? key : key.slice(root.length).replace(/^\./, ""));
        if (key === root) sub[root] = flat[key];
        else sub[key.slice(root.length).replace(/^\./, "")] = flat[key];
      });
      const changed = [...focus].some((key) => watchRoot(key) === root);
      const nested = !(Object.keys(sub).length === 1 && sub[root] != null);
      const open = !nested || changed || (folds && folds[root] === true);
      const body = !open ? "" : !nested
        ? "<code" + (changed ? ' class="chg"' : "") + ">" + esc(plainWatch(sub[root])) + "</code>"
        : renderWatch(sub, subFocus, selected, root, folds);
      const summary = open || !nested ? "" : '<span class="dbg-sum">' + esc(flatSummary(sub, root)) + "</span>";
      const cycle = turn && turn.roots.has(root) ? '<em class="dbg-turn">' + tt("codeTurn") + '<span class="dbg-lap">' + esc(String(turn.n)) + "</span></em>" : "";
      const toggle = nested ? foldButton(root, open, changed) : "";
      return { html: '<section class="dbg-varcard' + (changed ? " chg" : "") + '"><b>' + toggle + esc(root) + cycle + summary + "</b>" + body + "</section>" };
    });
    const banner = outcome.map((root) => {
      const tone = root === "error" ? " bad" : "";
      const label = root === "error" ? "codeStopped" : "codeResult";
      const value = raw && raw[root] !== undefined ? raw[root] : flat[root];
      const text = value !== null && typeof value === "object" ? JSON.stringify(value, null, 2) : plainWatch(value);
      return '<div class="dbg-result' + tone + '"><b>' + tt(label) + "</b><code>" + esc(text) + "</code></div>";
    }).join("");
    return banner + cards.map((card) => card.html).join("");
  }

  function varsAt(run, lengths, line) {
    const vars = {};
    let start = 0;
    run.forEach((row, index) => {
      if (line >= start) Object.assign(vars, row.watch || {});
      start += lengths[index];
    });
    return vars;
  }

  function lineAt(run, index) {
    let cursor = 0;
    for (let i = 0; i < run.length; i += 1) {
      const lines = run[i].code.split("\n");
      if (index < cursor + lines.length) return lines[index - cursor];
      cursor += lines.length;
    }
    return "";
  }

  function pathKnown(vars, path) {
    return Object.prototype.hasOwnProperty.call(vars, path) || Object.keys(vars).some((key) => key.startsWith(path + ".") || key.startsWith(path + "["));
  }

  function linkCode(line, vars, picked) {
    let html = "";
    let i = 0;
    const skip = new Set(["const", "let", "var", "if", "else", "return", "await", "new", "throw", "true", "false", "null", "function", "async", "for", "while", "try", "catch"]);
    while (i < line.length) {
      const ch = line[i];
      if (ch === '"' || ch === "'" || ch === "`") {
        let j = i + 1;
        while (j < line.length && line[j] !== ch) {
          if (line[j] === "\\") j += 1;
          j += 1;
        }
        html += esc(line.slice(i, Math.min(j + 1, line.length)));
        i = j + 1;
        continue;
      }
      if (ch === "/" && line[i + 1] === "/") {
        html += esc(line.slice(i));
        break;
      }
      if (/[A-Za-z_$]/.test(ch)) {
        let j = i + 1;
        while (j < line.length && /[A-Za-z0-9_$]/.test(line[j])) j += 1;
        while (j < line.length) {
          if (line[j] === "." && /[A-Za-z_$]/.test(line[j + 1] || "")) {
            j += 2;
            while (j < line.length && /[A-Za-z0-9_$]/.test(line[j])) j += 1;
            continue;
          }
          if (line[j] === "[") {
            const end = line.indexOf("]", j);
            if (end < 0) break;
            j = end + 1;
            continue;
          }
          break;
        }
        let end = j;
        let path = line.slice(i, end);
        while (end > i && !pathKnown(vars, path)) {
          const cut = Math.max(path.lastIndexOf("."), path.lastIndexOf("["));
          if (cut <= 0) {
            path = "";
            break;
          }
          path = path.slice(0, cut);
          end = i + path.length;
        }
        const head = path.split(/[.\[]/)[0];
        if (path && !skip.has(head)) {
          html += '<button type="button" class="dbg-ref' + (picked === path ? " on" : "") + '" data-act="dbg-peek" data-path="' + esc(path) + '">' + esc(path) + "</button>" + esc(line.slice(end, j));
        } else html += esc(line.slice(i, j));
        i = j;
        continue;
      }
      html += esc(ch);
      i += 1;
    }
    return html;
  }

  function peekValue(vars, path) {
    const sub = {};
    Object.keys(vars).forEach((key) => {
      if (key === path || key.startsWith(path + ".") || key.startsWith(path + "[")) sub[key] = vars[key];
    });
    const keys = Object.keys(sub);
    if (!keys.length) return null;
    if (keys.length === 1 && keys[0] === path) return { exact: sub[path] };
    return { html: renderWatch(sub, new Set(), "") };
  }

  function unquoteWatch(value) {
    const text = String(value).trim();
    if ((text[0] === '"' && text[text.length - 1] === '"') || (text[0] === "'" && text[text.length - 1] === "'")) return text.slice(1, -1);
    return text;
  }

  function compareLine(line, path, exact) {
    if (exact == null) return "";
    const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const literal = "(\"(?:\\\\.|[^\"])*\"|'(?:\\\\.|[^'])*'|\\d+(?:\\.\\d+)?)";
    const ahead = line.match(new RegExp(escaped + "\\s*(===|!==|==|!=)\\s*" + literal));
    const behind = line.match(new RegExp(literal + "\\s*(===|!==|==|!=)\\s*" + escaped));
    const match = ahead || behind;
    if (!match) return "";
    const op = ahead ? match[1] : match[2];
    const raw = ahead ? match[2] : match[1];
    const same = unquoteWatch(exact) === unquoteWatch(raw);
    const yes = op === "!==" || op === "!=" ? !same : same;
    return '<span class="cmp">' + esc(op + " " + raw) + '</span><span class="' + (yes ? "yes" : "no") + '">' + tt(yes ? "codeYes" : "codeNo") + "</span>";
  }

  function showVarTip(anchor, path, vars, sourceLine) {
    document.querySelectorAll(".dbg-tip").forEach((el) => el.remove());
    document.querySelectorAll(".dbg-ref.on").forEach((el) => el.classList.remove("on"));
    if (!path || !anchor) return;
    anchor.classList.add("on");
    const value = peekValue(vars || {}, path);
    const tip = document.createElement("div");
    tip.className = "dbg-tip";
    if (!value) tip.innerHTML = "<b>" + esc(path) + "</b><span>" + tt("codeUnset") + "</span>";
    else {
      const body = value.html ? value.html : "<code>" + esc(value.exact) + "</code>";
      const cmp = value.exact == null ? "" : compareLine(sourceLine || "", path, value.exact);
      tip.innerHTML = "<b>" + esc(path) + "</b>" + body + cmp;
    }
    document.body.appendChild(tip);
    const rect = anchor.getBoundingClientRect();
    const box = tip.getBoundingClientRect();
    let top = rect.bottom + 6;
    if (top + box.height > window.innerHeight - 8) top = Math.max(8, rect.top - box.height - 6);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - box.width - 8));
    tip.style.left = left + "px";
    tip.style.top = top + "px";
  }

  let liveDebug = null;

  function codeText(line) {
    let quote = "";
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (quote) {
        if (ch === "\\") { i += 1; continue; }
        if (ch === quote) quote = "";
        continue;
      }
      if (ch === "/" && line[i + 1] === "/") return line.slice(0, i);
      if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    }
    return line;
  }

  function teachMark(line) {
    const head = codeText(line);
    const mark = line.slice(head.length).match(/^\s*\/\/ @([A-Za-z0-9_]+)\s*$/);
    if (!mark) return null;
    return { code: head.replace(/\s+$/, ""), id: mark[1] };
  }

  function teachHtml(notes, id) {
    const text = notes && notes[id];
    if (!text) return "";
    return '<span class="dbg-teach">// ' + esc(tx(text)) + "</span>";
  }

  function withTeachComments(source, notes) {
    return String(source || "").split("\n").map((line) => {
      const mark = teachMark(line);
      const text = mark && notes && notes[mark.id];
      if (!text) return line;
      return mark.code + " // " + tx(text);
    }).join("\n");
  }

  function instrument(source, readExpr) {
    const lines = source.replace(/^\n/, "").replace(/\n$/, "").split("\n");
    let paren = 0;
    let bracket = 0;
    const stack = [];
    let boundary = true;
    const out = [];
    lines.forEach((line, index) => {
      const trimmed = codeText(line).trim();
      const closer = /^[})\]]+\s*;?$/.test(trimmed);
      const inFn = stack.includes("f");
      if (boundary && trimmed && !closer && !inFn) out.push("await __step(" + index + ", " + readExpr + ");");
      out.push(line);
      let quote = "";
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (quote) {
          if (ch === "\\") { i += 1; continue; }
          if (ch === quote) quote = "";
          continue;
        }
        if (ch === "/" && line[i + 1] === "/") break;
        if (ch === '"' || ch === "'" || ch === "`") { quote = ch; continue; }
        if (ch === "(") paren += 1;
        else if (ch === ")") paren = Math.max(0, paren - 1);
        else if (ch === "[") bracket += 1;
        else if (ch === "]") bracket = Math.max(0, bracket - 1);
        else if (ch === "{") {
          const before = line.slice(0, i);
          const prev = before.trim().slice(-1);
          const isFn = /function\b/.test(before) || /=>\s*$/.test(before.trim());
          const obj = !isFn && (paren > 0 || bracket > 0 || ["=", ",", "(", "[", ":", "{"].includes(prev));
          stack.push(isFn ? "f" : obj ? "o" : "b");
        } else if (ch === "}") stack.pop();
      }
      const openObj = stack.includes("o");
      const ended = trimmed.endsWith(";") && paren === 0 && bracket === 0 && !openObj;
      const openedBlock = trimmed.endsWith("{") && stack[stack.length - 1] === "b" && paren === 0 && bracket === 0;
      const closedBlock = /^}\s*;?$/.test(trimmed);
      boundary = ended || openedBlock || closedBlock;
    });
    return out.join("\n");
  }

  function flattenScope(scope) {
    const out = {};
    const put = (value, prefix) => {
      if (value === null || typeof value !== "object") {
        if (!prefix) return;
        out[prefix] = typeof value === "string" ? JSON.stringify(value) : String(value);
        return;
      }
      if (Array.isArray(value)) {
        if (!value.length && prefix) out[prefix] = "[]";
        value.forEach((item, index) => put(item, prefix + "[" + index + "]"));
        return;
      }
      const keys = Object.keys(value);
      if (!keys.length && prefix) out[prefix] = "{}";
      keys.forEach((key) => put(value[key], prefix ? prefix + "." + key : key));
    };
    Object.keys(scope || {}).forEach((key) => put(scope[key], key));
    return out;
  }

  function changedFlat(prev, next) {
    return Object.keys(next).filter((key) => !prev || prev[key] !== next[key]);
  }

  function loopSpans(lines) {
    const spans = [];
    let depth = 0;
    let quote = "";
    const pending = [];
    lines.forEach((line, index) => {
      const isLoop = /^\s*(while|for)\b/.test(line);
      if (isLoop) pending.push({ start: index, opened: false, base: 0 });
      for (let c = 0; c < line.length; c += 1) {
        const ch = line[c];
        if (quote) {
          if (ch === "\\") { c += 1; continue; }
          if (ch === quote) quote = "";
          continue;
        }
        if (ch === "\"" || ch === "'" || ch === "`") { quote = ch; continue; }
        if (ch === "{") {
          depth += 1;
          const loop = pending[pending.length - 1];
          if (loop && !loop.opened) { loop.opened = true; loop.base = depth; }
        } else if (ch === "}") {
          depth -= 1;
          const loop = pending[pending.length - 1];
          if (loop && loop.opened && depth < loop.base) spans.push({ start: loop.start, end: index });
          if (loop && loop.opened && depth < loop.base) pending.pop();
        }
      }
    });
    return spans;
  }

  function cycleInfo(lines, frames, index) {
    const line = frames[index] ? frames[index].line : -1;
    const span = loopSpans(lines).find((item) => line >= item.start && line <= item.end);
    if (!span) return null;
    let n = 0;
    let since = null;
    let last = -1;
    for (let i = 0; i <= index; i += 1) {
      const at = frames[i].line;
      if (at < span.start || at > span.end) continue;
      if (last < 0 || at < last) { n += 1; since = frames[i]; }
      last = at;
    }
    if (!n || !since) return null;
    const roots = new Set();
    const before = since.flat || {};
    const now = frames[index].flat || {};
    Object.keys(now).forEach((key) => {
      if (before[key] !== now[key]) roots.add(watchRoot(key));
    });
    return { n: n, header: span.start, roots: roots };
  }

  function sentRanges(source) {
    const lines = source.replace(/^\n/, "").replace(/\n$/, "").split("\n");
    const ranges = [];
    lines.forEach((line, start) => {
      if (!line.includes("client.messages.create(")) return;
      let depth = 0;
      let quote = "";
      let begun = false;
      for (let i = start; i < lines.length; i += 1) {
        const text = lines[i];
        for (let c = 0; c < text.length; c += 1) {
          const ch = text[c];
          if (quote) {
            if (ch === "\\") { c += 1; continue; }
            if (ch === quote) quote = "";
            continue;
          }
          if (ch === "\"" || ch === "'" || ch === "`") { quote = ch; continue; }
          if (ch === "(") { depth += 1; begun = true; }
          else if (ch === ")") depth -= 1;
        }
        if (begun && depth <= 0) {
          ranges.push({ start: start, end: i });
          return;
        }
      }
    });
    return ranges;
  }

  function mockQueue(entry) {
    return Array.isArray(entry) ? entry : (entry && entry.queue) || [];
  }

  function takeMock(queue, body) {
    const text = JSON.stringify(body || {});
    const index = queue.findIndex((item) => item && typeof item.when === "string" && text.includes(item.when));
    const next = index >= 0 ? queue.splice(index, 1)[0] : queue.shift();
    if (next && typeof next.when === "string" && Object.prototype.hasOwnProperty.call(next, "response")) return next.response;
    return next;
  }

  function runnableExample(lessonId, model) {
    const examples = {};
    model.scenes.forEach((key) => { examples[key] = mockQueue(model.mocks[key]); });
    const usesScene = /\bscene\b/.test(model.source);
    const separateCase = model.scenes.some((key) => {
      const entry = model.mocks[key];
      return Boolean(entry && entry.source);
    });
    const lines = [
      "// CCAR-F " + lessonId,
      "// Nothing here calls the network. A response tagged with `when` is returned when that text is in the request; otherwise the next one.",
      "// Run it: node ccar-f-" + lessonId + ".js",
      "// Step through it: node --inspect-brk ccar-f-" + lessonId + ".js",
      separateCase
        ? "// This file is the case " + JSON.stringify(model.scene) + ". Switch the case in the page and download again for another one."
        : "// Change `example` to try another case: " + model.scenes.join(", "),
      "",
      "const example = " + JSON.stringify(model.scene) + ";",
      "const examples = " + JSON.stringify(examples, null, 2) + ";",
      "const tools = " + JSON.stringify(model.tools || {}, null, 2) + ";",
      "const __queue = JSON.parse(JSON.stringify(examples[example] || []));",
      "const client = { messages: { create: async (body) => {",
      "  console.log(\"sent to Claude\", JSON.stringify(body, null, 2));",
      "  if (!__queue.length) throw new Error(\"no more mocked responses\");",
      "  const text = JSON.stringify(body || {});",
      "  const index = __queue.findIndex((item) => item && typeof item.when === \"string\" && text.includes(item.when));",
      "  const next = index >= 0 ? __queue.splice(index, 1)[0] : __queue.shift();",
      "  const response = next && typeof next.when === \"string\" && Object.prototype.hasOwnProperty.call(next, \"response\") ? next.response : next;",
      "  console.log(\"Claude returned\", JSON.stringify(response, null, 2));",
      "  return response;",
      "} } };",
      "function run(block) {",
      "  const name = block && block.name;",
      "  return Object.prototype.hasOwnProperty.call(tools, name) ? tools[name] : undefined;",
      "}",
      "",
      "async function main() {",
      (usesScene ? "  const scene = example;" : ""),
      withTeachComments(model.source, model.notes).split("\n").map((line) => "  " + line).join("\n"),
      "}",
      "",
      "main().then((value) => {",
      "  console.log(\"finished\", value);",
      "}, (error) => {",
      "  console.error(\"stopped\", error && error.message);",
      "});",
      ""
    ];
    return lines.filter((line, index) => line !== "" || lines[index - 1] !== "").join("\n");
  }

  function browserDebugSource(lessonId, model) {
    const script = runnableExample(lessonId, model).replace(
      "async function main() {",
      "async function main() {\n  debugger;"
    );
    return script + "\n//# sourceURL=ccar-f-" + lessonId + ".js\n";
  }

  function launchLive(lessonId, model) {
    if (liveDebug && liveDebug.lesson === lessonId && liveDebug.scene === model.scene) return;
    const token = {};
    liveDebug = { lesson: lessonId, scene: model.scene, token, frames: [], index: 0, done: false, release: null, view: null, sent: [] };
    const names = [...model.source.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g)].map((match) => match[1]).filter((name) => name !== "scene");
    const usesScene = /\bscene\b/.test(model.source);
    const readExpr = "(() => { const __b = {}; " + names.map((name) => "try { __b." + name + " = " + name + "; } catch (__e) {}").join(" ") + " return __b; })()";
    const body = (usesScene ? "const scene = " + JSON.stringify(model.scene) + ";\n" : "") + instrument(model.source, readExpr);
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const mockEntry = model.mocks[model.scene];
    const sent = liveDebug.sent;
    const ran = [];
    liveDebug.ran = ran;
    const queue = (Array.isArray(mockEntry) ? mockEntry : (mockEntry && mockEntry.queue) || []).map((item) => JSON.parse(JSON.stringify(item)));
    const client = { messages: { create: async (body) => {
      try { sent.push(JSON.parse(JSON.stringify(body))); } catch (err) { sent.push(String(body)); }
      if (!queue.length) throw new Error("no more mocked responses");
      return takeMock(queue, body);
    } } };
    const tools = model.tools || {};
    function run(block) {
      const name = block && block.name;
      const value = Object.prototype.hasOwnProperty.call(tools, name) ? tools[name] : undefined;
      ran.push({ name: name, value: value });
      return value;
    }
    const pushFrame = (line, scope, focus, done) => {
      if (!liveDebug || liveDebug.token !== token) return;
      const vars = JSON.parse(JSON.stringify(scope || {}));
      const flat = flattenScope(vars);
      const prev = liveDebug.frames[liveDebug.frames.length - 1];
      liveDebug.frames.push({ line: line, vars: vars, flat: flat, focus: focus || changedFlat(prev && prev.flat, flat), done: Boolean(done), sentIndex: sent.length, ranIndex: ran.length });
      liveDebug.index = liveDebug.frames.length - 1;
      liveDebug.done = Boolean(done);
      liveDebug.release = null;
    };
    function __step(line, bag) {
      return new Promise((resolve) => {
        if (!liveDebug || liveDebug.token !== token) { resolve(); return; }
        const scope = bag || {};
        const flat = flattenScope(JSON.parse(JSON.stringify(scope)));
        const prev = liveDebug.frames[liveDebug.frames.length - 1];
        liveDebug.frames.push({ line: line, vars: JSON.parse(JSON.stringify(scope)), flat: flat, focus: changedFlat(prev && prev.flat, flat), sentIndex: sent.length, ranIndex: ran.length });
        liveDebug.index = liveDebug.frames.length - 1;
        liveDebug.release = resolve;
        const view = liveDebug.view;
        queueMicrotask(() => {
          if (!liveDebug || liveDebug.token !== token) return;
          render();
          if (view) {
            window.scrollTo(view.x, view.y);
            const code = app.querySelector(".dbg-code");
            if (code) {
              code.scrollTop = view.top;
              code.scrollLeft = view.left;
            }
          }
          const current = app.querySelector(".dbg-line.dbg-now");
          revealIn(app.querySelector(".dbg-code"), current);
        });
      });
    }
    let fn;
    try {
      fn = new AsyncFunction("client", "run", "__step", body);
    } catch (error) {
      pushFrame(0, { error: String(error.message || error) }, ["error"], true);
      queueMicrotask(() => { if (liveDebug && liveDebug.token === token) render(); });
      return;
    }
    fn(client, run, __step).then((value) => {
      pushFrame(liveDebug && liveDebug.frames.length ? liveDebug.frames[liveDebug.frames.length - 1].line : 0, Object.assign({}, liveDebug.frames.length ? liveDebug.frames[liveDebug.frames.length - 1].vars : {}, { returned: value }), ["returned"], true);
      if (liveDebug && liveDebug.token === token) render();
    }, (error) => {
      const last = liveDebug && liveDebug.frames[liveDebug.frames.length - 1];
      pushFrame(last ? last.line : 0, Object.assign({}, last ? last.vars : {}, { error: String(error.message || error) }), ["error"], true);
      if (liveDebug && liveDebug.token === token) render();
    });
  }

  function currentDebug(lessonId) {
    const raw = C.runs && C.runs[lessonId];
    const dbg = dbgState(lessonId);
    if (!raw) return null;
    if (Array.isArray(raw)) return { legacy: true, steps: raw };
    if (typeof raw.source === "string" && raw.mocks) {
      const keys = Object.keys(raw.mocks);
      if (!keys.includes(dbg.scene)) dbg.scene = keys[0];
      const entry = raw.mocks[dbg.scene];
      const source = (entry && entry.source) || raw.source;
      return { live: true, source: source, mocks: raw.mocks, tools: raw.tools || {}, scene: dbg.scene, scenes: keys, notes: (C.codeNotes && C.codeNotes[lessonId]) || {} };
    }
    const keys = Object.keys(raw.scenes || {});
    if (!keys.length) return null;
    if (!keys.includes(dbg.scene)) dbg.scene = keys[0];
    return { legacy: false, lines: raw.lines, visits: raw.scenes[dbg.scene], scene: dbg.scene, scenes: keys };
  }

  function sceneMode(line, visits, cursor) {
    let mode = "off";
    visits.forEach((visit, index) => {
      if (visit.at !== line) return;
      if (index === cursor) mode = "now";
      else if (index < cursor && mode !== "now") mode = "past";
      else if (index > cursor && mode === "off") mode = "future";
    });
    return mode;
  }

  function watchRoot(key) {
    return String(key).split(/[.[]/)[0];
  }

  function settledWatch(visits, index) {
    const watch = {};
    let focus = [];
    const replace = new Set(["response", "calls"]);
    for (let i = 0; i < index; i += 1) {
      const row = visits[i].watch || {};
      const keys = Object.keys(row);
      if (!keys.length) continue;
      const roots = new Set(keys.map(watchRoot));
      roots.forEach((root) => {
        if (!replace.has(root)) return;
        Object.keys(watch).forEach((key) => {
          if (watchRoot(key) === root) delete watch[key];
        });
      });
      Object.assign(watch, row);
      focus = visits[i].focus || [];
    }
    return { watch: watch, focus: focus };
  }

  function renderSceneDebug(lessonId, model) {
    const dbg = dbgState(lessonId);
    const visits = model.visits;
    if (dbg.line > visits.length - 1) dbg.line = visits.length - 1;
    if (dbg.line < 0) dbg.line = 0;
    const settled = settledWatch(visits, dbg.line);
    const known = settled.watch;
    const names = { turn: "codeSceneTurn", cut: "codeSceneCut", text: "codeSceneText" };
    const scenes = model.scenes.map((key) => '<button type="button" class="flow-tab' + (key === model.scene ? " on" : "") + '" data-act="dbg-scene" data-scene="' + key + '">' + tt(names[key] || key) + "</button>").join("");
    const listing = model.lines.map((line, index) => {
      const mode = sceneMode(index, visits, dbg.line);
      return '<div class="dbg-line dbg-' + mode + '"><span>' + (index + 1) + "</span><code>" + linkCode(line, known, dbg.pick) + "</code></div>";
    }).join("");
    const rows = Object.keys(known).length ? renderWatch(known, new Set(settled.focus), dbg.brace) : "";
    return '<figure class="debug"><figcaption>' + tt("codeDebug") + '</figcaption>' +
      '<div class="dbg-scenes" role="tablist">' + scenes + '</div><p class="t-help">' + tt("codeSceneHelp") + "</p>" +
      '<div class="dbg-run"><div class="dbg-code" role="region">' + listing + '</div><aside class="dbg-vars"><b>' + tt("codeVars") + "</b>" +
      rows + "</aside></div>" +
      '<div class="fc-controls"><button type="button" class="btn secondary" data-act="dbg-back"' + (dbg.line > 0 ? "" : " disabled") + ">" + tt("flowBack") + "</button>" +
      '<button type="button" class="btn" data-act="dbg-next"' + (dbg.line < visits.length - 1 ? "" : " disabled") + ">" + tt("codeNext") + "</button>" +
      '<button type="button" class="btn secondary" data-act="dbg-reset">' + tt("flowReset") + '</button><span class="small">' +
      tt("flowStep", { n: dbg.line + 1, total: visits.length }) + "</span></div></figure>";
  }

  function renderLiveDebug(lessonId, model) {
    const dbg = dbgState(lessonId);
    if (!liveDebug || liveDebug.lesson !== lessonId || liveDebug.scene !== model.scene) launchLive(lessonId, model);
    const session = liveDebug;
    const lines = model.source.replace(/^\n/, "").replace(/\n$/, "").split("\n");
    const frames = session && session.lesson === lessonId ? session.frames : [];
    const index = frames.length ? Math.min(session.index, frames.length - 1) : 0;
    const frame = frames[index];
    const names = { turn: "codeSceneTurn", cut: "codeSceneCut", text: "codeSceneText" };
    const sceneLabel = (key) => {
      const entry = model.mocks[key];
      if (entry && entry.label) return tt(entry.label);
      return tt(names[key] || key);
    };
    const scenes = model.scenes.map((key) => '<button type="button" class="flow-tab' + (key === model.scene ? " on" : "") + '" data-act="dbg-scene" data-scene="' + key + '">' + sceneLabel(key) + "</button>").join("");
    const sceneBar = model.scenes.length > 1
      ? '<div class="dbg-scenes" role="tablist">' + scenes + '</div><p class="t-help">' + tt("codeSceneHelp") + "</p>"
      : "";
    const turn = frame ? cycleInfo(lines, frames, index) : null;
    const listing = lines.map((line, lineNo) => {
      let mode = "future";
      if (frame) {
        let seen = false;
        frames.forEach((item, itemIndex) => {
          if (item.line !== lineNo) return;
          if (itemIndex === index) mode = "now";
          else if (itemIndex < index) seen = true;
        });
        if (mode !== "now") mode = seen || lineNo < frame.line ? "past" : "future";
      }
      const range = sentRanges(model.source).find((item) => lineNo >= item.start && lineNo <= item.end);
      const sentNote = range && range.start === lineNo ? '<span class="dbg-note"> // ' + tt("codeSent") + "</span>" : "";
      const finishedRuns = (session.ran || []).slice(0, frame && frame.ranIndex || 0);
      const lastRun = finishedRuns[finishedRuns.length - 1];
      const mark = teachMark(line);
      const lessonNote = mark ? teachHtml(model.notes, mark.id) : "";
      const shown = lessonNote ? mark.code : line;
      const runNote = lastRun && shown.includes("run(") ? '<span class="dbg-note"> // ' + tt("codeRan", { name: lastRun.name, value: typeof lastRun.value === "string" ? JSON.stringify(lastRun.value) : String(lastRun.value) }) + "</span>" : "";
      const cycleNote = turn && lineNo === turn.header ? '<span class="dbg-note"> // ' + tt("codeTurn") + '<span class="dbg-lap">' + esc(String(turn.n)) + "</span></span>" : "";
      return '<div class="dbg-line dbg-' + mode + (lessonNote ? " dbg-has-teach" : "") + '"><span>' + (lineNo + 1) + "</span><code>" + linkCode(shown, frame ? frame.flat : {}, dbg.pick) + sentNote + runNote + cycleNote + lessonNote + "</code></div>";
    }).join("");
    const rows = frame && Object.keys(frame.flat).length ? renderVarCards(frame.flat, new Set(frame.focus || []), dbg.brace, frame.done, frame.vars, dbg.fold, turn) : "";
    const previous = index > 0 ? frames[index - 1] : null;
    const justSent = Boolean(frame && frame.sentIndex > ((previous && previous.sentIndex) || 0));
    const payload = justSent && session.sent ? session.sent[frame.sentIndex - 1] : null;
    const sentOpen = Boolean(payload && dbg.fold && dbg.fold.__sent);
    const sentKeys = payload && typeof payload === "object" ? Object.keys(payload).join(", ") : "";
    const sentCard = payload
      ? '<div class="dbg-sent-card"><b>' + foldButton("__sent", sentOpen, false) + tt("codeSentBody") + (sentOpen ? "" : '<span class="dbg-sum">{' + esc(sentKeys) + "}</span>") + "</b>" + (sentOpen ? "<code>" + esc(JSON.stringify(payload, null, 2)) + "</code>" : "") + "</div>"
      : "";
    const last = frames.length ? frames[frames.length - 1] : null;
    const finished = Boolean(last && last.done && index === frames.length - 1);
    return '<figure class="debug"><figcaption>' + tt("codeDebug") + '</figcaption>' +
      sceneBar +
      '<div class="dbg-run"><div class="dbg-code" role="region">' + listing + '</div><aside class="dbg-vars"><b>' + tt("codeVars") + "</b>" +
      sentCard + rows + "</aside></div>" +
      '<div class="fc-controls"><button type="button" class="btn secondary" data-act="dbg-back"' + (index > 0 ? "" : " disabled") + ">" + tt("flowBack") + "</button>" +
      '<button type="button" class="btn" data-act="dbg-next"' + (finished ? " disabled" : "") + ">" + tt("codeNext") + "</button>" +
      '<button type="button" class="btn secondary" data-act="dbg-reset">' + tt("flowReset") + "</button>" +
      '<button type="button" class="btn secondary" data-act="dbg-download">' + tt("codeDownload") + "</button>" +
      '<button type="button" class="btn secondary" data-act="dbg-browser">' + tt("codeBrowser") + '</button><span class="small">' +
      tt("flowStep", { n: frames.length ? index + 1 : 0, total: frames.length }) + "</span></div></figure>";
  }

  function renderDebug(lessonId) {
    const model = currentDebug(lessonId);
    if (!model) return "";
    if (model.live) return renderLiveDebug(lessonId, model);
    if (!model.legacy) return renderSceneDebug(lessonId, model);
    const run = model.steps;
    if (!run.length) return "";
    const dbg = dbgState(lessonId);
    const lengths = run.map((row) => row.code.split("\n").length);
    const total = lengths.reduce((sum, n) => sum + n, 0);
    if (dbg.line < 0) dbg.line = 0;
    if (dbg.line > total - 1) dbg.line = total - 1;
    const known = varsAt(run, lengths, dbg.line);
    let cursor = 0;
    const listing = run.map((row) => row.code.split("\n").map((line) => {
      const mode = cursor < dbg.line ? "past" : cursor === dbg.line ? "now" : "future";
      cursor += 1;
      return '<div class="dbg-line dbg-' + mode + '"><span>' + cursor + "</span><code>" + linkCode(line, known, dbg.pick) + "</code></div>";
    }).join("")).join("");
    const vars = {};
    const focus = new Set();
    let end = -1;
    run.forEach((row, index) => {
      end += lengths[index];
      if (dbg.line < end) return;
      Object.assign(vars, row.watch || {});
      if (dbg.line === end) (row.focus || []).forEach((key) => focus.add(key));
    });
    const rows = Object.keys(vars).length ? renderWatch(vars, focus, dbg.brace) : "";
    return '<figure class="debug"><figcaption>' + tt("codeDebug") + '</figcaption>' +
      '<div class="dbg-run"><div class="dbg-code" role="region">' + listing + '</div><aside class="dbg-vars"><b>' + tt("codeVars") + "</b>" +
      rows + "</aside></div>" +
      '<div class="fc-controls"><button type="button" class="btn secondary" data-act="dbg-back"' + (dbg.line > 0 ? "" : " disabled") + ">" + tt("flowBack") + "</button>" +
      '<button type="button" class="btn" data-act="dbg-next"' + (dbg.line < total - 1 ? "" : " disabled") + ">" + tt("codeNext") + "</button>" +
      '<button type="button" class="btn secondary" data-act="dbg-reset">' + tt("flowReset") + '</button><span class="small">' +
      tt("codeLine", { n: dbg.line + 1, total: total }) + "</span></div></figure>";
  }

  function renderBlocks(blocks) {
    return blocks.map((block) => {
      if (block.type === "p") return "<p>" + esc(block.text) + "</p>";
      if (block.type === "h") return "<h3>" + esc(block.text) + "</h3>";
      if (block.type === "ul") return "<ul>" + block.items.map((item) => "<li>" + esc(item) + "</li>").join("") + "</ul>";
      if (block.type === "callout") {
        return '<div class="callout ' + esc(block.tone || "") + '"><strong>' + esc(block.title) + "</strong>" + esc(block.text) + "</div>";
      }
      if (block.type === "scenario") {
        const label = block.tone === "bad" ? tt("goesBadly") : tt("goesWell");
        return '<div class="scenario ' + esc(block.tone || "good") + '"><span>' + label + "</span><strong>" + esc(block.title) + "</strong><p>" + esc(block.text) + "</p></div>";
      }
      if (block.type === "code") {
        return (block.label ? '<p class="small muted">' + esc(block.label) + "</p>" : "") + "<pre>" + esc(block.code) + "</pre>";
      }
      if (block.type === "table") {
        const head = "<tr>" + block.headers.map((cell) => "<th>" + esc(cell) + "</th>").join("") + "</tr>";
        const body = block.rows.map((row) => "<tr>" + row.map((cell) => "<td>" + esc(cell) + "</td>").join("") + "</tr>").join("");
        return "<table>" + head + body + "</table>";
      }
      return "";
    }).join("");
  }

  function exampleBox(item) {
    const example = C.examples && C.examples[item.id];
    if (!example) return "";
    const link = example.connect
      ? '<p class="example-link"><b>' + tt("connects") + "</b> " + esc(example.connect) + "</p>"
      : "";
    return '<div class="example"><span>' + tt("example") + "</span><strong>" + esc(example.title) + "</strong><p>" + esc(example.text) + "</p>" + link + "</div>";
  }

  function renderLesson() {
    const item = lesson(parseRoute().arg);
    if (!item) {
      shell(t("kind_lesson"), "<h1>" + tt("missingLesson") + "</h1>");
      return;
    }
    const index = C.lessons.findIndex((row) => row.id === item.id);
    const prev = C.lessons[index - 1];
    const next = C.lessons[index + 1];
    const d = domain(item.domain);
    const checks = C.questions.filter((q) => q.lesson === item.id).length;
    const studied = Boolean(state.lessons[item.id]);
    const markLabel = studied ? '<span class="check" aria-hidden="true">✓</span>' + tt("studied") : tt("markStudied");
    const markClass = studied ? "btn good" : "btn secondary";
    const introCount = item.blocks.findIndex((block) => block.type !== "p");
    const split = introCount === -1 ? item.blocks.length : introCount;
    const sections = sectionMinutes(item.minutes);
    const trace = C.traces && C.traces[item.id] ? renderTrace(C.traces[item.id], item.id) : "";
    const debug = renderDebug(item.id);
    const flow = renderFlowTabs(trace, debug, sections[1], item.id);
    const steps = '<ol class="lesson-steps">' + sections.map((section) => "<li>" + raw(section.short) + " <b>" + tt("minutes", { n: section.minutes }) + "</b></li>").join("") + "</ol>";
    const pace = studyPace();
    const breakdown = sections.map((section) => raw(section.short) + " " + tt("minutes", { n: section.minutes })).join(" · ");
    shell(
      tx(item.title),
      '<p class="kicker">' + esc(d.name) + " · " + tt("minutes", { n: item.minutes }) + "</p><h1>" +
        esc(item.id) + " · " + esc(item.title) + '</h1>' + sectionMeter(item) + steps + '<div class="prose">' +
        '<div class="goals"><strong>' + tt("goals") + "</strong><ul>" + item.objectives.map((row) => "<li>" + esc(row) + "</li>").join("") + "</ul></div>" +
        stepTitle(1, sections[0]) +
        renderBlocks(item.blocks.slice(0, split)) +
        exampleBox(item) +
        termsBox(item) +
        flow +
        stepTitle(3, sections[2]) +
        renderBlocks(item.blocks.slice(split)) +
        '</div>' + renderBridge(item, sections[3]) + renderLessonCheck(item, sections[4]) +
        '<section class="pace"><p class="kicker">' + tt("secCaseShort") + '</p><div class="pace-nums"><div><b>' + tt("minutes", { n: item.minutes }) +
        '</b><span>' + tt("thisLesson") + '</span></div><div><b>' + formatStudy(pace.done) +
        '</b><span>' + tt("courseSoFar") + '</span></div><div><b>' + formatStudy(pace.left) +
        '</b><span>' + tt("stillLeft") + '</span></div></div><p class="small muted">' + tt("lessonSum", { breakdown: breakdown, total: formatStudy(pace.total) }) + "</p></section>" +
        '<div class="row" style="margin-top:18px"><button class="' + markClass + '" data-act="mark" data-id="' + item.id + '" aria-pressed="' + (studied ? "true" : "false") + '">' + markLabel + '</button><button class="btn secondary" data-act="check-lesson" data-id="' + item.id + '">' + tt("repeatSet", { n: checks }) + '</button></div><div class="spread" style="margin-top:22px"><span>' +
        (prev ? '<a href="#/leccion/' + prev.id + '">← ' + esc(prev.id) + "</a>" : "") +
        "</span><span>" + (next ? '<a href="#/leccion/' + next.id + '">' + esc(next.id) + " →</a>" : "") + "</span></div>"
    );
  }

  function lessonText(item) {
    const parts = [item.title].concat(item.objectives);
    item.blocks.forEach((block) => {
      if (block.text) parts.push(block.text);
      if (block.title) parts.push(block.title);
      if (block.items) parts.push(block.items.join(" "));
      if (block.code) parts.push(block.code);
      if (block.rows) parts.push(block.rows.map((row) => row.join(" ")).join(" "));
    });
    return parts.join(" ").toLowerCase();
  }

  function termsBox(item) {
    const text = lessonText(item);
    const rows = C.glossary.filter((row) => row[0].split(" / ").some((name) => {
      const key = name.replace(/\s*<[^>]+>/, "").trim().toLowerCase();
      return key.length > 2 && text.includes(key);
    }));
    if (!rows.length) return "";
    return '<details class="terms"><summary>' + tt("termsSummary", { n: rows.length }) + "</summary><dl>" +
      rows.map((row) => "<dt>" + esc(row[0]) + "</dt><dd>" + esc(row[1]) + "</dd>").join("") + "</dl></details>";
  }

  function renderBridge(item, section) {
    const bridge = C.bridges && C.bridges[item.id];
    if (!bridge) return "";
    const beats = bridge.beats.map((text) => "<li>" + esc(text) + "</li>").join("");
    const links = (bridge.links || []).map((link) => {
      const target = lesson(link.id);
      const title = target ? target.title : "";
      return '<a class="bridge-link" href="#/leccion/' + link.id + '"><b>' + esc(link.id) + " · " + esc(title) + "</b><span>" + esc(link.text) + "</span></a>";
    }).join("");
    const tail = links
      ? '<div class="bridge-links"><p class="bridge-links-title">' + tt("howItConnects") + "</p>" + links + "</div>"
      : '<p class="bridge-base">' + esc(bridge.base || "") + "</p>";
    return '<section class="bridge">' + stepTitle(4, section) + '<p class="small muted">' + tt("bridgeIntro") + '</p><article class="bridge-card"><p class="kicker">' + tt("theCase") + "</p><h4>" +
      esc(bridge.title) + '</h4><ol class="bridge-beats">' + beats + '</ol><p class="bridge-now"><strong>' + tt("thisLessonBit") + "</strong>" + esc(bridge.now) + "</p></article>" + tail + "</section>";
  }

  function lessonCheckState(lessonId) {
    if (!ui.check || ui.check.lesson !== lessonId) {
      const picked = {};
      const shown = {};
      const confidence = {};
      const notes = {};
      const saved = state.answers || {};
      C.questions.filter((q) => q.lesson === lessonId).forEach((q) => {
        const row = saved[q.id];
        if (row && Array.isArray(row.picked) && row.picked.length) {
          picked[q.id] = row.picked.slice();
          shown[q.id] = true;
          confidence[q.id] = row.confidence || "";
        }
        if (state.notes && state.notes[q.id]) notes[q.id] = state.notes[q.id];
      });
      ui.check = { lesson: lessonId, picked: picked, shown: shown, confidence: confidence, notes: notes };
    }
    ui.check.confidence = ui.check.confidence || {};
    ui.check.notes = ui.check.notes || {};
    return ui.check;
  }

  function renderLessonCheck(item, section) {
    const questions = C.questions.filter((q) => q.lesson === item.id);
    if (!questions.length) return "";
    const check = lessonCheckState(item.id);
    const answered = questions.filter((q) => check.shown[q.id]);
    const right = answered.filter((q) => grade(q, check.picked[q.id] || [])).length;
    const cards = questions.map((q, n) => {
      const picked = check.picked[q.id] || [];
      const shown = Boolean(check.shown[q.id]);
      const choices = renderChoices(q, picked, shown, "lc-pick");
      const level = check.confidence[q.id] || "";
      const wrote = (check.notes[q.id] || "").trim();
      const guessedRight = shown && grade(q, picked) && level === "adivino";
      const verdict = shown
        ? '<div class="callout ' + (grade(q, picked) && !guessedRight ? "ok" : "trampa") + '"><strong>' +
          tt(guessedRight ? "guessedRight" : grade(q, picked) ? "correctWhy" : "wrongWhy") +
          "</strong>" + (guessedRight ? tt("guessedStays") : "") + esc(q.explain) +
          (q.trap ? "<br><br><strong>" + tt("tempting") + "</strong>" + esc(q.trap) : "") + "</div>" +
          (wrote ? '<p class="small"><strong>' + tt("youWrote") + "</strong>" + raw(wrote) + "</p>" : "")
        : confidenceControls(level, "lc-conf", q.id) + whyField(check.notes[q.id] || "", 'data-note="lc" data-q="' + q.id + '"') +
          '<button class="btn" data-act="lc-reveal" data-q="' + q.id + '"' + (picked.length && level ? "" : " disabled") + ">" + tt("answer") + "</button>" +
          (picked.length && !level ? '<p class="small muted">' + tt("needLevel") + "</p>" : "");
      return '<article class="lc-card"><p class="kicker">' + tt("qProgress", { n: n + 1, total: questions.length, mode: q.type === "multi" ? t("chooseN", { n: q.pick }) : t("oneAnswer") }) +
        '</p><p class="lc-stem">' + esc(q.stem) + "</p>" + choices + verdict + "</article>";
    }).join("");
    const score = answered.length
      ? '<p class="lc-score">' + tt("scoreOf", { right: right, answered: answered.length }) + (answered.length === questions.length ? tt(right === questions.length ? "mastered" : "reread") : "") +
        (answered.length ? ' <button class="btn secondary" data-act="lc-reset">' + tt("startOver") + "</button>" : "") + "</p>"
      : "";
    const heading = section ? stepTitle(5, section) : '<h3 class="step-title"><span>5</span>' + tt("secCheck") + "</h3>";
    return '<section class="lesson-check">' + heading + '<p class="small muted">' + tt("checkIntro") + "</p>" +
      cards + score + "</section>";
  }

  function refreshMissCount() {
    const link = app.querySelector('a[href="#/fallos"]');
    if (link) link.innerHTML = tt("navMisses") + missBadgeHtml();
  }

  function refreshLessonCheck() {
    refreshMissCount();
    const section = app.querySelector(".lesson-check");
    const item = lesson(parseRoute().arg);
    if (!section || !item) {
      render();
      return;
    }
    section.outerHTML = renderLessonCheck(item, sectionMinutes(item.minutes)[4]);
  }

  function rebuildQueue() {
    let cards = allCards();
    if (ui.deck === "due") cards = cards.filter(cardDue);
    else if (ui.deck.startsWith("d")) cards = cards.filter((card) => card.domain === ui.deck);
    else if (ui.deck === "dist") cards = cards.filter((card) => card.id.startsWith("dist-"));
    cardQueue = shuffle(cards);
    cardBack = false;
  }

  function renderCards() {
    if (!cardQueue.length) rebuildQueue();
    const chips = [
      ["due", tt("forToday")],
      ["all", tt("allCards")],
      ["dist", tt("distinctions")],
    ].concat(C.domains.map((item) => [item.id, item.n]));
    const chipHtml = chips.map(([id, label]) => '<button class="chip' + (ui.deck === id ? " active" : "") + '" data-act="deck" data-id="' + id + '">' + label + "</button>").join("");
    const card = cardQueue[0];
    let face = '<div class="panel"><h2>' + tt("emptyDeckTitle") + "</h2><p>" + tt("emptyDeckBody") + "</p></div>";
    if (card) {
      face =
        '<div class="flash" data-act="flip"><div><p class="kicker">' + tt(cardBack ? "answerFace" : "questionFace") + " · " + tt("inDeck", { n: cardQueue.length }) + '</p><div class="' +
        (cardBack ? "back" : "face") + '">' + esc(cardBack ? card.back : card.front) + '</div></div><p class="small muted">' + tt("flipHelp") + '</p></div><div class="row flash-actions"><button class="btn bad" data-act="grade" data-id="again">' + tt("again") + '</button><button class="btn" data-act="grade" data-id="good">' + tt("good") + '</button><button class="btn good" data-act="grade" data-id="easy">' + tt("easy") + "</button></div>";
    }
    shell(t("navCards"), '<p class="kicker">' + tt("distKicker") + "</p><h1>" + tt("navCards") + '</h1><div class="row" style="margin-bottom:14px">' + chipHtml + '</div><div class="flash-wrap">' + face + "</div>");
  }

  function scheduleCard(id, kind) {
    const record = state.cards[id] || { ease: 2.3, interval: 0, reps: 0, due: todayKey() };
    if (kind === "again") {
      record.reps = 0;
      record.interval = 0;
      record.ease = Math.max(1.3, record.ease - 0.2);
      record.due = todayKey();
    } else if (kind === "good") {
      record.reps += 1;
      record.interval = record.reps === 1 ? 1 : record.reps === 2 ? 3 : Math.max(1, Math.round(record.interval * record.ease));
      record.due = addDays(record.interval);
    } else {
      record.reps += 1;
      record.interval = Math.max(4, Math.round((record.interval || 1) * record.ease * 1.3));
      record.due = addDays(record.interval);
    }
    state.cards[id] = record;
  }

  function gradeCard(kind) {
    const card = cardQueue[0];
    if (!card) return;
    scheduleCard(card.id, kind);
    if (kind === "again") cardQueue.push(cardQueue.shift());
    else cardQueue.shift();
    saveState();
    cardBack = false;
    render();
  }

  function renderPractice() {
    const route = parseRoute();
    if (route.arg === "examen") {
      renderQuiz();
      return;
    }
    const options = '<option value="all">' + tt("allDomains") + "</option>" + C.domains.map((item) => '<option value="' + item.id + '"' + (ui.practiceDomain === item.id ? " selected" : "") + ">" + esc(item.name) + "</option>").join("");
    shell(
      t("practiceTitle"),
      '<p class="kicker">' + tt("practiceKicker") + "</p><h1>" + tt("practiceTitle") + '</h1><p class="lede">' + tt("practiceLede") + '</p><div class="panel"><label>' + tt("domainLabel") + '<br><select id="p-domain">' +
        options +
        '</select></label><label style="display:block;margin-top:10px">' + tt("countLabel") + '<br><select id="p-count">' +
        ["5", "10", "20"].map((n) => '<option' + (ui.practiceCount === n ? " selected" : "") + ">" + n + "</option>").join("") +
        '</select></label><label style="display:block;margin-top:10px">' + tt("modeLabel") + '<br><select id="p-mode"><option value="study"' +
        (ui.practiceMode === "study" ? " selected" : "") + ">" + tt("studyMode") + '</option><option value="exam"' +
        (ui.practiceMode === "exam" ? " selected" : "") + ">" + tt("examMode") + '</option></select></label><div class="row" style="margin-top:14px"><button class="btn" data-act="start-practice">' + tt("start") + "</button></div></div>"
    );
  }

  function renderMockHome() {
    const counts = C.domains.map((item) => "<li>" + tt("mockItem", { name: tx(item.name), n: item.mock, weight: item.weight }) + "</li>").join("");
    shell(
      t("mockTitle"),
      '<p class="kicker">' + tt("mockKicker") + "</p><h1>" + tt("mockTitle") + '</h1><p class="lede">' + tt("mockLede") + "</p><ul>" +
        counts +
        '</ul><button class="btn" data-act="start-mock">' + tt("startMock") + '</button><p class="small muted">' + tt("mockStay") + "</p>"
    );
  }

  function healLive() {
    if (!live) return;
    live.confidence = live.confidence || {};
    live.notes = live.notes || {};
    live.flags = live.flags || {};
    live.answers = live.answers || {};
  }

  function renderQuiz() {
    if (!live) {
      shell(t("examMode"), "<h1>" + tt("noLive") + '</h1><a href="#/practica">' + tt("back") + "</a>");
      return;
    }
    healLive();
    const q = currentQuestion();
    if (!q) {
      finishLive();
      return;
    }
    const picked = live.picked || [];
    const locked = live.mode === "study" && live.revealed;
    const level = live.confidence[q.id] || "";
    const ready = picked.length > 0 && Boolean(level);
    const choices = renderChoices(q, picked, locked, "pick");
    const multi = q.type === "multi";
    const wrote = (live.notes[q.id] || "").trim();
    const guessedRight = locked && grade(q, picked) && level === "adivino";
    const explain = locked
      ? '<div class="callout ' + (guessedRight ? "trampa" : "") + '"><strong>' + tt(guessedRight ? "guessedQuiz" : "whyTitle") + "</strong>" +
        (guessedRight ? tt("guessedQuizNote") : "") + esc(q.explain) +
        (q.trap ? "<br><br><strong>" + tt("temptingInline") + "</strong> " + esc(q.trap) : "") + "</div>" +
        (wrote ? '<p class="small"><strong>' + tt("youWrote") + "</strong>" + raw(wrote) + "</p>" : "")
      : "";
    const beforeAnswer = !locked && live.mode === "study"
      ? confidenceControls(level, "conf") + whyField(live.notes[q.id] || "", 'data-note="quiz"') +
        (picked.length && !level ? '<p class="small muted">' + tt("needLevel") + "</p>" : "")
      : "";
    const examConfidence = live.mode === "exam"
      ? confidenceControls(level, "conf") + (picked.length && !level ? '<p class="small muted">' + tt("needLevelNext") + "</p>" : "")
      : "";
    const grid = live.questionIds.map((id, index) => {
      const flagged = live.flags[id] ? " flagged" : "";
      const answered = live.answers[id] && live.answers[id].length ? " answered" : "";
      const on = index === live.index ? " on" : "";
      return '<button class="' + (on + answered + flagged).trim() + '" data-act="goto" data-index="' + index + '">' + (index + 1) + "</button>";
    }).join("");
    const timer = live.deadline
      ? '<div class="timer' + (live.deadline - Date.now() < 600000 ? " low" : "") + '" data-timer>' + formatLeft(live.deadline - Date.now()) + "</div>"
      : '<div class="muted">' + tt("qCounter", { n: live.index + 1, total: live.questionIds.length }) + "</div>";
    const d = domain(q.domain);
    shell(
      t("practiceTitle"),
      '<div class="grid two quiz-board"><article><div class="spread"><div class="q-meta"><span class="tag">' + esc(d.n) + " " + esc(d.name) + '</span><span class="tag">' +
        tt(multi ? "chooseTag" : "oneTag", { n: q.pick }) + "</span>" +
        (live.flags[q.id] ? '<span class="tag">' + tt("flagged") + "</span>" : "") +
        '</div>' + timer + '</div><h2 style="font-family:Segoe UI,sans-serif;font-size:22px;letter-spacing:0">' +
        esc(q.stem) + "</h2>" + choices + explain + beforeAnswer + examConfidence +
        '<div class="row" style="margin-top:8px"><button class="btn secondary" data-act="flag">' + tt("flag") + "</button>" +
        (live.mode === "study" && !live.revealed ? '<button class="btn" data-act="reveal"' + (ready ? "" : " disabled") + ">" + tt("answer") + "</button>" : "") +
        (live.mode === "exam" || live.revealed ? '<button class="btn" data-act="next"' + (live.mode === "exam" && picked.length && !level ? " disabled" : "") + ">" + tt("next") + "</button>" : "") +
        '<button class="btn secondary" data-act="finish">' + tt("submit") + '</button></div></article><aside class="panel"><p class="kicker">' + tt("navLabel") + '</p><div class="q-grid">' +
        grid + "</div></aside></div>",
      true
    );
  }

  function renderResult() {
    const record = state.history.find((item) => item.id === parseRoute().arg) || state.history[0];
    if (!record) {
      shell(t("seeResult"), "<h1>" + tt("noResults") + "</h1>");
      return;
    }
    const percent = Math.round((100 * record.correct) / record.total);
    const bars = C.domains.map((item) => {
      const row = record.byDomain[item.id] || { correct: 0, total: 0 };
      const pct = row.total ? Math.round((100 * row.correct) / row.total) : 0;
      return "<p><strong>" + esc(item.name) + "</strong> " + row.correct + "/" + row.total + " · " + pct + '%</p><div class="bar"><span style="width:' + pct + "%;background:" + domainStripe(item.id) + '"></span></div>';
    }).join("");
    const wrong = record.questionIds.filter((id) => question(id) && !grade(question(id), record.answers[id]));
    const guessed = record.questionIds.filter((id) => question(id) && (record.confidence || {})[id] === "adivino" && grade(question(id), record.answers[id]));
    const reviewCard = (id) => {
      const q = question(id);
      const chosen = (record.answers[id] || []).map((index) => q.choices[index]).join(" · ") || t("noAnswer");
      const right = q.answer.map((index) => q.choices[index]).join(" · ");
      const note = String(((record.notes || {})[id] || (state.notes || {})[id] || "")).trim();
      const level = (record.confidence || {})[id];
      const marked = level === "se" ? tt("markedKnown") : level === "creo" ? tt("markedBelieved") : level === "adivino" ? tt("markedGuessed") : "";
      return '<article class="panel" style="margin:10px 0"><p class="small muted">' + esc(lesson(q.lesson).id) + " · " + esc(lesson(q.lesson).title) + '</p><p><strong>' + esc(q.stem) + "</strong></p><p>" + tt("youPicked", { text: chosen }) + "</p><p>" + tt("rightAnswer", { text: right }) + "</p>" +
        (marked ? "<p>" + marked + "</p>" : "") +
        (note ? "<p><strong>" + tt("youWrote") + "</strong>" + raw(note) + "</p>" : "") +
        "<p>" + esc(q.explain) + '</p><p><a href="#/leccion/' + q.lesson + '">' + tt("backLesson") + "</a></p></article>";
    };
    const review = wrong.map(reviewCard).join("");
    const guessReview = guessed.map(reviewCard).join("");
    shell(
      "Resultado",
      '<p class="kicker">' + tt("kind_" + record.kind) + "</p><h1>" + record.correct + " / " + record.total + " · " + percent + '%</h1><p class="lede">' +
        raw(advice(percent, record.byDomain)) + "</p>" + confidenceLine(record) + '<p class="small muted">' + tt("notOfficial") + "</p>" +
        bars + '<h2 style="margin-top:28px">' + tt("missesHeading") + "</h2>" + (review || "<p>" + tt("noneSet") + "</p>") +
        (guessReview ? '<h2 style="margin-top:28px">' + tt("guessedHeading") + "</h2><p>" + tt("guessedBody") + "</p>" + guessReview : ""),
      true
    );
  }

  function confidenceLine(record) {
    const conf = record.confidence || {};
    const right = record.questionIds.filter((id) => question(id) && grade(question(id), record.answers[id]) && conf[id]);
    if (!right.length) return "";
    const count = (level) => right.filter((id) => conf[id] === level).length;
    const parts = [];
    const known = count("se");
    const believed = count("creo");
    const guessed = count("adivino");
    if (known) parts.push(t(known === 1 ? "knownOne" : "knownMany", { n: known }));
    if (believed) parts.push(t(believed === 1 ? "believedOne" : "believedMany", { n: believed }));
    if (guessed) parts.push(t(guessed === 1 ? "guessedOne" : "guessedMany", { n: guessed }));
    const list = parts.length < 2 ? parts.join("") : parts.slice(0, -1).join(", ") + t("andJoin") + parts[parts.length - 1];
    let text = t("confLead", { list: list });
    if (guessed) text += t(guessed === 1 ? "guessedBackOne" : "guessedBackMany");
    return "<p>" + raw(text) + "</p>";
  }

  function renderScenarios() {
    const route = parseRoute();
    if (route.arg) {
      const item = C.scenarios.find((row) => row.id === route.arg);
      if (!item) {
        shell(t("navScenarios"), "<h1>" + tt("notThere") + "</h1>");
        return;
      }
      const rows = item.decisions.map((row) => '<article class="panel" style="margin:10px 0"><p class="small"><a href="#/leccion/' + row.lesson + '">' + tt("lessonLink", { id: row.lesson }) + "</a></p><h3>" + esc(row.q) + "</h3><p>" + esc(row.a) + "</p></article>").join("");
      shell(t("navScenarios"), '<p class="kicker">' + tt("studyScenario") + "</p><h1>" + esc(item.title) + '</h1><p class="lede">' + esc(item.brief) + '</p>' + rows + '<p><a href="#/escenarios">' + tt("allScenarios") + "</a></p>");
      return;
    }
    const cards = C.scenarios.map((item) => '<a class="card" href="#/escenarios/' + item.id + '"><p class="kicker">' + item.domains.map((id) => domain(id).n).join(" · ") + "</p><h3>" + esc(item.title) + "</h3><p>" + esc(item.brief) + "</p></a>").join("");
    shell(t("navScenarios"), '<p class="kicker">' + tt("scenariosKicker") + "</p><h1>" + tt("scenariosTitle") + '</h1><p class="lede">' + tt("scenariosLede") + '</p><div class="grid cards">' + cards + "</div>", true);
  }

  function renderMissCard(id, open) {
    const q = question(id);
    const row = state.misses[id];
    const item = lesson(q.lesson);
    const note = String((state.notes || {})[id] || "").trim();
    const head = '<article class="panel miss' + (open ? "" : " later") + '"><p class="small muted"><a href="#/leccion/' + esc(q.lesson) + '">' + esc(item.id + " · " + tx(item.title)) + "</a> · " + raw(missStatus(row)) + " · " + raw(missPace(row)) + "</p><p><strong>" + esc(q.stem) + "</strong></p>";
    if (!open) return head + "</article>";
    const right = q.answer.map((index) => q.choices[index]).join(" · ");
    return head + "<p>" + tt("answerWord", { text: right }) + "</p>" +
      (note ? "<p><strong>" + tt("youWrote") + "</strong>" + raw(note) + "</p>" : "") +
      "<p>" + esc(q.explain) + "</p>" +
      (q.trap ? "<p><strong>" + tt("temptingDot") + "</strong> " + esc(q.trap) + "</p>" : "") +
      '<button class="btn secondary" data-act="miss-dismiss" data-id="' + esc(id) + '">' + tt("gotIt") + "</button></article>";
  }

  function renderMisses() {
    const due = dueMisses().sort(byLessonOrder);
    const later = pendingMisses().filter((id) => due.indexOf(id) === -1).sort(byLessonOrder);
    if (!due.length && !later.length) {
      shell(t("navMisses"), '<p class="kicker">' + tt("distKicker") + "</p><h1>" + tt("navMisses") + '</h1><div class="panel"><h2>' + tt("missesEmptyTitle") + "</h2><p>" + tt("missesEmptyBody") + "</p></div>", true);
      return;
    }
    const review = due.length
      ? '<div class="row" style="margin-bottom:14px"><button class="btn" data-act="miss-review">' + tt(due.length === 1 ? "reviewOne" : "reviewMany", { n: due.length }) + "</button></div>" + due.map((id) => renderMissCard(id, true)).join("")
      : '<div class="panel"><h2>' + tt("nothingToday") + "</h2><p>" + tt("nextReturns", { day: formatDay(later.map((id) => state.misses[id].due).sort()[0]) }) + "</p></div>";
    const waiting = later.length
      ? '<h2 style="margin-top:28px">' + tt("laterTitle") + '</h2><p class="muted">' + tt("laterNote") + "</p>" + later.map((id) => renderMissCard(id, false)).join("")
      : "";
    shell(
      t("navMisses"),
      '<p class="kicker">' + tt("missesKicker", { due: due.length, later: later.length }) + "</p><h1>" + tt("navMisses") + '</h1><p class="lede">' + tt("missesLede") + "</p>" + review + waiting,
      true
    );
  }

  const MAP_LEFT = 190;
  const MAP_TOP = 44;
  const MAP_COLUMN = 136;
  const MAP_ROW = 130;
  const MAP_HALF_WIDTH = 62;
  const MAP_HALF_HEIGHT = 27;

  function mapCenter(item) {
    const row = C.domains.findIndex((d) => d.id === item.domain);
    const col = C.lessons.filter((other) => other.domain === item.domain).indexOf(item);
    return { x: MAP_LEFT + col * MAP_COLUMN + MAP_HALF_WIDTH, y: MAP_TOP + row * MAP_ROW + MAP_HALF_HEIGHT };
  }

  function mapLinks() {
    return C.lessons.flatMap((item) => ((C.bridges[item.id] && C.bridges[item.id].links) || []).map((link) => ({ from: link.id, to: item.id, text: link.text })));
  }

  // Cuts a segment at the node border so arrows touch the box instead of hiding under it.
  function clipToBox(center, dx, dy, length) {
    const ux = dx / length;
    const uy = dy / length;
    const t = Math.min(
      Math.abs(ux) > 0.0001 ? MAP_HALF_WIDTH / Math.abs(ux) : Infinity,
      Math.abs(uy) > 0.0001 ? MAP_HALF_HEIGHT / Math.abs(uy) : Infinity
    );
    return { x: center.x + ux * t, y: center.y + uy * t, ux, uy };
  }

  function edgePath(from, to) {
    const a = mapCenter(lesson(from));
    const b = mapCenter(lesson(to));
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || 1;
    const start = clipToBox(a, dx, dy, length);
    const end = clipToBox(b, -dx, -dy, length);
    const bend = Math.min(56, length * 0.16);
    const cx = (start.x + end.x) / 2 - (dy / length) * bend;
    const cy = (start.y + end.y) / 2 + (dx / length) * bend;
    return "M" + start.x.toFixed(1) + " " + start.y.toFixed(1) + " Q" + cx.toFixed(1) + " " + cy.toFixed(1) + " " + end.x.toFixed(1) + " " + end.y.toFixed(1);
  }

  function wrapLabel(text, width, maxLines) {
    const lines = [];
    let line = "";
    text.split(" ").forEach((word) => {
      const next = line ? line + " " + word : word;
      if (next.length > width && line) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    });
    if (line) lines.push(line);
    if (lines.length > maxLines) {
      lines.length = maxLines;
      lines[maxLines - 1] = lines[maxLines - 1].slice(0, width - 1) + "…";
    }
    return lines;
  }

  function mapSvg(selected) {
    const links = mapLinks();
    const linked = new Set();
    links.forEach((link) => {
      if (link.from === selected) linked.add(link.to);
      if (link.to === selected) linked.add(link.from);
    });
    const lanes = C.domains.map((d, row) =>
      wrapLabel(d.name, 20, 2).map((text, line) => '<text class="lane" x="14" y="' + (MAP_TOP + row * MAP_ROW + 22 + line * 16) + '">' + esc(text) + "</text>").join("")
    ).join("");
    const edges = links.map((link) => {
      const hot = selected && (link.from === selected || link.to === selected);
      return '<path class="edge' + (hot ? " hot" : "") + '" d="' + edgePath(link.from, link.to) + '" marker-end="url(#arrow)"><title>' + esc(link.from + " → " + link.to + ": " + link.text) + "</title></path>";
    }).join("");
    const nodes = C.lessons.map((item) => {
      const c = mapCenter(item);
      const x = c.x - MAP_HALF_WIDTH;
      const y = c.y - MAP_HALF_HEIGHT;
      const cls = "node" + (item.id === selected ? " sel" : "") + (linked.has(item.id) ? " linked" : "");
      const titleLines = wrapLabel(tx(item.title), 19, 2).map((text, line) => '<text class="t" x="' + (x + 12) + '" y="' + (y + 31 + line * 13) + '">' + raw(text) + "</text>").join("");
      return '<a href="#/mapa/' + esc(item.id) + '"><g class="' + cls + '"><rect x="' + x + '" y="' + y + '" width="' + MAP_HALF_WIDTH * 2 + '" height="' + MAP_HALF_HEIGHT * 2 +
        '" rx="10"/><rect class="stripe" x="' + x + '" y="' + y + '" width="5" height="' + MAP_HALF_HEIGHT * 2 + '" rx="2" style="fill:var(--' + item.domain + ')"/><text class="id" x="' + (x + 12) + '" y="' + (y + 16) + '">' + esc(item.id) + "</text>" + titleLines + "</g></a>";
    }).join("");
    return '<svg class="map' + (selected ? " focused" : "") + '" viewBox="0 0 1120 660" role="img" aria-label="' + tt("mapAria") + '"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--accent)"/></marker></defs>' +
      lanes + edges + nodes + "</svg>";
  }

  function mapDetail(selected) {
    const item = lesson(selected);
    if (!item) return '<p class="small muted">' + tt("mapPick") + "</p>";
    const own = ((C.bridges[item.id] && C.bridges[item.id].links) || []).map((link) => {
      const source = lesson(link.id);
      return "<li><a href=\"#/mapa/" + esc(link.id) + '"><strong>' + esc(source.id) + " · " + esc(source.title) + "</strong></a><br>" + esc(link.text) + "</li>";
    }).join("");
    const later = mapLinks().filter((link) => link.from === item.id).map((link) => {
      const target = lesson(link.to);
      return "<li><a href=\"#/mapa/" + esc(link.to) + '"><strong>' + esc(target.id) + " · " + esc(target.title) + "</strong></a><br>" + esc(link.text) + "</li>";
    }).join("");
    return '<article class="panel map-detail"><p class="kicker">' + esc(item.id) + " · " + esc(domain(item.domain).name) + "</p><h2>" + esc(item.title) + '</h2><div class="grid two"><div><h3>' + tt("restsOn") + "</h3>" +
      (own ? "<ul>" + own + "</ul>" : '<p class="muted">' + tt("mapBase") + "</p>") +
      "</div><div><h3>" + tt("usedLater") + "</h3>" + (later ? "<ul>" + later + "</ul>" : '<p class="muted">' + tt("mapLaterNone") + "</p>") +
      '</div></div><p><a class="btn" href="#/leccion/' + esc(item.id) + '">' + tt("openLesson") + "</a></p></article>";
  }

  function mapList(selected) {
    return C.domains.map((item) => {
      const rows = C.lessons.filter((lessonItem) => lessonItem.domain === item.id).map((lessonItem) => {
        const on = lessonItem.id === selected ? " on" : "";
        return '<a class="map-item' + on + '" href="#/mapa/' + esc(lessonItem.id) + '"><i style="background:' + domainStripe(lessonItem.domain) + '"></i><b>' + esc(lessonItem.id) + "</b><span>" + esc(lessonItem.title) + "</span></a>";
      }).join("");
      return '<section class="map-group"><p class="kicker">' + esc(item.name) + '</p><div class="map-items">' + rows + "</div></section>";
    }).join("");
  }

  function renderMap() {
    const selected = parseRoute().arg;
    shell(
      t("navMap"),
      '<p class="kicker">' + tt("mapKicker") + "</p><h1>" + tt("mapTitle") + '</h1><p class="lede">' + tt("mapLede") + '</p><div class="map-wrap">' +
        mapSvg(selected) + '</div><div class="map-list">' + mapList(selected) + "</div>" + mapDetail(selected),
      true
    );
  }

  function todayPairIndexes() {
    const lapsed = [];
    const fresh = [];
    C.distinctions.forEach((_, index) => {
      const id = "dist-" + index;
      if (!cardDue({ id })) return;
      (state.cards[id] ? lapsed : fresh).push(index);
    });
    return lapsed.concat(shuffle(fresh).slice(0, Math.max(0, 8 - lapsed.length)));
  }

  function renderDistinctions() {
    const due = todayPairIndexes().length;
    const rows = C.distinctions.map((row) => "<tr><td><strong>" + esc(row[0]) + "</strong></td><td><strong>" + esc(row[1]) + "</strong></td><td>" + esc(row[2]) + "</td></tr>").join("");
    const cards = C.distinctions.map((row) => '<article class="dist-card"><b>' + esc(row[0]) + "</b><span>" + tt("versus") + "</span><b>" + esc(row[1]) + "</b><p>" + esc(row[2]) + "</p></article>").join("");
    shell(
      t("distinctions"),
      '<p class="kicker">' + tt("distKicker") + "</p><h1>" + tt("distTitle") + "</h1><p>" + tt("distLede") + '</p><p><a class="btn" href="#/pares">' + tt("linkPairs") + '</a> <span class="small muted">' + (due ? tt("duePairs", { n: due, total: C.distinctions.length }) : tt("noneDue")) + '</span></p><div class="dist-cards">' + cards + '</div><table class="dist-table"><tr><th>' + tt("colThis") + "</th><th>" + tt("colNot") + "</th><th>" + tt("colRule") + "</th></tr>" + rows + "</table>",
      true
    );
  }

  function startPairs(all) {
    const due = todayPairIndexes();
    const every = C.distinctions.map((_, index) => index);
    const queue = all ? shuffle(every) : due.length ? shuffle(due) : shuffle(every).slice(0, 8);
    pair = { queue, free: Boolean(all) || !due.length, revealed: false, note: "", done: 0, total: queue.length };
  }

  function renderPairs() {
    if (!pair) startPairs(false);
    const current = pair.queue[0];
    if (current === undefined) {
      shell(
        t("linkPairs"),
        '<p class="kicker">' + tt("distinctions") + "</p><h1>" + tt("pairsDone") + '</h1><p class="lede">' + tt("pairsDoneLede", { n: pair.done }) + '</p><div class="row"><a class="btn secondary" href="#/distinciones">' + tt("seeTable") + '</a><button class="btn" data-act="pair-restart">' + tt("anotherSet") + "</button></div>"
      );
      return;
    }
    const row = C.distinctions[current];
    const body = pair.revealed
      ? '<p class="small"><strong>' + tt("youWrote") + "</strong>" + (pair.note.trim() ? raw(pair.note) : tt("nothingYet")) + '</p><div class="callout"><strong>' + tt("criterion") + "</strong>" + esc(row[2]) + '</div><p class="small muted">' + tt("gradeHelp") + '</p><div class="row"><button class="btn good" data-act="pair-grade" data-id="easy">' + tt("hadIt") + '</button><button class="btn" data-act="pair-grade" data-id="good">' + tt("partial") + '</button><button class="btn bad" data-act="pair-grade" data-id="again">' + tt("didnt") + "</button></div>"
      : whyField(pair.note, 'data-note="pair"', t("pairWhyPrompt"), t("pairWhyPlaceholder")) + '<button class="btn" data-act="pair-reveal">' + tt("seeCriterion") + "</button>";
    shell(
      t("linkPairs"),
      '<p class="kicker">' + tt("pairKicker", { n: pair.done + 1, total: pair.total, tail: t(pair.free ? "freeTail" : "todayTail") }) + "</p><h1>" + tt("pairTitle") + '</h1><div class="pair"><b>' + esc(row[0]) + '</b><span class="vs">' + tt("versus") + "</span><b>" + esc(row[1]) + "</b></div>" + body +
        '<p class="small" style="margin-top:18px"><button class="btn secondary" data-act="pair-all">' + tt("practiceAll") + '</button> <a href="#/distinciones">' + tt("seeTable") + "</a></p>"
    );
  }

  function renderGlossary() {
    const query = ui.q.trim().toLowerCase();
    const rows = C.glossary
      .filter((row) => !query || (row[0] + " " + row[1] + " " + tx(row[0]) + " " + tx(row[1])).toLowerCase().includes(query))
      .map((row) => "<tr><th>" + esc(row[0]) + "</th><td>" + esc(row[1]) + "</td></tr>")
      .join("");
    shell(t("glossaryTitle"), '<p class="kicker">' + tt("glossaryKicker") + "</p><h1>" + tt("glossaryTitle") + '</h1><input class="search" placeholder="' + tt("searchTerm") + '" value="' + raw(ui.q) + '"><table>' + rows + "</table>", true);
  }

  function renderOut() {
    shell(
      t("outTitle"),
      '<p class="kicker">' + tt("outKicker") + "</p><h1>" + tt("outTitle") + "</h1><ul>" +
        C.outOfScope.map((item) => "<li>" + esc(item) + "</li>").join("") +
        "</ul><p>" + tt("outNote") + "</p>"
    );
  }

  function extraStudy() {
    const prep = C.prep.map((row) => "<li><strong>" + esc(row[0]) + ".</strong> " + esc(row[1]) + "</li>").join("");
    const drift = C.drift.map((row) => "<li><strong>" + esc(row[0]) + ".</strong> " + esc(row[1]) + "</li>").join("");
    const sources = C.sources.map((row) => '<li><a href="' + raw(row[1]) + '">' + esc(row[0]) + "</a>. " + esc(row[2]) + "</li>").join("");
    return '<h2 style="margin-top:28px">' + tt("prepTitle") + "</h2><ul>" + prep + '</ul><h2>' + tt("driftTitle") + '</h2><p class="small muted">' + tt("driftNote") + "</p><ul>" + drift + "</ul><h2>" + tt("sourcesTitle") + "</h2><ul>" + sources + "</ul>";
  }

  function samplesBlock() {
    const rows = C.samples.map((row) => "<li><strong>" + esc(row[0]) + ":</strong> " + esc(row[1]) + "</li>").join("");
    return '<h2 style="margin-top:28px">' + tt("samplesTitle") + '</h2><p class="small muted">' + tt("samplesNote") + "</p><ul>" + rows + "</ul>";
  }

  function renderLogistics() {
    const items = C.checklist.map((item) => {
      const on = state.checklist[item.id] ? " checked" : "";
      return '<label class="checkline"><input type="checkbox" data-act="check" data-id="' + item.id + '"' + on + '><span><strong>' + esc(item.title) + '</strong><br><span class="muted">' + esc(item.detail) + "</span></span></label>";
    }).join("");
    const facts = (pack().logisticsRows || []).map((row) => "<tr><td>" + raw(row[0]) + "</td><td>" + raw(row[1]) + "</td><td>" + raw(row[2]) + "</td></tr>").join("");
    const access = (pack().accessItems || []).map((item) => "<li>" + raw(item) + "</li>").join("");
    shell(
      t("logisticsTitle"),
      '<p class="kicker">' + tt("logisticsKicker") + "</p><h1>" + tt("logisticsTitle") + '</h1><div class="panel">' + items + '</div><h2 style="margin-top:28px">' + tt("factsTitle") + '</h2><table><tr><th>' + tt("colFact") + "</th><th>" + tt("colReported") + "</th><th>" + tt("colSource") + "</th></tr>" + facts + "</table>" + extraStudy() + samplesBlock() + "<h2>" + tt("accessTitle") + "</h2><ul>" + access + "</ul><h2>" + tt("mailTitle") + "</h2><p>" + tt("mailBody") + '</p><p><a href="https://claudecertificationguide.com/learn">' + tt("externalMap") + '</a> · <a href="https://anthropic-partners.skilljar.com/path/claude-architect">' + tt("skilljar") + '</a></p><p class="small muted">' + tt("skilljarNote") + '</p><button class="btn secondary" data-act="reset">' + tt("reset") + "</button>"
    );
  }

  function render() {
    const route = parseRoute();
    if (route.name === "inicio") renderHome();
    else if (route.name === "ruta") renderPath();
    else if (route.name === "leccion") renderLesson();
    else if (route.name === "tarjetas") renderCards();
    else if (route.name === "practica") renderPractice();
    else if (route.name === "simulacro" && route.arg === "examen") renderQuiz();
    else if (route.name === "simulacro") renderMockHome();
    else if (route.name === "resultado") renderResult();
    else if (route.name === "escenarios") renderScenarios();
    else if (route.name === "distinciones") renderDistinctions();
    else if (route.name === "pares") renderPairs();
    else if (route.name === "glosario") renderGlossary();
    else if (route.name === "fuera") renderOut();
    else if (route.name === "logistica") renderLogistics();
    else if (route.name === "fallos") renderMisses();
    else if (route.name === "mapa") renderMap();
    else renderHome();
  }

  document.body.addEventListener("click", (event) => {
    const insideAccount = event.target.closest(".account-slot");
    if (ui.accountOpen && !insideAccount) {
      ui.accountOpen = false;
      const pop = document.querySelector(".account-pop");
      const avatar = document.querySelector(".account-avatar");
      if (pop) pop.remove();
      if (avatar) avatar.setAttribute("aria-expanded", "false");
    }
    const node = event.target.closest("[data-act]");
    if (ui.dbg && ui.dbg.pick && !event.target.closest(".dbg-tip") && (!node || node.dataset.act !== "dbg-peek")) {
      ui.dbg.pick = "";
      document.querySelectorAll(".dbg-tip").forEach((el) => el.remove());
      document.querySelectorAll(".dbg-ref.on").forEach((el) => el.classList.remove("on"));
    }
    if (ui.dbg && ui.dbg.brace && (!node || node.dataset.act !== "dbg-brace")) {
      ui.dbg.brace = "";
      document.querySelectorAll(".dbg-brace.on").forEach((el) => el.classList.remove("on"));
    }
    if (!node) return;
    const act = node.dataset.act;
    if (act === "account") {
      signIn();
      return;
    }
    if (act === "account-menu") {
      if (account.phase === "working") return;
      ui.accountOpen = !ui.accountOpen;
      const slot = node.closest(".account-slot");
      if (!slot) {
        render();
        return;
      }
      node.setAttribute("aria-expanded", ui.accountOpen ? "true" : "false");
      const pop = slot.querySelector(".account-pop");
      if (pop) pop.remove();
      if (ui.accountOpen) slot.insertAdjacentHTML("beforeend", accountMenuHtml());
      return;
    }
    if (act === "sign-out") {
      signOut();
      return;
    }
    if (act === "lang") {
      const nextLang = node.dataset.lang;
      if (nextLang !== "es" && nextLang !== "en") return;
      if (nextLang === lang) return;
      lang = nextLang;
      localStorage.setItem(LANG_KEY, lang);
      cardQueue = [];
      render();
      return;
    }
    if (act === "flip") {
      cardBack = !cardBack;
      render();
      return;
    }
    if (act === "grade") {
      if (!cardBack) {
        cardBack = true;
        render();
        return;
      }
      gradeCard(node.dataset.id);
      return;
    }
    if (act === "deck") {
      ui.deck = node.dataset.id;
      cardQueue = [];
      render();
      return;
    }
    if (act === "mark") {
      const id = node.dataset.id;
      if (state.lessons[id]) {
        if (lessonAnswersComplete(state.answers, id)) state.lessons[id] = "";
        else delete state.lessons[id];
      } else state.lessons[id] = new Date().toISOString();
      saveState();
      render();
      return;
    }
    if (act === "lc-pick" && ui.check) {
      const q = question(node.dataset.q);
      if (ui.check.shown[q.id]) return;
      const index = Number(node.dataset.index);
      let picked = (ui.check.picked[q.id] || []).slice();
      if (q.type === "multi") {
        picked = picked.includes(index) ? picked.filter((value) => value !== index) : picked.concat(index);
        if (q.pick && picked.length > q.pick) picked = picked.slice(picked.length - q.pick);
      } else {
        picked = [index];
      }
      ui.check.picked[q.id] = picked;
      refreshLessonCheck();
      return;
    }
    if (act === "lc-conf" && ui.check) {
      const id = node.dataset.q;
      if (!id || ui.check.shown[id]) return;
      ui.check.confidence[id] = node.dataset.level;
      refreshLessonCheck();
      return;
    }
    if (act === "lc-reveal" && ui.check) {
      const id = node.dataset.q;
      const picked = ui.check.picked[id] || [];
      if (!picked.length || !ui.check.confidence[id]) return;
      ui.check.shown[id] = true;
      rememberNote(id, ui.check.notes[id]);
      recordAnswer(id, picked, ui.check.confidence[id]);
      const marked = fillStudied(state.lessons, state.answers);
      saveState();
      refreshLessonCheck();
      if (marked) paintStudyProgress(ui.check.lesson);
      return;
    }
    if (act === "miss-dismiss") {
      if (state.misses[node.dataset.id]) state.misses[node.dataset.id].resolved = true;
      saveState();
      render();
      return;
    }
    if (act === "miss-review") {
      const ids = dueMisses().sort(byLessonOrder);
      if (ids.length) startQuiz("review", ids, "study", 0);
      return;
    }
    if (act === "pair-reveal" && pair) {
      pair.revealed = true;
      render();
      return;
    }
    if (act === "pair-grade" && pair && pair.queue.length) {
      scheduleCard("dist-" + pair.queue[0], node.dataset.id);
      saveState();
      pair.queue.shift();
      pair.done += 1;
      pair.revealed = false;
      pair.note = "";
      render();
      return;
    }
    if (act === "pair-restart") {
      startPairs(false);
      render();
      return;
    }
    if (act === "pair-all") {
      startPairs(true);
      render();
      return;
    }
    if (act === "conf" && live && !(live.mode === "study" && live.revealed)) {
      healLive();
      const q = currentQuestion();
      if (!q) return;
      live.confidence[q.id] = node.dataset.level;
      saveLive();
      render();
      return;
    }
    if (act === "lc-reset") {
      const lessonId = ui.check && ui.check.lesson;
      if (lessonId) {
        C.questions.filter((q) => q.lesson === lessonId).forEach((q) => {
          delete choiceOrders[q.id];
          if (state.answers) delete state.answers[q.id];
        });
        if (state.lessons[lessonId] === "") delete state.lessons[lessonId];
        saveState();
      }
      ui.check = null;
      refreshLessonCheck();
      return;
    }
    if (act === "diagram-test") {
      const figure = node.closest(".diagram");
      figure.classList.toggle("testing");
      figure.querySelectorAll(".d-path").forEach((row) => row.classList.remove("shown"));
      node.textContent = figure.classList.contains("testing") ? t("showAll") : t("testMe");
      return;
    }
    if (act === "path-reveal") {
      if (node.closest(".diagram.testing")) node.classList.toggle("shown");
      return;
    }
    if (act === "check-lesson") {
      const ids = C.questions.filter((q) => q.lesson === node.dataset.id).map((q) => q.id);
      if (!ids.length) return;
      state.lessons[node.dataset.id] = state.lessons[node.dataset.id] || new Date().toISOString();
      saveState();
      startQuiz("lesson", ids, "study", 0);
      return;
    }
    if (act === "start-practice") {
      const domainId = document.getElementById("p-domain").value;
      const count = Number(document.getElementById("p-count").value);
      const mode = document.getElementById("p-mode").value;
      ui.practiceDomain = domainId;
      ui.practiceCount = String(count);
      ui.practiceMode = mode;
      let pool = C.questions.slice();
      if (domainId !== "all") pool = pool.filter((q) => q.domain === domainId);
      const ids = shuffle(pool).slice(0, count).map((q) => q.id);
      startQuiz("practice", ids, mode, 0);
      return;
    }
    if (act === "start-mock") {
      startQuiz("mock", buildMockIds(), "exam", 120);
      return;
    }
    if (act === "pick" && live && !(live.mode === "study" && live.revealed)) {
      const index = Number(node.dataset.index);
      const q = currentQuestion();
      let picked = (live.picked || []).slice();
      if (q.type === "multi") {
        picked = picked.includes(index) ? picked.filter((value) => value !== index) : picked.concat(index);
        if (q.pick && picked.length > q.pick) picked = picked.slice(picked.length - q.pick);
      } else {
        picked = [index];
      }
      live.picked = picked;
      if (live.mode === "exam") live.answers[q.id] = picked.slice();
      saveLive();
      render();
      return;
    }
    if (act === "reveal" && live) {
      healLive();
      const q = currentQuestion();
      if (!q || !(live.picked || []).length || !live.confidence[q.id]) return;
      live.answers[q.id] = live.picked.slice();
      live.revealed = true;
      rememberNote(q.id, live.notes[q.id]);
      saveState();
      saveLive();
      render();
      return;
    }
    if (act === "next" && live) {
      if (live.mode === "exam") {
        const q = currentQuestion();
        live.answers[q.id] = (live.picked && live.picked.length ? live.picked : live.answers[q.id] || []).slice();
      }
      if (live.index >= live.questionIds.length - 1) {
        if (window.confirm(t("confirmLast"))) finishLive();
        return;
      }
      live.index += 1;
      live.revealed = false;
      const upcoming = currentQuestion();
      live.picked = (live.answers[upcoming.id] || []).slice();
      saveLive();
      render();
      return;
    }
    if (act === "goto" && live) {
      live.index = Number(node.dataset.index);
      live.revealed = false;
      const q = currentQuestion();
      live.picked = (live.answers[q.id] || []).slice();
      saveLive();
      render();
      return;
    }
    if (act === "flag" && live) {
      const q = currentQuestion();
      live.flags[q.id] = !live.flags[q.id];
      saveLive();
      render();
      return;
    }
    if (act === "finish" && live) {
      if (window.confirm(t("confirmSubmit"))) finishLive();
      return;
    }
    if (act === "flow-tab") {
      const tab = node.dataset.tab;
      ui.flowTab = tab === "code" || tab === "sequence" ? tab : "diagram";
      const tabs = node.closest(".flow-tabs");
      const top = tabs ? tabs.getBoundingClientRect().top : 0;
      render();
      const next = app.querySelector(".flow-tabs");
      if (next) window.scrollBy(0, next.getBoundingClientRect().top - top);
      return;
    }
    if (act === "flow-next" || act === "flow-back" || act === "flow-branch" || act === "flow-reset") {
      const id = parseRoute().arg;
      const trace = C.traces && C.traces[id];
      if (!trace) return;
      const parts = traceParts(trace);
      const openingLen = Math.max(parts.opening.length, 1);
      const flow = flowState(id);
      if (act === "flow-reset") {
        ui.flow = { lesson: id, seen: 1, branch: null, seenBranch: 0 };
      } else if (act === "flow-back") {
        if (flow.branch) {
          if (flow.seenBranch > 1) flow.seenBranch -= 1;
          else {
            flow.branch = null;
            flow.seenBranch = 0;
          }
        } else if (flow.seen > 1) {
          flow.seen -= 1;
        }
      } else if (act === "flow-branch") {
        if (flow.seen <= openingLen) return;
        flow.branch = node.dataset.branch === "bad" ? "bad" : "good";
        flow.seenBranch = 1;
      } else if (flow.seen <= openingLen) {
        flow.seen += 1;
      } else if (flow.branch) {
        const steps = flow.branch === "bad" ? parts.bad : parts.rest;
        if (flow.seenBranch < steps.length) flow.seenBranch += 1;
      }
      holdView(render);
      return;
    }
    if (act === "dbg-scene") {
      const id = parseRoute().arg;
      const dbg = dbgState(id);
      dbg.scene = node.dataset.scene || "";
      dbg.line = 0;
      dbg.pick = "";
      dbg.brace = "";
      dbg.fold = {};
      liveDebug = null;
      holdView(render);
      return;
    }
    if (act === "dbg-peek") {
      const id = parseRoute().arg;
      const model = currentDebug(id);
      const dbg = dbgState(id);
      const path = node.dataset.path || "";
      dbg.pick = dbg.pick === path ? "" : path;
      let vars = {};
      let source = "";
      if (model && model.legacy) {
        const lengths = model.steps.map((row) => row.code.split("\n").length);
        vars = varsAt(model.steps, lengths, dbg.line);
        source = lineAt(model.steps, dbg.line);
      } else if (model && model.live) {
        const frame = liveDebug && liveDebug.frames[liveDebug.index];
        vars = frame ? frame.flat : {};
        source = frame ? model.source.split("\n")[frame.line] || "" : "";
      } else if (model) {
        const visit = model.visits[dbg.line];
        vars = settledWatch(model.visits, dbg.line).watch;
        source = model.lines[visit.at] || "";
      }
      showVarTip(node, dbg.pick, vars, source);
      return;
    }
    if (act === "dbg-fold") {
      const id = parseRoute().arg;
      const dbg = dbgState(id);
      const path = node.dataset.path || "";
      if (node.dataset.changed === "1") return;
      if (node.dataset.open === "1") delete dbg.fold[path];
      else dbg.fold[path] = true;
      holdView(render);
      return;
    }
    if (act === "dbg-brace") {
      const id = parseRoute().arg;
      const dbg = dbgState(id);
      dbg.brace = dbg.brace === node.dataset.pair ? "" : node.dataset.pair;
      holdView(render);
      return;
    }
    if (act === "dbg-download") {
      const id = parseRoute().arg;
      const model = currentDebug(id);
      if (!model || !model.live) return;
      const blob = new Blob([runnableExample(id, model)], { type: "text/javascript;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "ccar-f-" + id + ".js";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    if (act === "dbg-browser") {
      const id = parseRoute().arg;
      const model = currentDebug(id);
      if (!model || !model.live) return;
      if (!window.confirm(t("codeBrowserConfirm"))) return;
      const script = document.createElement("script");
      script.textContent = browserDebugSource(id, model);
      document.body.appendChild(script);
      script.remove();
      return;
    }
    if (act === "dbg-next" || act === "dbg-back" || act === "dbg-reset") {
      const id = parseRoute().arg;
      const model = currentDebug(id);
      if (!model) return;
      const dbg = dbgState(id);
      if (model.live) {
        const code = app.querySelector(".dbg-code");
        if (liveDebug) liveDebug.view = { x: window.scrollX, y: window.scrollY, top: code ? code.scrollTop : 0, left: code ? code.scrollLeft : 0 };
        if (act === "dbg-reset") {
          dbg.fold = {};
          liveDebug = null;
          holdView(render);
        } else if (act === "dbg-back") {
          if (liveDebug && liveDebug.index > 0) liveDebug.index -= 1;
          holdView(render);
        } else if (liveDebug && liveDebug.index < liveDebug.frames.length - 1) {
          liveDebug.index += 1;
          holdView(render);
        } else if (liveDebug && liveDebug.release) {
          const go = liveDebug.release;
          liveDebug.release = null;
          go();
        }
        return;
      }
      const total = model.legacy
        ? model.steps.reduce((sum, row) => sum + row.code.split("\n").length, 0)
        : model.visits.length;
      if (act === "dbg-reset") dbg.line = 0;
      else if (act === "dbg-back") dbg.line = Math.max(0, dbg.line - 1);
      else dbg.line = Math.min(total - 1, dbg.line + 1);
      holdView(render, () => revealIn(app.querySelector(".dbg-code"), app.querySelector(".dbg-line.dbg-now")));
      return;
    }
    if (act === "reset") {
      const cloud = Boolean(syncSession);
      if (!window.confirm(t(cloud ? "confirmResetCloud" : "confirmReset"))) return;
      const finishReset = () => {
        localStorage.removeItem(STORE);
        clearSyncMeta();
        sessionStorage.removeItem(LIVE);
        location.reload();
      };
      if (!cloud) {
        finishReset();
        return;
      }
      syncClient.from("progress").delete().eq("user_id", syncSession.user.id).then(({ error }) => {
        if (error) {
          account.phase = "error";
          account.noteKey = "accountError";
          render();
          return;
        }
        finishReset();
      });
      return;
    }
  });

  document.body.addEventListener("change", (event) => {
    const node = event.target;
    if (node.dataset.act === "check") {
      state.checklist[node.dataset.id] = node.checked;
      saveState();
    }
  });

  document.body.addEventListener("input", (event) => {
    if (event.target.dataset.note === "lc" && ui.check) {
      ui.check.notes[event.target.dataset.q] = event.target.value;
      return;
    }
    if (event.target.dataset.note === "quiz" && live) {
      healLive();
      const q = currentQuestion();
      if (!q) return;
      live.notes[q.id] = event.target.value;
      saveLive();
      return;
    }
    if (event.target.dataset.note === "pair" && pair) {
      pair.note = event.target.value;
      return;
    }
    if (event.target.classList && event.target.classList.contains("search")) {
      ui.q = event.target.value;
      render();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && ui.accountOpen) {
      ui.accountOpen = false;
      const pop = document.querySelector(".account-pop");
      const avatar = document.querySelector(".account-avatar");
      if (pop) pop.remove();
      if (avatar) avatar.setAttribute("aria-expanded", "false");
      return;
    }
    if (event.target.matches("input, textarea, select")) return;
    const route = parseRoute();
    if (route.name === "tarjetas") {
      if (event.code === "Space") {
        event.preventDefault();
        cardBack = !cardBack;
        render();
      } else if (cardBack && event.key === "1") gradeCard("again");
      else if (cardBack && event.key === "2") gradeCard("good");
      else if (cardBack && event.key === "3") gradeCard("easy");
    }
  });

  window.addEventListener("beforeunload", (event) => {
    if (live && live.kind === "mock") {
      event.preventDefault();
      event.returnValue = "";
    }
  });

  window.addEventListener("hashchange", () => {
    ui.accountOpen = false;
    if (parseRoute().name !== "tarjetas") cardQueue = [];
    window.scrollTo(0, 0);
    render();
  });

  if (!location.hash) location.hash = "#/inicio";
  if (fillStudied(state.lessons, state.answers)) saveState();
  render();
  bootSync();
})();
