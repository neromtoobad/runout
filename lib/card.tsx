/** Share images. Drawn on the server with the few styles its renderer supports. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { ReactNode } from "react";

export const cardSize = { width: 1200, height: 630 };

const INK = "#0d0d0d";
const LIME = "#d8ff4f";
const PINK = "#ff5fa2";

const font = (file: string) => readFile(join(process.cwd(), "assets", file));

async function fonts() {
  const [bold, boldExt, medium, mediumExt] = await Promise.all(
    ["archivo-bold.ttf", "archivo-bold-ext.ttf", "archivo-medium.ttf", "archivo-medium-ext.ttf"].map(font),
  );
  return [
    { name: "Archivo", data: bold, weight: 700 as const },
    { name: "Archivo Ext", data: boldExt, weight: 700 as const },
    { name: "Archivo", data: medium, weight: 500 as const },
    { name: "Archivo Ext", data: mediumExt, weight: 500 as const },
  ];
}

/** Fetched here so that a picture that fails to load leaves a blank, not a broken card. */
async function picture(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok || !type.startsWith("image/")) return null;
    return `data:${type};base64,${Buffer.from(await response.arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}

type Card = {
  background: "pink" | "lime";
  amount: string;
  /** The words between the amount and the title. */
  link: string;
  title: string;
  under?: string;
  art: { kind: "record" | "artist" | "set"; pictures: (string | null)[] };
};

export async function drawCard({ background, amount, link, title, under, art }: Card): Promise<ImageResponse> {
  const pictures = await Promise.all(art.pictures.map(picture));
  const [paper, pop] = background === "pink" ? [PINK, LIME] : [LIME, PINK];
  const size = title.length > 34 ? 50 : title.length > 18 ? 62 : 82;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: paper, color: INK, fontFamily: "Archivo, Archivo Ext", fontWeight: 500 }}>
        <div style={{ width: 640, padding: "52px 0 48px 60px", display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", fontSize: 32, fontWeight: 700, letterSpacing: "-0.03em" }}>
            <div style={{ display: "flex", position: "relative", width: 44, height: 30 }}>
              <div style={{ position: "absolute", left: 12, top: 1, width: 28, height: 28, borderRadius: 14, background: INK }} />
              <div style={{ position: "absolute", left: 0, top: 0, width: 30, height: 30, borderRadius: 5, background: pop }} />
            </div>
            <span style={{ marginLeft: 8 }}>Runout</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", margin: "auto 0" }}>
            <div style={{ display: "flex", background: pop, borderRadius: 60, padding: "10px 32px 14px", fontSize: 66, fontWeight: 700, letterSpacing: "-0.04em" }}>{amount}</div>
            <div style={{ fontSize: 34, marginTop: 20, letterSpacing: "-0.02em" }}>{link}</div>
            <div style={{ display: "block", fontSize: size, lineHeight: 1.04, fontWeight: 700, letterSpacing: "-0.045em", marginTop: 4, lineClamp: 2, wordBreak: "break-word" }}>{title}</div>
            {under && <div style={{ display: "block", fontSize: 34, marginTop: 10, letterSpacing: "-0.02em", lineClamp: 1 }}>{under}</div>}
          </div>
          <div style={{ display: "flex", fontSize: 24 }}>Test version. No real money.</div>
        </div>
        <div style={{ display: "flex", flex: 1, position: "relative" }}>
          {art.kind === "set" ? <Covers pictures={pictures} /> : <Sleeve picture={pictures[0] ?? null} round={art.kind === "artist"} pop={pop} />}
        </div>
      </div>
    ),
    { ...cardSize, fonts: await fonts(), headers: { "Cache-Control": "public, max-age=300, s-maxage=300" } },
  );
}

/** A cover with its record sliding off the right edge, or an artist in a circle. */
function Sleeve({ picture, round, pop }: { picture: string | null; round: boolean; pop: string }) {
  return (
    <div style={{ display: "flex", position: "absolute", left: 40, top: 95 }}>
      {!round && (
        <div style={{ position: "absolute", left: 200, top: 10, width: 420, height: 420, borderRadius: 210, background: INK, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Ring size={360}><Ring size={280}><div style={{ width: 140, height: 140, borderRadius: 70, background: pop }} /></Ring></Ring>
        </div>
      )}
      <Picture src={picture} size={440} radius={round ? 220 : 16} />
    </div>
  );
}

const Ring = ({ size, children }: { size: number; children: ReactNode }) => (
  <div style={{ width: size, height: size, borderRadius: size / 2, border: "2px solid #333", display: "flex", alignItems: "center", justifyContent: "center" }}>{children}</div>
);

/** Up to nine covers, tilted and running off the edge like the paid screen. */
function Covers({ pictures }: { pictures: (string | null)[] }) {
  const cell = pictures.length > 4 ? 186 : pictures.length > 1 ? 262 : 440;
  const across = pictures.length > 4 ? 3 : pictures.length > 1 ? 2 : 1;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignContent: "center", position: "absolute", left: 28, top: 0, height: 630, width: across * (cell + 14), transform: "rotate(4deg)" }}>
      {pictures.map((src, index) => (
        <div key={index} style={{ display: "flex", margin: 7 }}><Picture src={src} size={cell} radius={12} /></div>
      ))}
    </div>
  );
}

const Picture = ({ src, size, radius }: { src: string | null; size: number; radius: number }) =>
  src ? (
    <img src={src} width={size} height={size} style={{ borderRadius: radius, objectFit: "cover" }} />
  ) : (
    <div style={{ width: size, height: size, borderRadius: radius, background: "#fff" }} />
  );
