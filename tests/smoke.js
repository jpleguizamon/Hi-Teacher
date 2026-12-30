// Teste automático do Hi Teacher (8.41). Roda antes de cada publicação (.github/workflows/pages.yml)
// e também à mão: node tests/smoke.js. Abre o app num navegador sem tela, com o servidor
// (Supabase) de mentira, e confere:
//   1. o login aparece primeiro e a escolha (professor/escola/aluno) só depois, em conta nova;
//   2. todas as páginas do professor e do aluno abrem sem erro;
//   3. planos: teste grátis, fim do teste, limite de alunos e a tela Assinaturas;
//   4. a versão em inglês (8.42): login em inglês e todas as páginas abrindo sem erro;
//   5. o modo claro (8.48): escuro é o padrão, o claro liga na hora e as páginas abrem sem erro.
//   e, com dia e hora fixos (8.93), os caminhos do dia a dia: cadastrar aluno, receber mensalidade
//   com desconto ou multa e juros, e falta avisada com reposição marcada.
// Se algo der errado, sai com erro e a publicação não acontece.
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".css": "text/css" };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split("?")[0]);
  const f = path.join(ROOT, u === "/" ? "index.html" : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
const failures = [];
const check = (ok, what) => { if (!ok) failures.push(what); console.log((ok ? "ok   " : "FALHA") + " " + what); };
// Supabase de mentira: sem conta aberta (ou com uma conta nova, se SESSION=true no teste).
const fakeSupabase = withSession => `
  const anyP = () => new Proxy(function(){}, { get: (t, k) => k === 'then' ? undefined : anyP(), apply: () => anyP() });
  const q = () => { const o = { select: () => o, eq: () => o, neq: () => o, order: () => o, limit: async () => ({ data: [], error: null }), maybeSingle: async () => ({ data: null, error: null }) }; return o; };
  window.supabase = { createClient: () => ({
    rpc: async (n, a) => window.__rpc ? window.__rpc(n, a) : (n === 'hi_my_join_requests' ? { data: [], error: null } : { data: null, error: { message: 'offline' } }),
    auth: { getSession: async () => ({ data: { session: null } }), signInWithOAuth: async () => ({ error: null }),
      onAuthStateChange: cb => { setTimeout(() => cb('INITIAL_SESSION', ${withSession} ? { user: { id: 'new1', email: 'n@x.com' } } : null), 300); return { data: { subscription: { unsubscribe(){} } } }; } },
    from: () => q(), channel: () => anyP(), functions: { invoke: async () => ({ error: { message: 'x' } }) } }) };`;
async function page(browser, url, { session = false, seed = true } = {}) {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e.stack || e).slice(0, 300)));
  p.on("dialog", d => d.accept());
  await p.route(/googleapis|gstatic|firebase|supabase\.co/, r => r.abort());
  await p.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, r => r.fulfill({ status: 200, contentType: "application/javascript", body: fakeSupabase(session) }));
  if (seed) await p.addInitScript(() => {
    if (localStorage.getItem("seeded")) return; localStorage.setItem("seeded", "1");
    const st = [];
    for (let i = 1; i <= 7; i++) st.push({ id: i, name: "Aluno " + i, instrument: "Violão", days: [1 + (i % 5)], time: "14:00", entry: "2025-01-10", active: true, value: 150, dueDay: 10, lessons: [{ date: "06/10/2026", homework: "Escala", scores: { pontualidade: 5 } }], phone: "31999990000" });
    localStorage.setItem("jp_students_v5", JSON.stringify(st));
    localStorage.setItem("jp_settings_v1", JSON.stringify({ paymentsSince: "2026-01", profile: { name: "Prof", fullName: "Prof Teste" }, location: { city: "Belo Horizonte", state: "MG" }, onboarded: true, instruments: ["Violão", "Piano"], planTrialSeen: true }));
  });
  await p.goto(url);
  await p.waitForTimeout(2000);
  return { p, errs };
}
// Fluxos de ponta a ponta (8.93): app aberto num dia e hora fixos, com os alunos do próprio teste.
const FLOW_STUDENT = (o = {}) => ({ id: 1, name: "Ana Souza", instrument: "Violão", days: [3], time: "14:00", entry: "2026-01-10", active: true, value: 150, dueDay: 10, lessons: [], phone: "31999990000", ...o });
async function flowPage(browser, url, { now, students = [], settings = {} }) {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e.stack || e).slice(0, 300)));
  p.on("dialog", d => d.accept());
  await p.clock.setFixedTime(new Date(now));
  await p.route(/googleapis|gstatic|firebase|supabase\.co/, r => r.abort());
  await p.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, r => r.fulfill({ status: 200, contentType: "application/javascript", body: fakeSupabase(false) }));
  await p.addInitScript(([st, cfg]) => {
    if (sessionStorage.getItem("seeded")) return; sessionStorage.setItem("seeded", "1");
    localStorage.clear();
    localStorage.setItem("jp_students_v5", JSON.stringify(st));
    localStorage.setItem("jp_settings_v1", JSON.stringify(cfg));
  }, [students, { paymentsSince: "2026-10", profile: { name: "Prof", fullName: "Prof Teste" }, location: { city: "Belo Horizonte", state: "MG" }, onboarded: true, instruments: ["Violão", "Piano"], planTrialSeen: true, ...settings }]);
  await p.goto(url);
  await p.waitForTimeout(2000);
  await p.evaluate(() => { hideAuthGate(); openPage("home"); });
  return { p, errs };
}
const flowStored = p => p.evaluate(() => JSON.parse(localStorage.getItem("jp_students_v5") || "[]"));
(async () => {
  await new Promise(r => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/index.html`;
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    // 1. Entrada
    { const { p, errs } = await page(browser, base, { seed: false });
      check(await p.evaluate(() => document.getElementById("authForm").style.display === "block"), "sem conta: o login aparece primeiro");
      check(!errs.length, "sem conta: nenhum erro" + (errs.length ? " → " + errs[0] : ""));
      await p.close(); }
    { const { p, errs } = await page(browser, base, { session: true, seed: false });
      check(await p.evaluate(() => document.getElementById("authChoice").style.display === "block"), "conta nova: aparece a escolha professor/escola/aluno");
      check(!errs.length, "conta nova: nenhum erro" + (errs.length ? " → " + errs[0] : ""));
      await p.close(); }
    // 2. Todas as páginas
    { const { p, errs } = await page(browser, base);
      const pages = await p.evaluate(() => [...new Set([...document.querySelectorAll("[data-page]")].map(e => e.dataset.page))]);
      for (const pg of pages) { await p.evaluate(pg => openPage(pg), pg).catch(e => errs.push(pg + ": " + e.message)); await p.waitForTimeout(150); }
      await p.evaluate(() => { openEdit(1); document.querySelectorAll(".modal-bg.show").forEach(m => m.classList.remove("show")); }).catch(e => errs.push("ficha: " + e.message));
      await p.evaluate(() => startDemo()).catch(e => errs.push("demo do aluno: " + e.message));
      await p.waitForTimeout(1200);
      const sp = await p.evaluate(() => [...new Set([...document.querySelectorAll("[data-stu-page]")].map(e => e.dataset.stuPage))]);
      for (const pg of sp) { await p.evaluate(pg => stuOpenPage(pg), pg).catch(e => errs.push("aluno " + pg + ": " + e.message)); await p.waitForTimeout(150); }
      check(pages.length > 10 && sp.length > 10, `abriu ${pages.length} páginas do professor e ${sp.length} do aluno`);
      check(!errs.length, "páginas: nenhum erro" + (errs.length ? " → " + errs.slice(0, 3).join(" | ") : ""));
      await p.close(); }
    // 2b. Consertos da 8.44 (dinheiro, segurança e janelas)
    { const { p, errs } = await page(browser, base);
      const r = await p.evaluate(() => {
        const s = students[0], cur = currentMonthKey(), past = addMonths(cur, -2);
        setMonthPaid(s, past, true);
        raiseStudentValue(s, 170, cur);
        const keptPast = paidMonthValue(s, past) === 150 && paidMonthValue(s, cur) === 170;
        const clean = cleanJoin({ id: "x", instrument: '<img src=x onerror="alert(1)">', student_name: "A<b>" });
        const m = document.getElementById("syncConflictModal"); m.classList.add("show");
        modalDownOn = m; m.click(); const stays = m.classList.contains("show"); m.classList.remove("show");
        return { keptPast, xss: !/[<>"]/.test(clean.instrument + clean.student_name) && clean.id === "x", stays };
      });
      check(r.keptPast, "8.44: mudar a mensalidade não mexe no mês que já foi pago");
      check(r.xss, "8.44: pedido do aluno vira texto simples");
      check(r.stays, "8.44: \"Dados diferentes\" não fecha tocando fora");
      check(!errs.length, "8.44: nenhum erro" + (errs.length ? " → " + errs[0] : ""));
      await p.close(); }
    // 2c. 8.87: recolher partes do menu; histórico com aula esquecida, mudar dia e apagar
    { const { p, errs } = await page(browser, base);
      const r = await p.evaluate(() => {
        const out = {};
        hideAuthGate();
        const lab = document.querySelector('#sidebar .nav-sec-label[data-sec="teacher"]');
        lab.click();
        out.closed = lab.parentElement.classList.contains("sec-collapsed") && getComputedStyle(lab.parentElement.querySelector('[data-page="agenda"]')).display === "none";
        out.saved = JSON.parse(localStorage.getItem("jp_nav_sec_v1")).teacher === true;
        lab.click();
        out.open = !lab.parentElement.classList.contains("sec-collapsed");
        const s = students[0];
        s.trackingSince = "2026-11-01";
        openHistoryModal(s.id);
        document.querySelector("#modalHistoryContent .history-add-btn").click();
        const f = document.querySelector("#modalHistoryContent .history-inline-form");
        f.querySelector(".hadd-date").value = "2026-10-20"; f.querySelector(".hadd-date").onchange();
        f.querySelector(".hadd-save").click();
        const m = s.makeups.find(x => x.addedLater);
        out.added = !!m && m.date === "2026-10-20" && getStudentTimeline(s).some(l => l.makeupId === m.id && l.date === "20/10/2026");
        // mudar dia da aula esquecida, com anotações
        const e = getStudentTimeline(s).find(l => l.makeupId === m.id);
        upsertLessonRecord(s, e, { status: "given", taught: "Escalas" });
        moveHistoryLesson(s, (s.lessons.find(l => l.makeupId === m.id)), "2026-10-22", "15:00");
        out.movedExtra = m.date === "2026-10-22" && s.lessons.find(l => l.makeupId === m.id).date === "22/10/2026";
        // mudar dia de aula do dia fixo leva as anotações
        const reg = getStudentTimeline(s).find(l => !l.makeupId && !isNoClass(l));
        if (reg) {
          const rec = upsertLessonRecord(s, reg, { status: "given", homework: "Tocar" });
          const nm = moveHistoryLesson(s, rec, "2026-11-29", "10:00");
          const moved = s.lessons.find(l => l.makeupId === nm.id);
          out.movedReg = rec.status === "noclass" && rec.reason === "rescheduled" && !rec.homework && moved && moved.homework === "Tocar";
        } else out.movedReg = "sem aula";
        renderHistoryContent(s);
        out.filter = document.querySelectorAll("#modalHistoryContent [data-hf]").length === 4 && !!document.querySelector("#modalHistoryContent .history-month");
        document.querySelector('#modalHistoryContent [data-hf="extra"]').click();
        out.onlyExtra = [...document.querySelectorAll("#modalHistoryContent .lesson-card-item")].every(x => !x.dataset.lessonKey.endsWith("|"));
        const del = document.querySelector("#modalHistoryContent .btn-del-extra");
        out.hasDel = !!del;
        return out;
      });
      check(r.closed && r.saved && r.open, "8.87: Professor recolhe e abre no menu");
      check(r.added, "8.87: aula esquecida entra no histórico");
      check(r.movedExtra, "8.87: mudar dia da aula extra leva as anotações");
      check(r.movedReg === true || r.movedReg === "sem aula", "8.87: mudar dia da aula fixa deixa Remarcada e leva as anotações");
      check(r.filter && r.onlyExtra && r.hasDel, "8.87: histórico por mês, filtro e apagar aula extra");
      check(!errs.length, "8.87: nenhum erro" + (errs.length ? " → " + errs[0] : ""));
      await p.close(); }
    // 2d. 8.88: slides ligados ao Organizador; laser esconde a barra
    { const { p, errs } = await page(browser, base);
      const r = await p.evaluate(async () => {
        hideAuthGate();
        const out = {};
        const c = document.createElement("canvas"); c.width = 40; c.height = 30;
        const blob = await new Promise(res => c.toBlob(res, "image/jpeg"));
        await slidesPut({ id: "sT1", title: "Escalas maiores", pages: [blob, blob], created: Date.now() });
        lessonPlans.unshift({ id: 777, topic: "Escalas", imgUrls: [] }); savePlans();
        const plan = lessonPlans[0];
        openPlanViewer(777);
        await planPickSlides(plan);
        document.querySelector('#quickLessonBody input[value="sT1"]').checked = true;
        document.getElementById("quickLessonSave").click();
        await new Promise(r => setTimeout(r, 300));
        out.linked = JSON.stringify(plan.slides) === '["sT1"]' && !!document.querySelector('#vPlanSlides [data-pls-play="sT1"]');
        document.getElementById("modalViewPlanBg").classList.remove("show");
        await renderSlidesPage();
        out.card = /Aula: Escalas/.test(document.getElementById("slidesList").textContent);
        const d = (await slidesAll()).find(x => x.id === "sT1");
        slidesShow(d);
        const el = document.querySelector(".slide-show");
        el.querySelector('[data-s="laser"]').click();
        out.laserHides = el.classList.contains("idle") && getComputedStyle(el.querySelector(".slide-topnav")).display === "flex";
        el.querySelector('[data-s="tnext"]').click();
        out.next = el.querySelector('[data-s="count"]').textContent.startsWith("2") && el.classList.contains("idle");
        el.querySelector('[data-s="up"]').click();
        out.up = !el.classList.contains("idle") && !el.classList.contains("tool-laser");
        el.querySelector('[data-s="exit"]').click();
        await slideDeckDelete(d);
        out.unlinked = !plan.slides;
        return out;
      });
      check(r.linked && r.card, "8.88: slides ligados à aula do Organizador");
      check(r.laserHides && r.next && r.up, "8.88: laser esconde a barra, setas no topo, ▲ traz a barra");
      check(r.unlinked, "8.88: apagar a apresentação tira da aula");
      check(!errs.length, "8.88: nenhum erro" + (errs.length ? " → " + errs[0] : ""));
      await p.close(); }
    // 2e. 8.90: retrospectiva, prática em casa no painel, ajuda
    { const { p, errs } = await page(browser, base);
      const r = await p.evaluate(async () => {
        hideAuthGate();
        const out = {};
        const s = students[0]; s.trackingSince = new Date().getFullYear() + "-01-05";
        const d = yearReviewData(new Date().getFullYear());
        out.review = d.lessons > 0 && d.minutes > 0 && d.students > 0;
        openYearReview();
        out.modal = document.querySelectorAll("#quickLessonBody .yr-tile").length >= 4;
        const c = await drawYearReview(d); out.img = c.width === 1080;
        closeQuickModal();
        const real = journalForStudent;
        journalForStudent = () => ({ v: 1, practice: [{ id: "a", at: new Date(Date.now() - 60000).toISOString(), min: 30 }] });
        out.home = /praticou 1 dia/.test(homePracticeHTML(s, isoOf(new Date(Date.now() + 86400000))));
        journalForStudent = real;
        out.noJournal = homePracticeHTML(s, isoOf(new Date())) === "";
        openHelp();
        const q = document.getElementById("helpQ"); q.value = "slides"; q.oninput();
        out.help = [...document.querySelectorAll("#helpList .help-item")].filter(x => !x.hidden).length >= 1 && document.querySelectorAll("#helpList .help-item").length > 10;
        closeQuickModal();
        return out;
      });
      check(r.review && r.modal && r.img, "8.90: retrospectiva do ano com imagem");
      check(r.home && r.noJournal, "8.90: prática em casa no painel da aula");
      check(r.help, "8.90: ajuda com busca");
      check(!errs.length, "8.90: nenhum erro" + (errs.length ? " → " + errs[0] : ""));
      await p.close(); }
    // 2f. 8.91: Histórico de aulas com as aulas pendentes por dia
    { const { p, errs } = await page(browser, base);
      const r = await p.evaluate(async () => {
        hideAuthGate();
        const out = {};
        openPage("evaluation");
        out.nav = document.querySelector('[data-page="evaluation"]').textContent.trim() === "Histórico de aulas";
        setHistTab("pending");
        const days = pendingLessonsByDay(), n = days.reduce((a, d) => a + d.items.length, 0);
        out.list = n > 0 && document.querySelectorAll("#histPendingList .hist-day").length === Math.min(10, days.length);
        out.badge = document.getElementById("histPendN").textContent === String(n > 99 ? "99+" : n);
        document.querySelector("#histPendingList .hist-pend-row").click();
        out.popup = document.getElementById("evalPopupModal").classList.contains("show") && document.querySelectorAll("#evalPopupContent .eval-popup-student").length === 1;
        document.querySelectorAll("#evalPopupContent .star-input").forEach(si => { const h = si.querySelectorAll(".hit-right"); h[h.length - 1].click(); });
        document.getElementById("evalPopupSave").click();
        out.saved = pendingLessonsByDay().reduce((a, d) => a + d.items.length, 0) === n - 1;
        setHistTab("students");
        return out;
      });
      check(r.nav && r.list && r.badge, "8.91: Histórico de aulas com as aulas pendentes por dia");
      check(r.popup && r.saved, "8.91: avaliar uma aula pendente pela página");
      check(!errs.length, "8.91: nenhum erro" + (errs.length ? " → " + errs[0] : ""));
      await p.close(); }
    // 2g. 8.92: Estudo do braço (formas da escala no violão, exercícios, liberação)
    { const { p, errs } = await page(browser, base);
      const r = await p.evaluate(async () => {
        hideAuthGate();
        const out = {};
        startDemo(); demoSwitchInstrument("Violão"); stuOpenPage("chords");
        chordTool.root = "G"; chordTool.scale = "maior"; chordTool.mode = "fret"; fretTool.reg = ""; stuRender();
        const regs = fretRegions(7, "maior").map(x => `${x.L}${x.a}-${x.b}`).join(" ");
        out.regs = regs === "E2-5 D4-8 C7-10 A9-13 G11-15";
        out.penta = fretRegions(7, "penta").map(x => `${x.a}-${x.b}`).join(" ") === "0-3 2-5 4-8 7-10 9-12 12-15";
        const bb = fretSpell("A#", 10, "maior");
        out.spell = bb.root === "Bb" && Object.values(bb.key).filter(v => v === -1).length === 2;
        out.board = !!document.querySelector("#fretBoard") && document.querySelectorAll("#stuMain [data-freg]").length === 6 && !!document.querySelector("#fretStaff svg");
        out.ex = fretExList("maior").every(([k]) => fretExercise(k, fretRegions(7, "maior"), 0, 7, "maior").length > 0);
        document.querySelector("#fretPlayBtn").click();
        await new Promise(res => setTimeout(res, 400));
        out.play = document.querySelector("#fretPlayBtn").textContent === "Parar";
        document.querySelector("#fretPlayBtn").click();
        out.stop = document.querySelector("#fretPlayBtn").textContent === "Tocar";
        // aluno de verdade: sem a liberação não vê; com "b:on" vê
        const keep = demoMode; demoMode = null;
        stuCur.view = { ...stuCur.view, chords: ["s:maior"] }; chordTool.mode = "fret";
        out.hidden = !chordsHTML().includes("Estudo do braço") && chordTool.mode === "scale";
        stuCur.view = { ...stuCur.view, chords: ["s:maior", "b:on"] }; chordTool.mode = "fret";
        out.shown = chordsHTML().includes('id="fretBoard"');
        demoMode = keep;
        return out;
      });
      check(r.regs && r.penta && r.spell, "8.92: formas da escala no braço e nomes das notas certos");
      check(r.board && r.ex && r.play && r.stop, "8.92: braço, exercícios e tocar");
      check(r.hidden && r.shown, "8.92: aluno só vê o estudo do braço liberado");
      check(!errs.length, "8.92: nenhum erro" + (errs.length ? " → " + errs[0] : ""));
      await p.close(); }
    // 2g2. 8.93: leitor de tela (campos com o nome do rótulo, ajuda e setas com nome)
    { const { p, errs } = await page(browser, base);
      await p.evaluate(() => { hideAuthGate(); openEdit(1); });
      await p.waitForTimeout(300);
      const r = await p.evaluate(() => {
        const f = document.getElementById("fName"), lb = document.getElementById(f.getAttribute("aria-labelledby") || "-");
        const help = document.querySelector("button.help-icon");
        const prev = document.getElementById("agendaPrevBtn");
        return { field: !!lb && lb.textContent.trim() === "Nome do aluno", help: help && help.getAttribute("aria-label") === "Ajuda", prev: prev && prev.getAttribute("aria-label") === "Anterior" };
      });
      check(r.field && r.help && r.prev, "8.93: leitor de tela lê o nome dos campos e botões");
      check(!errs.length, "8.93 leitor de tela: nenhum erro" + (errs.length ? " → " + errs[0] : ""));
      await p.close(); }
    // 2h. 8.93: cadastrar aluno pela tela e ele continuar lá depois de recarregar
    { const { p, errs } = await flowPage(browser, base, { now: "2026-10-21T10:00:00-03:00" });
      await p.evaluate(() => openPage("students"));
      await p.click("#addStudentBtn");
      const form = p.locator("#modalBg");
      await form.locator("#fName").fill("Bruno Teste");
      await form.getByRole("button", { name: "Qua", exact: true }).click();
      await form.locator("#fTime").fill("16:00");
      await form.locator("#saveBtn").click();
      await p.waitForTimeout(400);
      const closed = !(await form.evaluate(el => el.classList.contains("show")));
      const listed = await p.locator("#studentsPage").getByText("Bruno Teste").first().isVisible().catch(() => false);
      const saved = (await flowStored(p)).find(s => s.name === "Bruno Teste");
      await p.reload(); await p.waitForTimeout(1500);
      const kept = (await flowStored(p)).some(s => s.name === "Bruno Teste");
      check(closed && listed && saved && saved.days.join() === "3" && saved.time === "16:00" && saved.active && kept, "8.93: cadastrar aluno pela tela e ele fica salvo");
      check(!errs.length, "8.93 cadastro: nenhum erro" + (errs.length ? " → " + errs[0] : ""));
      await p.close(); }
    // 2i. 8.93: mensalidade com desconto (antes do dia) e com multa e juros (depois do vencimento)
    for (const c of [
      { name: "paga no dia 03 sai com desconto", now: "2026-10-03T10:00:00-03:00", value: "R$ 140", tag: "com desconto", adj: -10 },
      { name: "paga 11 dias atrasada sai com multa e juros", now: "2026-10-21T10:00:00-03:00", value: "R$ 153,55", tag: "com multa e juros", adj: 3.55 },
    ]) {
      const { p, errs } = await flowPage(browser, base, { now: c.now, students: [FLOW_STUDENT()], settings: { payRules: { disc: 10, discType: "value", discDay: 5, fine: 2, interest: 1 } } });
      const mark = '[aria-label^="Marcar mensalidade de Ana Souza"]', btn = p.locator("#pendingPaymentsBox " + mark);
      const row = p.locator("#pendingPaymentsBox .goal-row").filter({ has: p.locator(mark) });
      const text = await row.textContent().catch(() => "");
      await btn.click().catch(() => {});
      // Com desconto ou multa, o app pergunta o dia do pagamento (já vem hoje).
      const asked = await p.locator("#mpDay").inputValue().catch(() => "");
      await p.click("#quickLessonSave").catch(() => {});
      await p.waitForTimeout(300);
      const gone = await btn.count() === 0;
      const [s] = await flowStored(p);
      check(text.includes(c.value) && text.includes(c.tag) && asked === c.now.slice(0, 10) && gone && (s.paidMonths || []).includes("2026-10") && s.payAdj && s.payAdj["2026-10"] === c.adj, `8.93: mensalidade ${c.name}` + (text.includes(c.value) ? "" : ` (tela: ${text.replace(/\s+/g, " ").slice(0, 80)})`));
      check(!errs.length, "8.93 mensalidade: nenhum erro" + (errs.length ? " → " + errs[0] : ""));
      await p.close();
    }
    // 2j. 8.93: aluno faltou e avisou; o professor já marca a reposição pela janela de avaliação
    { const { p, errs } = await flowPage(browser, base, { now: "2026-10-21T15:30:00-03:00", students: [FLOW_STUDENT()] });
      const popup = p.locator("#evalPopupModal");
      await popup.locator("#evalPopupTitle", { hasText: "Avaliar aula das 14:00" }).waitFor({ timeout: 5000 }).catch(() => {});
      const opened = await popup.evaluate(el => el.classList.contains("show"));
      await popup.getByRole("button", { name: "Não teve aula" }).click();
      const picker = p.locator(".reason-picker");
      await picker.getByRole("button", { name: "Aluno faltou e avisou" }).click();
      await picker.getByRole("button", { name: "Sim, repor" }).click();
      await picker.locator(".mk-date").fill("2026-10-23");
      await picker.locator(".mk-time").fill("16:00");
      await picker.getByRole("button", { name: "Confirmar data" }).click();
      await popup.locator("#evalPopupSave").click();
      await p.waitForTimeout(500);
      const closed = !(await popup.evaluate(el => el.classList.contains("show")));
      const [s] = await flowStored(p);
      const rec = (s.lessons || []).find(l => l.date === "21/10/2026") || {};
      const mk = (s.makeups || []).find(m => m.id === rec.makeupCreated) || {};
      const home = await p.locator("#nextDays").textContent().catch(() => "");
      check(opened && closed && rec.status === "noclass" && rec.reason === "absent_notice", "8.93: falta avisada fica anotada");
      check(mk.status === "scheduled" && mk.date === "2026-10-23" && mk.time === "16:00" && home.includes("23 de outubro"), "8.93: a reposição fica marcada e aparece no Início");
      check(!errs.length, "8.93 falta: nenhum erro" + (errs.length ? " → " + errs[0] : ""));
      await p.close(); }
    // 2k. 8.94: ranking da semana mais justo (até 60 min por dia, nome escondido, sem posição fora dos 10, modo criança)
    { const { p, errs } = await flowPage(browser, base, { now: "2026-10-21T10:00:00-03:00", students: [FLOW_STUDENT()] });
      const r = await p.evaluate(() => {
        const out = {};
        const day = (iso, min, id) => ({ id, at: `${iso}T12:00:00.000Z`, min, u: 1 });
        out.cap = rankMinIn({ practice: [day("2026-10-20", 100, "a"), day("2026-10-20", 50, "b"), day("2026-10-21", 20, "c")] }, 0, Date.now() + 864e5) === 80;
        const a = { name: "Ana Souza" }, b = { name: "Bia Lima" };
        const info = rankInfoFor(b, [{ s: a, m: 90, hide: true }, { s: b, m: 40 }]);
        out.hide = info.list[0].n === "Colega" && rankInfoFor(a, [{ s: a, m: 90, hide: true }]).list[0].n === "Ana S.";
        startDemo();
        stuCur.tp = { ...(stuCur.tp || {}), settings: { ...((stuCur.tp || {}).settings || {}), content: { ...(((stuCur.tp || {}).settings || {}).content || {}), ranking: true } } };
        const list = Array.from({ length: 10 }, (_, i) => ({ n: "Colega " + i, m: 500 - i }));
        list.push({ n: "Eu", m: 5, me: true, pos: 23 });
        stuCur.view = { ...(stuCur.view || {}), rank: { w: isoOf(weekStartOf(new Date())), list } };
        journalUpdate(d => { d.practice = [{ id: "p1", at: new Date().toISOString(), min: 5, u: 1 }]; });
        stuCur._kid = false;
        const html = stuRankingHTML(journal());
        out.noPos = html.includes("Ranking da semana") && !html.includes("23º") && html.includes("semana passada");
        stuCur._kid = true;
        out.kidHidden = stuRankingHTML(journal()) === "";
        jSet("prefs", "rank", { see: true });
        out.kidOptIn = stuRankingHTML(journal()).includes("Ranking da semana");
        stuOpenPage("profile");
        out.toggles = !!document.getElementById("stuRankSee") && !!document.getElementById("stuRankName");
        return out;
      });
      check(r.cap, "8.94: ranking conta no máximo 60 minutos por dia");
      check(r.hide, "8.94: nome escondido aparece como Colega para os outros");
      check(r.noPos && r.kidHidden && r.kidOptIn && r.toggles, "8.94: fora dos 10 sem posição; modo criança começa sem ranking");
      check(!errs.length, "8.94: nenhum erro" + (errs.length ? " → " + errs[0] : ""));
      await p.close(); }
    // 2l. 8.95: no modo claro o valor da mensalidade no Início aparece (antes era ciano claro sobre fundo claro)
    { const { p, errs } = await flowPage(browser, base, { now: "2026-10-03T10:00:00-03:00", students: [FLOW_STUDENT()] });
      const c = await p.evaluate(() => { document.documentElement.dataset.theme = "light"; const b = document.querySelector("#pendingPaymentsBox .goal-period-badge"); return b ? getComputedStyle(b).color : ""; });
      check(c && c !== "rgb(191, 238, 250)", "8.95: valor da mensalidade visível no modo claro" + (c ? "" : " (não achou o valor)"));
      check(!errs.length, "8.95: nenhum erro" + (errs.length ? " → " + errs[0] : ""));
      await p.close(); }
    // 3. Planos
    { const { p, errs } = await page(browser, base);
      const today = new Date().toISOString().slice(0, 10);
      const r = await p.evaluate(async today => {
        hideAuthGate(); authCurrentUser = { id: "u1", email: "t@x.com" };
        const out = {};
        window.__rpc = n => n === "hi_my_plan" ? { data: { plan: "trial", trial_until: today, today }, error: null } : { data: null, error: null };
        await planStart();
        out.trialEnd = document.querySelector("#planGate h1") && document.querySelector("#planGate h1").textContent;
        document.getElementById("planClose").click();
        myPlan = { plan: "trial", trial_until: "2020-01-01", today };
        openPlans(true);
        out.mustClose = !!document.getElementById("planClose");
        myPlan = { plan: "free", today }; document.getElementById("planGate").classList.add("hidden");
        out.limit = planCanAdd(1);
        myPlan = { plan: "silver", paid_until: "2999-01-01", today }; renderProfessorTier();
        out.tier = document.getElementById("profileTierLine").textContent;
        out.canAdd = planCanAdd(1);
        myPlan = { admin: true, plan: "trial", today };
        window.__rpc = n => n === "hi_admin_plans" ? { data: [{ id: "a", email: "a@x.com", name: "Ana", plan: "silver", paid_until: "2999-01-01", students: 10, created_at: today }], error: null } : { data: null, error: null };
        await openPlanAdmin(); await new Promise(r => setTimeout(r, 200));
        out.adminStats = document.querySelectorAll(".adm-stat").length;
        return out;
      }, today).catch(e => ({ err: e.message }));
      check(r.trialEnd === "Seu teste grátis termina hoje", "planos: no último dia do teste abre a tela dos planos");
      check(r.mustClose === false, "planos: com o teste acabado a tela não fecha sem escolher");
      check(r.limit === false, "planos: o Grátis não deixa passar de 5 alunos");
      check(/Prata/.test(r.tier || "") && r.canAdd === true, "planos: Prata mostra o nível e deixa cadastrar");
      check(r.adminStats >= 4, "planos: a tela Assinaturas mostra os números");
      check(!errs.length && !r.err, "planos: nenhum erro" + (errs.length || r.err ? " → " + (r.err || errs[0]) : ""));
      await p.close(); }
    // 4. Inglês
    { const { p, errs } = await page(browser, base + "?lang=en", { seed: false });
      const t = await p.evaluate(() => [document.documentElement.lang, document.getElementById("authForgotBtn").textContent, document.getElementById("authLang").textContent]);
      check(t[0] === "en" && t[1] === "I forgot my password" && /português/.test(t[2]), "inglês: o login aparece em inglês");
      check(!errs.length, "inglês: login sem erro" + (errs.length ? " → " + errs[0] : ""));
      await p.close(); }
    { const { p, errs } = await page(browser, base + "?lang=en");
      await p.evaluate(() => hideAuthGate()).catch(() => {});
      const pages = await p.evaluate(() => [...new Set([...document.querySelectorAll("[data-page]")].map(e => e.dataset.page))]);
      for (const pg of pages) { await p.evaluate(pg => openPage(pg), pg).catch(e => errs.push(pg + ": " + e.message)); await p.waitForTimeout(100); }
      const home = await p.evaluate(() => { openPage("settings"); return document.getElementById("valLang").textContent; });
      check(home === "English", "inglês: Configurações mostra o idioma");
      check(!errs.length, "inglês: páginas sem erro" + (errs.length ? " → " + errs.slice(0, 3).join(" | ") : ""));
      await p.close(); }
    { const { p } = await page(browser, base + "?lang=pt", { seed: false });
      check(await p.evaluate(() => document.documentElement.lang === "pt-BR" && document.getElementById("authForgotBtn").textContent === "Esqueci minha senha" && typeof window.hiTrTree === "undefined"), "português: continua igual (sem tradução carregada)");
      await p.close(); }
    // 5. Modo claro (8.48): escuro continua o padrão; claro troca na hora e as páginas abrem sem erro.
    { const { p, errs } = await page(browser, base);
      check(await p.evaluate(() => document.documentElement.dataset.theme === "dark"), "aparência: escuro é o padrão");
      await p.evaluate(() => { hideAuthGate(); openPage("settings"); themeOpen(); document.querySelector('[data-theme-pick="light"]').click(); }).catch(e => errs.push("tema: " + e.message));
      const t = await p.evaluate(() => [document.documentElement.dataset.theme, localStorage.getItem("jp_theme_v1"), document.getElementById("valTema").textContent, getComputedStyle(document.body).backgroundColor]);
      check(t[0] === "light" && t[1] === "light" && t[2] === "Claro" && t[3] === "rgb(244, 247, 251)", "aparência: modo claro liga na hora" + (t[0] === "light" ? "" : " → " + t.join(" ")));
      const pages = await p.evaluate(() => [...new Set([...document.querySelectorAll("[data-page]")].map(e => e.dataset.page))]);
      for (const pg of pages) { await p.evaluate(pg => openPage(pg), pg).catch(e => errs.push(pg + ": " + e.message)); await p.waitForTimeout(100); }
      check(!errs.length, "aparência: páginas no claro sem erro" + (errs.length ? " → " + errs.slice(0, 3).join(" | ") : ""));
      await p.close(); }
  } finally {
    await browser.close();
    server.close();
  }
  if (failures.length) { console.log(`\n${failures.length} falha(s).`); process.exit(1); }
  console.log("\nTudo certo.");
})().catch(e => { console.error(e); process.exit(1); });
