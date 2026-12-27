/** An example artist page with a Stellar address in its bio. */
export function BioCard() {
  return (
    <figure className="bio" aria-label="Example of an artist page showing a Stellar address">
      <div className="bio-top"><i /><i /><i /><span>Example artist page</span></div>
      <div className="bio-body">
        <div className="bio-photo" />
        <div>
          <strong>Demo Artist</strong>
          <p>Producer. New record out soon.</p>
        </div>
        <p className="bio-address"><mark>GBUKNBWE5WAUTBNOR2BV66UZKAAEJARTAQBEKPH5ZR2GMMG6HNYED2HE</mark></p>
      </div>
      <figcaption>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
        Address found on the page
      </figcaption>
    </figure>
  );
}
