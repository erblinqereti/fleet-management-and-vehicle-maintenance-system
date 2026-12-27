import "server-only";
import QRCode from "qrcode";

export const qrUrl = (token: string) => `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}/q/${token}`;
/** SVG text, sharp at any print size. The input is our own URL, so it is safe to inline. */
export const qrSvg = (token: string) => QRCode.toString(qrUrl(token), { type: "svg", margin: 0, errorCorrectionLevel: "M" });
