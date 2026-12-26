import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { can, PERMISSIONS, ROLES, type Permission } from "@/lib/domain/permissions";

process.env.ERP_DB_PATH = ":memory:";

describe("permission table", () => {
  it("keeps entering invoices and releasing money with different roles", () => {
    expect(can("AP_CLERK", "invoice:enter")).toBe(true);
    expect(can("AP_CLERK", "vendor:edit")).toBe(true);
    expect(can("AP_CLERK", "payment:create")).toBe(false);
    expect(can("AP_CLERK", "bank:reconcile")).toBe(false);
    expect(can("BUDGET_OWNER", "payment:create")).toBe(false);
    expect(can("BUDGET_OWNER", "invoice:enter")).toBe(false);
  });
  it("lets only the owner manage users", () => {
    expect(ROLES.filter((r) => can(r, "users:manage"))).toEqual(["OWNER"]);
  });
  it("gives every permission to at least one role and knows no other role", () => {
    for (const p of Object.keys(PERMISSIONS) as Permission[]) {
      expect(PERMISSIONS[p].length).toBeGreaterThan(0);
      expect(can("SOMEONE_ELSE", p)).toBe(false);
    }
  });
});

describe("login mode", () => {
  const saved = { ...process.env };
  afterEach(() => { process.env = { ...saved }; });
  it("uses personal login in production unless the demo is asked for", async () => {
    const { authMode } = await import("@/lib/auth/mode");
    const env = process.env as Record<string, string | undefined>;
    delete env.AUTH_MODE;
    env.NODE_ENV = "production";
    expect(authMode()).toBe("supabase");
    env.AUTH_MODE = "demo";
    expect(authMode()).toBe("demo");
    env.AUTH_MODE = "off";
    expect(() => authMode()).toThrow();
  });
});

