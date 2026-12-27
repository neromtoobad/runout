import Link from "next/link";

export default function NotFound() {
  return (
    <main className="page">
      <h1>We can't find that.</h1>
      <p className="lead">Check the song code or set number, or <Link href="/find">search for the song</Link>.</p>
    </main>
  );
}
