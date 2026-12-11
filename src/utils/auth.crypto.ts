import crypto from "node:crypto";

export interface SessionPayload {
  uid: string;      // Hash corto irreversible del usuario (ej: "u_a94f12c8")
  isDemo: boolean;
  exp: number;      // Timestamp Unix en ms de expiración
}

export function sha256Hex(texto: string): string {
  return crypto.createHash("sha256").update(texto, "utf8").digest("hex");
}

/**
 * Valida el hash SHA-256 recibido desde el navegador contra los tokens de .env.
 * Devuelve el payload de usuario si es válido o null si no coincide.
 */
export function verificarCredencialHasheada(hashRecibido: string): { uid: string; isDemo: boolean } | null {
  const hashLimpio = hashRecibido.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(hashLimpio)) return null;

  const tokensPermitidos = (process.env.ACCESS_TOKENS || "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  for (const token of tokensPermitidos) {
    const hashEsperado = sha256Hex(token);
    const bufRecibido = Buffer.from(hashLimpio, "hex");
    const bufEsperado = Buffer.from(hashEsperado, "hex");

    if (crypto.timingSafeEqual(bufRecibido, bufEsperado)) {
      return {
        uid: `u_${hashEsperado.slice(0, 8)}`,
        isDemo: token.toUpperCase() === "DEMO",
      };
    }
  }

  return null;
}

function obtenerSecretoSesion(): string {
  return process.env.SESSION_SECRET || process.env.YOUTUBE_API_KEY || "fallback_secret_dev";
}

/**
 * Genera un token de sesión firmado (HMAC-SHA256) con expiración configurable.
 */
export function firmarTokenSesion(uid: string, isDemo: boolean): { sessionToken: string; expiresAt: number } {
  const ttlHours = parseFloat(process.env.SESSION_TTL_HOURS || "4");
  const expiresAt = Date.now() + ttlHours * 60 * 60 * 1000;

  const payload: SessionPayload = { uid, isDemo, exp: expiresAt };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");

  const firma = crypto
    .createHmac("sha256", obtenerSecretoSesion())
    .update(payloadB64)
    .digest("base64url");

  return {
    sessionToken: `${payloadB64}.${firma}`,
    expiresAt,
  };
}

/**
 * Verifica la firma y la fecha de expiración del token de sesión.
 */
export function verificarTokenSesion(token: string): SessionPayload | null {
  const partes = token.split(".");
  if (partes.length !== 2) return null;

  const [payloadB64, firmaRecibida] = partes;
  const firmaEsperada = crypto
    .createHmac("sha256", obtenerSecretoSesion())
    .update(payloadB64)
    .digest("base64url");

  const bufA = Buffer.from(firmaRecibida);
  const bufB = Buffer.from(firmaEsperada);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as SessionPayload;
    if (!payload.exp || Date.now() > payload.exp) {
      return null; // Sesión expirada
    }
    return payload;
  } catch {
    return null;
  }
}