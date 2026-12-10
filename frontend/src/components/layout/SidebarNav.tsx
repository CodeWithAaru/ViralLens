"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/documents", label: "Documents" },
  { href: "/documents/upload", label: "Upload" },
  { href: "/chat", label: "Chat" },
  { href: "/settings", label: "Settings" },
];

type Props = {
  onNavigate?: () => void;
};

export function SidebarNav({ onNavigate }: Props) {
  const pathname = usePathname();

  return (
    <nav className="space-y-1 p-3">
      {links.map((link) => {
        const active =
          pathname === link.href ||
          (link.href !== "/dashboard" &&
            link.href !== "/documents/upload" &&
            pathname.startsWith(link.href));
        const uploadActive = link.href === "/documents/upload" && pathname === "/documents/upload";
        const docsActive =
          link.href === "/documents" &&
          pathname.startsWith("/documents") &&
          pathname !== "/documents/upload";
        const isActive =
          link.href === "/documents/upload"
            ? uploadActive
            : link.href === "/documents"
              ? docsActive
              : active;

        return (
          <Link
            key={link.href}
            href={link.href}
            onClick={onNavigate}
            className={`block rounded-xl px-3 py-2.5 text-sm font-medium transition ${
              isActive
                ? "bg-ink-950 text-paper"
                : "text-ink-700 hover:bg-ink-900/5 hover:text-ink-950"
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
