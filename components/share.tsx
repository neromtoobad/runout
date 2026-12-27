import { appUrl } from "@/lib/http.ts";
import { CopyLink } from "./copy-link.tsx";

type Props = { title: string; text: string; path: string };

/** The page's own share image, with ways to send it. */
export function Share({ title, text, path }: Props) {
  const url = appUrl() + path;
  const post = `https://x.com/intent/post?${new URLSearchParams({ text, url })}`;
  const card = `${path}/opengraph-image`;
  return (
    <section className="share">
      <img src={card} alt={text} width={1200} height={630} loading="lazy" />
      <div>
        <h2>{title}</h2>
        <p>The link shows this card wherever you post it.</p>
        <div className="share-actions">
          <CopyLink url={url} />
          <a className="button outline" href={post} target="_blank" rel="noreferrer">Post on X</a>
          <a className="text-button" href={card} download="runout.png">Save the image</a>
        </div>
      </div>
    </section>
  );
}
