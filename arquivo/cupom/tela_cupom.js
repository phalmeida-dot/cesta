// GUARDADO, SEM USO. Tela do cupom NFC-e retirada da versão clássica na v3.2 (decisão E8).
// O HTML dela já não existia no site. Fica aqui só como ponto de partida, se o recurso voltar.
/* eslint-disable */
function statusCupom(texto) {
  document.getElementById("cupom-status").textContent = texto;
}

async function lerNota(link) {
  const destino = urlConsulta(link);
  if (!destino) {
    statusCupom("Esse link não é a consulta da NFC-e da SEFAZ-AM.");
    return;
  }
  statusCupom("Consultando a SEFAZ…");
  const proxy = lerProxy();
  if (!proxy) {
    statusCupom("A leitura do cupom depende de um intermediário que não foi publicado.");
    return;
  }
  let nota;
  try {
    const resposta = await fetch(`${proxy.replace(/\/$/, "")}/?url=${encodeURIComponent(destino)}`);
    nota = await resposta.json();
  } catch {
    statusCupom("Não consegui ler a nota agora.");
    return;
  }
  if (!nota.ok) {
    statusCupom(nota.erro);
    return;
  }
  if (!gravarCupom(nota, destino)) {
    statusCupom("Este aparelho não deixou guardar o cupom. Libere espaço e tente de novo.");
    return;
  }
  montarIndice();
  renderResultados();
  statusCupom(`${nota.itens.length} itens guardados neste aparelho. Eles aparecem na busca como preço pago.`);
}

let leitorQr = null;
let cargaQr = null;

// O leitor de QR (376 KB) só é baixado quando a pessoa abre o cupom.
function carregarLeitorQr() {
  if (window.Html5Qrcode) return Promise.resolve(true);
  if (!cargaQr) {
    cargaQr = new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = "vendor/html5-qrcode.min.js";
      script.onload = () => resolve(true);
      script.onerror = () => {
        cargaQr = null;
        resolve(false);
      };
      document.head.append(script);
    });
  }
  return cargaQr;
}

async function abrirCamera() {
  if (!window.Html5Qrcode) await carregarLeitorQr();
  if (!window.Html5Qrcode) {
    statusCupom("A leitura pela câmera não carregou. Cole o link do QR.");
    return;
  }
  const leitor = new window.Html5Qrcode("leitor");
  leitorQr = leitor;
  try {
    await leitor.start(
      { facingMode: "environment" },
      { fps: 8, qrbox: { width: 220, height: 220 } },
      async (texto) => {
        try {
          await leitor.stop();
        } catch {
          /* a câmera já pode ter parado */
        }
        leitorQr = null;
        await lerNota(texto);
      },
      () => {},
    );
  } catch {
    statusCupom("Não foi possível abrir a câmera. Cole o link do QR.");
  }
}

async function lerCodigoBarras() {
  const aplicar = (texto) => {
    const digitos = String(texto || "").replace(/\D/g, "");
    if (digitos.length < 8) {
      statusCupom("Não reconheci um código de barras.");
      return;
    }
    const campo = document.getElementById("q");
    campo.value = digitos;
    estado.consulta = digitos;
    estado.limite = 20;
    mostrar("busca");
    renderResultados();
    document.getElementById("cupom").close();
  };
  if ("BarcodeDetector" in window && navigator.mediaDevices) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      const video = document.createElement("video");
      video.setAttribute("playsinline", "");
      video.srcObject = stream;
      document.getElementById("leitor").replaceChildren(video);
      await video.play();
      const detector = new window.BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
      const ler = async () => {
        if (!video.srcObject) return;
        try {
          const codigos = await detector.detect(video);
          if (codigos[0]?.rawValue) {
            stream.getTracks().forEach((trilha) => trilha.stop());
            video.srcObject = null;
            aplicar(codigos[0].rawValue);
            return;
          }
        } catch {
          /* tenta de novo no próximo quadro */
        }
        requestAnimationFrame(() => { ler(); });
      };
      ler();
      statusCupom("Aponte a câmera para o código de barras.");
      return;
    } catch {
      /* segue para a biblioteca */
    }
  }
  if (!window.Html5Qrcode) await carregarLeitorQr();
  if (!window.Html5Qrcode) {
    statusCupom("Este aparelho não leu o código. Digite os números na busca.");
    return;
  }
  const leitor = new window.Html5Qrcode("leitor");
  leitorQr = leitor;
  const formatos = window.Html5QrcodeSupportedFormats;
  try {
    await leitor.start(
      { facingMode: "environment" },
      { fps: 8, qrbox: { width: 240, height: 120 }, formatsToSupport: formatos ? [formatos.EAN_13, formatos.EAN_8, formatos.UPC_A] : undefined },
      (texto) => {
        leitor.stop().catch(() => {});
        leitorQr = null;
        aplicar(texto);
      },
      () => {},
    );
  } catch {
    statusCupom("Não foi possível abrir a câmera para o código de barras.");
  }
}

function ligarCupom() {
  const dialogo = document.getElementById("cupom");
  document.getElementById("abrir-cupom").addEventListener("click", () => {
    carregarLeitorQr();
    document.getElementById("proxy-cupom").value = lerProxy();
    statusCupom("");
    dialogo.showModal();
  });
  document.getElementById("fechar-cupom").addEventListener("click", async () => {
    if (leitorQr) {
      try {
        await leitorQr.stop();
      } catch {
        /* ignora */
      }
      leitorQr = null;
    }
    dialogo.close();
  });
  document.getElementById("ligar-camera").addEventListener("click", () => {
    abrirCamera();
  });
  document.getElementById("ler-barras").addEventListener("click", () => {
    lerCodigoBarras();
  });
  document.getElementById("ler-link").addEventListener("click", () => {
    lerNota(document.getElementById("link-cupom").value);
  });
  document.getElementById("salvar-proxy").addEventListener("click", () => {
    salvarProxy(document.getElementById("proxy-cupom").value);
    statusCupom("Endereço do proxy guardado neste aparelho.");
  });
}

