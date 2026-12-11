import { SearchFilters, SearchReportPayload, ShortCandidate } from "../types/youtube.types.js";
import { buscarEnCache, guardarEnCache } from "../utils/cache.manager.js";
import { generarContenidoTxt } from "../utils/report.formatter.js";
import {
  CATEGORIAS_YOUTUBE,
  duracionASegundos,
  esShortVertical,
  esVideoEnEspanol,
  obtenerMejorMiniatura,
} from "../utils/youtube.helpers.js";

const MAX_PAGINAS = 2;

// Control diario de cuota en memoria para proteger los 10,000 créditos gratuitos
let fechaContadorDiario = new Date().toISOString().slice(0, 10);
let consultasYouTubeHoy = 0;

function verificarYRegistrarCuotaDiaria(): void {
  const hoy = new Date().toISOString().slice(0, 10);
  if (hoy !== fechaContadorDiario) {
    fechaContadorDiario = hoy;
    consultasYouTubeHoy = 0;
  }

  const maxDiario = parseInt(process.env.MAX_DAILY_YOUTUBE_SEARCHES || "35", 10);
  if (consultasYouTubeHoy >= maxDiario) {
    throw new Error(
      "Se alcanzó el límite diario de consultas configurado para proteger la cuota de la API. Intenta con una búsqueda ya cacheada o vuelve mañana."
    );
  }
  consultasYouTubeHoy += 1;
}

