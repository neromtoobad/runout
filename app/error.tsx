"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="page">
      <h1>Stellar did not answer.</h1>
      <p className="lead">Nothing was lost. Try loading the page again.</p>
      <button className="button dark" onClick={reset}>Try again</button>
    </main>
  );
}
