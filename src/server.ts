import cors from "cors";
import dotenv from "dotenv";
import express, { Request, Response } from "express";
import rateLimit from "express-rate-limit";
import path from "node:path";
import { AuthenticatedRequest, validarSesion } from "./middlewares/auth.middleware.js";
import { obtenerTop4Shorts } from "./services/youtube.service.js";
import { SearchFilters } from "./types/youtube.types.js";
import { firmarTokenSesion, verificarCredencialHasheada } from "./utils/auth.crypto.js";
import { leerArchivoCacheUsuario, obtenerRecientesPorUsuario } from "./utils/cache.manager.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({ origin: process.env.ALLOWED_ORIGIN || "*" }));
app.use(express.json());
app.use(express.static(path.resolve(process.cwd(), "public")));

const loginLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: { error: "Demasiados intentos de acceso. Espera un minuto." },
});

const searchLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 6,
  message: { error: "Demasiadas consultas seguidas. Espera un minuto." },
});

function normalizarDiasAtras(valor: unknown): number {
  const parsed = Number(valor);
  if (!Number.isFinite(parsed)) return 2;
  return Math.min(30, Math.max(1, Math.floor(parsed)));
}

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ status: "ok", service: "ShortFinder API", timestamp: new Date().toISOString() });
});

// Login: recibe el hash SHA-256 de la clave y devuelve un token de sesión firmado temporal
app.post("/api/auth/login", loginLimiter, (req: Request, res: Response) => {
  const hashRecibido = typeof req.body?.tokenHash === "string" ? req.body.tokenHash : "";
  const usuario = verificarCredencialHasheada(hashRecibido);

  if (!usuario) {
    res.status(401).json({ error: "Clave de acceso inválida." });
    return;
  }

  const { sessionToken, expiresAt } = firmarTokenSesion(usuario.uid, usuario.isDemo);
  res.json({
    ok: true,
    sessionToken,
    expiresAt,
    modoDemo: usuario.isDemo,
  });
});

// Verifica si la sesión activa sigue vigente al recargar la página
app.get("/api/auth/verify", validarSesion, (req: AuthenticatedRequest, res: Response) => {
  res.json({
    ok: true,
    modoDemo: Boolean(req.isDemoUser),
    expiresAt: req.sessionExp,
  });
});

// Devuelve las últimas 3 búsquedas cacheadas del usuario actual
app.get("/api/shorts/recent", validarSesion, (req: AuthenticatedRequest, res: Response) => {
  const recientes = obtenerRecientesPorUsuario(req.userId || "anon", 3);
  res.json({ recientes });
});

// Carga una búsqueda reciente específica desde disco (0 cuota)
app.get("/api/shorts/recent/:archivo", validarSesion, (req: AuthenticatedRequest, res: Response) => {
  const archivoParam = Array.isArray(req.params.archivo)
    ? req.params.archivo[0]
    : req.params.archivo;

  const payload = leerArchivoCacheUsuario(req.userId || "anon", archivoParam);
  if (!payload) {
    res.status(404).json({ error: "El registro cacheado ya no está disponible." });
    return;
  }
  res.json(payload);
});

app.post(
  "/api/shorts/search",
  searchLimiter,
  validarSesion,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body || {};
      const filtros: SearchFilters = {
        soloShorts: body.soloShorts !== undefined ? Boolean(body.soloShorts) : true,
        mercadoEn: Boolean(body.mercadoEn),
        soloEspanol: Boolean(body.soloEspanol),
        tema: typeof body.tema === "string" ? body.tema.trim() || null : null,
        diasAtras: normalizarDiasAtras(body.diasAtras),
      };

      const resultado = await obtenerTop4Shorts(
        filtros,
        Boolean(req.isDemoUser),
        req.userId || "anon",
      );
      res.json(resultado);
    } catch (error: any) {
      res.status(500).json({
        error: error?.message || "Error interno procesando la búsqueda en YouTube.",
      });
    }
  }
);

app.listen(PORT, () => {
  console.log(`ShortFinder API escuchando en http://localhost:${PORT}`);
});