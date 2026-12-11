export interface SearchFilters {
  soloShorts: boolean;
  mercadoEn: boolean;
  soloEspanol: boolean;
  tema?: string | null;
  diasAtras: number;
}

export interface ShortCandidate {
  id: string;
  titulo: string;
  canal: string;
  canalId: string;
  fechaPublicacion: string;
  idiomaRegistrado: string;
  categoriaId: string;
  categoriaNombre: string;
  urlShort: string;
  urlWatch: string;
  urlCanal: string;
  miniatura: string;
  duracionSeg: number;
  duracionIso: string;
  definicion: string;
  dimension: string;
  subtitulos: string;
  licencia: string;
  hechoParaNinos: boolean;
  vistas: number;
  likes: number;
  comentarios: number;
  engagementPct: number;
  ratioLikesPct: number;
  ratioComentariosPct: number;
  score: number;
  tags: string[];
  descripcion: string;
}

export interface SearchReportPayload {
  meta: {
    fechaEjecucionUtc: string;
    filtrosAplicados: {
      soloShorts: boolean;
      mercadoEn: boolean;
      soloEspanol: boolean;
      tema: string | null;
      formatoTexto: string;
      mercadoTexto: string;
      idiomaTexto: string;
    };
    rangoDias: number;
    fechaLimiteStr: string;
    candidatosEvaluados: number;
    desdeCache: boolean;
    archivoCache?: string;
  };
  resultados: ShortCandidate[];
  reporteTxt: string;
}

export interface RecentSearchItem {
  archivo: string;
  tema: string;
  mercadoTexto: string;
  formatoTexto: string;
  rangoDias: number;
  fechaEjecucionUtc: string;
}