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
import { isStaffRole } from "@/lib/rbac";
import { formatZodError, loginSchema } from "@/lib/validation";

export interface LoginActionResult {
  success: boolean;
  message: string;
  redirectTo?: string;
}

interface DirectoryAccountEntry {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: StaffRole | "CLIENT";
  legacySeedHash: string;
  defaultPassword: string;
}

const OFFICIAL_ACCOUNTS_DIRECTORY: DirectoryAccountEntry[] = [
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
  {
    id: "client-demo-01",
    email: "client.entreprise@ivoire-events.com",
    firstName: "Claire",
    lastName: "Bamba",
    role: "CLIENT",
    legacySeedHash: "hashed_client_password_plaza_2026",
    defaultPassword: process.env.CLIENT_PASSWORD || "PlazaClient!2026",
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
 * Authentifie un membre du personnel (ADMIN, RECEPTIONIST, STOCK_MANAGER),
 * refuse explicitement le rôle CLIENT sur l'espace interne,
 * et émet un cookie de session signé HttpOnly.
 */
export async function loginAdminAction(
  formData: FormData
): Promise<LoginActionResult> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    callbackUrl: (formData.get("callbackUrl") as string) || "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message: formatZodError(parsed.error),
    };
  }

  const {
    email: cleanEmail,
    password,
    callbackUrl: rawCallbackUrl,
  } = parsed.data;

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
    tokenVersion: number;
  } | null = null;
  let clientRoleRejected = false;
  let inactiveAccountRejected = false;

  const fallbackEntry = OFFICIAL_ACCOUNTS_DIRECTORY.find(
    (u) => u.email.toLowerCase() === cleanEmail
  );

  try {
    const dbUser = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (dbUser) {
      if (dbUser.role === "CLIENT" || !isStaffRole(dbUser.role)) {
        clientRoleRejected = true;
      } else if (!dbUser.isActive) {
        inactiveAccountRejected = true;
      } else {
        let isPasswordValid = false;
        if (dbUser.passwordHash.startsWith("pbkdf2$")) {
          isPasswordValid = await verifyPasswordPbkdf2(
            password,
            dbUser.passwordHash
          );
        } else if (
          fallbackEntry &&
          dbUser.passwordHash === fallbackEntry.legacySeedHash
        ) {
          isPasswordValid = constantTimeStringMatch(
            password,
            fallbackEntry.defaultPassword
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
            role: dbUser.role,
            tokenVersion: dbUser.tokenVersion,
          };
        }
      }
    } else if (fallbackEntry) {
      // N'autorise le répertoire statique de secours que si la base n'est pas encore initialisée (0 utilisateur)
      const existingUsersCount = await prisma.user.count();
      if (existingUsersCount === 0) {
        if (fallbackEntry.role === "CLIENT") {
          clientRoleRejected = true;
        } else if (
          constantTimeStringMatch(password, fallbackEntry.defaultPassword)
        ) {
          authenticatedStaff = {
            id: fallbackEntry.id,
            email: fallbackEntry.email,
            name: `${fallbackEntry.firstName} ${fallbackEntry.lastName}`,
            role: fallbackEntry.role,
            tokenVersion: 0,
          };
        }
      }
    }
  } catch {
    // Mode autonome / démo si PostgreSQL n'est pas accessible
    if (fallbackEntry) {
      if (fallbackEntry.role === "CLIENT") {
        clientRoleRejected = true;
      } else if (
        constantTimeStringMatch(password, fallbackEntry.defaultPassword)
      ) {
        authenticatedStaff = {
          id: fallbackEntry.id,
          email: fallbackEntry.email,
          name: `${fallbackEntry.firstName} ${fallbackEntry.lastName}`,
          role: fallbackEntry.role,
          tokenVersion: 0,
        };
      }
    }
  }

  if (clientRoleRejected) {
    recordFailedAttempt(rateKey);
    return {
      success: false,
      message:
        "Accès refusé (Rôle CLIENT) : ce profil est réservé aux réservations sur la vitrine publique (/booking) et n'est pas habilité pour l'administration ou /staff.",
    };
  }

  if (inactiveAccountRejected) {
    recordFailedAttempt(rateKey);
    return {
      success: false,
      message: "Ce compte a été désactivé par l'administrateur.",
    };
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
    tv: authenticatedStaff.tokenVersion,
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
    redirectTo: sanitizeAdminCallbackUrl(rawCallbackUrl, authenticatedStaff.role),
  };
}

/**
 * Déconnecte l'utilisateur en révoquant immédiatement le cookie de session HttpOnly.
 */
export async function logoutAdminAction(): Promise<void> {
  const cookieStore = cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
  redirect("/login");
}
