# Corações ♥️🖤 — extensão para Owlbear Rodeo

Gerencia vínculos emocionais entre os personagens (tokens da camada **CHARACTER**):
corações **vermelhos** (afeto) e **pretos** (ressentimento), com concessão pelo mestre,
gasto controlado e limite de **um uso por cena narrativa**.

Identificador: `com.onepiece.coracoes` · Idioma: português do Brasil.

## Como funciona (resumo das regras)

- Máximo de **3 vermelhos + 3 pretos por vínculo**. Vínculos **não são recíprocos**.
- Só o **mestre** concede ou remove corações (com justificativa opcional por coração).
- Gastar **N** corações consome exatamente N e aplica só o efeito do nível N (no nível 3, o
  jogador escolhe **um** dos dois efeitos). Vermelhos e pretos nunca no mesmo gasto.
- **Uma vez por cena** por personagem, valendo para todos os vínculos dele.
- O botão **NOVA CENA** (só mestre) libera todos. Não depende de trocar o mapa do Owlbear.
- Corações gastos **nunca voltam** sozinhos. O mestre só pode corrigir registros.

## Estrutura

```
coracoes/
├─ index.html            painel (popover)
├─ background.html       script de fundo (autoridade do mestre)
├─ public/icon.svg       ícone
├─ scripts/make-manifest.mjs   gera o manifest.json com URLs absolutas
├─ src/
│  ├─ constants.ts  types.ts  effects.ts   constantes, tipos e catálogo de efeitos
│  ├─ rules.ts      regras do jogo (funções puras, testadas)
│  ├─ store.ts      leitura/escrita nos metadados do Owlbear
│  ├─ background.ts autoridade do mestre, anti-adulteração, duplicatas, arquivo
│  ├─ main.ts       interface
│  └─ style.css
├─ tests/           regras, integração (Owlbear simulado) e interface
└─ .github/workflows/deploy.yml   publicação automática no GitHub Pages
```

## Instalar e rodar localmente

Requisitos: Node 18+.

```bash
npm install
npm run dev          # gera o manifest para http://localhost:5173 e sobe o Vite
```

No Owlbear Rodeo: menu do perfil → **Extensions** → **Add Custom Extension** e cole
`http://localhost:5173/manifest.json`. Se mudar o manifesto ou o `background.html`,
reinicie o Vite, remova e adicione a extensão de novo e recarregue a página.

> Jogadores em outros computadores **não** alcançam o seu `localhost`.
> Para testar com jogadores, publique (abaixo).

## Rodar os testes

```bash
npm test             # 39 testes automatizados
npm run typecheck
```

## Publicar no GitHub Pages (seu caso: raymanfroni.github.io)

1. Crie o repositório **coracoes** no GitHub (público) e envie o projeto para a branch `main`.
2. Em **Settings → Pages**, escolha **Source: GitHub Actions**.
3. O workflow roda os testes, compila e publica. O endereço fica:
   `https://raymanfroni.github.io/coracoes/manifest.json`
4. No Owlbear: **Add Custom Extension** com esse endereço. Cada jogador precisa adicionar
   a extensão na própria conta (ou o mestre pode enviar o link).

Publicar em outro lugar: `PUBLIC_URL=https://seu.site/pasta npm run build` e hospede a pasta `dist/`.
O manifesto usa URLs absolutas de propósito: o Owlbear cola o caminho depois do domínio,
então caminhos como `/icon.svg` quebram quando o site está em uma subpasta.

Para listar na loja oficial de extensões do Owlbear, siga o guia em https://extensions.owlbear.rodeo/guide.

## Como usar na mesa

1. O mestre abre **Corações** (ícone no canto superior esquerdo).
2. Em cada personagem, o mestre marca **quem controla** aquele token (jogadores conectados).
   O Owlbear não informa o dono de um token, por isso essa atribuição é manual.
3. Em **Gerenciar vínculos → personagem alvo**, o mestre usa **+ Conceder** (e escreve o motivo).
4. O jogador abre seu personagem, escolhe o vínculo, **GASTAR CORAÇÕES**, escolhe 1/2/3,
   seleciona o efeito e confirma.
