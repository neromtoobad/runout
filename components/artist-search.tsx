/** Sends an artist to the search page. Works without JavaScript. */
export function ArtistSearch({ label }: { label: string }) {
  return (
    <form className="search" action="/find">
      <label htmlFor="artist-search">{label}</label>
      <div>
        <input id="artist-search" name="q" placeholder="Artist or song" autoComplete="off" required />
        <button className="button dark">Search</button>
      </div>
    </form>
  );
}
