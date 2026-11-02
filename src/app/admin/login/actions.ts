"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import {
  hashPasswordPbkdf2,
  sanitizeAdminCallbackUrl,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_SECONDS,
  signAdminSessionToken,
  StaffRole,
  timingSafeEqualBytes,
  verifyPasswordPbkdf2,
} from "@/lib/auth";

export interface LoginActionResult {
  success: boolean;
  message: string;
  redirectTo?: string;
}

interface StaffDirectoryEntry {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: StaffRole;
  legacySeedHash: string;
  defaultPassword: string;
}

const OFFICIAL_STAFF_ACCOUNTS: StaffDirectoryEntry[] = [
  {
    id: "staff-admin-01",
    email: "admin@complexe-plaza.com",
    firstName: "Jean-Marc",
    lastName: "Kouassi",
    role: "ADMIN",
    legacySeedHash: "hashed_admin_password_plaza_2026",
    defaultPassword: process.env.ADMIN_PASSWORD || "PlazaAdmin!2026",
  },
  {
    id: "staff-reception-01",
    email: "reception@complexe-plaza.com",
    firstName: "Awa",
    lastName: "Diallo",
    role: "RECEPTIONIST",
    legacySeedHash: "hashed_reception_password_plaza_2026",
    defaultPassword: process.env.RECEPTION_PASSWORD || "PlazaReception!2026",
  },
  {
    id: "staff-stock-01",
    email: "stock@complexe-plaza.com",
    firstName: "Moussa",
    lastName: "Traoré",
    role: "STOCK_MANAGER",
    legacySeedHash: "hashed_stock_password_plaza_2026",
    defaultPassword: process.env.STOCK_PASSWORD || "PlazaStock!2026",
  },
];

// Protection anti-force brute en mémoire (fenêtre glissante de 10 minutes, max 5 échecs)
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const loginAttempts = new Map<
  string,
  { count: number; firstAttemptAt: number; lockedUntil?: number }
>();

function getClientIdentifier(email: string): string {
  try {
    const hdrs = headers();
    const forwarded = hdrs.get("x-forwarded-for")?.split(",")[0]?.trim();
    const ip = forwarded || hdrs.get("x-real-ip") || "local";
    return `${ip}:${email.toLowerCase()}`;
  } catch {
    return `local:${email.toLowerCase()}`;
  }
}

function checkRateLimit(key: string): { allowed: boolean; waitSeconds?: number } {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry) return { allowed: true };

  if (entry.lockedUntil && entry.lockedUntil > now) {
    return {
      allowed: false,
      waitSeconds: Math.ceil((entry.lockedUntil - now) / 1000),
    };
  }

  if (now - entry.firstAttemptAt > RATE_LIMIT_WINDOW_MS) {
    loginAttempts.delete(key);
    return { allowed: true };
  }

  return { allowed: true };
}

function recordFailedAttempt(key: string) {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now - entry.firstAttemptAt > RATE_LIMIT_WINDOW_MS) {
    loginAttempts.set(key, { count: 1, firstAttemptAt: now });
    return;
  }

  const nextCount = entry.count + 1;
  if (nextCount >= MAX_FAILED_ATTEMPTS) {
    loginAttempts.set(key, {
      ...entry,
      count: nextCount,
      lockedUntil: now + RATE_LIMIT_WINDOW_MS,
    });
  } else {
    loginAttempts.set(key, { ...entry, count: nextCount });
  }
}

function clearFailedAttempts(key: string) {
  loginAttempts.delete(key);
}

function constantTimeStringMatch(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a.padEnd(128, "\0").slice(0, 128));
  const bBytes = encoder.encode(b.padEnd(128, "\0").slice(0, 128));
  return a.length === b.length && timingSafeEqualBytes(aBytes, bBytes);
}

/**
 * Authentifie un membre du personnel (ADMIN, RECEPTIONIST, STOCK_MANAGER)
 * et émet un cookie de session signé HttpOnly.
 */
