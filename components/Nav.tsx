"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = { href: string; label: string; count?: number; tone?: "crit" | "n" };

export function Nav({ groups }: { groups: { title: string; items: Item[] }[] }) {
  const path = usePathname();
  const on = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));
  return (
    <nav className="nav" aria-label="Main">
      {groups.map((g) => (
        <div key={g.title}>
          <div className="group">{g.title}</div>
          {g.items.map((i) => (
            <Link key={i.href} href={i.href} className={on(i.href) ? "on" : undefined} aria-current={on(i.href) ? "page" : undefined}>
              <span>{i.label}</span>
              {i.count ? <span className={`badge ${i.tone ?? ""}`}>{i.count}</span> : null}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