export async function obtenerTop4Shorts(
  filtros: SearchFilters,
  esModoDemo: boolean = false,
  userId: string
): Promise<SearchReportPayload> {
  // 1. Si es token DEMO (para mostrar en entrevistas sin gastar cuota), devolver ejemplo
  if (esModoDemo) {
    return generarRespuestaDemo(filtros);
  }

  // 2. Revisar si ya existe un JSON válido en caché para esta combinación de banderas + tema
  const resultadoCacheado = buscarEnCache(filtros);
  if (resultadoCacheado) {
    return resultadoCacheado;
  }

  // 3. Verificar límite diario antes de consumir API de YouTube
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    throw new Error("YOUTUBE_API_KEY no está configurada en el servidor.");
  }
  verificarYRegistrarCuotaDiaria();
  
  const diasAtras = Math.min(30, Math.max(1, Math.floor(filtros.diasAtras || 2)));
  const ahoraUtc = new Date();
  const fechaLimiteDt = new Date(ahoraUtc.getTime() - diasAtras * 24 * 60 * 60 * 1000);
  const fechaLimiteStr = fechaLimiteDt.toISOString().replace(/\.\d{3}Z$/, "Z");

  // Prioridad de banderas idéntica al script original
  const mercadoEnActivo = filtros.mercadoEn && !filtros.soloEspanol;
  const region = mercadoEnActivo ? "US" : "CO";
  const idioma = mercadoEnActivo ? "en" : "es";

  const temaLimpio = filtros.tema?.trim() || null;
  let queryBusqueda = temaLimpio;
  if (
    filtros.soloEspanol &&
    temaLimpio &&
    !temaLimpio.toLowerCase().includes("español") &&
    !temaLimpio.toLowerCase().includes("espanol")
  ) {
    queryBusqueda = `${temaLimpio} español`;
  }

  const videoIdsSet = new Set<string>();
  let nextPageToken: string | undefined = undefined;

  // Paso A: search.list
  for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
    const params = new URLSearchParams({
      part: "id",
      type: "video",
      videoDuration: "short",
      order: "viewCount",
      publishedAfter: fechaLimiteStr,
      regionCode: region,
      relevanceLanguage: idioma,
      maxResults: "50",
      key: apiKey,
    });

    if (queryBusqueda) params.set("q", queryBusqueda);
    if (nextPageToken) params.set("pageToken", nextPageToken);

    const searchResp = await fetch(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`);
    const searchData = (await searchResp.json()) as Record<string, any>;

    if (searchData.error) {
      throw new Error(`Error en YouTube search.list: ${searchData.error.message}`);
    }

    for (const item of searchData.items || []) {
      const vid = item?.id?.videoId;
      if (vid) videoIdsSet.add(vid);
    }

    nextPageToken = searchData.nextPageToken;
    if (!nextPageToken) break;
  }

  const videoIds = Array.from(videoIdsSet);
  const preCandidatos: ShortCandidate[] = [];

  // Paso B: Consultar estadísticas y construir candidatos en memoria (sin HEAD aún)
  for (let i = 0; i < videoIds.length; i += 50) {
    const lote = videoIds.slice(i, i + 50);
    const params = new URLSearchParams({
      part: "snippet,statistics,contentDetails,status",
      id: lote.join(","),
      key: apiKey,
    });

    const videosResp = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params.toString()}`);
    const videosData = (await videosResp.json()) as Record<string, any>;

    if (videosData.error) {
      throw new Error(`Error en YouTube videos.list: ${videosData.error.message}`);
    }

    const items = (videosData.items || []) as Record<string, any>[];

    for (const item of items) {
      const isoDuracion = item.contentDetails?.duration || "PT9999S";
      const duracionSeg = duracionASegundos(isoDuracion);
      if (duracionSeg > 180) continue;

      const snippet = item.snippet || {};
      if (snippet.liveBroadcastContent !== "none") continue;

      if (filtros.soloEspanol && !esVideoEnEspanol(snippet)) continue;

      const stats = item.statistics || {};
      const vistas = parseInt(stats.viewCount || "0", 10);
      if (vistas < 1000) continue;

      const likes = parseInt(stats.likeCount || "0", 10);
      const comentarios = parseInt(stats.commentCount || "0", 10);

      const engagementRate = ((likes + comentarios * 3) / vistas) * 100;
      const ratioLikes = (likes / vistas) * 100;
      const ratioComentarios = (comentarios / vistas) * 100;
      const scoreCompuesto = vistas * (engagementRate / 100);

      const videoId = item.id as string;
      const contentDetails = item.contentDetails || {};
      const status = item.status || {};
      const catId = String(snippet.categoryId || "Desconocida");
      const catNombre = CATEGORIAS_YOUTUBE[catId] || "Otra categoría";
      const idiomaDetectado =
        snippet.defaultAudioLanguage || snippet.defaultLanguage || "No especificado";

      preCandidatos.push({
        id: videoId,
        titulo: snippet.title || "Sin título",
        canal: snippet.channelTitle || "Desconocido",
        canalId: snippet.channelId || "",
        fechaPublicacion: snippet.publishedAt || "",
        idiomaRegistrado: idiomaDetectado,
        categoriaId: catId,
        categoriaNombre: catNombre,
        urlShort: `https://www.youtube.com/shorts/${videoId}`,
        urlWatch: `https://www.youtube.com/watch?v=${videoId}`,
        urlCanal: `https://www.youtube.com/channel/${snippet.channelId || ""}`,
        miniatura: obtenerMejorMiniatura(snippet.thumbnails, videoId),
        duracionSeg,
        duracionIso: isoDuracion,
        definicion: contentDetails.definition || "N/A",
        dimension: contentDetails.dimension || "N/A",
        subtitulos: contentDetails.caption || "false",
        licencia: status.license || "N/A",
        hechoParaNinos: Boolean(status.madeForKids),
        vistas,
        likes,
        comentarios,
        engagementPct: Number(engagementRate.toFixed(2)),
        ratioLikesPct: Number(ratioLikes.toFixed(2)),
        ratioComentariosPct: Number(ratioComentarios.toFixed(2)),
        score: Number(scoreCompuesto.toFixed(2)),
        tags: snippet.tags || [],
        descripcion: (snippet.description || "").trim(),
      });
    }
  }

  // Paso C: Ordenar de mayor a menor score ANTES de validar formato vertical
  preCandidatos.sort((a, b) => b.score - a.score);
  const totalPreFiltrados = preCandidatos.length;

  let top4: ShortCandidate[] = [];

  if (!filtros.soloShorts) {
    // Si no requiere validación vertical, tomamos directamente los 4 primeros
    top4 = preCandidatos.slice(0, 4);
  } else {
    // Evaluar en tandas pequeñas de 6 y detenernos apenas tengamos 4 Shorts reales
    for (let i = 0; i < preCandidatos.length && top4.length < 4; i += 6) {
      const subLote = preCandidatos.slice(i, i + 6);

      const validaciones = await Promise.all(
        subLote.map(async (candidato) => {
          const esVertical = await esShortVertical(
            candidato.id,
            candidato.duracionSeg,
            candidato.titulo,
            candidato.descripcion
          );
          return esVertical ? candidato : null;
        })
      );

      for (const valido of validaciones) {
        if (valido && top4.length < 4) {
          top4.push(valido);
        }
      }
    }
  }

  const meta: SearchReportPayload["meta"] = {
    fechaEjecucionUtc: ahoraUtc.toISOString().replace("T", " ").slice(0, 19) + " UTC",
    filtrosAplicados: {
      soloShorts: filtros.soloShorts,
      mercadoEn: mercadoEnActivo,
      soloEspanol: filtros.soloEspanol,
      tema: temaLimpio,
      formatoTexto: filtros.soloShorts
        ? "Solo Shorts verticales"
        : "Todos los videos cortos (incluye horizontales)",
      mercadoTexto: mercadoEnActivo
        ? "US / Inglés"
        : filtros.soloEspanol
          ? "LA (CO) / Solo Español"
          : "LA (CO) / Español",
      idiomaTexto: filtros.soloEspanol ? "Activado (Estricto español)" : "Estándar",
    },
    rangoDias: filtros.diasAtras || 2,
    fechaLimiteStr,
    candidatosEvaluados: totalPreFiltrados,
    desdeCache: false,
  };

  const reporteTxt = generarContenidoTxt(meta, top4);
  const payloadFinal: SearchReportPayload = {
    meta,
    resultados: top4,
    reporteTxt,
  };

  if (top4.length > 0) {
    const nombreArchivo = guardarEnCache(userId, filtros, payloadFinal, ahoraUtc);
    payloadFinal.meta.archivoCache = nombreArchivo;
  }

  return payloadFinal;
}

