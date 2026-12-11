// Si el frontend se sirve desde el mismo servidor Express, dejar vacío ("").
// Si se aloja en otro dominio/subdominio, colocar ej: "https://api.tudominio.com"
const API_BASE_URL = "";
const STORAGE_SESSION_KEY = "sf_session_token";
const STORAGE_EXP_KEY = "sf_session_exp";

// Referencias DOM - Autenticación y Sesión
const authGate = document.getElementById("authGate");
const workspace = document.getElementById("workspace");
const sessionControls = document.getElementById("sessionControls");
const sessionBadge = document.getElementById("sessionBadge");
const authForm = document.getElementById("authForm");
const tokenInput = document.getElementById("tokenInput");
const authError = document.getElementById("authError");
const btnLogout = document.getElementById("btnLogout");

// Referencias DOM - Formulario y Controles
const searchForm = document.getElementById("searchForm");
const temaInput = document.getElementById("temaInput");
const diasInput = document.getElementById("diasInput");
const windowBadge = document.getElementById("windowBadge");
const chkSoloShorts = document.getElementById("chkSoloShorts");
const chkSoloEspanol = document.getElementById("chkSoloEspanol");
const chkMercadoEn = document.getElementById("chkMercadoEn");
const btnSearch = document.getElementById("btnSearch");
const quotaHint = document.getElementById("quotaHint");

// Referencias DOM - Resultados, Recientes y Guía
const recentBar = document.getElementById("recentBar");
const recentList = document.getElementById("recentList");
const telemetryBar = document.getElementById("telemetryBar");
const telemetryInfo = document.getElementById("telemetryInfo");
const btnDownloadTxt = document.getElementById("btnDownloadTxt");
const loaderBox = document.getElementById("loaderBox");
const searchError = document.getElementById("searchError");
const usageGuide = document.getElementById("usageGuide");
const resultsGrid = document.getElementById("resultsGrid");

let ultimoReporteTxt = "";
let ultimoNombreArchivo = "reporte_shorts.txt";

