(function () {
  const { load, update, onChange, brl, time, esc, thumb, logoHtml, accepting, bill, beep, toast, uid, readImage } = MP;
  const $ = (id) => document.getElementById(id);
  let state = null;
  let view = "pedidos";
  let seenOrders = new Set();
  let seenCalls = new Set();
  let started = false;
  const clientUrl = (n) => new URL(`cliente.html?r=${encodeURIComponent(MP.slug())}&mesa=${n}`, location.href).href;

  // ---------- login / criar conta ----------
  function setTab(t) {
    document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.t === t));
    $("fNew").classList.toggle("hidden", t !== "new");
    $("fIn").classList.toggle("hidden", t !== "in");
    $("lErr").textContent = "";
  }
  $("tabs").onclick = (e) => { const b = e.target.closest("button"); if (b) setTab(b.dataset.t); };
  if (MP.accounts().length) setTab("in");
  const unlockAudio = () => { try { (window.__mpAudio ||= new AudioContext()).resume(); } catch (e) {} };

  $("fNew").onsubmit = async (e) => {
    e.preventDefault();
    unlockAudio();
    const err = await MP.createAccount($("nRest").value, $("nEmail").value, $("nPass").value);
    if (err) { $("lErr").textContent = err; return; }
    start();
    toast("Conta criada! Agora monte o seu cardápio.");
  };
  $("fIn").onsubmit = async (e) => {
    e.preventDefault();
    unlockAudio();
    const err = await MP.login($("iEmail").value, $("iPass").value);
    if (err) { $("lErr").textContent = err; return; }
    start();
  };
  $("sample").onclick = () => { unlockAudio(); MP.loginSample(); start(); };

  const cur = MP.current();
  if (cur && (cur === "restaurante-demo" || MP.accounts().some((a) => a.slug === cur))) { MP.use(cur); start(); }

  function start() {
    state = load();
    seenOrders = new Set(state.orders.map((o) => o.id));
    seenCalls = new Set(state.calls.map((c) => c.id));
    view = "pedidos";
    document.querySelectorAll(".p-nav button").forEach((x) => x.classList.toggle("active", x.dataset.v === view));
    $("who").textContent = MP.isSample() ? "Restaurante de exemplo" : MP.account()?.email || "";
    $("login").classList.add("hidden");
    $("app").classList.remove("hidden");
    render();
    if (!started) { started = true; onChange(live); }
  }

  $("logout").onclick = () => { MP.logout(); location.reload(); };

  function go(v) {
    if (v === "ver") {
      const t = state.tables.find((x) => x.session) || state.tables[0];
      if (!t) return toast("Adicione uma mesa primeiro (em “Mesas e caixa”).");
      location.href = clientUrl(t.n);
      return;
    }
    view = v;
    document.querySelectorAll(".p-nav button").forEach((x) => x.classList.toggle("active", x.dataset.v === v));
    $("sheet").innerHTML = "";
    render();
    window.scrollTo(0, 0);
  }
  $("nav").onclick = (e) => { const b = e.target.closest("button"); if (b) go(b.dataset.v); };

  // ---------- tempo real ----------
  function live(s) {
    if (!started || $("app").classList.contains("hidden")) return;
    const fresh = s.orders.filter((o) => !seenOrders.has(o.id));
    const freshCalls = s.calls.filter((c) => !seenCalls.has(c.id));
    fresh.forEach((o) => seenOrders.add(o.id));
    freshCalls.forEach((c) => seenCalls.add(c.id));
    const changed = JSON.stringify(s) !== JSON.stringify(state);
    state = s;
    if (fresh.length || freshCalls.length) {
      beep(fresh.length ? 3 : 2);
      if (fresh.length) toast(`Novo pedido da mesa ${fresh[0].mesa}!`);
      if (fresh.length && s.restaurant.autoPrint) printOrder(fresh[0].id);
    }
    if (changed && !document.querySelector(".sheet-bg") && !document.activeElement?.matches("input,textarea,select")) render();
    else renderCalls();
  }

  function refresh() { state = load(); render(); }

  // Conta paga/fechada tira os pedidos da tela.
  const activeOrders = () => state.orders.filter((o) => state.tables.some((t) => t.session === o.session));

  function render() {
    $("rn").textContent = state.restaurant.name;
    $("av").innerHTML = logoHtml(state.restaurant);
    const pend = activeOrders().filter((o) => !o.printed && !o.canceled).length;
    $("badge").textContent = pend;
    $("badge").classList.toggle("hidden", !pend);
    renderCalls();
    ({ pedidos, mesas, cardapio, qrcodes, config })[view]();
  }

  function renderCalls() {
    const html = state.calls.length
      ? `<div class="calls">${state.calls.map((c) => `<div class="call"><span class="bell">🔔</span><b style="font-size:1.1rem">Mesa ${c.mesa}</b>
          <span>${c.reason === "CONTA" ? "pediu a conta" : "está chamando o garçom"}</span><span class="muted" style="font-size:.85rem">${time(c.at)}</span>
          <button class="btn btn-dark btn-sm" style="margin-left:auto" data-call="${c.id}">Atendido</button></div>`).join("")}</div>`
      : "";
    if ($("calls").innerHTML !== html) $("calls").innerHTML = html;
    $("calls").onclick = (e) => {
      const id = e.target.dataset.call;
      if (!id) return;
      update((s) => (s.calls = s.calls.filter((c) => c.id !== id)));
      refresh();
    };
  }

  function sheet(html, wide) {
    $("sheet").innerHTML = `<div class="sheet-bg" id="sbg"><div class="sheet" style="max-width:${wide || 560}px">${html}</div></div>`;
    $("sbg").onclick = (e) => { if (e.target.id === "sbg") closeSheet(); };
    $("sheet").querySelectorAll("[data-close]").forEach((b) => (b.onclick = closeSheet));
  }
  function closeSheet() { $("sheet").innerHTML = ""; }

  // ---------- Pedidos ----------
  function checklist() {
    const s = state;
    const steps = [
      [s.categories.length > 0, "Crie as seções do cardápio", "Ex.: Entradas, Pratos, Bebidas.", "cardapio"],
      [s.products.length > 0, "Cadastre seus produtos", "Nome, preço, descrição e foto. As seções Bebidas, Lanches, Acompanhamentos etc. já estão prontas.", "cardapio"],
      [s.tables.length > 0, "Adicione suas mesas", "Cada mesa ganha o seu QR Code.", "mesas"],
      [s.tables.some((t) => t.session), "Libere uma mesa", "Mesa liberada pode receber pedidos.", "mesas"],
      [s.orders.length > 0, "Faça um pedido de teste", "Abra o cardápio da mesa e peça como cliente.", "ver"],
    ];
    if (steps.every((x) => x[0])) return "";
    const next = steps.findIndex((x) => !x[0]);
    return `<div class="card" style="margin-bottom:1rem;border-color:var(--brand);border-width:2px">
      <h2 style="font-size:1.15rem">Primeiros passos</h2>
      <p class="muted" style="margin:.25rem 0 .5rem;font-size:.9rem">Siga a ordem abaixo para deixar o seu restaurante pronto para receber pedidos.</p>
      ${steps.map(([done, t, d, v], i) => `<div class="step ${done ? "done" : ""}">
        <span class="ck">${done ? "✓" : i + 1}</span>
        <div style="flex:1;min-width:0"><b>${t}</b><div class="muted" style="font-size:.85rem">${d}</div></div>
        ${!done ? `<button class="btn ${i === next ? "btn-primary" : "btn-ghost"} btn-sm" data-go="${v}">${v === "ver" ? "Abrir cardápio" : "Fazer agora"}</button>` : ""}
      </div>`).join("")}
    </div>`;
  }

  function pedidos() {
    const acc = accepting(state.restaurant);
    const list = activeOrders();
    const open = state.tables.find((t) => t.session);
    $("view").innerHTML = `
      <div class="p-head"><h1>Pedidos</h1>
        <span class="pill ${acc ? "pill-green" : "pill-gray"}">${acc ? "Recebendo pedidos" : "Fora do horário"} · ${state.restaurant.openTime}–${state.restaurant.closeTime}</span>
        <span class="muted" style="font-size:.85rem">Impressão automática: ${state.restaurant.autoPrint ? "ligada" : "desligada"}</span>
        ${open ? `<a class="btn btn-primary btn-sm" style="margin-left:auto" href="${clientUrl(open.n)}">Abrir cardápio da Mesa ${open.n}</a>` : ""}
      </div>
      ${checklist()}
      ${list.length ? "" : `<div class="card muted" style="text-align:center">Nenhum pedido ainda. Quando um cliente pedir pelo celular, o pedido aparece aqui com aviso sonoro.</div>`}
      <div class="grid g-orders">${list.map((o) => `
        <div class="card order ${o.canceled ? "canceled" : !o.printed ? "new" : ""}">
          <div style="display:flex;gap:.75rem;align-items:flex-start">
            <div class="mesa-badge"><div><small>MESA</small><b>${o.mesa}</b></div></div>
            <div style="flex:1;min-width:0"><div style="font-weight:700">#${o.num} · ${esc(o.name)}</div>
              <div class="muted" style="font-size:.85rem">${time(o.at)} · ${o.canceled ? "CANCELADO" : o.printed ? "impresso" : "novo"}</div></div>
            <b>${brl(o.total)}</b>
          </div>
          <div style="border-top:1px solid #eee;margin-top:.75rem;padding-top:.75rem">
            ${o.items.map((i) => `<div><b>${i.qty}x</b> ${esc(i.name)}${i.note ? `<div class="note">⚠ ${esc(i.note)}</div>` : ""}</div>`).join("")}
          </div>
          <div style="display:flex;gap:.5rem;margin-top:1rem">
            <button class="btn btn-primary" style="flex:1" data-print="${o.id}">🖨️ Imprimir</button>
            <button class="btn btn-ghost" data-cancel="${o.id}">${o.canceled ? "Restaurar" : "Cancelar"}</button>
          </div>
        </div>`).join("")}</div>`;
    $("view").onclick = (e) => {
      const g = e.target.closest("[data-go]")?.dataset.go;
      const p = e.target.closest("[data-print]")?.dataset.print;
      const c = e.target.closest("[data-cancel]")?.dataset.cancel;
      if (g) go(g);
      if (p) printOrder(p);
      if (c) { update((s) => { const o = s.orders.find((x) => x.id === c); o.canceled = !o.canceled; }); refresh(); }
    };
  }

  function printTicket(html) {
    $("ticket").className = "";
    $("ticket").innerHTML = html;
    setTimeout(() => window.print(), 50);
  }
  function printOrder(id) {
    const o = state.orders.find((x) => x.id === id);
    if (!o) return;
    update((s) => { s.orders.find((x) => x.id === id).printed = true; });
    refresh();
    printTicket(ticketHtml({ title: o.canceled ? "PEDIDO CANCELADO" : "PEDIDO", mesa: o.mesa, num: o.num, name: o.name, at: o.at, items: o.items, total: o.total }));
  }
  function ticketHtml(t) {
    const d = new Date(t.at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    return `<div class="c" style="font-weight:700">${esc(state.restaurant.name)}</div><div class="c">${t.title}</div><div class="hr"></div>
      <div class="c big">MESA ${t.mesa}</div><div class="hr"></div>
      <div class="row"><span>${t.num ? "Pedido #" + t.num : "Emitido"}</span><span>${d}</span></div>
      ${t.name ? `<div style="font-size:15px;font-weight:700">Cliente: ${esc(t.name)}</div>` : ""}<div class="hr"></div>
      ${t.items.map((i) => `<div class="row it"><span>${i.qty}x ${esc(i.name)}</span><span style="font-weight:400;font-size:13px">${brl(i.qty * i.price)}</span></div>${i.note ? `<div style="padding-left:14px;font-weight:700">&gt;&gt; ${esc(i.note)}</div>` : ""}`).join("")}
      <div class="hr"></div>${(t.perPerson || []).map(([n, v]) => `<div class="row"><span>${esc(n)}</span><span>${brl(v)}</span></div>`).join("")}${t.perPerson ? '<div class="hr"></div>' : ""}
      <div class="row" style="font-size:16px;font-weight:900"><span>TOTAL</span><span>${brl(t.total)}</span></div><div class="hr"></div><div class="c" style="font-size:11px">MesaPronta</div>`;
  }

  // ---------- Mesas e caixa ----------
  function mesas() {
    $("view").innerHTML = `
      <div class="p-head"><h1>Mesas e caixa</h1>
        <div style="margin-left:auto;display:flex;gap:.5rem;align-items:center">
          <input class="input" id="addN" type="number" min="1" max="50" value="${state.tables.length ? 1 : 10}" style="width:80px" />
          <button class="btn btn-primary" id="addT">+ Adicionar mesas</button>
        </div>
      </div>
      <p class="muted" style="font-size:.9rem;margin-top:-.5rem"><b>Liberar</b> a mesa permite pedidos pelo QR Code. Ao <b>fechar a conta</b> no caixa, a mesa fica livre de novo.</p>
      ${state.tables.length ? "" : `<div class="card muted" style="text-align:center">Você ainda não tem mesas. Escolha quantas quer criar e clique em <b>Adicionar mesas</b>.</div>`}
      <div class="grid g-tables">${state.tables.map((t) => {
        const b = t.session ? bill(state, t.session) : null;
        const calling = state.calls.some((c) => c.mesa === t.n);
        return `<div class="card tcard ${t.session ? "open" : ""} ${calling ? "calling" : ""}" style="display:flex;flex-direction:column;gap:.5rem;padding:1rem">
          <div class="line" style="align-items:center"><span style="font-size:1.4rem;font-weight:800">Mesa ${t.n}</span>${calling ? '<span class="bell">🔔</span>' : ""}
            ${!t.session ? `<button class="x" title="Excluir mesa" data-del="${t.n}">×</button>` : ""}</div>
          ${t.session ? `<span style="color:var(--green);font-weight:600;font-size:.85rem">● Liberada</span><span style="font-size:1.15rem;font-weight:700">${brl(b.total)}</span>
            <div style="display:flex;flex-wrap:wrap;gap:.5rem">
              <button class="btn btn-dark btn-sm" style="flex:1;white-space:nowrap" data-bill="${t.n}">Ver conta</button>
              <button class="btn btn-ghost btn-sm" style="flex:1;white-space:nowrap" data-close="${t.n}">Fechar mesa</button>
            </div>`
          : `<span class="muted" style="font-size:.85rem">○ Livre</span><span style="font-size:1.15rem;font-weight:700;color:#ccc">—</span>
            <button class="btn btn-primary btn-sm" data-open="${t.n}">Liberar mesa</button>`}
        </div>`;
      }).join("")}</div>`;
    $("addT").onclick = () => {
      const k = Math.min(50, Math.max(1, parseInt($("addN").value) || 1));
      update((s) => { let n = Math.max(0, ...s.tables.map((t) => t.n)); for (let i = 0; i < k; i++) s.tables.push({ n: ++n, session: null }); });
      refresh();
      toast(k === 1 ? "Mesa adicionada." : `${k} mesas adicionadas.`);
    };
    $("view").onclick = (e) => {
      const o = e.target.dataset.open, b = e.target.dataset.bill, d = e.target.dataset.del;
      if (o) { update((s) => (s.tables.find((t) => t.n === +o).session = uid())); refresh(); }
      if (b) openBill(+b);
      const c = e.target.dataset.close;
      if (c) {
        const total = bill(state, state.tables.find((t) => t.n === +c).session).total;
        if (!total || confirm(`A mesa ${c} tem ${brl(total)} em pedidos. Fechar mesmo assim? A mesa fica livre e os pedidos saem da tela.`)) {
          update((s) => { s.tables.find((t) => t.n === +c).session = null; s.calls = s.calls.filter((x) => x.mesa !== +c); });
          refresh();
          toast(`Mesa ${c} fechada.`);
        }
      }
      if (d && confirm(`Excluir a mesa ${d}? O QR Code dela deixa de funcionar.`)) { update((s) => (s.tables = s.tables.filter((t) => t.n !== +d))); refresh(); }
    };
  }

  function openBill(n) {
    const t = state.tables.find((x) => x.n === n);
    const b = bill(state, t.session);
    sheet(`<div class="line" style="align-items:center"><h3>Mesa ${n} · Caixa</h3><button class="x" data-close>×</button></div>
      ${b.orders.length ? b.orders.map((o) => `<div style="border-top:1px solid #eee;padding:.6rem 0">
        <div class="line muted" style="font-size:.85rem"><span>#${o.num} · <b style="color:var(--ink)">${esc(o.name)}</b> · ${time(o.at)}</span><span>${brl(o.total)}</span></div>
        ${o.items.map((i) => `<div class="line"><span>${i.qty}x ${esc(i.name)}${i.note ? ` <span class="muted" style="font-size:.85rem">(${esc(i.note)})</span>` : ""}</span><span class="muted">${brl(i.qty * i.price)}</span></div>`).join("")}
      </div>`).join("") : `<p class="muted">Nenhum pedido ainda.</p>`}
      <div class="card" style="border-color:var(--brand);margin-top:1rem">
        ${b.byName.map(([nm, v]) => `<div class="line"><span>${esc(nm)}</span><b>${brl(v)}</b></div>`).join("")}
        <div class="line" style="font-size:1.4rem;font-weight:800;border-top:1px solid #eee;margin-top:.5rem;padding-top:.5rem"><span>Total</span><span>${brl(b.total)}</span></div>
        <div style="display:flex;gap:.5rem;margin-top:1rem;flex-wrap:wrap">
          <button class="btn btn-ghost" id="pBill" style="flex:1">🖨️ Imprimir conta</button>
          <button class="btn btn-dark" id="close" style="flex:1">✓ Fechar conta (pago)</button>
        </div>
      </div>`, 640);
    $("pBill").onclick = () => printTicket(ticketHtml({ title: "CONTA DA MESA", mesa: n, at: new Date().toISOString(), items: b.orders.flatMap((o) => o.items.map((i) => ({ ...i, note: "" }))), perPerson: b.byName, total: b.total }));
    $("close").onclick = () => {
      if (!confirm(`Fechar a conta da mesa ${n} (${brl(b.total)})? A mesa ficará livre.`)) return;
      update((s) => { s.tables.find((x) => x.n === n).session = null; s.calls = s.calls.filter((c) => c.mesa !== n); });
      closeSheet();
      refresh();
      toast(`Conta da mesa ${n} fechada.`);
    };
  }

  // ---------- Cardápio ----------
  function parsePrice(v) {
    let s = String(v).trim().replace(/[^\d,.]/g, "");
    if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
    return Math.round(parseFloat(s) * 100);
  }
  const priceInput = (c) => (c ? (c / 100).toFixed(2).replace(".", ",") : "");

  function cardapio() {
    const s = state;
    $("view").innerHTML = `
      <div class="p-head"><h1>Cardápio</h1>
        <button class="btn btn-primary" style="margin-left:auto" id="newP" ${s.categories.length ? "" : "disabled"}>+ Novo produto</button></div>
      <div class="card" style="margin-bottom:1rem">
        <h2 style="font-size:1.1rem">Seções do cardápio</h2>
        <p class="muted" style="font-size:.85rem;margin:.25rem 0 .75rem">Já deixamos algumas seções prontas: renomeie, mude a ordem ou exclua as que não usar. Seções sem produto não aparecem para o cliente.</p>
        <div id="cats">${s.categories.map((c, i) => `<div class="chip">
          <span style="flex:1;font-weight:600">${esc(c.name)} <span class="muted" style="font-weight:400;font-size:.8rem">(${s.products.filter((p) => p.cat === c.id).length})</span></span>
          <button title="Subir" data-up="${i}" ${i === 0 ? "disabled" : ""}>↑</button>
          <button title="Descer" data-down="${i}" ${i === s.categories.length - 1 ? "disabled" : ""}>↓</button>
          <button title="Renomear" data-ren="${c.id}">✏️</button>
          <button title="Excluir" data-delc="${c.id}">🗑️</button></div>`).join("") || `<p class="muted" style="margin:0 0 .5rem">Nenhuma seção ainda. Comece criando, por exemplo, “Pratos” e “Bebidas”.</p>`}</div>
        <form id="fCat" style="display:flex;gap:.5rem;margin-top:.75rem">
          <input class="input" id="catName" maxlength="40" placeholder="Nome da seção (ex.: Bebidas)" />
          <button class="btn btn-dark">Adicionar</button>
        </form>
      </div>
      ${s.categories.length && !s.products.length ? `<div class="card muted" style="text-align:center;margin-bottom:1rem">Agora cadastre seus produtos em <b>+ Novo produto</b>.</div>` : ""}
      ${s.categories.map((c) => {
        const items = s.products.filter((p) => p.cat === c.id);
        return `<section class="card" style="margin-bottom:1rem"><div class="line" style="align-items:center"><h2 style="font-size:1.15rem">${esc(c.name)}</h2>
          <button class="btn btn-ghost btn-sm" data-newin="${c.id}">+ Produto aqui</button></div>
          ${items.map((p) => `<div class="prow">
            <div class="c-thumb" style="width:56px;height:56px;font-size:1.5rem;border-radius:10px">${thumb(p)}</div>
            <div style="flex:1;min-width:0"><div style="font-weight:600">${esc(p.name)} ${p.soldOut ? '<span class="tag-out">ESGOTADO</span>' : ""}</div><div class="muted" style="font-size:.85rem">${esc(p.desc)}</div></div>
            <b style="white-space:nowrap">${brl(p.price)}</b>
            <button class="btn btn-ghost btn-sm" data-edit="${p.id}">Editar</button>
            <button class="btn btn-sm" style="${p.soldOut ? "background:var(--green);color:#fff" : "background:#fdecec;color:var(--red)"}" data-sold="${p.id}">${p.soldOut ? "Voltou" : "Esgotado"}</button>
          </div>`).join("") || `<p class="muted" style="margin:.5rem 0 0;font-size:.9rem">Nenhum produto nesta seção.</p>`}</section>`;
      }).join("")}`;

    $("fCat").onsubmit = (e) => {
      e.preventDefault();
      const name = $("catName").value.trim();
      if (!name) return;
      update((st) => st.categories.push({ id: "c" + uid(), name, emoji: "🍽️" }));
      refresh();
      $("catName").focus();
    };
    $("newP").onclick = () => editProduct(null);
    $("view").onclick = (e) => {
      const d = e.target.closest("button")?.dataset;
      if (!d) return;
      if (d.newin) editProduct(null, d.newin);
      if (d.edit) editProduct(d.edit);
      if (d.sold) { update((st) => { const p = st.products.find((x) => x.id === d.sold); p.soldOut = !p.soldOut; }); refresh(); }
      if (d.up || d.down) {
        const i = +(d.up ?? d.down), j = d.up ? i - 1 : i + 1;
        update((st) => { [st.categories[i], st.categories[j]] = [st.categories[j], st.categories[i]]; });
        refresh();
      }
      if (d.ren) {
        const c = state.categories.find((x) => x.id === d.ren);
        const name = prompt("Novo nome da seção:", c.name);
        if (name && name.trim()) { update((st) => (st.categories.find((x) => x.id === d.ren).name = name.trim())); refresh(); }
      }
      if (d.delc) {
        const n = state.products.filter((p) => p.cat === d.delc).length;
        if (n) return alert(`Esta seção tem ${n} produto(s). Mova ou exclua os produtos antes de excluir a seção.`);
        if (confirm("Excluir esta seção?")) { update((st) => (st.categories = st.categories.filter((x) => x.id !== d.delc))); refresh(); }
      }
    };
  }

  function editProduct(id, catId) {
    const p = id ? state.products.find((x) => x.id === id) : { name: "", desc: "", price: 0, cat: catId || state.categories[0].id, photo: null, emoji: "🍽️" };
    let photo = p.photo;
    sheet(`<div class="line" style="align-items:center"><h3>${id ? "Editar produto" : "Novo produto"}</h3><button class="x" data-close>×</button></div>
      <form id="fP">
        <div style="display:flex;gap:1rem;align-items:center;margin:.5rem 0 1rem">
          <div class="c-thumb" id="pv" style="width:96px;height:96px">${thumb({ ...p, photo })}</div>
          <div style="display:flex;flex-direction:column;gap:.4rem">
            <label class="btn btn-ghost btn-sm" style="cursor:pointer">📷 Escolher foto<input type="file" id="pFile" accept="image/*" class="hidden" /></label>
            <button type="button" class="btn btn-ghost btn-sm ${photo ? "" : "hidden"}" id="pNoPhoto">Remover foto</button>
          </div>
        </div>
        <label class="label">Nome do produto</label>
        <input class="input" id="pName" maxlength="60" value="${esc(p.name)}" placeholder="Ex.: Filé à parmegiana" />
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem;margin-top:.8rem">
          <div><label class="label">Preço (R$)</label><input class="input" id="pPrice" inputmode="decimal" value="${priceInput(p.price)}" placeholder="29,90" /></div>
          <div><label class="label">Seção</label><select class="input" id="pCat">${state.categories.map((c) => `<option value="${c.id}" ${c.id === p.cat ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
        </div>
        <label class="label" style="margin-top:.8rem">Descrição (opcional)</label>
        <textarea class="input" id="pDesc" rows="2" maxlength="160" placeholder="Ex.: Acompanha arroz e fritas">${esc(p.desc)}</textarea>
        <p id="pErr" style="color:var(--red);font-weight:500;font-size:.9rem;margin:.5rem 0 0"></p>
        <div style="display:flex;gap:.5rem;margin-top:1rem">
          ${id ? `<button type="button" class="btn btn-ghost" id="pDel" style="color:var(--red)">Excluir</button>` : ""}
          <button class="btn btn-primary" style="flex:1">${id ? "Salvar alterações" : "Adicionar ao cardápio"}</button>
        </div>
      </form>`);
    const showPhoto = () => {
      $("pv").innerHTML = thumb({ ...p, photo });
      $("pNoPhoto").classList.toggle("hidden", !photo);
    };
    $("pFile").onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try { photo = await readImage(f, 600); showPhoto(); } catch (err) { toast("Não consegui abrir esta imagem."); }
    };
    $("pNoPhoto").onclick = () => { photo = null; showPhoto(); };
    if (id) $("pDel").onclick = () => {
      if (!confirm(`Excluir “${p.name}” do cardápio?`)) return;
      update((st) => (st.products = st.products.filter((x) => x.id !== id)));
      closeSheet(); refresh(); toast("Produto excluído.");
    };
    $("fP").onsubmit = (e) => {
      e.preventDefault();
      const name = $("pName").value.trim();
      const price = parsePrice($("pPrice").value);
      if (!name) return ($("pErr").textContent = "Informe o nome do produto.");
      if (!price || price <= 0) return ($("pErr").textContent = "Informe um preço válido, ex.: 29,90.");
      const data = { name, price, cat: $("pCat").value, desc: $("pDesc").value.trim(), photo };
      update((st) => {
        if (id) Object.assign(st.products.find((x) => x.id === id), data);
        else st.products.push({ id: "p" + uid(), emoji: "🍽️", soldOut: false, ...data });
      });
      closeSheet(); refresh();
      toast(id ? "Produto atualizado." : `“${name}” adicionado ao cardápio!`);
    };
    setTimeout(() => $("pName")?.focus(), 50);
  }

  // ---------- QR Codes ----------
  function qrcodes() {
    $("view").innerHTML = `
      <div class="p-head"><h1>QR Codes das mesas</h1>
        ${state.tables.length ? `<button class="btn btn-dark" style="margin-left:auto" data-qrprint="all">🖨️ Imprimir todos</button>` : ""}</div>
      <p class="muted" style="font-size:.9rem;margin-top:-.5rem">Imprima, recorte e cole cada QR na mesa. Cada um já abre o cardápio na mesa certa.</p>
      ${state.tables.length ? "" : `<div class="card muted" style="text-align:center">Adicione mesas em <b>Mesas e caixa</b> para gerar os QR Codes.</div>`}
      <div class="grid g-qr">${state.tables.map((t) => `<div class="qrbox"><div style="font-weight:600;font-size:.9rem">${esc(state.restaurant.name)}</div>
        <div class="pill pill-yellow" style="font-size:1.3rem;margin:.4rem 0">MESA ${t.n}</div>
        <div id="qr${t.n}" style="display:flex;justify-content:center;margin:.25rem 0"></div>
        <div style="font-weight:600;font-size:.85rem">Aponte a câmera para ver o cardápio</div>
        <div class="qr-actions">
          <button class="btn btn-ghost btn-sm" data-qrprint="${t.n}">🖨️ Imprimir</button>
          <a class="btn btn-primary btn-sm" href="${clientUrl(t.n)}">👁️ Ver cardápio</a>
        </div></div>`).join("")}</div>`;
    if (window.QRCode) state.tables.forEach((t) => new QRCode($("qr" + t.n), { text: clientUrl(t.n), width: 160, height: 160, correctLevel: QRCode.CorrectLevel.M }));
    $("view").onclick = (e) => {
      const which = e.target.closest("[data-qrprint]")?.dataset.qrprint;
      if (which) printQr(which === "all" ? state.tables.map((t) => t.n) : [+which]);
    };
  }

  // Imprime só os QR escolhidos, em folha A4 (um cartão por mesa).
  function printQr(nums) {
    const cards = nums.map((n) => {
      const src = $("qr" + n)?.querySelector("canvas")?.toDataURL() || $("qr" + n)?.querySelector("img")?.src || "";
      return `<div class="qrcard"><div class="r">${esc(state.restaurant.name)}</div><div class="m">MESA ${n}</div>
        <img src="${src}" alt=""><div class="h">Aponte a câmera para ver o cardápio</div></div>`;
    }).join("");
    const t = $("ticket");
    t.className = "qrprint";
    t.innerHTML = cards;
    const done = () => { t.className = ""; window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    setTimeout(() => window.print(), 50);
  }

  // ---------- Configurações ----------
  function config() {
    const r = state.restaurant;
    let logo = r.logo;
    $("view").innerHTML = `
      <div class="p-head"><h1>Configurações</h1></div>
      <div class="card" style="max-width:640px;margin-bottom:1rem">
        <h2 style="font-size:1.1rem;margin-bottom:1rem">Restaurante</h2>
        <label class="label">Logo (aparece no canto superior esquerdo do cardápio)</label>
        <div style="display:flex;gap:1rem;align-items:center;margin-bottom:1rem">
          <div class="c-logo" id="lgPv" style="width:64px;height:64px;font-size:1.5rem">${logoHtml({ ...r, logo })}</div>
          <label class="btn btn-ghost btn-sm" style="cursor:pointer">Enviar logo<input type="file" id="lgFile" accept="image/*" class="hidden" /></label>
          <button class="btn btn-ghost btn-sm ${logo ? "" : "hidden"}" id="lgDel">Remover</button>
        </div>
        <label class="label">Nome</label><input class="input" id="cName" value="${esc(r.name)}" maxlength="60" />
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:.75rem;margin-top:.8rem">
          <div><label class="label">Abre às</label><input class="input" type="time" id="cOpen" value="${r.openTime}" /></div>
          <div><label class="label">Fecha às</label><input class="input" type="time" id="cClose" value="${r.closeTime}" /></div>
          <div><label class="label">Tolerância (min)</label><input class="input" type="number" min="0" max="120" id="cGrace" value="${r.grace}" /></div>
        </div>
        <p class="muted" style="font-size:.8rem">Depois do horário de fechamento, o cliente ainda pode pedir durante a tolerância.</p>
        <label style="display:flex;gap:.5rem;align-items:center;margin-top:.5rem"><input type="checkbox" id="cAuto" ${r.autoPrint ? "checked" : ""} /> Imprimir pedidos automaticamente</label>
        <button class="btn btn-primary" id="cSave" style="margin-top:1rem">Salvar</button>
      </div>
      <div class="card" style="max-width:640px;margin-bottom:1rem">
        <h2 style="font-size:1.1rem;margin-bottom:.5rem">Impressora térmica</h2>
        <p class="muted" style="font-size:.9rem">Cada pedido novo sai impresso na cozinha em papel de 80mm, com o número da mesa em destaque.</p>
        <button class="btn btn-dark" id="cTest">🖨️ Imprimir pedido de teste</button>
      </div>
      <div class="card" style="max-width:640px">
        <h2 style="font-size:1.1rem;margin-bottom:.5rem">Dados da demonstração</h2>
        <p class="muted" style="font-size:.9rem">${MP.isSample() ? "Volta o restaurante de exemplo ao estado inicial." : "Apaga os pedidos de teste (mantém cardápio e mesas), ou exclui a conta inteira deste navegador."}</p>
        <div style="display:flex;gap:.5rem;flex-wrap:wrap">
          <button class="btn btn-ghost" id="dOrders">${MP.isSample() ? "Recomeçar exemplo" : "Apagar pedidos de teste"}</button>
          ${MP.isSample() ? "" : `<button class="btn btn-ghost" id="dAcc" style="color:var(--red)">Excluir minha conta</button>`}
        </div>
      </div>`;
    const showLogo = () => { $("lgPv").innerHTML = logoHtml({ ...r, logo }); $("lgDel").classList.toggle("hidden", !logo); };
    $("lgFile").onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try { logo = await readImage(f, 200, "image/png"); showLogo(); toast("Logo carregada. Clique em Salvar."); } catch (err) { toast("Não consegui abrir esta imagem."); }
    };
    $("lgDel").onclick = () => { logo = null; showLogo(); };
    $("cSave").onclick = () => {
      update((s) => Object.assign(s.restaurant, { logo, name: $("cName").value.trim() || "Restaurante", openTime: $("cOpen").value || "00:00", closeTime: $("cClose").value || "23:59", grace: Math.max(0, +$("cGrace").value || 0), autoPrint: $("cAuto").checked }));
      refresh();
      toast("Configurações salvas.");
    };
    $("cTest").onclick = () => printTicket(ticketHtml({ title: "PEDIDO DE TESTE", mesa: 7, num: 123, name: "Cliente Teste", at: new Date().toISOString(),
      items: [{ qty: 2, name: "Parmegiana", price: 5990, note: "Uma sem cebola" }, { qty: 1, name: "Batata frita", price: 3290 }, { qty: 3, name: "Refrigerante lata", price: 690, note: "Bem gelado" }], total: 17340 }));
    $("dOrders").onclick = () => {
      if (MP.isSample()) {
        if (!confirm("Voltar o exemplo ao estado inicial?")) return;
        MP.reset();
      } else {
        if (!confirm("Apagar todos os pedidos e chamados de teste? Cardápio e mesas continuam.")) return;
        update((s) => { s.orders = []; s.calls = []; s.nextOrder = 1; s.tables.forEach((t) => (t.session = null)); });
      }
      seenOrders = new Set(); seenCalls = new Set();
      refresh();
      toast("Pronto.");
    };
    if ($("dAcc")) $("dAcc").onclick = () => {
      if (!confirm("Excluir sua conta de teste e todo o cardápio dela deste navegador? Não dá para desfazer.")) return;
      MP.deleteAccount();
      location.reload();
    };
  }
})();
