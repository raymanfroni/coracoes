// Gera o manifest.json com URLs ABSOLUTAS.
// O Owlbear não resolve caminhos relativos no manifesto (ele cola o caminho depois do domínio),
// então um site em subpasta (GitHub Pages) quebraria com "/icon.svg".
// Uso: node scripts/make-manifest.mjs <URL_BASE> [pasta_de_saida]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const base = (process.argv[2] || "http://localhost:5173").replace(/\/+$/, "");
const out = process.argv[3] || "public";

const manifest = {
  name: "Corações",
  version: "1.0.0",
  manifest_version: 1,
  description: "Vínculos de afeto (corações vermelhos) e ressentimento (pretos) entre personagens.",
  author: "Ray Manfroni",
  icon: `${base}/icon.svg`,
  background_url: `${base}/background.html`,
  action: {
    title: "Corações",
    icon: `${base}/icon.svg`,
    popover: `${base}/index.html`,
    width: 400,
    height: 620,
  },
};

mkdirSync(out, { recursive: true });
writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`manifest.json gerado em ${out}/ apontando para ${base}`);