// ============================================================================
// CRIPTOGRAFÍA Y GESTIÓN DE SESIÓN (sessionStorage + SHA-256)
// ============================================================================
async function calcularSha256(texto) {
  const encoder = new TextEncoder();
  const data = encoder.encode(texto);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function obtenerTokenSesionValido() {
  const token = sessionStorage.getItem(STORAGE_SESSION_KEY);
  const exp = Number(sessionStorage.getItem(STORAGE_EXP_KEY) || "0");

  if (!token || !exp || Date.now() > exp) {
    sessionStorage.removeItem(STORAGE_SESSION_KEY);
    sessionStorage.removeItem(STORAGE_EXP_KEY);
    return null;
  }
  return token;
}

async function inicializar() {
  const token = obtenerTokenSesionValido();
  if (!token) return;

  try {
    const resp = await fetch(`${API_BASE_URL}/api/auth/verify`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!resp.ok) {
      cerrarSesion("La sesión ha expirado. Ingrese su clave nuevamente.");
      return;
    }

    const data = await resp.json();
    activarWorkspace(Boolean(data.modoDemo));
  } catch {
    cerrarSesion();
  }
}

function activarWorkspace(esDemo) {
  authGate.hidden = true;
  workspace.hidden = false;
  sessionControls.hidden = false;
  sessionBadge.textContent = esDemo ? "MODO DEMO" : "SESIÓN ACTIVA";

  // Mostrar siempre la guía al ingresar y limpiar resultados previos
  usageGuide.hidden = false;
  resultsGrid.innerHTML = "";
  telemetryBar.hidden = true;
  searchError.hidden = true;

  cargarBusquedasRecientes();
}

function cerrarSesion(mensajeError = "") {
  sessionStorage.removeItem(STORAGE_SESSION_KEY);
  sessionStorage.removeItem(STORAGE_EXP_KEY);
  workspace.hidden = true;
  sessionControls.hidden = true;
  authGate.hidden = false;
  resultsGrid.innerHTML = "";
  telemetryBar.hidden = true;
  recentBar.hidden = true;
  usageGuide.hidden = false;

  if (mensajeError) {
    authError.textContent = mensajeError;
    authError.hidden = false;
  } else {
    authError.hidden = true;
  }
}

// ============================================================================
// CONTROLES DE INTERFAZ Y EVENTOS
// ============================================================================
chkSoloEspanol.addEventListener("change", () => {
  if (chkSoloEspanol.checked) chkMercadoEn.checked = false;
});

chkMercadoEn.addEventListener("change", () => {
  if (chkMercadoEn.checked) chkSoloEspanol.checked = false;
});

diasInput.addEventListener("input", () => {
  const val = Math.min(30, Math.max(1, parseInt(diasInput.value, 10) || 2));
  windowBadge.textContent = `VENTANA: ÚLTIMOS ${val} ${val === 1 ? "DÍA" : "DÍAS"}`;
});

btnLogout.addEventListener("click", () => cerrarSesion());

// Inicio de sesión enviando únicamente el hash SHA-256
authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const clavePlana = tokenInput.value.trim();
  if (!clavePlana) return;

  authError.hidden = true;
  const btn = authForm.querySelector("button");
  btn.disabled = true;
  btn.textContent = "[ VERIFICANDO... ]";

  try {
    const tokenHash = await calcularSha256(clavePlana);
    const resp = await fetch(`${API_BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ tokenHash }),
    });

    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.error || "Credencial rechazada por el servidor.");
    }

    sessionStorage.setItem(STORAGE_SESSION_KEY, data.sessionToken);
    sessionStorage.setItem(STORAGE_EXP_KEY, String(data.expiresAt));
    tokenInput.value = "";
    activarWorkspace(Boolean(data.modoDemo));
  } catch (err) {
    authError.textContent = `ERROR: ${err.message}`;
    authError.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = "[ VALIDAR ACCESO ]";
  }
});

// Ejecución de nueva búsqueda
searchForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const token = obtenerTokenSesionValido();
  if (!token) {
    cerrarSesion("La sesión ha expirado. Ingrese su clave nuevamente.");
    return;
  }

  const diasValidos = Math.min(30, Math.max(1, parseInt(diasInput.value, 10) || 2));
  diasInput.value = diasValidos;

  const payload = {
    soloShorts: chkSoloShorts.checked,
    soloEspanol: chkSoloEspanol.checked,
    mercadoEn: chkMercadoEn.checked,
    tema: temaInput.value.trim() || null,
    diasAtras: diasValidos,
  };

  btnSearch.disabled = true;
  btnSearch.textContent = "[ PROCESANDO... ]";
  loaderBox.hidden = false;
  searchError.hidden = true;
  usageGuide.hidden = true;
  resultsGrid.innerHTML = "";
  telemetryBar.hidden = true;

  try {
    const resp = await fetch(`${API_BASE_URL}/api/shorts/search`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await resp.json();

    if (resp.status === 401 || resp.status === 403) {
      cerrarSesion(data.error || "La sesión ha expirado.");
      return;
    }

    if (!resp.ok) {
      throw new Error(data.error || "Fallo en la extracción de datos.");
    }

    renderizarResultados(data);
  } catch (err) {
    searchError.textContent = `// FALLO DE OPERACIÓN: ${err.message}`;
    searchError.hidden = false;
  } finally {
    loaderBox.hidden = true;
    btnSearch.disabled = false;
    btnSearch.textContent = "[ EJECUTAR ANÁLISIS ]";
  }
});

// ============================================================================
// BÚSQUEDAS RECIENTES POR USUARIO
// ============================================================================
async function cargarBusquedasRecientes() {
  const token = obtenerTokenSesionValido();
  if (!token) return;

  try {
    const resp = await fetch(`${API_BASE_URL}/api/shorts/recent`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (!resp.ok) return;

    const { recientes } = await resp.json();
    if (!recientes || recientes.length === 0) {
      recentBar.hidden = true;
      return;
    }

    recentList.innerHTML = recientes
      .map(
        (r) => `
        <button type="button" class="recent-chip" data-file="${escaparHtml(r.archivo)}">
          [ ${escaparHtml(r.tema)} · ${r.rangoDias}D · ${escaparHtml(r.formatoTexto)} ]
        </button>
      `
      )
      .join("");

    recentBar.hidden = false;

    document.querySelectorAll(".recent-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const archivo = chip.getAttribute("data-file");
        if (archivo) abrirBusquedaReciente(archivo);
      });
    });
  } catch {
    // Silenciar si aún no existen registros previos
  }
}

