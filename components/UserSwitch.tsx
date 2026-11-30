"use client";

import { usePathname } from "next/navigation";
import { switchUser } from "@/app/actions";

export function UserSwitch({ users, current }: { users: { id: string; name: string; role: string }[]; current: string }) {
  const path = usePathname();
  return (
    <form action={switchUser}>
      <input type="hidden" name="back" value={path} />
      <label htmlFor="user">
        Working as (demo role switch)
        <select id="user" name="user" defaultValue={current} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
          {users.map((u) => (
            <option key={u.id} value={u.id}>{u.name} · {u.role.replace("_", " ").toLowerCase()}</option>
          ))}
        </select>
      </label>
    </form>
  );
}