function generarRespuestaDemo(filtros: SearchFilters): SearchReportPayload {
  const ahoraUtc = new Date();
  const meta: SearchReportPayload["meta"] = {
    fechaEjecucionUtc: ahoraUtc.toISOString().replace("T", " ").slice(0, 19) + " UTC",
    filtrosAplicados: {
      soloShorts: filtros.soloShorts,
      mercadoEn: filtros.mercadoEn,
      soloEspanol: filtros.soloEspanol,
      tema: filtros.tema || "Modo Demostración",
      formatoTexto: "Solo Shorts verticales (DEMO)",
      mercadoTexto: "Modo Portafolio / Demo",
      idiomaTexto: "Demo",
    },
    rangoDias: filtros.diasAtras || 2,
    fechaLimiteStr: ahoraUtc.toISOString(),
    candidatosEvaluados: 48,
    desdeCache: true,
    archivoCache: "DEMO_MOCK_RESPONSE.json",
  };

  const resultadosDemo: ShortCandidate[] = [
    {
      id: "dQw4w9WgXcQ",
      titulo: "Ejemplo Demo: 3 Datos de IA que cambiaron la industria #shorts",
      canal: "Canal Demo Tech",
      canalId: "UC_DEMO_01",
      fechaPublicacion: ahoraUtc.toISOString(),
      idiomaRegistrado: "es",
      categoriaId: "28",
      categoriaNombre: "Ciencia y tecnología",
      urlShort: "https://www.youtube.com/shorts/dQw4w9WgXcQ",
      urlWatch: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      urlCanal: "https://www.youtube.com/channel/UC_DEMO_01",
      miniatura: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
      duracionSeg: 45,
      duracionIso: "PT45S",
      definicion: "hd",
      dimension: "2d",
      subtitulos: "true",
      licencia: "youtube",
      hechoParaNinos: false,
      vistas: 1250000,
      likes: 84000,
      comentarios: 1420,
      engagementPct: 7.06,
      ratioLikesPct: 6.72,
      ratioComentariosPct: 0.11,
      score: 88260,
      tags: ["ia", "tecnologia", "shorts", "viral"],
      descripcion: "Respuesta generada en modo DEMO para presentación de portafolio.",
    },
  ];

  return {
    meta,
    resultados: resultadosDemo,
    reporteTxt: generarContenidoTxt(meta, resultadosDemo),
  };
}