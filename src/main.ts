import OBR, { type Image, type Item, type Player } from "@owlbear-rodeo/sdk";
import "./style.css";
import { CH_REQUEST, CH_RESPONSE, MAX_HEARTS, REQUEST_TIMEOUT_MS } from "./constants";
import { COLOR_NAME, COLOR_NAME_PLURAL, effectLevel } from "./effects";
import { canControl, emptyChar, grantHeart, heartsOf, isLocked, releaseUse, revokeHeart, setOwners, spendHearts, totals } from "./rules";
import {
  type Archive,
  charactersFrom,
  displayName,
  getArchive,
  getMe,
  getSceneState,
  mutateChar,
  readData,
  startNewScene,
  uid,
} from "./store";
import type { CharData, HeartColor, HistoryEntry, SceneState, SpendRequest, SpendResponse } from "./types";

/* ================= Estado ================= */

type View =
  | { name: "list" }
  | { name: "char"; id: string }
  | { name: "bond"; id: string; target: string }
  | { name: "history" };

interface Snapshot {
  ready: boolean;
  me: { id: string; role: "GM" | "PLAYER" };
  items: Image[];
  data: Map<string, CharData | null>;
  scene: SceneState;
  archive: Archive;
  party: Player[];
}

const ui = {
  view: { name: "list" } as View,
  grantColor: null as HeartColor | null,
  spend: null as { color: HeartColor; count: number; effectId: string | null } | null,
  busy: false,
};

let snap: Snapshot = {
  ready: false,
  me: { id: "", role: "PLAYER" },
  items: [],
  data: new Map(),
  scene: { number: 1, startedAt: 0, log: [] },
  archive: {},
  party: [],
};

const prevCounts = new Map<string, number>(); // para animar corações recém-ganhos
const app = document.getElementById("app") as HTMLElement;
const tip = document.getElementById("tip") as HTMLElement;

/* ================= Utilidades ================= */

const esc = (s: unknown): string =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

const isGM = () => snap.me.role === "GM";
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const fmtDate = (t: number) =>
  new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

const HEART_PATH =
  "M12 21C12 21 3.5 15.8 2.2 10.2 1.5 7 3.6 4.5 6.5 4.5c2.3 0 4 1.2 5.5 3.3 1.5-2.1 3.2-3.3 5.5-3.3 2.9 0 5 2.5 4.3 5.7C20.5 15.8 12 21 12 21z";

function heart(color: HeartColor, on: boolean, cls = ""): string {
  return `<svg class="h h-${color} ${on ? "on" : "off"} ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${HEART_PATH}"/></svg>`;
}

function toast(msg: string, variant: "SUCCESS" | "ERROR" | "INFO" | "WARNING" = "INFO"): void {
  void OBR.notification.show(msg, variant);
}

