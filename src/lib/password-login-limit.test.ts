import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: vi.fn() }));

import {
  PASSWORD_LOGIN_ATTEMPTS_PER_EMAIL,
  PASSWORD_LOGIN_ATTEMPTS_PER_IP,
  PASSWORD_LOGIN_LIMITED_MESSAGE,
  PASSWORD_LOGIN_UNAVAILABLE_MESSAGE,
  PASSWORD_LOGIN_WINDOW_SECONDS,
  checkPasswordLoginAttempt,
  passwordLoginKey
} from "./password-login-limit";

type RpcResult = { data: boolean | null; error: { code: string } | null };

function fakeAdmin(results: RpcResult[]) {
  const rpc = vi.fn(async () => results.shift() ?? { data: true, error: null });
  return { admin: { rpc } as never, rpc };
}

describe("passwordLoginKey", () => {
  it("is a stable hash that never contains the raw value and ignores case/space", () => {
    const key = passwordLoginKey("email", "  Owner@Example.com ");
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(key).toBe(passwordLoginKey("email", "owner@example.com"));
    expect(key).not.toContain("owner");
  });

  it("separates IP and email namespaces", () => {
    expect(passwordLoginKey("ip", "x")).not.toBe(passwordLoginKey("email", "x"));
  });
});

describe("checkPasswordLoginAttempt", () => {
  const input = { ip: "203.0.113.7", email: "owner@example.com" };

  it("checks the IP then the email with their own caps and window", async () => {
    const { admin, rpc } = fakeAdmin([{ data: true, error: null }, { data: true, error: null }]);
    await expect(checkPasswordLoginAttempt(admin, input)).resolves.toEqual({ ok: true });
    expect(rpc).toHaveBeenNthCalledWith(1, "check_owner_login_ip_rate_limit", {
      target_ip_hash: passwordLoginKey("ip", input.ip),
      max_attempts: PASSWORD_LOGIN_ATTEMPTS_PER_IP,
      window_seconds: PASSWORD_LOGIN_WINDOW_SECONDS
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "check_owner_login_ip_rate_limit", {
      target_ip_hash: passwordLoginKey("email", input.email),
      max_attempts: PASSWORD_LOGIN_ATTEMPTS_PER_EMAIL,
      window_seconds: PASSWORD_LOGIN_WINDOW_SECONDS
    });
  });

  it("blocks an IP over its cap without counting against the email", async () => {
    const { admin, rpc } = fakeAdmin([{ data: false, error: null }]);
    await expect(checkPasswordLoginAttempt(admin, input)).resolves.toEqual({
      ok: false,
      error: PASSWORD_LOGIN_LIMITED_MESSAGE
    });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("blocks an email over its cap", async () => {
    const { admin } = fakeAdmin([{ data: true, error: null }, { data: false, error: null }]);
    await expect(checkPasswordLoginAttempt(admin, input)).resolves.toEqual({
      ok: false,
      error: PASSWORD_LOGIN_LIMITED_MESSAGE
    });
  });

  it("fails closed when the limiter errors", async () => {
    const { admin } = fakeAdmin([{ data: null, error: { code: "XX000" } }]);
    await expect(checkPasswordLoginAttempt(admin, input)).resolves.toEqual({
      ok: false,
      error: PASSWORD_LOGIN_UNAVAILABLE_MESSAGE
    });
  });
});
