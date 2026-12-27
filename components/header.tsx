import Link from "next/link";
import { WalletButton } from "./wallet.tsx";

export function Header() {
  return (
    <header className="header">
      <Link href="/" className="wordmark">Runout</Link>
      <nav>
        <Link href="/find">Find a song</Link>
        <Link href="/sets">Paid sets</Link>
        <Link href="/artists">For artists</Link>
      </nav>
      <WalletButton />
    </header>
  );
}