function modal(html: string, confirmLabel: string, danger = false): Promise<boolean> {
  return new Promise((resolve) => {
    const el = document.createElement("div");
    el.className = "overlay";
    el.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}
      <div class="actions"><button class="btn ${danger ? "danger" : "primary"}" data-m="ok">${esc(confirmLabel)}</button>
      <button class="btn ghost" data-m="no">Cancelar</button></div></div>`;
    const done = (v: boolean) => {
      el.remove();
      resolve(v);
    };
    el.addEventListener("click", (e) => {
      const m = (e.target as HTMLElement).closest("[data-m]")?.getAttribute("data-m");
      if (m === "ok") done(true);
      else if (m === "no" || e.target === el) done(false);
    });
    document.body.appendChild(el);
    (el.querySelector('[data-m="no"]') as HTMLElement).focus();
  });
}

/* ================= Dados ================= */

async function refresh(): Promise<void> {
  const ready = await OBR.scene.isReady();
  if (!ready) {
    snap = { ...snap, ready: false };
    return render();
  }
  const [me, items, scene, archive, party] = await Promise.all([
    getMe(),
    OBR.scene.items.getItems(),
    getSceneState(),
    getArchive(),
    OBR.party.getPlayers(),
  ]);
  const chars = charactersFrom(items).sort((a, b) => displayName(a).localeCompare(displayName(b), "pt-BR"));
  const data = new Map<string, CharData | null>();
  for (const c of chars) data.set(c.id, readData(c as Item));
  snap = { ready: true, me, items: chars, data, scene, archive, party };
  render();
}

let refreshTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleRefresh(): void {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => void refresh().catch((e) => console.error("[Corações]", e)), 80);
}

function dataFor(id: string): CharData {
  const item = snap.items.find((i) => i.id === id);
  return snap.data.get(id) ?? emptyChar(id, item ? displayName(item) : "?");
}

function visibleChars(): Image[] {
  if (isGM()) return snap.items;
  return snap.items.filter((i) => canControl(dataFor(i.id), snap.me.id, false));
}

/** Alvos possíveis: outros personagens ativos + vínculos com personagens que já saíram da cena. */
interface Target {
  id: string;
  name: string;
  image?: string;
  removed: boolean;
}

function targetsOf(id: string): Target[] {
  const data = dataFor(id);
  const active = snap.items.filter((i) => i.id !== id);
  const list: Target[] = active.map((i) => ({ id: i.id, name: displayName(i), image: i.image.url, removed: false }));
  for (const [tid, b] of Object.entries(data.bonds)) {
    if (tid !== id && !snap.items.some((i) => i.id === tid) && (b.red.length || b.black.length)) {
      list.push({ id: tid, name: b.name, image: undefined, removed: true });
    }
  }
  return list;
}

/* ================= Renderização ================= */

let pendingRender = false;
function render(): void {
  if (document.activeElement?.tagName === "TEXTAREA") {
    pendingRender = true;
    return;
  }
  pendingRender = false;
  hideTip();
  if (!snap.ready) {
    app.innerHTML = `${topBar(false)}<p class="muted-empty">Abra uma cena no Owlbear Rodeo para usar os corações.</p>`;
    return;
  }
  const v = ui.view;
  let body = "";
  if (v.name === "list") body = listView();
  else if (v.name === "char") body = charView(v.id);
  else if (v.name === "bond") body = bondView(v.id, v.target);
  else body = historyView();
  app.innerHTML = topBar(true) + body;
}

function topBar(withActions: boolean): string {
  const gm = withActions && isGM();
  return `<div class="top">
    <h1 class="grow">Corações</h1>
    ${withActions ? `<span class="ribbon" title="Cena narrativa atual">Cena ${snap.scene.number}</span>` : ""}
    ${gm ? `<button class="btn primary small" data-act="new-scene">NOVA CENA</button>` : ""}
    ${gm && ui.view.name !== "history" ? `<button class="btn small" data-act="nav-history">Histórico</button>` : ""}
  </div>`;
}

function lockBadge(data: CharData): string {
  return isLocked(data, snap.scene.number)
    ? `<div class="lock locked">🔒 CORAÇÕES UTILIZADOS NESTA CENA</div>`
    : `<div class="lock free">${heart("red", true, "sm")}${heart("black", true, "sm")} USO DISPONÍVEL</div>`;
}

function listView(): string {
  const chars = visibleChars();
  if (chars.length === 0) {
    return snap.items.length === 0
      ? `<p class="muted-empty">Nenhum personagem na camada CHARACTER desta cena.</p>`
      : `<p class="muted-empty">O mestre ainda não vinculou você a um personagem. Peça para ele atribuir um token a você.</p>`;
  }
  const rows = chars
    .map((c) => {
      const d = dataFor(c.id);
      const t = totals(d);
      const nBonds = Object.values(d.bonds).filter((b) => b.red.length + b.black.length > 0).length;
      const owners = d.owners.length;
      return `<li><button class="row" data-act="open-char" data-id="${esc(c.id)}">
        <img class="avatar" src="${esc(c.image.url)}" alt="" loading="lazy" />
        <span class="body">
          <div class="name">${esc(displayName(c))}</div>
          <div class="meta">
            <span class="count">${heart("red", t.red > 0, "sm")} ${t.red}</span>
            <span class="count">${heart("black", t.black > 0, "sm")} ${t.black}</span>
            ${nBonds > 0 ? `<span class="chip">${nBonds} ${plural(nBonds, "vínculo", "vínculos")}</span>` : ""}
            ${isLocked(d, snap.scene.number) ? `<span class="chip warn">🔒 usou</span>` : ""}
            ${isGM() && owners === 0 ? `<span class="chip warn">sem jogador</span>` : ""}
          </div>
        </span>
      </button></li>`;
    })
    .join("");
  const archived = isGM() ? archivedNote() : "";
  return `<ul class="list">${rows}</ul>${archived}`;
}

function archivedNote(): string {
  const n = Object.keys(snap.archive).length;
  return n
    ? `<p class="small dim" style="margin-top:12px">${n} ${plural(n, "personagem removido tem", "personagens removidos têm")} registros guardados (aparecem no Histórico).</p>`
    : "";
}

function charView(id: string): string {
  const item = snap.items.find((i) => i.id === id);
  if (!item) return `<button class="back" data-act="nav-list">‹ Voltar</button><p class="muted-empty">Este personagem não está mais na cena.</p>`;
  const d = dataFor(id);
  if (!canControl(d, snap.me.id, isGM())) {
    return `<button class="back" data-act="nav-list">‹ Voltar</button><p class="muted-empty">Você não tem acesso a este personagem.</p>`;
  }
  const t = totals(d);
  const rows = targetsOf(id)
    .map((tg) => {
      const b = d.bonds[tg.id];
      const red = b?.red.length ?? 0;
      const black = b?.black.length ?? 0;
      return `<li><button class="row ${tg.removed ? "removed" : ""}" data-act="open-bond" data-target="${esc(tg.id)}">
        ${tg.image ? `<img class="avatar" src="${esc(tg.image)}" alt="" loading="lazy" />` : `<span class="avatar"></span>`}
        <span class="body"><div class="name">${esc(tg.name)}</div>
          <div class="meta">${tg.removed ? `<span class="chip">removido da cena</span>` : ""}</div></span>
        <span class="hearts">${[1, 2, 3].map((n) => heart("red", n <= red, "sm")).join("")}</span>
        <span class="hearts">${[1, 2, 3].map((n) => heart("black", n <= black, "sm")).join("")}</span>
      </button></li>`;
    })
    .join("");

  const gmBlock = isGM() ? ownersBlock(d) : "";
  return `<button class="back" data-act="nav-list">‹ Personagens</button>
    <div class="card">
      <div style="display:flex;gap:12px;align-items:center">
        <img class="avatar lg" src="${esc(item.image.url)}" alt="" />
        <div style="flex:1;min-width:0">
          <h2>${esc(displayName(item))}</h2>
          <div class="meta" style="display:flex;gap:12px;margin-top:4px">
            <span class="count">${heart("red", t.red > 0, "sm")} ${t.red}</span>
            <span class="count">${heart("black", t.black > 0, "sm")} ${t.black}</span>
          </div>
        </div>
      </div>
      <div style="margin-top:10px">${lockBadge(d)}</div>
      ${isGM() && isLocked(d, snap.scene.number) ? `<div class="actions"><button class="btn small" data-act="release">Liberar uso (correção)</button></div>` : ""}
    </div>
    ${gmBlock}
    <h3 style="margin:4px 0 6px">GERENCIAR VÍNCULOS</h3>
    ${rows ? `<ul class="list">${rows}</ul>` : `<p class="muted-empty">Não há outros personagens na cena.</p>`}`;
}

function ownersBlock(d: CharData): string {
  const players = snap.party.filter((p) => p.role === "PLAYER");
  const all = [...players];
  // mantém visível quem já está atribuído mas saiu da sala
  const chips = all
    .map(
      (p) => `<label><input type="checkbox" data-act="toggle-owner" data-player="${esc(p.id)}" ${d.owners.includes(p.id) ? "checked" : ""}/> ${esc(p.name)}</label>`,
    )
    .join("");
  const absent = d.owners.filter((o) => !players.some((p) => p.id === o)).length;
  return `<div class="card"><header><h3>Quem controla este personagem</h3></header>
    ${chips ? `<div class="owners">${chips}</div>` : `<p class="small dim">Nenhum jogador conectado agora. Peça para entrarem na sala para atribuir.</p>`}
    ${absent ? `<p class="small dim">+ ${absent} ${plural(absent, "jogador atribuído que está offline", "jogadores atribuídos que estão offline")}.</p>` : ""}
    <p class="small dim">O Owlbear não informa quem é dono de cada token, por isso a atribuição é feita aqui, pelo mestre.</p></div>`;
}

function bondView(id: string, targetId: string): string {
  const item = snap.items.find((i) => i.id === id);
  const d = dataFor(id);
  if (!item || !canControl(d, snap.me.id, isGM())) {
    return `<button class="back" data-act="nav-list">‹ Voltar</button><p class="muted-empty">Personagem indisponível.</p>`;
  }
  const tg = targetsOf(id).find((t) => t.id === targetId);
  const bond = d.bonds[targetId];
  const tname = tg?.name ?? bond?.name ?? "?";
  const section = (color: HeartColor) => heartSection(id, targetId, color, bond ? bond[color].length : 0);
  const mayAct = canControl(d, snap.me.id, isGM());
  return `<button class="back" data-act="back-char">‹ ${esc(displayName(item))}</button>
    <div class="card">
      <div style="display:flex;gap:10px;align-items:center">
        <img class="avatar" src="${esc(item.image.url)}" alt="" />
        <h2 style="flex:1;min-width:0">${esc(displayName(item))} → ${esc(tname)}</h2>
        ${tg?.image ? `<img class="avatar" src="${esc(tg.image)}" alt="" />` : ""}
      </div>
      <div style="margin-top:10px">${lockBadge(d)}</div>
    </div>
    ${section("red")}${section("black")}
    ${mayAct ? spendPanel(d, targetId, tname) : ""}`;
}

function heartSection(id: string, targetId: string, color: HeartColor, count: number): string {
  const d = dataFor(id);
  const list = heartsOf(d.bonds[targetId], color);
  const key = `${id}:${targetId}:${color}`;
  const prev = prevCounts.get(key) ?? count;
  prevCounts.set(key, count);
  const icons = [1, 2, 3]
    .map(
      (n) =>
        `<button class="hbtn" data-tip-color="${color}" data-tip-n="${n}" aria-label="Efeito de ${n} ${plural(n, "coração", "corações")} ${COLOR_NAME_PLURAL[color]}">${heart(color, n <= count, "lg " + (n <= count && n > prev ? "pop" : ""))}</button>`,
    )
    .join("");
  const reasons = list
    .map(
      (h) => `<li><span class="r ${h.reason ? "" : "empty"}">${esc(h.reason || "Sem justificativa registrada")}</span>
        <small>cena ${h.scene}</small>
        ${isGM() ? `<button class="btn small danger" data-act="revoke-heart" data-color="${color}" data-heart="${esc(h.id)}" aria-label="Remover este coração">remover</button>` : ""}</li>`,
    )
    .join("");
  const grantForm =
    isGM() && ui.grantColor === color
      ? `<div style="margin-top:8px"><textarea id="reason" maxlength="200" placeholder="Qual cena impactante justifica este coração? (opcional)"></textarea>
         <div class="actions"><button class="btn primary" data-act="grant-confirm" ${count >= MAX_HEARTS ? "disabled" : ""}>Conceder coração</button>
         <button class="btn ghost" data-act="grant-cancel">Cancelar</button></div></div>`
      : "";
  const gmActions =
    isGM() && ui.grantColor !== color
      ? `<div class="actions"><button class="btn small" data-act="grant-start" data-color="${color}" ${count >= MAX_HEARTS ? "disabled" : ""}>+ Conceder</button>
         <button class="btn small" data-act="revoke-last" data-color="${color}" ${count === 0 ? "disabled" : ""}>− Remover último</button></div>`
      : "";
  return `<div class="card"><header><h3>${color === "red" ? "Corações vermelhos · afeto" : "Corações pretos · ressentimento"}</h3>
      <span class="small dim">${count}/${MAX_HEARTS}</span></header>
    <div class="hearts" role="group">${icons}</div>
    <p class="small dim" style="margin:4px 0 0">Passe o mouse (ou toque) em um coração para ver o efeito.</p>
    ${reasons ? `<ul class="reasons">${reasons}</ul>` : ""}${gmActions}${grantForm}</div>`;
}

function spendPanel(d: CharData, targetId: string, tname: string): string {
  const locked = isLocked(d, snap.scene.number);
  const bond = d.bonds[targetId];
  const row = (color: HeartColor) => {
    const have = bond ? bond[color].length : 0;
    const btns = [1, 2, 3]
      .map(
        (n) =>
          `<button class="${color}" data-act="spend-pick" data-color="${color}" data-count="${n}" aria-pressed="${ui.spend?.color === color && ui.spend.count === n}" ${locked || n > have ? "disabled" : ""}>${n}</button>`,
      )
      .join("");
    return `<div class="spendrow"><span class="lbl">${heart(color, true, "sm")} ${color === "red" ? "Vermelhos" : "Pretos"}</span><span class="seg">${btns}</span><small class="dim">${have} disp.</small></div>`;
  };
  let effect = "";
  if (ui.spend && !locked) {
    const { color, count } = ui.spend;
    const lvl = effectLevel(color, count);
    if (lvl) {
      const opts = lvl.options
        .map(
          (o) =>
            `<label><input type="radio" name="eff" data-act="spend-effect" value="${o.id}" ${ui.spend?.effectId === o.id ? "checked" : ""}/><span>${esc(o.label)}</span></label>`,
        )
        .join("");
      effect = `<div class="effect ${color}">
        <strong>${heart(color, true, "sm")} ${count} ${plural(count, "coração", "corações")} ${COLOR_NAME_PLURAL[color]} · EFEITO DISPONÍVEL</strong>
        <div class="small dim">${lvl.options.length > 1 ? "Escolha apenas UM dos efeitos:" : "Efeito:"}</div>${opts}
        <div class="actions"><button class="btn primary" data-act="spend-confirm" ${ui.spend.effectId && !ui.busy ? "" : "disabled"}>CONFIRMAR GASTO</button>
        <button class="btn ghost" data-act="spend-cancel">Cancelar</button></div></div>`;
    }
  }
  return `<div class="card"><header><h3>GASTAR CORAÇÕES</h3><small class="dim">com ${esc(tname)}</small></header>
    ${locked ? `<p class="small" style="color:#f0a0ac">Já usado nesta cena. Libera quando o mestre iniciar a próxima.</p>` : ""}
    ${row("red")}${row("black")}${effect}
    <p class="small dim" style="margin:8px 0 0">Só um gasto por cena, de uma única cor. Corações gastos não voltam.</p></div>`;
}

function historyView(): string {
  const entries: { who: string; e: HistoryEntry; archived: boolean }[] = [];
  for (const c of snap.items) for (const e of dataFor(c.id).history) entries.push({ who: displayName(c), e, archived: false });
  for (const a of Object.values(snap.archive)) for (const e of a.data.history) entries.push({ who: a.data.name, e, archived: true });
  entries.sort((a, b) => b.e.at - a.e.at);
  const items = entries
    .slice(0, 120)
    .map(({ who, e, archived }) => `<li class="k-${e.kind}"><div class="who">${esc(who)}${archived ? ` <span class="chip">removido</span>` : ""}</div>
      <div>${describe(e)}</div><small class="dim">Cena ${e.scene} · ${fmtDate(e.at)}</small></li>`)
    .join("");
  return `<button class="back" data-act="nav-list">‹ Personagens</button>
    <h2 style="margin-bottom:8px">Histórico</h2>
    ${items ? `<ul class="log">${items}</ul>` : `<p class="muted-empty">Nada registrado ainda.</p>`}`;
}

function describe(e: HistoryEntry): string {
  const cor = e.color ? COLOR_NAME[e.color] : "";
  const corP = e.color ? COLOR_NAME_PLURAL[e.color] : "";
  const alvo = esc(e.targetName ?? "?");
  switch (e.kind) {
    case "spend":
      return `Utilizou ${e.count} ${plural(e.count ?? 1, "coração", "corações")} ${corP} com ${alvo}.<br>Efeito: ${esc(e.effectLabel ?? "")}.<br>Corações restantes: ${e.remaining ?? 0}.`;
    case "grant":
      return `Ganhou 1 coração ${cor} com ${alvo}.${e.reason ? `<br>Motivo: ${esc(e.reason)}` : ""}`;
    case "revoke":
      return `Mestre removeu 1 coração ${cor} do vínculo com ${alvo}.`;
    case "release":
      return `Mestre liberou o uso de corações desta cena.`;
  }
}

/* ================= Tooltip (mouse e toque) ================= */

function tipHtml(color: HeartColor, n: number): string {
  const lvl = effectLevel(color, n);
  if (!lvl) return "";
  return `<strong>${esc(lvl.name)}</strong> · ${n} ${plural(n, "coração", "corações")} ${COLOR_NAME_PLURAL[color]}
    <ul>${lvl.options.map((o) => `<li>${esc(o.label)}</li>`).join("")}</ul>
    ${lvl.options.length > 1 ? `<p><b>Escolha apenas UM</b> dos efeitos acima.</p>` : ""}
    <p class="dim">Custo: ${n} ${plural(n, "coração", "corações")}. Uso: 1 vez por cena para todo o personagem, com uma única cor. Não cumulativo com outros níveis.</p>`;
}

function showTip(el: HTMLElement): void {
  const color = el.dataset.tipColor as HeartColor;
  const n = Number(el.dataset.tipN);
  tip.innerHTML = tipHtml(color, n);
  tip.hidden = false;
  const r = el.getBoundingClientRect();
  const w = Math.min(290, window.innerWidth - 16);
  tip.style.width = `${w}px`;
  const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8));
  tip.style.left = `${left}px`;
  const below = r.bottom + 8;
  const h = tip.offsetHeight;
  tip.style.top = `${below + h > window.innerHeight ? Math.max(8, r.top - h - 8) : below}px`;
  tip.dataset.for = `${color}${n}`;
}
function hideTip(): void {
  tip.hidden = true;
  delete tip.dataset.for;
}

/* ================= Ações ================= */

async function requestSpend(req: SpendRequest): Promise<SpendResponse> {
  return new Promise((resolve) => {
    let off: () => void = () => {};
    const timer = setTimeout(() => {
      off();
      resolve({ requestId: req.requestId, ok: false, error: "O mestre não respondeu. Ele precisa estar na sala com a extensão ativa." });
    }, REQUEST_TIMEOUT_MS);
    off = OBR.broadcast.onMessage(CH_RESPONSE, (e) => {
      const r = e.data as SpendResponse;
      if (r?.requestId === req.requestId) {
        clearTimeout(timer);
        off();
        resolve(r);
      }
    });
    OBR.broadcast.sendMessage(CH_REQUEST, req).catch((err) => {
      clearTimeout(timer);
      off();
      resolve({ requestId: req.requestId, ok: false, error: `Falha ao enviar o pedido: ${String(err)}` });
    });
  });
}

async function doSpend(): Promise<void> {
  const v = ui.view;
  if (v.name !== "bond" || !ui.spend || !ui.spend.effectId || ui.busy) return;
  const { color, count, effectId } = ui.spend;
  const tg = targetsOf(v.id).find((t) => t.id === v.target);
  const lvl = effectLevel(color, count);
  const eff = lvl?.options.find((o) => o.id === effectId);
  const sure = await modal(
    `<p><strong>Gastar ${count} ${plural(count, "coração", "corações")} ${COLOR_NAME_PLURAL[color]} com ${esc(tg?.name ?? "?")}?</strong></p>
     <p>Efeito: ${esc(eff?.label ?? "")}</p>
     <p class="small dim">Os corações gastos não voltam e este personagem não poderá usar corações até a próxima cena.</p>`,
    "Confirmar gasto",
  );
  if (!sure) return;

  ui.busy = true;
  render();
  try {
    // Revalida com o estado mais recente antes de qualquer envio.
    await refresh();
    const cur = dataFor(v.id);
    const args = { targetId: v.target, color, count, effectId };
    const pre = spendHearts(cur, args, { now: Date.now(), sceneNumber: snap.scene.number, id: uid });
    if (!pre.ok) {
      toast(pre.error, "ERROR");
      return;
    }
    if (isGM()) {
      const scene = await getSceneState();
      const res = await mutateChar(v.id, (c) =>
        spendHearts(c, args, { now: Date.now(), sceneNumber: scene.number, id: uid, by: snap.me.id }),
      );
      toast(res.ok ? "Corações gastos." : res.error, res.ok ? "SUCCESS" : "ERROR");
      if (res.ok) ui.spend = null;
    } else {
      const r = await requestSpend({ requestId: uid(), type: "spend", tokenId: v.id, claimedPlayerId: snap.me.id, ...args });
      toast(r.ok ? "Corações gastos." : (r.error ?? "Gasto recusado."), r.ok ? "SUCCESS" : "ERROR");
      if (r.ok) ui.spend = null;
    }
  } catch (e) {
    console.error("[Corações]", e);
    toast("Não foi possível concluir o gasto. Tente de novo.", "ERROR");
  } finally {
    ui.busy = false;
    await refresh();
  }
}

async function gmMutate(id: string, rule: Parameters<typeof mutateChar>[1], okMsg?: string): Promise<void> {
  try {
    const res = await mutateChar(id, rule);
    if (!res.ok) toast(res.error, "ERROR");
    else if (okMsg) toast(okMsg, "SUCCESS");
  } catch (e) {
    console.error("[Corações]", e);
    toast("Não foi possível salvar. Verifique sua conexão com a sala.", "ERROR");
  }
  await refresh();
}

async function onClick(ev: Event): Promise<void> {
  const target = ev.target as HTMLElement;

  const tipEl = target.closest<HTMLElement>("[data-tip-color]");
  if (tipEl) {
    const key = `${tipEl.dataset.tipColor}${tipEl.dataset.tipN}`;
    if (!tip.hidden && tip.dataset.for === key) hideTip();
    else showTip(tipEl);
    return;
  }
  hideTip();

  const el = target.closest<HTMLElement>("[data-act]");
  if (!el || (el as HTMLInputElement).type === "checkbox" || (el as HTMLInputElement).type === "radio") return;
  const act = el.dataset.act;
  const v = ui.view;
  const gmOnly = () => isGM();
  const ctx = () => ({ now: Date.now(), sceneNumber: snap.scene.number, id: uid, by: snap.me.id });

  switch (act) {
    case "open-char":
      ui.view = { name: "char", id: el.dataset.id as string };
      break;
    case "open-bond":
      if (v.name === "char") ui.view = { name: "bond", id: v.id, target: el.dataset.target as string };
      ui.spend = null;
      ui.grantColor = null;
      break;
    case "back-char":
      if (v.name === "bond") ui.view = { name: "char", id: v.id };
      ui.spend = null;
      ui.grantColor = null;
      break;
    case "nav-list":
      ui.view = { name: "list" };
      break;
    case "nav-history":
      if (gmOnly()) ui.view = { name: "history" };
      break;
    case "new-scene": {
      if (!gmOnly()) return;
      const ok = await modal(
        `<p><strong>Iniciar uma nova cena narrativa?</strong></p><p class="small dim">Todos os personagens poderão usar corações de novo. As quantidades de corações não mudam.</p>`,
        "Iniciar nova cena",
      );
      if (!ok) return;
      try {
        const s = await startNewScene();
        toast(`Cena ${s.number} iniciada. Corações liberados.`, "SUCCESS");
      } catch (e) {
        console.error("[Corações]", e);
        toast("Não foi possível iniciar a nova cena.", "ERROR");
      }
      await refresh();
      return;
    }
    case "release":
      if (gmOnly() && v.name === "char") {
        const id = v.id;
        await gmMutate(id, (c) => releaseUse(c, ctx()), "Uso liberado.");
      }
      return;
    case "grant-start":
      ui.grantColor = el.dataset.color as HeartColor;
      break;
    case "grant-cancel":
      ui.grantColor = null;
      break;
    case "grant-confirm":
      if (gmOnly() && v.name === "bond" && ui.grantColor) {
        const color = ui.grantColor;
        const reason = (document.getElementById("reason") as HTMLTextAreaElement | null)?.value ?? "";
        const tg = targetsOf(v.id).find((t) => t.id === v.target);
        ui.grantColor = null;
        await gmMutate(v.id, (c) => grantHeart(c, { targetId: v.target, targetName: tg?.name ?? "?", color, reason }, ctx()), "Coração concedido.");
      }
      return;
    case "revoke-last":
    case "revoke-heart":
      if (gmOnly() && v.name === "bond") {
        const color = el.dataset.color as HeartColor;
        const heartId = el.dataset.heart;
        const ok = await modal(`<p>Remover este coração ${COLOR_NAME[color]}? Use só para corrigir um registro.</p>`, "Remover", true);
        if (ok) await gmMutate(v.id, (c) => revokeHeart(c, { targetId: v.target, color, heartId }, ctx()), "Coração removido.");
      }
      return;
    case "spend-pick": {
      const color = el.dataset.color as HeartColor;
      const count = Number(el.dataset.count);
      const same = ui.spend?.color === color && ui.spend.count === count;
      ui.spend = same ? null : { color, count, effectId: effectLevel(color, count)?.options.length === 1 ? (effectLevel(color, count)?.options[0].id ?? null) : null };
      break;
    }
    case "spend-cancel":
      ui.spend = null;
      break;
    case "spend-confirm":
      await doSpend();
      return;
    default:
      return;
  }
  render();
}

async function onChange(ev: Event): Promise<void> {
  const el = ev.target as HTMLInputElement;
  const act = el.dataset?.act;
  if (act === "spend-effect" && ui.spend) {
    ui.spend.effectId = el.value;
    render();
  } else if (act === "toggle-owner" && isGM() && ui.view.name === "char") {
    const id = ui.view.id;
    const player = el.dataset.player as string;
    const cur = dataFor(id).owners;
    const next = el.checked ? [...cur, player] : cur.filter((o) => o !== player);
    await gmMutate(id, (c) => setOwners(c, next));
  }
}

/* ================= Inicialização ================= */

app.addEventListener("click", (e) => void onClick(e));
app.addEventListener("change", (e) => void onChange(e));
app.addEventListener("focusout", () => {
  if (pendingRender) setTimeout(render, 0);
});
app.addEventListener("pointerover", (e) => {
  const pe = e as PointerEvent;
  if (pe.pointerType !== "mouse") return;
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-tip-color]");
  if (el) showTip(el);
});
app.addEventListener("pointerout", (e) => {
  if ((e as PointerEvent).pointerType === "mouse" && (e.target as HTMLElement).closest("[data-tip-color]")) hideTip();
});
document.addEventListener("click", (e) => {
  if (!(e.target as HTMLElement).closest("#app, #tip")) hideTip();
});

OBR.onReady(() => {
  void refresh();
  OBR.scene.items.onChange(scheduleRefresh);
  OBR.scene.onReadyChange(scheduleRefresh);
  OBR.scene.onMetadataChange(scheduleRefresh);
  OBR.party.onChange(scheduleRefresh);
  OBR.player.onChange(scheduleRefresh);
});

