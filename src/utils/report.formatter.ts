import { SearchReportPayload } from "../types/youtube.types.js";

export function generarContenidoTxt(
  meta: SearchReportPayload["meta"],
  resultados: SearchReportPayload["resultados"]
): string {
  const textoTema = meta.filtrosAplicados.tema || "Búsqueda Global (Sin filtro de tema)";

  const lineas: string[] = [
    "=".repeat(80),
    "REPORTE DE YOUTUBE SHORTS VIRALES",
    "=".repeat(80),
    `Fecha de ejecución  : ${meta.fechaEjecucionUtc}`,
    `Filtros aplicados   : Formato = ${meta.filtrosAplicados.formatoTexto} | Mercado = ${meta.filtrosAplicados.mercadoTexto}`,
    `Filtro de idioma    : ${meta.filtrosAplicados.idiomaTexto}`,
    `Tema buscado        : ${textoTema}`,
    `Rango analizado     : Últimos ${meta.rangoDias} días (desde ${meta.fechaLimiteStr})`,
    `Candidatos evaluados: ${meta.candidatosEvaluados} videos válidos -> Top ${resultados.length} seleccionados`,
    "=".repeat(80),
    "",
  ];

  resultados.forEach((v, index) => {
    const tagsTexto = v.tags.length > 0 ? v.tags.join(", ") : "Sin etiquetas registradas";
    const descripcionTexto = v.descripcion || "Sin descripción.";

    lineas.push(
      "-".repeat(80),
      `POSICIÓN #${index + 1} | SCORE COMPUESTO: ${v.score.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      "-".repeat(80),
      "[ENLACES DIRECTOS]",
      `- URL Short        : ${v.urlShort}`,
      `- URL Estándar     : ${v.urlWatch}`,
      `- URL del Canal    : ${v.urlCanal}`,
      `- Miniatura HD     : ${v.miniatura}`,
      "",
      "[INFORMACIÓN DEL VIDEO]",
      `- Título           : ${v.titulo}`,
      `- ID del Video     : ${v.id}`,
      `- Canal            : ${v.canal} (ID: ${v.canalId})`,
      `- Fecha publicación: ${v.fechaPublicacion}`,
      `- Idioma registrado: ${v.idiomaRegistrado}`,
      `- Categoría ID     : ${v.categoriaId} (${v.categoriaNombre})`,
      `- Duración         : ${v.duracionSeg} segundos (ISO: ${v.duracionIso})`,
      `- Definición / Dim.: ${v.definicion} / ${v.dimension}`,
      `- Subtítulos (CC)  : ${v.subtitulos}`,
      `- Licencia         : ${v.licencia} (¿Hecho para niños?: ${v.hechoParaNinos})`,
      "",
      "[MÉTRICAS Y RENDIMIENTO]",
      `- Vistas           : ${v.vistas.toLocaleString("en-US")}`,
      `- Likes            : ${v.likes.toLocaleString("en-US")}`,
      `- Comentarios      : ${v.comentarios.toLocaleString("en-US")}`,
      `- Tasa Engagement  : ${v.engagementPct}%  (Fórmula: (Likes + Comentarios*3) / Vistas)`,
      `- Ratio Likes/Vista: ${v.ratioLikesPct}%`,
      `- Ratio Com./Vista : ${v.ratioComentariosPct}%`,
      "",
      "[ETIQUETAS / TAGS]",
      tagsTexto,
      "",
      "[DESCRIPCIÓN COMPLETA]",
      descripcionTexto,
      ""
    );
  });

  return lineas.join("\n");
}