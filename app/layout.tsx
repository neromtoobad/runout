import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import type { ReactNode } from "react";
import { Header } from "@/components/header.tsx";
import { WalletProvider } from "@/components/wallet.tsx";
import { deployment, explorer } from "@/lib/chain.ts";
import { appUrl } from "@/lib/http.ts";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font" });

export const metadata: Metadata = {
  metadataBase: new URL(appUrl()),
  title: { default: "Runout: pay the producers behind your set", template: "%s | Runout" },
  description: "Drop in a DJ set and pay every song in USDC, even if the artist hasn't signed up.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>
        <WalletProvider>
          <Header />
          {children}
          <footer className="footer">
            <p>Runs on Stellar's test network. No real money moves.</p>
            <p>Song details from Deezer. Artist pages from MusicBrainz.</p>
            <p>
              <a href={explorer.contract(deployment.registry)} target="_blank" rel="noreferrer">Contract</a>
              <a href="https://github.com/neromtoobad/runout" target="_blank" rel="noreferrer">Code</a>
            </p>
          </footer>
        </WalletProvider>
      </body>
    </html>
  );
}