5. Ao mudar de cena narrativa, o mestre clica **NOVA CENA**.

## Como foi garantida a confiabilidade (e os limites do SDK)

O SDK do Owlbear **não tem transações nem permissões por campo**. Qualquer jogador com permissão
para editar tokens consegue, tecnicamente, gravar nos metadados. Por isso:

- **Autoridade única:** gastos de jogadores viajam por `OBR.broadcast` até o **mestre**, cujo script
  de fundo valida (dono do personagem? corações suficientes? já usou na cena? efeito válido?) e grava.
  Gastos simultâneos são processados em fila, um de cada vez (testado: dois pedidos ao mesmo tempo → um passa).
  Com dois mestres na sala, só o de menor `connectionId` processa.
- **Revalidação:** a regra roda de novo dentro do `updateItems`, sobre o estado mais recente.
- **Anti-adulteração:** se um jogador alterar os dados dos corações direto (console, outra extensão),
  o mestre detecta pelo `lastModifiedUserId` do item e **desfaz**, com aviso.
  Isso protege contra trapaça casual; não é segurança criptográfica.
- **Cena narrativa:** é um número nos metadados da cena. NOVA CENA incrementa esse número,
  então todos os bloqueios caem de uma vez, sem tocar nos tokens.
- **Dados por token:** guardados em `metadata["com.onepiece.coracoes/char"]` do próprio item, com
  prefixo para não colidir com outras extensões. Os vínculos usam o **ID do token**, nunca o nome.
- **Duplicar token:** o clone traz uma cópia dos dados, mas com o `tokenId` do original; o mestre detecta e limpa.
  O clone nasce sem vínculos.
- **Token removido:** o Owlbear apaga os metadados junto com o item. Por isso o mestre copia os dados
  para os metadados da **cena** (máx. 30 personagens arquivados) e os restaura se o token voltar (desfazer).
  Os registros arquivados continuam aparecendo no Histórico.
- **Mestre ausente:** jogadores **não conseguem gastar** sem o mestre na sala com a extensão ativa
  (a tela avisa após 8 s). Consultar continua funcionando.

## Checklist de teste manual no Owlbear (o que simulei e o que falta)

Cobertos por testes automatizados (Owlbear simulado): adicionar 3 vermelhos/3 pretos, gastar 1/2/3,
gastar mais do que possui, segundo gasto na mesma cena (mesma cor ou outra), NOVA CENA liberando e
mantendo quantidades, gasto de quem não é dono, gasto simultâneo, token duplicado, token removido,
adulteração, renderização da interface e tooltips.

**Confira você mesmo numa sala real** (não dá para simular):

- [ ] Mestre + 1 jogador em computadores diferentes: conceder um coração no mestre aparece no jogador em segundos.
- [ ] Jogador gasta → mestre vê o histórico e o personagem bloqueado, e o jogador também.
- [ ] Fechar a sala, reabrir: os corações continuam.
- [ ] Mudar o mapa (outra cena do Owlbear) e voltar: os corações continuam e o bloqueio da cena narrativa se mantém.
- [ ] Renomear/mover/trocar a imagem do token: os corações continuam.
- [ ] Ctrl+D (duplicar) um token: o clone aparece sem vínculos.
- [ ] Apagar um token e dar Ctrl+Z: os corações voltam.
- [ ] Celular (navegador): tocar em um coração abre o efeito; botões fáceis de tocar.
- [ ] Jogador sem personagem atribuído: vê a mensagem de que o mestre precisa vinculá-lo.

## Observações

- Personagens = **imagens** na camada CHARACTER (tokens). Formas e textos nessa camada são ignorados.
- Jogadores só veem os vínculos dos personagens atribuídos a eles. Isso é regra de interface, não de segredo:
  os dados ficam nos metadados da sala e um jogador técnico poderia lê-los.
- O ícone é um coração simples (`public/icon.svg`); troque por outro SVG 24×24 se quiser.