async function abrirBusquedaReciente(archivo) {
  const token = obtenerTokenSesionValido();
  if (!token) {
    cerrarSesion("La sesión ha expirado. Ingrese su clave nuevamente.");
    return;
  }

  usageGuide.hidden = true;
  searchError.hidden = true;

  try {
    const resp = await fetch(
      `${API_BASE_URL}/api/shorts/recent/${encodeURIComponent(archivo)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    if (resp.status === 401) {
      cerrarSesion("La sesión ha expirado.");
      return;
    }

    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || "No se pudo recuperar el registro.");

    renderizarResultados(data);
  } catch (err) {
    searchError.textContent = `// ERROR AL CARGAR RECIENTE: ${err.message}`;
    searchError.hidden = false;
  }
}

// ============================================================================
// RENDERIZADO DE TARJETAS Y DESCARGA DE REPORTE
// ============================================================================
function formatearNumero(num) {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return num.toString();
}

function escaparHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function renderizarResultados(data) {
  const { meta, resultados, reporteTxt } = data;
  ultimoReporteTxt = reporteTxt || "";
  ultimoNombreArchivo = (meta.archivoCache || "reporte_shorts").replace(".json", ".txt");

  const origenTexto = meta.desdeCache ? "CACHÉ LOCAL (0 CUOTA)" : "API YOUTUBE EN VIVO";
  quotaHint.textContent = `ÚLTIMA EXTRACCIÓN: ${meta.fechaEjecucionUtc}`;

  telemetryInfo.innerHTML = `
    <span>ORIGEN: <strong>${origenTexto}</strong></span>
    <span>EVALUADOS: <strong>${meta.candidatosEvaluados}</strong></span>
    <span>VENTANA: <strong>${meta.rangoDias}D</strong></span>
    <span>MERCADO: <strong>${escaparHtml(meta.filtrosAplicados.mercadoTexto)}</strong></span>
  `;
  telemetryBar.hidden = false;

  // Actualizar la barra de búsquedas recientes tras mostrar resultados
  cargarBusquedasRecientes();

  if (!resultados || resultados.length === 0) {
    searchError.textContent = `// SIN COINCIDENCIAS: Ningún video superó los filtros aplicados en los últimos ${meta.rangoDias} días.`;
    searchError.hidden = false;
    resultsGrid.innerHTML = "";
    return;
  }

  resultsGrid.innerHTML = resultados
    .map((v, idx) => {
      const urlPrincipal = meta.filtrosAplicados.soloShorts ? v.urlShort : v.urlWatch;
      const tagsStr =
        v.tags && v.tags.length > 0
          ? v.tags.slice(0, 6).map((t) => `#${t}`).join(" ")
          : "SIN ETIQUETAS REGISTRADAS";

      return `
        <article class="card">
          <div class="card-top">
            <span class="rank-badge">[ #0${idx + 1} // ${escaparHtml(v.categoriaNombre.toUpperCase())} ]</span>
            <span class="score-badge">SCORE: ${v.score.toLocaleString("en-US")}</span>
          </div>

          <div class="card-main">
            <div class="thumb-wrap">
              <img src="${escaparHtml(v.miniatura)}" alt="Miniatura" loading="lazy" />
              <span class="duration-tag">${v.duracionSeg}s</span>
            </div>

            <div class="card-info">
              <div>
                <h2 class="video-title" title="${escaparHtml(v.titulo)}">${escaparHtml(v.titulo)}</h2>
                <div class="channel-meta">CANAL: ${escaparHtml(v.canal)} · IDIOMA: ${escaparHtml(v.idiomaRegistrado)}</div>
              </div>

              <div class="metrics-grid">
                <div class="metric-cell">
                  <span class="metric-label">VISTAS</span>
                  <span class="metric-val">${formatearNumero(v.vistas)}</span>
                </div>
                <div class="metric-cell">
                  <span class="metric-label">LIKES</span>
                  <span class="metric-val">${formatearNumero(v.likes)}</span>
                </div>
                <div class="metric-cell">
                  <span class="metric-label">COMENT.</span>
                  <span class="metric-val">${formatearNumero(v.comentarios)}</span>
                </div>
                <div class="metric-cell">
                  <span class="metric-label">ENGAG.</span>
                  <span class="metric-val">${v.engagementPct}%</span>
                </div>
              </div>
            </div>
          </div>

          <div class="tags-row" title="${escaparHtml(tagsStr)}">
            TAGS: ${escaparHtml(tagsStr)}
          </div>

          <div class="card-actions">
            <a href="${escaparHtml(urlPrincipal)}" target="_blank" rel="noopener noreferrer">[ ABRIR VIDEO ]</a>
            <a href="${escaparHtml(v.urlCanal)}" target="_blank" rel="noopener noreferrer">[ VER CANAL ]</a>
            <button type="button" data-copy="${escaparHtml(tagsStr)}" class="btn-copy-tags">[ COPIAR TAGS ]</button>
          </div>
        </article>
      `;
    })
    .join("");

  document.querySelectorAll(".btn-copy-tags").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const texto = btn.getAttribute("data-copy") || "";
      await navigator.clipboard.writeText(texto);
      const original = btn.textContent;
      btn.textContent = "[ COPIADO ]";
      setTimeout(() => {
        btn.textContent = original;
      }, 1400);
    });
  });
}

