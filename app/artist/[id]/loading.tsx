/** Reading every release can take a few seconds the first time. */
export default function Loading() {
  return (
    <main className="page" aria-busy="true">
      <div className="artist-head loading">
        <div className="blank" />
        <div>
          <h1>Adding it up…</h1>
          <p className="lead">We are going through this artist's releases to see which songs have been paid.</p>
        </div>
      </div>
    </main>
  );
}
