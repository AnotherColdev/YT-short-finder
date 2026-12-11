import fs from "node:fs";
import path from "node:path";
import { RecentSearchItem, SearchFilters, SearchReportPayload } from "../types/youtube.types.js";
import { construirFirmaFiltros, construirPrefijoArchivoUsuario } from "./youtube.helpers.js";

const CACHE_DIR = path.resolve(process.cwd(), process.env.CACHE_DIR || "cache_shorts");
const MAX_FILES = parseInt(process.env.CACHE_MAX_FILES || "30", 10);
const TTL_HOURS = parseFloat(process.env.CACHE_TTL_HOURS || "12");

function asegurarDirectorioCache(): void {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
}

/**
 * Busca cualquier archivo válido en caché que coincida con los filtros,
 * ignorando el identificador de usuario para aprovechar caché compartida.
 */
export function buscarEnCache(filtros: SearchFilters): SearchReportPayload | null {
  asegurarDirectorioCache();

  const firmaFiltros = `_${construirFirmaFiltros(filtros)}`;
  const ahoraMs = Date.now();
  const ttlMs = TTL_HOURS * 60 * 60 * 1000;

  const archivosCoincidentes = fs
    .readdirSync(CACHE_DIR)
    .filter((file) => file.startsWith("top_shorts_") && file.includes(firmaFiltros) && file.endsWith(".json"))
    .map((file) => {
      const fullPath = path.join(CACHE_DIR, file);
      const stats = fs.statSync(fullPath);
      return { file, fullPath, mtimeMs: stats.mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  if (archivosCoincidentes.length === 0) return null;

  const masReciente = archivosCoincidentes[0];
  if (ahoraMs - masReciente.mtimeMs > ttlMs) return null;

  try {
    const data = JSON.parse(fs.readFileSync(masReciente.fullPath, "utf-8")) as SearchReportPayload;
    return {
      ...data,
      meta: {
        ...data.meta,
        desdeCache: true,
        archivoCache: masReciente.file,
      },
    };
  } catch {
    return null;
  }
}

/**
 * Guarda la respuesta asociándola al userId actual para su historial reciente.
 */
export function guardarEnCache(
  userId: string,
  filtros: SearchFilters,
  payload: SearchReportPayload,
  fechaUtc: Date
): string {
  asegurarDirectorioCache();

  const prefijoUsuario = construirPrefijoArchivoUsuario(userId, filtros);
  const timestamp = fechaUtc.toISOString().replace("T", "_").replace(/:/g, "-").slice(0, 19);

  // Reemplazar archivo previo del mismo usuario con exactamente los mismos filtros
  const previosMismoUsuario = fs
    .readdirSync(CACHE_DIR)
    .filter((f) => f.startsWith(prefijoUsuario) && f.endsWith(".json"));

  for (const viejo of previosMismoUsuario) {
    try {
      fs.unlinkSync(path.join(CACHE_DIR, viejo));
    } catch {
      // Ignorar
    }
  }

  const nombreArchivo = `${prefijoUsuario}${timestamp}.json`;
  const rutaCompleta = path.join(CACHE_DIR, nombreArchivo);

  const payloadAGuardar: SearchReportPayload = {
    ...payload,
    meta: {
      ...payload.meta,
      archivoCache: nombreArchivo,
    },
  };

  fs.writeFileSync(rutaCompleta, JSON.stringify(payloadAGuardar, null, 2), "utf-8");
  aplicarLimiteArchivosCache();
  return nombreArchivo;
}

/**
 * Obtiene las últimas 3 búsquedas realizadas por un usuario específico.
 */
export function obtenerRecientesPorUsuario(userId: string, limite: number = 3): RecentSearchItem[] {
  asegurarDirectorioCache();
  const prefijoUser = `top_shorts_${userId}_`;

  const archivosUsuario = fs
    .readdirSync(CACHE_DIR)
    .filter((file) => file.startsWith(prefijoUser) && file.endsWith(".json"))
    .map((file) => {
      const fullPath = path.join(CACHE_DIR, file);
      const stats = fs.statSync(fullPath);
      return { file, fullPath, mtimeMs: stats.mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, limite);

  const recientes: RecentSearchItem[] = [];

  for (const item of archivosUsuario) {
    try {
      const parsed = JSON.parse(fs.readFileSync(item.fullPath, "utf-8")) as SearchReportPayload;
      recientes.push({
        archivo: item.file,
        tema: parsed.meta.filtrosAplicados.tema || "Búsqueda Global",
        mercadoTexto: parsed.meta.filtrosAplicados.mercadoTexto,
        formatoTexto: parsed.meta.filtrosAplicados.soloShorts ? "Shorts" : "Todos",
        rangoDias: parsed.meta.rangoDias,
        fechaEjecucionUtc: parsed.meta.fechaEjecucionUtc,
      });
    } catch {
      // Saltar archivo corrupto si existiera
    }
  }

  return recientes;
}

/**
 * Carga un archivo específico de caché verificando que pertenezca al usuario autenticado.
 */
export function leerArchivoCacheUsuario(userId: string, nombreArchivo: string): SearchReportPayload | null {
  asegurarDirectorioCache();
  const nombreSeguro = path.basename(nombreArchivo);
  const prefijoEsperado = `top_shorts_${userId}_`;

  if (!nombreSeguro.startsWith(prefijoEsperado) || !nombreSeguro.endsWith(".json")) {
    return null;
  }

  const fullPath = path.join(CACHE_DIR, nombreSeguro);
  if (!fs.existsSync(fullPath)) return null;

  try {
    const data = JSON.parse(fs.readFileSync(fullPath, "utf-8")) as SearchReportPayload;
    return {
      ...data,
      meta: {
        ...data.meta,
        desdeCache: true,
        archivoCache: nombreSeguro,
      },
    };
  } catch {
    return null;
  }
}

function aplicarLimiteArchivosCache(): void {
  const todosLosJson = fs
    .readdirSync(CACHE_DIR)
    .filter((file) => file.endsWith(".json"))
    .map((file) => {
      const fullPath = path.join(CACHE_DIR, file);
      const stats = fs.statSync(fullPath);
      return { file, fullPath, mtimeMs: stats.mtimeMs };
    })
    .sort((a, b) => a.mtimeMs - b.mtimeMs);

  while (todosLosJson.length > MAX_FILES) {
    const masAntiguo = todosLosJson.shift();
    if (masAntiguo) {
      try {
        fs.unlinkSync(masAntiguo.fullPath);
      } catch {
        // Continuar
      }
    }
  }
}