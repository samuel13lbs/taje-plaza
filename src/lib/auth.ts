import { cookies } from "next/headers";
import {
  AppRole,
  evaluateRouteAccess,
  getDefaultHomeForRole,
  isStaffRole,
  STAFF_ROLES,
  StaffRole,
} from "@/lib/rbac";

export type { AppRole, StaffRole };

export interface AdminSessionPayload {
  sub: string;
  email: string;
  name: string;
  role: StaffRole;
  tv?: number;
  iat: number;
  exp: number;
}

export const SESSION_COOKIE_NAME = "plaza_admin_session";
export const SESSION_DURATION_SECONDS = 60 * 60 * 12; // 12 heures

let hasLoggedMissingSecretWarning = false;

function getSessionSecret(): string {
  const configured =
    process.env.AUTH_SECRET?.trim() || process.env.NEXTAUTH_SECRET?.trim();
  if (configured) {
    return configured;
  }
  if (process.env.NODE_ENV === "production" && !hasLoggedMissingSecretWarning) {
    hasLoggedMissingSecretWarning = true;
    console.error(
      "[PLAZA Security] AUTH_SECRET ou NEXTAUTH_SECRET n'est pas défini en production. Configurez une clé secrète aléatoire forte dans les variables d'environnement."
    );
  }
  return "plaza-erp-hmac-sha256-production-secret-key-2026-ci";
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(base64Url: string): Uint8Array {
  const padded =
    base64Url.replace(/-/g, "+").replace(/_/g, "/") +
    "===".slice((base64Url.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) return new Uint8Array(0);
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Comparaison en temps constant pour prévenir toute attaque temporelle (timing attack).
 */
export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function computeHmacSha256(data: string): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const keyData = encoder.encode(getSessionSecret());
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyData,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    encoder.encode(data)
  );
  return new Uint8Array(signature);
}

/**
 * Génère un jeton de session signé HMAC-SHA256.
 */
export async function signAdminSessionToken(
  user: Omit<AdminSessionPayload, "iat" | "exp">
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload: AdminSessionPayload = {
    ...user,
    iat: now,
    exp: now + SESSION_DURATION_SECONDS,
  };

  const encoder = new TextEncoder();
  const payloadB64 = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const sigBytes = await computeHmacSha256(payloadB64);
  const sigB64 = bytesToBase64Url(sigBytes);

  return `${payloadB64}.${sigB64}`;
}

/**
 * Vérifie l'intégrité, l'expiration et le rôle d'un jeton de session.
 */
export async function verifyAdminSessionToken(
  token: string | undefined | null
): Promise<AdminSessionPayload | null> {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const expectedSig = await computeHmacSha256(payloadB64);
    const providedSig = base64UrlToBytes(sigB64);

    if (!timingSafeEqualBytes(expectedSig, providedSig)) {
      return null;
    }

    const decoder = new TextDecoder();
    const jsonStr = decoder.decode(base64UrlToBytes(payloadB64));
    const payload = JSON.parse(jsonStr) as AdminSessionPayload;

    const now = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= now) {
      return null;
    }

    if (
      !payload.sub ||
      !payload.email ||
      !isStaffRole(payload.role) ||
      !STAFF_ROLES.includes(payload.role)
    ) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

/**
 * Hache un mot de passe avec PBKDF2-HMAC-SHA256 (100 000 itérations).
 */
export async function hashPasswordPbkdf2(
  password: string,
  saltHexInput?: string
): Promise<string> {
  const iterations = 100000;
  const saltBytes = saltHexInput
    ? hexToBytes(saltHexInput)
    : crypto.getRandomValues(new Uint8Array(16));
  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBytes as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    baseKey,
    256
  );
  const hashHex = bytesToHex(new Uint8Array(derivedBits));
  const saltHex = bytesToHex(saltBytes);
  return `pbkdf2$${iterations}$${saltHex}$${hashHex}`;
}

/**
 * Vérifie un mot de passe par rapport à une empreinte PBKDF2 en temps constant.
 */
export async function verifyPasswordPbkdf2(
  password: string,
  storedHash: string
): Promise<boolean> {
  if (!storedHash.startsWith("pbkdf2$")) {
    return false;
  }
  const parts = storedHash.split("$");
  if (parts.length !== 4) return false;
  const [, iterStr, saltHex, expectedHashHex] = parts;
  const iterations = parseInt(iterStr, 10);
  if (isNaN(iterations) || iterations < 10000) return false;

  const saltBytes = hexToBytes(saltHex);
  const expectedBytes = hexToBytes(expectedHashHex);
  if (saltBytes.length === 0 || expectedBytes.length === 0) return false;

  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBytes as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    baseKey,
    256
  );
  return timingSafeEqualBytes(new Uint8Array(derivedBits), expectedBytes);
}

/**
 * Récupère la session Admin courante depuis les cookies HttpOnly côté serveur.
 */
export async function getAdminSession(): Promise<AdminSessionPayload | null> {
  try {
    const cookieStore = cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    return await verifyAdminSessionToken(token);
  } catch {
    return null;
  }
}

/**
 * Garde de sécurité pour les Server Actions Admin :
 * Vérifie qu'une session valide existe et que le rôle fait partie des rôles autorisés.
 */
export async function requireStaffRole(
  allowedRoles: StaffRole[] = ["ADMIN", "RECEPTIONIST", "STOCK_MANAGER"]
): Promise<AdminSessionPayload> {
  const session = await getAdminSession();
  if (!session) {
    throw new Error(
      "Session expirée ou non authentifiée. Veuillez vous connecter à l'espace Administration."
    );
  }
  if (!allowedRoles.includes(session.role)) {
    throw new Error(
      `Accès refusé : votre rôle (${session.role}) n'est pas habilité pour cette opération.`
    );
  }
  return session;
}

/**
 * Nettoie une URL de redirection après connexion pour empêcher toute faille Open Redirect
 * et s'assurer que le rôle connecté atterrit toujours sur une route à laquelle il a droit.
 */
export function sanitizeAdminCallbackUrl(
  rawUrl?: string | null,
  role?: StaffRole
): string {
  const defaultTarget = role ? getDefaultHomeForRole(role) : "/admin";
  if (!rawUrl || typeof rawUrl !== "string") return defaultTarget;
  const trimmed = rawUrl.trim();
  const isAllowedInternal =
    trimmed === "/admin" ||
    trimmed.startsWith("/admin/") ||
    trimmed.startsWith("/admin?") ||
    trimmed === "/staff" ||
    trimmed.startsWith("/staff/") ||
    trimmed.startsWith("/staff?");
  if (
    !isAllowedInternal ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    trimmed.startsWith("/admin/login") ||
    trimmed.startsWith("/login")
  ) {
    return defaultTarget;
  }

  if (role) {
    try {
      const parsed = new URL(trimmed, "http://localhost");
      const decision = evaluateRouteAccess(
        role,
        parsed.pathname,
        parsed.searchParams
      );
      if (!decision.allowed) {
        return defaultTarget;
      }
      if (decision.redirectTo) {
        return decision.redirectTo;
      }
    } catch {
      return defaultTarget;
    }
  }

  return trimmed;
}
