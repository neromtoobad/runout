import type { ReactNode } from "react";
import { songAddress } from "@/lib/chain.ts";
import { formatIsrc } from "@/lib/isrc.ts";

/**
 * A record with the song's code and Stellar address in its runout, the smooth
 * ring next to the label where pressing plants scratch a record's code.
 */
export function Record({ isrc, children }: { isrc: string; children?: ReactNode }) {
  const id = `runout-${isrc}`;
  return (
    <div className="record">
      <div className="record-spin" aria-hidden="true">
        <svg viewBox="0 0 1000 1000">
          <path id={id} d="M500 292a208 208 0 1 1-.1 0" fill="none" />
          <text>
            <textPath href={`#${id}`} textLength="1290">{`${formatIsrc(isrc)}  /  ${songAddress(isrc)}  /  `}</textPath>
          </text>
        </svg>
      </div>
      <div className="record-shine" aria-hidden="true" />
      <div className="record-label">{children}</div>
    </div>
  );
}
