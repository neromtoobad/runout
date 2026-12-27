"use client";

import { useState } from "react";

export function CopyLink() {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return <button className="button outline" onClick={copy} aria-live="polite">{copied ? "Link copied" : "Copy link"}</button>;
}
