// Ações do topo (v2.2): compartilhar no WhatsApp, instalar como app (PWA) e tema claro/escuro.
import { lerLista } from "./lista.js";

const CHAVE_TEMA = "cesta.tema.v1";
const URL_PUBLICA = "https://phalmeida-dot.github.io/cesta/";

function urlDoApp() {
  // Usa a URL publicada; em ambiente local/teste, a própria origem.
  const { protocol, hostname, pathname } = window.location;
  if (hostname === "phalmeida-dot.github.io") return URL_PUBLICA;
  if (protocol === "http:" || protocol === "https:") {
    return `${protocol}//${window.location.host}${pathname.replace(/index\.html$/, "")}`;
  }
  return URL_PUBLICA;
}

function temaAtual() {
  return document.documentElement.getAttribute("data-tema") === "escuro" ? "escuro" : "claro";
}

function aplicarTema(tema, salvar) {
  document.documentElement.setAttribute("data-tema", tema);
  if (salvar) {
    try {
      localStorage.setItem(CHAVE_TEMA, tema);
    } catch {
      /* armazenamento indisponível */
    }
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", tema === "escuro" ? "#141a17" : "#1e4636");
  const botao = document.getElementById("alternar-tema");
  if (botao) {
    const escuro = tema === "escuro";
    const proximo = escuro ? "claro" : "escuro";
    botao.setAttribute("aria-pressed", String(escuro));
    botao.setAttribute("aria-label", `Ativar tema ${proximo}`);
    botao.title = `Mudar para o tema ${proximo}`;
    const rotulo = botao.querySelector(".rotulo-tema");
    if (rotulo) rotulo.textContent = escuro ? "Claro" : "Escuro";
  }
}

function ligarTema() {
  aplicarTema(temaAtual(), false);
  document.getElementById("alternar-tema")?.addEventListener("click", () => {
    aplicarTema(temaAtual() === "escuro" ? "claro" : "escuro", true);
  });
  // Enquanto o usuário não escolher, acompanha a preferência do sistema.
  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", (evento) => {
    let salvo = null;
    try {
      salvo = localStorage.getItem(CHAVE_TEMA);
    } catch {
      /* ignora */
    }
    if (salvo !== "claro" && salvo !== "escuro") aplicarTema(evento.matches ? "escuro" : "claro", false);
  });
}

function textoWhatsApp(estado) {
  const linhas = ["Veja os preços atualizados dos supermercados de Manaus no Cesta 🧺"];
  const busca = (document.getElementById("q")?.value || "").trim();
  if (busca) linhas.push(`Estou comparando: ${busca.slice(0, 60)}`);
  let lista = [];
  try {
    lista = lerLista();
  } catch {
    lista = [];
  }
  if (lista.length) {
    const nomes = lista
      .slice(0, 5)
      .map((item) => estado?.porId?.get(item.id)?.nome || item.nome)
      .filter(Boolean);
    const total = lista.reduce((soma, item) => soma + (item.qtd || 1), 0);
    let resumo = `Minha lista: ${lista.length} ${lista.length === 1 ? "produto" : "produtos"}`;
    if (total !== lista.length) resumo += ` (${total} itens)`;
    if (nomes.length) resumo += ` — ${nomes.join(", ")}${lista.length > nomes.length ? "…" : ""}`;
    linhas.push(resumo);
  }
  linhas.push(urlDoApp());
  return linhas.join("\n");
}

function ligarWhatsApp(estado) {
  const link = document.getElementById("compartilhar-whatsapp");
  if (!link) return;
  const atualizar = () => {
    link.href = `https://wa.me/?text=${encodeURIComponent(textoWhatsApp(estado))}`;
  };
  atualizar();
  link.addEventListener("pointerdown", atualizar);
  link.addEventListener("focus", atualizar);
  link.addEventListener("click", atualizar);
}

function estaInstalado() {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: fullscreen)").matches ||
    window.matchMedia?.("(display-mode: minimal-ui)").matches ||
    window.navigator.standalone === true
  );
}

function ehIOS() {
  const ua = navigator.userAgent || "";
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function passosDeInstalacao() {
  if (ehIOS()) {
    return ["Toque no botão Compartilhar do Safari (o quadrado com a seta para cima).", "Escolha “Adicionar à Tela de Início” e confirme em “Adicionar”"];
  }
  if (/Android/i.test(navigator.userAgent || "")) {
    return ["Abra o menu do navegador (⋮), no canto superior.", "Toque em “Instalar aplicativo” ou “Adicionar à tela inicial”"];
  }
  return ["Abra o menu do navegador (⋮ ou ⋯).", "Escolha “Instalar Cesta…” ou “Instalar aplicativo”"];
}

function ligarInstalacao() {
  const botao = document.getElementById("instalar");
  const dica = document.getElementById("dica-instalar");
  if (!botao) return;
  let adiado = null;

  const atualizarVisibilidade = () => {
    botao.hidden = estaInstalado();
  };
  atualizarVisibilidade();

  window.addEventListener("beforeinstallprompt", (evento) => {
    evento.preventDefault();
    adiado = evento;
    atualizarVisibilidade();
  });
  window.addEventListener("appinstalled", () => {
    adiado = null;
    botao.hidden = true;
  });

  botao.addEventListener("click", async () => {
    if (adiado) {
      const prompt = adiado;
      adiado = null;
      try {
        await prompt.prompt();
        const escolha = await prompt.userChoice;
        if (escolha?.outcome === "accepted") botao.hidden = true;
      } catch {
        /* prompt já usado */
      }
      return;
    }
    if (!dica || typeof dica.showModal !== "function") return;
    const lista = document.getElementById("passos-instalar");
    if (lista) {
      lista.replaceChildren(
        ...passosDeInstalacao().map((texto) => {
          const li = document.createElement("li");
          li.textContent = texto;
          return li;
        }),
      );
    }
    dica.showModal();
  });

  document.getElementById("fechar-dica-instalar")?.addEventListener("click", () => dica?.close());
  dica?.addEventListener("click", (evento) => {
    if (evento.target === dica) dica.close();
  });
}

export function ligarAcoesTopo(estado) {
  ligarTema();
  ligarWhatsApp(estado);
  ligarInstalacao();
}
