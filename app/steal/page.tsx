import type { Metadata } from "next";
import { Steal } from "@/components/steal.tsx";

export const metadata: Metadata = {
  title: "Try to steal a song",
  description: "Five ways to take money that belongs to an artist. Try each one and see what stops it.",
};

export default function StealPage() {
  return (
    <main>
      <Steal />
      <section className="page what-if">
        <h2>What could still go wrong</h2>
        <p>
          Our page checker signs the approvals. It can't move money, but if someone stole its key they could open false
          claims. That is why every claim waits: DJs can take their money back, and a newer check of the artist's real
          page replaces the false claim. Anything paid out before that is gone.
        </p>
        <p>
          <a href="https://github.com/neromtoobad/runout#who-you-have-to-trust" target="_blank" rel="noreferrer">Everything you have to trust</a>
        </p>
      </section>
    </main>
  );
}