export async function loginAdminAction(
  formData: FormData
): Promise<LoginActionResult> {
  const rawEmail = (formData.get("email") as string) || "";
  const password = (formData.get("password") as string) || "";
  const rawCallbackUrl = (formData.get("callbackUrl") as string) || "/admin";

  const cleanEmail = rawEmail.trim().toLowerCase();
  if (!cleanEmail || !password) {
    return {
      success: false,
      message: "Veuillez renseigner votre adresse email professionnelle et votre mot de passe.",
    };
  }

  const rateKey = getClientIdentifier(cleanEmail);
  const rateStatus = checkRateLimit(rateKey);
  if (!rateStatus.allowed) {
    return {
      success: false,
      message: `Trop de tentatives infructueuses. Compte temporairement verrouillé par sécurité (${rateStatus.waitSeconds}s).`,
    };
  }

  let authenticatedStaff: {
    id: string;
    email: string;
    name: string;
    role: StaffRole;
  } | null = null;

  const fallbackStaff = OFFICIAL_STAFF_ACCOUNTS.find(
    (u) => u.email.toLowerCase() === cleanEmail
  );

  try {
    const dbUser = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (dbUser) {
      if (dbUser.role === "CLIENT") {
        recordFailedAttempt(rateKey);
        return {
          success: false,
          message: "Identifiants invalides ou compte non habilité au Back-Office.",
        };
      }

      let isPasswordValid = false;
      if (dbUser.passwordHash.startsWith("pbkdf2$")) {
        isPasswordValid = await verifyPasswordPbkdf2(
          password,
          dbUser.passwordHash
        );
      } else if (
        fallbackStaff &&
        dbUser.passwordHash === fallbackStaff.legacySeedHash
      ) {
        isPasswordValid = constantTimeStringMatch(
          password,
          fallbackStaff.defaultPassword
        );
        // Migration transparente du hash seed vers PBKDF2-HMAC-SHA256 (100 000 itérations)
        if (isPasswordValid) {
          const upgradedHash = await hashPasswordPbkdf2(password);
          await prisma.user
            .update({
              where: { id: dbUser.id },
              data: { passwordHash: upgradedHash },
            })
            .catch(() => {});
        }
      }

      if (isPasswordValid) {
        authenticatedStaff = {
          id: dbUser.id,
          email: dbUser.email,
          name: `${dbUser.firstName} ${dbUser.lastName}`.trim(),
          role: dbUser.role as StaffRole,
        };
      }
    } else if (fallbackStaff) {
      // Si l'utilisateur officiel n'est pas encore seedé en base, vérification en temps constant
      if (constantTimeStringMatch(password, fallbackStaff.defaultPassword)) {
        authenticatedStaff = {
          id: fallbackStaff.id,
          email: fallbackStaff.email,
          name: `${fallbackStaff.firstName} ${fallbackStaff.lastName}`,
          role: fallbackStaff.role,
        };
      }
    }
  } catch {
    // Mode autonome / démo si PostgreSQL n'est pas accessible
    if (
      fallbackStaff &&
      constantTimeStringMatch(password, fallbackStaff.defaultPassword)
    ) {
      authenticatedStaff = {
        id: fallbackStaff.id,
        email: fallbackStaff.email,
        name: `${fallbackStaff.firstName} ${fallbackStaff.lastName}`,
        role: fallbackStaff.role,
      };
    }
  }

  if (!authenticatedStaff) {
    recordFailedAttempt(rateKey);
    return {
      success: false,
      message: "Email ou mot de passe incorrect.",
    };
  }

  clearFailedAttempts(rateKey);

  const sessionToken = await signAdminSessionToken({
    sub: authenticatedStaff.id,
    email: authenticatedStaff.email,
    name: authenticatedStaff.name,
    role: authenticatedStaff.role,
  });

  const cookieStore = cookies();
  cookieStore.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DURATION_SECONDS,
  });

  return {
    success: true,
    message: `Bienvenue ${authenticatedStaff.name}. Redirection en cours...`,
    redirectTo: sanitizeAdminCallbackUrl(rawCallbackUrl),
  };
}

/**
 * Déconnecte l'utilisateur en révoquant immédiatement le cookie de session HttpOnly.
 */
export async function logoutAdminAction(): Promise<void> {
  const cookieStore = cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
  redirect("/admin/login");
}
