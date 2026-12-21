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
const label = (i: Item) => i.name?.trim() || "Sem nome";
/** Só é personagem quem é imagem na camada CHARACTER. */
const isChar = (i: Item): i is Image => i.layer === "CHARACTER" && isImage(i);

let owner: Image | null = null;
let data: CharData | null = null;
let info = "Passe o mouse (ou toque) em um coração para ver o efeito.";
const prev: Record<HeartColor, number> = { red: 0, black: 0 };
let prevId = "";

function row(color: HeartColor, count: number): string {
  const title = color === "red" ? "Afeto" : "Ressentimento";
  const hearts = [1, 2, 3]
    .map((n) => {
      const pop = n === count && prevId === owner?.id && count > prev[color] ? "pop" : "";
      return `<button class="hbtn" data-c="${color}" data-n="${n}" aria-label="${n} ${plural(n, "coração", "corações")} ${COLOR_NAME_PLURAL[color]}">
        <svg class="h h-${color} ${n <= count ? "on" : "off"} ${pop}" viewBox="0 0 24 24" aria-hidden="true"><path d="${HEART_PATH}"/></svg></button>`;
    })
    .join("");
  return `<div class="line"><span class="lbl">${title}</span><span class="hearts">${hearts}</span></div>`;
}

function render(): void {
  if (!owner || !data) {
    app.innerHTML = `<p class="empty">Selecione um personagem (camada CHARACTER).</p>`;
    return;
  }
  app.innerHTML = `<header><img class="avatar" src="${esc(owner.image.url)}" alt="" /><strong>${esc(label(owner))}</strong></header>
    <div class="body">${row("red", data.red)}${row("black", data.black)}</div>
    <footer id="info">${info}</footer>`;
  prev.red = data.red;
  prev.black = data.black;
  prevId = owner.id;
}

async function refresh(): Promise<void> {
  owner = null;
  data = null;
  if (await OBR.scene.isReady()) {
    const sel = (await OBR.player.getSelection()) ?? [];
    if (sel.length === 1) {
      const [item] = await OBR.scene.items.getItems([sel[0]]);
      if (item && isChar(item)) {
        owner = item;
        data = parseChar(item.metadata[KEY_CHAR], item.id) ?? emptyChar(item.id);
      }
    }
  }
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
  if (!b || !owner) return;
  const color = b.dataset.c as HeartColor;
  const n = Number(b.dataset.n);
  const id = owner.id;
  showInfo(color, n);
  try {
    // Lê e grava juntos, sobre o estado mais recente do token. Só mexe se ainda for um personagem.
    await OBR.scene.items.updateItems(
      (i) => i.id === id && isChar(i),
      (items) => {
        const it = items[0];
        if (!it) return;
        const cur = parseChar(it.metadata[KEY_CHAR], it.id) ?? emptyChar(it.id);
        it.metadata[KEY_CHAR] = setHearts(cur, color, nextCount(cur[color], n));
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
