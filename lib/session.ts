import { cookies } from "next/headers";
import { user as findUser } from "./services/masterdata";

export async function currentUser() {
  const id = (await cookies()).get("erp_user")?.value ?? "u_clerk";
  return (await findUser(id)) ?? (await findUser("u_clerk"))!;
}
