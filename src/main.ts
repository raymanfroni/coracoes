import OBR, { isImage, type Image, type Item } from "@owlbear-rodeo/sdk";
import "./style.css";
import { KEY_CHAR } from "./constants";
import { type CharData, type HeartColor, emptyChar, nextCount, parseChar, setHearts } from "./data";
import { COLOR_NAME_PLURAL, effectLevel } from "./effects";

const app = document.getElementById("app") as HTMLElement;

const HEART_PATH =
  "M12 21C12 21 3.5 15.8 2.2 10.2 1.5 7 3.6 4.5 6.5 4.5c2.3 0 4 1.2 5.5 3.3 1.5-2.1 3.2-3.3 5.5-3.3 2.9 0 5 2.5 4.3 5.7C20.5 15.8 12 21 12 21z";

const esc = (s: unknown): string =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const name = (i: Item) => i.name?.trim() || "Sem nome";
const isChar = (i: Item): i is Image => i.layer === "CHARACTER" && isImage(i);

let ownerId: string | null = null;
let all: Image[] = [];
let data: CharData | null = null;
let info = "Passe o mouse (ou toque) em um coração para ver o efeito.";
const prev = new Map<string, number>();

function heart(color: HeartColor, on: boolean, n: number, targetId: string, count: number): string {
  const key = `${targetId}:${color}`;
  const pop = on && n === count && count > (prev.get(key) ?? count) ? "pop" : "";
  return `<button class="hbtn" data-t="${esc(targetId)}" data-c="${color}" data-n="${n}" aria-label="${n} ${plural(n, "coração", "corações")} ${COLOR_NAME_PLURAL[color]}">
    <svg class="h h-${color} ${on ? "on" : "off"} ${pop}" viewBox="0 0 24 24" aria-hidden="true"><path d="${HEART_PATH}"/></svg></button>`;
}

function render(): void {
  const owner = all.find((i) => i.id === ownerId);
  if (!owner || !data) {
    app.innerHTML = `<p class="empty">Selecione um personagem (camada CHARACTER).</p>`;
    return;
  }
  const others = all.filter((i) => i.id !== owner.id);
  const rows = others.map((o) => ({ id: o.id, name: name(o), image: o.image.url, removed: false }));
  for (const [id, b] of Object.entries(data.bonds)) {
    if (id !== owner.id && !all.some((i) => i.id === id) && (b.red || b.black)) rows.push({ id, name: b.name, image: "", removed: true });
  }
  const list = rows
    .map((r) => {
      const b = data!.bonds[r.id];
      const red = b?.red ?? 0;
      const black = b?.black ?? 0;
      const hearts = (c: HeartColor, cnt: number) =>
        `<span class="hearts">${[1, 2, 3].map((n) => heart(c, n <= cnt, n, r.id, cnt)).join("")}</span>`;
      for (const [c, v] of [["red", red], ["black", black]] as const) prev.set(`${r.id}:${c}`, v);
      return `<li class="row ${r.removed ? "removed" : ""}">
        ${r.image ? `<img class="avatar" src="${esc(r.image)}" alt="" />` : `<span class="avatar"></span>`}
        <span class="nm" title="${esc(r.name)}">${esc(r.name)}${r.removed ? " (removido)" : ""}</span>
        ${hearts("red", red)}${hearts("black", black)}</li>`;
    })
    .join("");
  app.innerHTML = `<header><img class="avatar" src="${esc(owner.image.url)}" alt="" /><strong>${esc(name(owner))}</strong>
      <span class="legend"><svg class="h h-red on" viewBox="0 0 24 24"><path d="${HEART_PATH}"/></svg><svg class="h h-black on" viewBox="0 0 24 24"><path d="${HEART_PATH}"/></svg></span></header>
    ${list ? `<ul class="list">${list}</ul>` : `<p class="empty">Não há outros personagens na cena.</p>`}
    <footer id="info">${info}</footer>`;
}

async function refresh(): Promise<void> {
  if (!(await OBR.scene.isReady())) {
    ownerId = null;
    return render();
  }
  const sel = (await OBR.player.getSelection()) ?? [];
  const items = await OBR.scene.items.getItems();
  all = items.filter(isChar).sort((a, b) => name(a).localeCompare(name(b), "pt-BR"));
  ownerId = sel.find((id) => all.some((c) => c.id === id)) ?? null;
  const owner = all.find((i) => i.id === ownerId);
  data = owner ? (parseChar(owner.metadata[KEY_CHAR], owner.id) ?? emptyChar(owner.id, name(owner))) : null;
  render();
}

let timer: ReturnType<typeof setTimeout> | undefined;
const schedule = () => {
  clearTimeout(timer);
  timer = setTimeout(() => void refresh().catch(console.error), 60);
};

function showInfo(color: HeartColor, n: number): void {
  const lvl = effectLevel(color, n);
  if (!lvl) return;
  info = `<b>${n} ${plural(n, "coração", "corações")} ${COLOR_NAME_PLURAL[color]}:</b> ${lvl.options.map((o) => esc(o.label)).join(" <b>OU</b> ")}`;
  const el = document.getElementById("info");
  if (el) el.innerHTML = info;
}

app.addEventListener("click", async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>(".hbtn");
  if (!b || !ownerId) return;
  const target = b.dataset.t as string;
  const color = b.dataset.c as HeartColor;
  const n = Number(b.dataset.n);
  showInfo(color, n);
  const targetName = (() => {
    const t = all.find((i) => i.id === target);
    return t ? name(t) : (data?.bonds[target]?.name ?? "?");
  })();
  const id = ownerId;
  try {
    // A leitura e a gravação acontecem juntas, sobre o estado mais recente do token.
    await OBR.scene.items.updateItems(
      (i) => i.id === id && isChar(i),
      (items) => {
        const it = items[0];
        if (!it) return;
        const cur = parseChar(it.metadata[KEY_CHAR], it.id) ?? emptyChar(it.id, it.name);
        const count = cur.bonds[target]?.[color] ?? 0;
        it.metadata[KEY_CHAR] = { ...setHearts({ ...cur, name: it.name }, target, targetName, color, nextCount(count, n)) };
      },
    );
  } catch (err) {
    console.error("[Corações]", err);
    void OBR.notification.show("Não foi possível salvar os corações.", "ERROR");
  }
  await refresh();
});

app.addEventListener("pointerover", (e) => {
  if ((e as PointerEvent).pointerType !== "mouse") return;
  const b = (e.target as HTMLElement).closest<HTMLElement>(".hbtn");
  if (b) showInfo(b.dataset.c as HeartColor, Number(b.dataset.n));
});

OBR.onReady(() => {
  void refresh();
  OBR.scene.items.onChange(schedule);
  OBR.player.onChange(schedule); // mudou a seleção
  OBR.scene.onReadyChange(schedule);
});

