// Demonstração: tudo fica salvo no navegador (localStorage).
// Cada restaurante criado tem seu próprio "banco" (mp_store_<slug>).
// Cardápio e central conversam entre abas do MESMO navegador.
(function () {
  const SAMPLE = "restaurante-demo";
  let SLUG = SAMPLE;
  let KEY = "mp_store_" + SAMPLE;

  function use(slug) { SLUG = slug || SAMPLE; KEY = "mp_store_" + SLUG; }
  const slug = () => SLUG;
  const isSample = () => SLUG === SAMPLE;

  function sample() {
    let id = 0;
    const p = (cat, name, desc, price, emoji) => ({ id: "p" + ++id, cat, name, desc, price, emoji, photo: null, soldOut: false });
    return {
      restaurant: { name: "Restaurante Demo", logo: null, openTime: "00:00", closeTime: "23:59", grace: 15, autoPrint: false },
      categories: [
        { id: "c1", name: "Entradas", emoji: "🍟" },
        { id: "c2", name: "Pratos", emoji: "🍽️" },
        { id: "c3", name: "Lanches", emoji: "🍔" },
        { id: "c4", name: "Bebidas", emoji: "🥤" },
        { id: "c5", name: "Sobremesas", emoji: "🍰" },
      ],
      products: [
        p("c1", "Batata frita", "Porção com cheddar e bacon", 3290, "🍟"),
        p("c1", "Pastel (6 un.)", "Carne, queijo ou palmito", 2890, "🥟"),
        p("c1", "Isca de frango", "Empanada, com molho da casa", 3490, "🍗"),
        p("c2", "Parmegiana", "Filé à parmegiana com arroz e fritas", 5990, "🍝"),
        p("c2", "Picanha na chapa", "Para 2 pessoas, com farofa e vinagrete", 11990, "🥩"),
        p("c2", "Risoto de camarão", "Arroz arbóreo, camarão e parmesão", 6890, "🦐"),
        p("c3", "X-Burguer", "Pão brioche, blend 180g, queijo e salada", 3290, "🍔"),
        p("c3", "X-Bacon", "Blend 180g, bacon crocante e cheddar", 3690, "🥓"),
        p("c4", "Refrigerante lata", "Coca-Cola, Guaraná ou Fanta", 690, "🥤"),
        p("c4", "Suco natural", "Laranja, limão ou abacaxi", 990, "🧃"),
        p("c4", "Cerveja long neck", "", 1290, "🍺"),
        p("c5", "Petit gâteau", "Com sorvete de creme", 2490, "🍫"),
        p("c5", "Pudim", "Receita da casa", 1490, "🍮"),
      ],
      tables: [1, 2, 3, 4, 5, 6].map((n) => ({ n, session: n === 3 ? "s-demo-3" : null })),
      orders: [],
      calls: [],
      nextOrder: 1,
    };
  }

  function empty(name) {
    return {
      restaurant: { name, logo: null, openTime: "00:00", closeTime: "23:59", grace: 15, autoPrint: false },
      // Seções prontas para o restaurante só preencher (pode renomear ou excluir).
      categories: ["Entradas", "Pratos", "Lanches", "Acompanhamentos", "Bebidas", "Sobremesas"].map((name, i) => ({ id: "c" + (i + 1), name, emoji: "🍽️" })),
      products: [], tables: [], orders: [], calls: [], nextOrder: 1,
    };
  }

  const exists = () => { try { return !!localStorage.getItem(KEY); } catch (e) { return false; } };

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    const s = isSample() ? sample() : empty("Meu restaurante");
    save(s);
    return s;
  }
  function save(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); return true; }
    catch (e) { toast("O espaço deste navegador acabou. Use fotos menores ou apague alguns itens."); return false; }
  }

  // ---------- contas (só para a demonstração) ----------
  const ACC = "mp_accounts", CUR = "mp_current";
  const accounts = () => { try { return JSON.parse(localStorage.getItem(ACC) || "[]"); } catch (e) { return []; } };
  const saveAccounts = (l) => localStorage.setItem(ACC, JSON.stringify(l));
  const normEmail = (e) => String(e || "").trim().toLowerCase();

  async function hash(email, pass) {
    const data = new TextEncoder().encode("mesapronta:" + normEmail(email) + ":" + pass);
    const buf = await crypto.subtle.digest("SHA-256", data);
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  function slugify(s) {
    return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "restaurante";
  }

  async function createAccount(name, email, pass) {
    name = String(name || "").trim();
    email = normEmail(email);
    if (name.length < 2) return "Informe o nome do restaurante.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Informe um e-mail válido.";
    if (String(pass).length < 6) return "A senha precisa ter pelo menos 6 caracteres.";
    const list = accounts();
    if (list.some((a) => a.email === email)) return "Já existe uma conta com este e-mail neste navegador. Use “Entrar”.";
    const base = slugify(name);
    let s = base, i = 2;
    while (s === SAMPLE || list.some((a) => a.slug === s)) s = `${base}-${i++}`;
    list.push({ email, hash: await hash(email, pass), slug: s, name });
    saveAccounts(list);
    use(s);
    save(empty(name));
    localStorage.setItem(CUR, s);
    return null;
  }

  async function login(email, pass) {
    email = normEmail(email);
    const a = accounts().find((x) => x.email === email);
    if (!a || a.hash !== (await hash(email, pass))) return "E-mail ou senha incorretos.";
    use(a.slug);
    localStorage.setItem(CUR, a.slug);
    return null;
  }

  function loginSample() { use(SAMPLE); localStorage.setItem(CUR, SAMPLE); }
  function current() { return localStorage.getItem(CUR); }
  function logout() { localStorage.removeItem(CUR); }
  function account() { return accounts().find((a) => a.slug === SLUG) || null; }
  function deleteAccount() {
    saveAccounts(accounts().filter((a) => a.slug !== SLUG));
    localStorage.removeItem(KEY);
    logout();
  }

  // ---------- utilidades ----------
  const brl = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const time = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const uid = () => Math.random().toString(36).slice(2, 10);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const thumb = (p) => (p.photo ? `<img src="${p.photo}" alt="">` : p.emoji || "🍽️");
  const logoHtml = (r) => (r.logo ? `<img src="${r.logo}" alt="">` : esc((r.name || "R")[0].toUpperCase()));

  function accepting(r) {
    const toMin = (t) => { const [h, m] = String(t || "00:00").split(":").map(Number); return h * 60 + m; };
    const d = new Date();
    const now = d.getHours() * 60 + d.getMinutes();
    const open = toMin(r.openTime), closeBase = toMin(r.closeTime), close = closeBase + (r.grace || 0);
    if (open === closeBase) return true;
    if (open < closeBase) return close < 1440 ? now >= open && now < close : now >= open || now < close - 1440;
    return now >= open || now < close;
  }

  function bill(s, session) {
    const orders = s.orders.filter((o) => o.session === session && !o.canceled);
    const byName = {};
    orders.forEach((o) => (byName[o.name] = (byName[o.name] || 0) + o.total));
    return { orders, total: orders.reduce((a, o) => a + o.total, 0), byName: Object.entries(byName) };
  }

  function update(fn) {
    const s = load();
    const r = fn(s);
    save(s);
    return r;
  }

  function onChange(cb) {
    window.addEventListener("storage", (e) => { if (e.key === KEY) cb(load()); });
    setInterval(() => { if (exists()) cb(load()); }, 2000); // garante atualização mesmo sem o evento
  }

  function beep(times = 2) {
    try {
      const ctx = (window.__mpAudio ||= new AudioContext());
      for (let i = 0; i < times; i++) {
        const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.35;
        o.frequency.value = i % 2 ? 660 : 880;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
        o.connect(g).connect(ctx.destination);
        o.start(t); o.stop(t + 0.32);
      }
    } catch (e) {}
  }

  function toast(msg) {
    let el = document.getElementById("toast");
    if (!el) { el = document.createElement("div"); el.id = "toast"; el.className = "toast"; document.body.appendChild(el); }
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.add("hidden"), 3200);
  }

  // Reduz a foto antes de salvar (o navegador tem pouco espaço).
  function readImage(file, max = 600, type = "image/jpeg") {
    return new Promise((res, rej) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        const ctx = c.getContext("2d");
        if (type === "image/jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); }
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res(c.toDataURL(type, 0.78));
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("imagem inválida")); };
      img.src = url;
    });
  }

  function reset() { save(isSample() ? sample() : empty(load().restaurant.name)); }

  window.MP = {
    use, slug, isSample, exists, load, save, update, onChange, brl, time, uid, esc, thumb, logoHtml, accepting, bill, beep, toast, reset, readImage,
    accounts, createAccount, login, loginSample, current, logout, account, deleteAccount,
  };
})();
