(function () {
  const { load, update, onChange, brl, time, uid, esc, thumb, logoHtml, accepting, bill, toast } = MP;
  const params = new URLSearchParams(location.search);
  const rest = params.get("r") || "restaurante-demo";
  MP.use(rest);
  const mesa = Number(params.get("mesa")) || (MP.isSample() ? 3 : 1);
  if (!MP.isSample() && !MP.exists()) {
    document.body.innerHTML = `<div class="demo-bar">DEMONSTRAÇÃO MesaPronta · <a href="./">voltar</a></div>
      <div class="c-empty"><div style="font-size:3rem">🍽️</div><h2 style="color:var(--ink);margin:.5rem 0">Cardápio não encontrado neste aparelho</h2>
      <p>Na demonstração, o cardápio fica salvo só no navegador onde a central foi criada.<br>Abra este link no mesmo navegador da central.</p></div>`;
    return;
  }
  let state = load();
  let cart = []; // {key, pid, qty, note}
  let obs = null;
  const $ = (id) => document.getElementById(id);

  const table = () => state.tables.find((t) => t.n === mesa);
  const product = (id) => state.products.find((p) => p.id === id);
  const canOrder = () => !!table()?.session && accepting(state.restaurant);

  function renderStatic() {
    document.title = `${state.restaurant.name} — Mesa ${mesa}`;
    $("rname").textContent = state.restaurant.name;
    $("logo").innerHTML = logoHtml(state.restaurant);
    $("mesa").textContent = `Mesa ${mesa}`;
    const cats = state.categories.filter((c) => state.products.some((p) => p.cat === c.id));
    $("nav").innerHTML = cats.map((c, i) => `<button data-cat="${c.id}" class="${i === 0 ? "active" : ""}">${esc(c.name)}</button>`).join("");
    $("nav").classList.toggle("hidden", !cats.length);
    $("nav").onclick = (e) => {
      const b = e.target.closest("button");
      if (b) document.getElementById("sec-" + b.dataset.cat)?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    if (obs) obs.disconnect();
    obs = new IntersectionObserver((entries) => {
      const v = entries.filter((x) => x.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (v) document.querySelectorAll(".c-nav button").forEach((b) => b.classList.toggle("active", "sec-" + b.dataset.cat === v.target.id));
    }, { rootMargin: "-80px 0px -60% 0px" });
    renderMenu();
    document.querySelectorAll(".c-sec").forEach((s) => obs.observe(s));
  }

  function renderMenu() {
    $("menu").innerHTML = state.categories
      .map((c) => {
        const items = state.products.filter((p) => p.cat === c.id);
        if (!items.length) return "";
        return `<section class="c-sec" id="sec-${c.id}"><h2>${esc(c.name)}</h2>${items
          .map((p) => `<button class="c-item" data-pid="${p.id}" ${p.soldOut ? "disabled" : ""}>
              <div style="flex:1;min-width:0">
                <div class="t">${esc(p.name)}</div>
                ${p.desc ? `<div class="d">${esc(p.desc)}</div>` : ""}
                <div class="p">${brl(p.price)}</div>
                ${p.soldOut ? `<div style="margin-top:4px"><span class="tag-out">ESGOTADO</span></div>` : ""}
              </div>
              <div class="c-thumb" style="${p.soldOut ? "filter:grayscale(1)" : ""}">${thumb(p)}</div>
            </button>`)
          .join("")}</section>`;
      })
      .join("") || `<div class="c-empty"><div style="font-size:3rem">👨‍🍳</div><b style="color:var(--ink)">O cardápio está sendo montado.</b><br>Os produtos aparecem aqui assim que o restaurante cadastrar.</div>`;
  }
  $("menu").onclick = (e) => {
    const b = e.target.closest(".c-item");
    if (b && !b.disabled) openProduct(b.dataset.pid);
  };

  function renderDynamic() {
    const t = table();
    const open = !!t?.session;
    const acc = accepting(state.restaurant);
    let n = "";
    if (!acc) n = `<div class="c-notice gray">Fora do horário de pedidos (${state.restaurant.openTime} às ${state.restaurant.closeTime}). Você ainda pode ver o cardápio.</div>`;
    else if (!t) n = `<div class="c-notice gray">Mesa ${mesa} não está cadastrada neste restaurante. Você pode ver o cardápio.</div>`;
    else if (!open) n = `<div class="c-notice">A mesa ainda não foi liberada para pedidos. <button id="nCall">Chamar garçom</button></div>`;
    $("notice").innerHTML = n;
    if ($("nCall")) $("nCall").onclick = () => call("GARCOM");

    const b = open ? bill(state, t.session) : null;
    $("bBillTxt").textContent = b ? brl(b.total) : "Conta";
    $("bWaiterTxt").textContent = state.calls.some((c) => c.mesa === mesa && c.reason === "GARCOM") ? "Chamado!" : "Garçom";
    // esgotados saem do carrinho
    const before = cart.length;
    cart = cart.filter((i) => product(i.pid) && !product(i.pid).soldOut);
    if (cart.length !== before) toast("Um item do seu pedido não está mais disponível e foi removido.");
    renderCartBar();
  }

  function renderCartBar() {
    const n = cart.reduce((a, i) => a + i.qty, 0);
    const tot = cart.reduce((a, i) => a + i.qty * product(i.pid).price, 0);
    $("cartN").textContent = n;
    $("cartT").textContent = brl(tot);
    $("bCart").disabled = n === 0 || !canOrder();
    $("bCart").classList.toggle("hidden", !canOrder() && n === 0);
  }

  function sheet(html) {
    $("sheet").innerHTML = `<div class="sheet-bg" id="sbg"><div class="sheet" id="sh">${html}</div></div>`;
    document.body.style.overflow = "hidden";
    $("sbg").onclick = (e) => { if (e.target.id === "sbg") closeSheet(); };
    $("sh").querySelectorAll("[data-close]").forEach((b) => (b.onclick = closeSheet));
  }
  function closeSheet() { $("sheet").innerHTML = ""; document.body.style.overflow = ""; }

  function qtyHtml(v) { return `<div class="qty"><button data-q="-1">−</button><span>${v}</span><button data-q="1">+</button></div>`; }

  function openProduct(pid) {
    const p = product(pid);
    let q = 1;
    const order = canOrder();
    sheet(`<div class="sheet-hero ${p.photo ? "photo" : ""}">${thumb(p)}</div>
      <h3>${esc(p.name)}</h3>
      ${p.desc ? `<p class="muted" style="margin:.3rem 0 0">${esc(p.desc)}</p>` : ""}
      <div style="font-size:1.25rem;font-weight:700;margin:.5rem 0 1rem">${brl(p.price)}</div>
      ${order ? `<label class="label">Alguma observação?</label>
        <textarea id="pNote" class="input" rows="2" maxlength="140" placeholder="Ex.: sem cebola, ponto da carne mal passado..."></textarea>
        <div style="display:flex;gap:.75rem;margin-top:1rem"><div id="pQty">${qtyHtml(1)}</div>
        <button class="btn btn-primary" id="pAdd" style="flex:1;justify-content:space-between"><span>Adicionar</span><span id="pTot">${brl(p.price)}</span></button></div>`
        : `<button class="btn btn-ghost" style="width:100%" data-close>Fechar</button>`}`);
    if (!order) return;
    $("pQty").onclick = (e) => {
      const d = Number(e.target.dataset.q || 0);
      if (!d) return;
      q = Math.min(50, Math.max(1, q + d));
      $("pQty").innerHTML = qtyHtml(q);
      $("pTot").textContent = brl(p.price * q);
    };
    $("pAdd").onclick = () => {
      const note = $("pNote").value.trim();
      const key = pid + "|" + note;
      const f = cart.find((i) => i.key === key);
      if (f) f.qty += q; else cart.push({ key, pid, qty: q, note });
      closeSheet();
      renderCartBar();
      toast(`${q}x ${p.name} adicionado`);
    };
  }

  function openCart() {
    const name = localStorage.getItem("mp_demo_name") || "";
    const draw = () => {
      const tot = cart.reduce((a, i) => a + i.qty * product(i.pid).price, 0);
      sheet(`<div class="line" style="align-items:center"><h3>Seu pedido</h3><button class="x" data-close>×</button></div>
        <div id="cItems">${cart.map((i, idx) => {
          const p = product(i.pid);
          return `<div class="prow"><div style="flex:1;min-width:0"><div style="font-weight:600">${esc(p.name)}</div>
            ${i.note ? `<div class="muted" style="font-size:.85rem">Obs.: ${esc(i.note)}</div>` : ""}
            <div style="font-weight:700;font-size:.9rem">${brl(p.price * i.qty)}</div></div>
            <div class="qty" data-idx="${idx}"><button data-q="-1">−</button><span>${i.qty}</span><button data-q="1">+</button></div></div>`;
        }).join("") || `<p class="muted">Seu pedido está vazio.</p>`}</div>
        <label class="label" style="margin-top:1rem">Seu nome</label>
        <input id="cName" class="input" maxlength="40" placeholder="Ex.: João" value="${esc(name)}" />
        <p id="cErr" style="color:var(--red);font-weight:500;font-size:.9rem"></p>
        <button class="btn btn-primary" id="cSend" style="width:100%;justify-content:space-between;padding:1rem;font-size:1.1rem" ${cart.length ? "" : "disabled"}><span>Enviar pedido</span><span>${brl(tot)}</span></button>
        <p class="muted" style="text-align:center;font-size:.75rem">O pagamento é feito no caixa.</p>`);
      $("cItems").onclick = (e) => {
        const box = e.target.closest(".qty");
        const d = Number(e.target.dataset.q || 0);
        if (!box || !d) return;
        const i = cart[Number(box.dataset.idx)];
        i.qty += d;
        if (i.qty <= 0) cart.splice(Number(box.dataset.idx), 1);
        localStorage.setItem("mp_demo_name", $("cName").value);
        renderCartBar();
        draw();
      };
      $("cSend").onclick = send;
    };
    draw();
  }

  function send() {
    const name = $("cName").value.trim();
    if (!name) { $("cErr").textContent = "Informe seu nome para o caixa saber de quem é o pedido."; return; }
    if (!canOrder()) { $("cErr").textContent = "A mesa não está liberada para pedidos."; return; }
    localStorage.setItem("mp_demo_name", name);
    const num = update((s) => {
      const t = s.tables.find((x) => x.n === mesa);
      const items = cart.map((i) => { const p = s.products.find((x) => x.id === i.pid); return { name: p.name, qty: i.qty, price: p.price, note: i.note }; });
      const o = { id: uid(), num: s.nextOrder++, mesa, session: t.session, name, items, total: items.reduce((a, i) => a + i.qty * i.price, 0), at: new Date().toISOString(), printed: false, canceled: false };
      s.orders.unshift(o);
      return o.num;
    });
    cart = [];
    closeSheet();
    state = load();
    renderDynamic();
    toast(`Pedido #${num} enviado para a cozinha! 🎉`);
  }

  function openBill() {
    const t = table();
    const b = t?.session ? bill(state, t.session) : null;
    const asked = state.calls.some((c) => c.mesa === mesa && c.reason === "CONTA");
    sheet(`<div class="line" style="align-items:center"><h3>Conta da mesa ${mesa}</h3><button class="x" data-close>×</button></div>
      ${!b || !b.orders.length ? `<p class="muted">Nenhum pedido feito nesta mesa ainda.</p>` : `
        ${b.orders.map((o) => `<div style="background:#f7f7f7;border-radius:12px;padding:.75rem;margin:.6rem 0">
          <div class="line muted" style="font-size:.85rem"><span><b style="color:var(--ink)">${esc(o.name)}</b> · ${time(o.at)}</span><span>${brl(o.total)}</span></div>
          ${o.items.map((i) => `<div class="line" style="font-size:.9rem"><span>${i.qty}x ${esc(i.name)}</span><span>${brl(i.qty * i.price)}</span></div>`).join("")}</div>`).join("")}
        <div style="border-top:1px solid #eee;padding-top:.75rem">
          ${b.byName.length > 1 ? b.byName.map(([n, v]) => `<div class="line"><span>${esc(n)}</span><b>${brl(v)}</b></div>`).join("") : ""}
          <div class="line" style="font-size:1.5rem;font-weight:800;margin-top:.3rem"><span>Total</span><span>${brl(b.total)}</span></div>
        </div>`}
      <button class="btn btn-primary" id="askBill" style="width:100%;margin-top:1rem;padding:.9rem" ${asked ? "disabled" : ""}>${asked ? "Conta pedida — aguarde" : "Pedir a conta"}</button>
      <p class="muted" style="text-align:center;font-size:.75rem">O pagamento é feito no caixa.</p>`);
    $("askBill").onclick = () => { call("CONTA"); closeSheet(); };
  }

  function call(reason) {
    update((s) => {
      if (!s.calls.some((c) => c.mesa === mesa && c.reason === reason)) s.calls.push({ id: uid(), mesa, reason, at: new Date().toISOString() });
    });
    state = load();
    renderDynamic();
    toast(reason === "CONTA" ? "Pedido de conta enviado! Já vamos até você." : "Garçom chamado! Já vamos até você.");
  }

  $("bWaiter").onclick = () => call("GARCOM");
  $("bBill").onclick = openBill;
  $("bCart").onclick = openCart;

  const menuSig = (s) => JSON.stringify([s.restaurant.name, (s.restaurant.logo || "").length, s.categories,
    s.products.map((p) => [p.id, p.name, p.desc, p.price, p.cat, p.soldOut, (p.photo || "").length])]);
  let lastMenuSig = "";
  onChange((s) => {
    state = s;
    const sig = menuSig(s);
    if (sig !== lastMenuSig) { lastMenuSig = sig; renderStatic(); }
    renderDynamic();
  });
  renderStatic();
  lastMenuSig = menuSig(state);
  renderDynamic();
})();
