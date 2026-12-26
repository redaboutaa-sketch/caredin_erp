import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { listUsers } from "@/lib/services/users";
import { costCenters } from "@/lib/services/masterdata";
import { can, ROLES, roleLabel } from "@/lib/domain/permissions";
import { addUser, changeRole, toggleUser, assignCostCenter } from "@/app/actions";
import { Flash, Head } from "@/components/ui";

export default async function Users({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await currentUser();
  if (!can(me.role, "users:manage")) redirect("/?error=Only+the+owner+manages+users");
  const sp = await searchParams;
  const list = await listUsers();
  const budgetOwners = list.filter((u) => u.active === 1 && u.role === "BUDGET_OWNER");
  return (
    <>
      <Head title="Users and roles" sub="Each person signs in with their own account. The role decides what they may do; nobody can change their own role, and one active owner always remains. Adding someone here gives access only once they also have a sign-in account for the same e-mail address (invite them from the identity provider)." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="tbl">
        <table>
          <thead><tr><th>Name</th><th>E-mail</th><th>Role</th><th>Sign-in</th><th>Status</th></tr></thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id}>
                <td>{u.name}{u.id === me.id && <div className="muted">you</div>}</td>
                <td className="mono">{u.email}</td>
                <td>
                  {u.id === me.id ? roleLabel(u.role) : (
                    <form action={changeRole} className="row">
                      <input type="hidden" name="user" value={u.id} />
                      <select name="role" defaultValue={u.role} aria-label={`Role of ${u.name}`}>
                        {ROLES.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
                      </select>
                      <button className="btn" type="submit">Save</button>
                    </form>
                  )}
                </td>
                <td>{u.last_login_at ? `Last ${u.last_login_at.slice(0, 10)}` : u.auth_id ? "Linked" : <span className="muted">Never signed in</span>}</td>
                <td>
                  {u.id === me.id ? "Active" : (
                    <form action={toggleUser} className="row">
                      <input type="hidden" name="user" value={u.id} />
                      <input type="hidden" name="active" value={u.active === 1 ? "0" : "1"} />
                      <span className={`pill ${u.active === 1 ? "ok" : ""}`}>{u.active === 1 ? "Active" : "Deactivated"}</span>
                      <button className={`btn ${u.active === 1 ? "danger" : ""}`} type="submit">{u.active === 1 ? "Deactivate" : "Reactivate"}</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Add a person</h2>
      <form action={addUser} className="card form">
        <label>Name<input name="name" required /></label>
        <label>E-mail address<input name="email" type="email" required /></label>
        <label>Role<select name="role" defaultValue="AP_CLERK">{ROLES.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}</select></label>
        <button className="btn primary" type="submit">Add</button>
      </form>

      <h2>Budget owners</h2>
      <p className="muted">The budget owner gives the first approval on invoices of their cost center. Without one, the owner approves.</p>
      <div className="tbl">
        <table>
          <thead><tr><th>Cost center</th><th>Budget owner</th></tr></thead>
          <tbody>
            {(await costCenters()).map((c) => (
              <tr key={c.code}>
                <td>{c.code} · {c.name}</td>
                <td>
                  <form action={assignCostCenter} className="row">
                    <input type="hidden" name="code" value={c.code} />
                    <select name="user" defaultValue={c.owner_id ?? ""} aria-label={`Budget owner of ${c.name}`}>
                      <option value="">Nobody</option>
                      {budgetOwners.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </select>
                    <button className="btn" type="submit">Save</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
