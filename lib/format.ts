export const money = (amount: number) =>
  amount.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 });

export const shortAddress = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;

export const day = (seconds: number) =>
  new Date(seconds * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