btnDownloadTxt.addEventListener("click", () => {
  if (!ultimoReporteTxt) return;
  const blob = new Blob([ultimoReporteTxt], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = ultimoNombreArchivo;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
});

inicializar();

// ============================================================================
// FONDO ANIMADO: MALLA TOPOGRÁFICA DE PUNTOS 3D (SUTIL)
// ============================================================================
(function iniciarOndaPuntos() {
  const canvas = document.getElementById("dotWaveCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  let width = (canvas.width = window.innerWidth);
  let height = (canvas.height = window.innerHeight);

  window.addEventListener("resize", () => {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  });

  const COLS = 68;
  const ROWS = 46;
  const SEPARACION = 34;
  const FOV = 380;
  let fase = 0;

  function renderizarOnda() {
    ctx.clearRect(0, 0, width, height);

    const offsetX = ((COLS - 1) * SEPARACION) / 2;
    const offsetZ = ((ROWS - 1) * SEPARACION) / 2;

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const x3d = c * SEPARACION - offsetX;
        const z3d = r * SEPARACION - offsetZ + 480;

        const onda1 = Math.sin(c * 0.14 + fase) * 28;
        const onda2 = Math.cos(r * 0.18 + fase * 0.8) * 24;
        const onda3 = Math.sin((c + r) * 0.09 - fase * 0.5) * 16;
        const y3d = onda1 + onda2 + onda3 + 135;

        const escala = FOV / (FOV + z3d);
        if (escala <= 0) continue;

        const x2d = width / 2 + x3d * escala * 1.45;
        const y2d = height / 2 + y3d * escala * 1.25;

        const profundidadNorm = Math.max(0, Math.min(1, 1 - r / ROWS));
        const alturaCresta = Math.max(0.2, Math.min(1, (160 - y3d) / 90));
        const alpha = profundidadNorm * alturaCresta * 0.85;
        const radio = Math.max(0.6, escala * 2.1);

        ctx.fillStyle = `rgba(248, 250, 252, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x2d, y2d, radio, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    fase += 0.012;
    requestAnimationFrame(renderizarOnda);
  }

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion) {
    renderizarOnda();
  } else {
    requestAnimationFrame(renderizarOnda);
  }
})();