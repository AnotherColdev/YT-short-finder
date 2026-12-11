import { NextFunction, Request, Response } from "express";
import { verificarTokenSesion } from "../utils/auth.crypto.js";

export interface AuthenticatedRequest extends Request {
  userId?: string;
  isDemoUser?: boolean;
  sessionExp?: number;
}

export function validarSesion(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.header("authorization") || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : (req.header("x-session-token") || "").trim();

  if (!token) {
    res.status(401).json({
      error: "Sesión no iniciada. Ingrese su clave de acceso.",
    });
    return;
  }

  const sesion = verificarTokenSesion(token);
  if (!sesion) {
    res.status(401).json({
      error: "La sesión ha expirado o es inválida. Vuelva a ingresar su clave.",
    });
    return;
  }

  req.userId = sesion.uid;
  req.isDemoUser = sesion.isDemo;
  req.sessionExp = sesion.exp;
  next();
}