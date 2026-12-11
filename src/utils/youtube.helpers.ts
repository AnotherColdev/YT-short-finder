import { SearchFilters } from "../types/youtube.types.js";

export const CATEGORIAS_YOUTUBE: Record<string, string> = {
  "1": "Cine y animación",
  "2": "Autos y vehículos",
  "10": "Música",
  "15": "Mascotas y animales",
  "17": "Deportes",
  "19": "Viajes y eventos",
  "20": "Videojuegos",
  "22": "Personas y blogs",
  "23": "Comedia",
  "24": "Entretenimiento",
  "25": "Noticias y política",
  "26": "Instructivos y estilo",
  "27": "Educación",
  "28": "Ciencia y tecnología",
  "29": "Organizaciones sin fines de lucro y activismo",
};

export function duracionASegundos(isoDuration: string): number {
  const match = isoDuration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 9999;

  const horas = parseInt(match[1] || "0", 10);
  const minutos = parseInt(match[2] || "0", 10);
  const segundos = parseInt(match[3] || "0", 10);

  return horas * 3600 + minutos * 60 + segundos;
}

/**
 * Verifica mediante petición HEAD si YouTube sirve el video como Short nativo (200)
 * o si lo redirige a formato horizontal /watch (303).
 * Incluye fallback seguro si YouTube limita peticiones HEAD desde IP de servidor.
 */
export async function esShortVertical(
  videoId: string,
  duracionSeg: number,
  titulo: string = "",
  descripcion: string = ""
): Promise<boolean> {
  if (duracionSeg > 180) return false;

  const texto = `${titulo} ${descripcion}`.toLowerCase();
  const tieneHashtagShort = /#shorts?\b/.test(texto);

  // Si dura 60s o menos, o tiene #shorts explícito hasta 180s, intentar verificar HEAD rápido
  const url = `https://www.youtube.com/shorts/${videoId}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2000);

  try {
    const resp = await fetch(url, {
      method: "HEAD",
      redirect: "manual",
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
        "Cookie": "SOCS=CAI; CONSENT=YES+cb.20210328-17-p0.en+FX+667",
      },
    });

    if (resp.status === 200) return true;

    // Si redirige, revisar a dónde redirige:
    // - Si redirige a /watch?v=..., efectivamente NO es un Short (es horizontal).
    // - Si redirige a consent.youtube.com o Google (típico en VPS), usar fallback inteligente.
    if (resp.status === 303 || resp.status === 302 || resp.status === 301) {
      const location = (resp.headers.get("location") || "").toLowerCase();
      if (location.includes("/watch")) {
        return false;
      }
      return duracionSeg <= 60 || tieneHashtagShort;
    }

    return duracionSeg <= 60 || tieneHashtagShort;
  } catch {
    return duracionSeg <= 60 || tieneHashtagShort;
  } finally {
    clearTimeout(timeout);
  }
}

export function esVideoEnEspanol(snippet: Record<string, any>): boolean {
  const audioLang = (snippet.defaultAudioLanguage || "").toLowerCase();
  const textLang = (snippet.defaultLanguage || "").toLowerCase();

  if (audioLang) return audioLang.startsWith("es");
  if (textLang) return textLang.startsWith("es");

  const textoCompleto = `${snippet.title || ""} ${snippet.description || ""}`.toLowerCase();

  if (/[áéíóúüñ¿¡]/.test(textoCompleto)) {
    return true;
  }

  const palabrasEs = new Set(
    textoCompleto.match(
      /\b(el|la|los|las|de|del|que|en|por|para|con|una|uno|como|más|pero|sus|este|esta|todo|todos|nuevo|nueva|mejores|mejor|parte|historia|curiosidades|datos|sabias|cuando|porque)\b/g
    ) || []
  );

  const palabrasEn = new Set(
    textoCompleto.match(
      /\b(the|and|is|are|was|were|in|on|at|to|for|with|this|that|from|what|when|why|how|you|your|my|his|her|they|their|made|more|one|day|these|all|needed|cute|merciless)\b/g
    ) || []
  );

  if (palabrasEn.size > palabrasEs.size) return false;
  return palabrasEs.size > 0;
}

export function obtenerMejorMiniatura(thumbnails: Record<string, any> | undefined, videoId: string): string {
  const calidades = ["maxres", "standard", "high", "medium", "default"];
  if (thumbnails) {
    for (const cal of calidades) {
      if (thumbnails[cal]?.url) {
        return thumbnails[cal].url;
      }
    }
  }
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

/**
 * Construye el prefijo determinista del archivo basado en las banderas y el tema.
 * Ejemplos:
 * - top_shorts_SOLO_SHORTS_ES_GLOBAL_
 * - top_shorts_NO_SHORTS_EN_GTA_VI_
 * - top_shorts_SOLO_SHORTS_SOLO_ES_GTA_VI_
 * Firma de filtros compartida entre usuarios (ej: "SOLO_SHORTS_ES_2D_GTA_VI_")
 */
export function construirFirmaFiltros(filtros: SearchFilters): string {
  const flagFormato = filtros.soloShorts ? "SOLO_SHORTS" : "NO_SHORTS";
  const flagMercado = filtros.mercadoEn
    ? "EN"
    : filtros.soloEspanol
      ? "SOLO_ES"
      : "ES";
  const flagDias = `${filtros.diasAtras}D`;

  let segmentoTema = "GLOBAL";
  if (filtros.tema && filtros.tema.trim().length > 0) {
    segmentoTema = filtros.tema
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_|_$/g, "");
  }

  return `${flagFormato}_${flagMercado}_${flagDias}_${segmentoTema}_`;
}

/**
 * Nombre completo del prefijo incluyendo el ID anónimo del usuario
 * Ejemplo: "top_shorts_u_a94f12c8_SOLO_SHORTS_ES_2D_GTA_VI_"
 */
export function construirPrefijoArchivoUsuario(userId: string, filtros: SearchFilters): string {
  return `top_shorts_${userId}_${construirFirmaFiltros(filtros)}`;
}