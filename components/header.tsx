"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { WalletButton } from "./wallet.tsx";

const PAGES = [
  ["/find", "Find a song"],
  ["/sets", "Paid sets"],
  ["/artists", "For artists"],
  ["/steal", "Try to steal"],
];

export function Header() {
  const path = usePathname();
  return (
    <header className="header">
      <Link href="/" className="wordmark"><span className="mark" aria-hidden="true" />Runout</Link>
      <nav>
        {PAGES.map(([href, name]) => (
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{name}</Link>
        ))}
      </nav>
      <WalletButton />
    </header>
  );
}
