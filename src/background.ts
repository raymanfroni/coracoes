/**
 * Script de fundo: cria o item "Corações" no menu que aparece ao selecionar um token
 * da camada CHARACTER. O painel (index.html) é embutido nesse menu.
 */
import OBR from "@owlbear-rodeo/sdk";
import { ID } from "./constants";

OBR.onReady(() => {
  // URLs absolutas calculadas a partir de onde esta página está hospedada
  // (funciona em localhost e em subpasta do GitHub Pages).
  const here = (file: string) => new URL(file, window.location.href).href;

  void OBR.contextMenu.create({
    id: `${ID}/menu`,
    icons: [
      {
        icon: here("./icon.svg"),
        label: "Corações",
        filter: {
          min: 1,
          max: 1,
          every: [
            { key: "layer", value: "CHARACTER" },
            { key: "type", value: "IMAGE" },
          ],
        },
      },
    ],
    embed: { url: here("./index.html"), height: 340 },
  });
});