describe("server-side access rules", () => {
  let m: any;
  beforeAll(async () => {
    await (await import("@/lib/bootstrap")).ensureSeeded();
    m = {
      db: await import("@/lib/db"),
      ap: await import("@/lib/services/ap"),
      pay: await import("@/lib/services/payments"),
      bank: await import("@/lib/services/bank"),
      ar: await import("@/lib/services/ar"),
      md: await import("@/lib/services/masterdata"),
      users: await import("@/lib/services/users"),
      auth: await import("@/lib/auth/resolve"),
    };
  });

  it("refuses a payment run, a bank import and a reconciliation from the clerk and a budget owner", async () => {
    for (const who of ["u_clerk", "u_plat"]) {
      await expect(m.pay.createPaymentRun(["x"], m.db.today(), who)).rejects.toThrow(/cannot create payment runs/);
      await expect(m.bank.importCamt("<x/>", "x.xml", who)).rejects.toThrow(/cannot import or reconcile/);
      await expect(m.bank.ignoreTransaction("x", who)).rejects.toThrow(/cannot import or reconcile/);
      await expect(m.bank.manualMatch("x", "BANK_FEE", null, who)).rejects.toThrow(/cannot import or reconcile/);
    }
  });

  it("refuses supplier and invoice changes from a budget owner, and purchase orders from the clerk", async () => {
    await expect(m.md.changeVendorIban("v_kpn", "NL91ABNA0417164300", "u_plat")).rejects.toThrow(/cannot create suppliers/);
    await expect(m.md.createVendor({ name: "X", country: "NL", kvk: null, vatNumber: null, iban: null, paymentMethod: "CARD", termsDays: 30, gl: "4700", costCenter: "OPS", poRequired: false }, "u_plat")).rejects.toThrow(/cannot create suppliers/);
    await expect(m.ap.updateCoding("x", "u_plat", { lines: [] })).rejects.toThrow(/cannot register or code/);
    await expect(m.md.createPurchaseOrder({ vendorId: "v_kpn", description: "x", kind: "ONE_OFF", period: null, amountCents: 100, costCenter: "OPS", glAccount: "4700", validFrom: m.db.today(), validTo: null, tolerancePct: 5 }, "u_clerk")).rejects.toThrow(/cannot create purchase orders/);
  });

  it("lets only the owner manage users, never on themselves, and keeps one owner", async () => {
    await expect(m.users.createUser({ name: "A", email: "a@caredin.example", role: "AP_CLERK" }, "u_fin")).rejects.toThrow(/cannot manage users/);
    await expect(m.users.setUserRole("u_owner", "AP_CLERK", "u_owner")).rejects.toThrow(/your own role/);
    await expect(m.users.setUserActive("u_owner", false, "u_owner")).rejects.toThrow(/your own account/);
    const second = await m.users.createUser({ name: "Second Owner", email: "Second@Caredin.Example", role: "OWNER" }, "u_owner");
    await expect(m.users.createUser({ name: "Again", email: "second@caredin.example", role: "AP_CLERK" }, "u_owner")).rejects.toThrow(/already has an account/);
    await expect(m.users.createUser({ name: "Bad", email: "bad@caredin.example", role: "ADMIN" }, "u_owner")).rejects.toThrow(/role/);
    await m.users.setUserActive("u_owner", false, second);
    await expect(m.users.setUserRole(second, "AP_CLERK", "u_owner")).rejects.toThrow(/not active/);
    await m.users.setUserActive("u_owner", true, second);
    await m.users.setUserActive(second, false, "u_owner");
    await expect(m.users.setUserRole("u_owner", "AP_CLERK", second)).rejects.toThrow(/not active/);
  });

  it("stops a deactivated person from acting or approving, and frees their cost center", async () => {
    const inv = (await m.ap.listInvoices("PENDING_APPROVAL")).find((i: any) => i.invoice_number === "VDS-2026-038");
    expect((await m.ap.approvalStatus(inv.id, "u_plat")).ok).toBe(true);
    await m.users.setUserActive("u_plat", false, "u_owner");
    expect((await m.ap.approvalStatus(inv.id, "u_plat")).ok).toBe(false);
    await expect(m.ap.approveInvoice(inv.id, "u_plat", null)).rejects.toThrow();
    await expect(m.ap.rejectInvoice(inv.id, "u_plat", "no")).rejects.toThrow(/not active/);
    expect((await m.db.get("SELECT owner_id FROM cost_centers WHERE code = 'PLAT'")).owner_id).toBeNull();
    await m.users.setUserActive("u_plat", true, "u_owner");
    await expect(m.users.setCostCenterOwner("PLAT", "u_clerk", "u_owner")).rejects.toThrow(/budget owner role/);
    await m.users.setCostCenterOwner("PLAT", "u_plat", "u_owner");
    expect((await m.ap.approvalStatus(inv.id, "u_plat")).ok).toBe(true);
  });

  it("gives access only to an invited, verified, active person and binds the sign-in account once", async () => {
    const id = await m.users.createUser({ name: "Nieuwe Collega", email: "collega@caredin.example", role: "AP_CLERK" }, "u_owner");
    expect((await m.auth.resolveUser({ authId: "auth-x", email: "stranger@elsewhere.example", emailVerified: true })).denied).toBe("UNKNOWN");
    expect((await m.auth.resolveUser({ authId: "auth-1", email: "collega@caredin.example", emailVerified: false })).denied).toBe("UNVERIFIED");
    expect((await m.auth.resolveUser({ authId: "auth-1", email: "Collega@Caredin.Example", emailVerified: true })).user.id).toBe(id);
    expect((await m.auth.resolveUser({ authId: "auth-1", email: "changed@elsewhere.example", emailVerified: true })).user.id).toBe(id);
    expect((await m.auth.resolveUser({ authId: "auth-2", email: "collega@caredin.example", emailVerified: true })).denied).toBe("OTHER_ACCOUNT");
    await m.users.setUserActive(id, false, "u_owner");
    expect((await m.auth.resolveUser({ authId: "auth-1", email: "collega@caredin.example", emailVerified: true })).denied).toBe("INACTIVE");
  });

  it("never puts a professional's invoice in a payment run (CaredIn does not pay professionals)", async () => {
    const proposal = await m.pay.paymentProposal(m.db.today(), 3650);
    const offered = [...proposal.selected, ...(proposal.excluded ?? [])].map((i: any) => i.id ?? i.invoice?.id);
    const zzp = (await m.db.all("SELECT id, invoice_number FROM zzp_invoices")) as { id: string; invoice_number: string }[];
    expect(zzp.length).toBeGreaterThan(0);
    for (const z of zzp) expect(offered).not.toContain(z.id);
    await expect(m.pay.createPaymentRun(zzp.map((z) => z.id), m.db.today(), "u_fin")).rejects.toThrow(/Select at least one payable invoice/);
    const paid = await m.db.get("SELECT COUNT(*) AS n FROM payment_run_items it JOIN zzp_invoices z ON z.id = it.invoice_id OR z.invoice_number = it.end_to_end_id");
    expect(paid.n).toBe(0);
  });
});
