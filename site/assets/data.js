// Demonstração: os dados ficam no navegador (localStorage).
// Cardápio e central conversam entre abas do MESMO navegador.
(function () {
  const KEY = "mesapronta_demo_v1";

  function seed() {
    let id = 0;
    const p = (cat, name, desc, price, emoji) => ({ id: "p" + ++id, cat, name, desc, price, emoji, soldOut: false });
    return {
      restaurant: { name: "Restaurante Demo", openTime: "00:00", closeTime: "23:59", grace: 15, autoPrint: false },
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

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    const s = seed();
    save(s);
    return s;
  }
  function save(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
  }

  const brl = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const time = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const uid = () => Math.random().toString(36).slice(2, 10);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  function accepting(r) {
    const toMin = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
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
    setInterval(() => cb(load()), 2000); // garante atualização mesmo sem o evento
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

  function reset() { save(seed()); }

  window.MP = { load, save, update, onChange, brl, time, uid, esc, accepting, bill, beep, toast, reset };
})();
