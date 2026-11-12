"use server";

import {
  loginAdminAction as canonicalLoginAdminAction,
  logoutAdminAction as canonicalLogoutAdminAction,
  LoginActionResult,
} from "@/app/login/actions";

export type { LoginActionResult };

export async function loginAdminAction(
  formData: FormData
): Promise<LoginActionResult> {
  return canonicalLoginAdminAction(formData);
}

export async function logoutAdminAction(): Promise<void> {
  return canonicalLogoutAdminAction();
}
