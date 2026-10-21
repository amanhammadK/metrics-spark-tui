import crypto from "node:crypto";
import { toInt } from "./util.js";

const SIGNING_SECRET = process.env.EMBED_SIGNING_SECRET || "dashboard-embed-secret-change-me";

function b64url(input) {
  return Buffer.from(JSON.stringify(input)).toString("base64url");
}

export class EmbedService {
  createToken({ dashboardId, role = "viewer", expiresInSeconds = 3600 }) {
    const payload = {
      dashboardId,
      role,
      exp: Math.floor(Date.now() / 1000) + toInt(expiresInSeconds, 3600),
      iat: Math.floor(Date.now() / 1000),
      nonce: crypto.randomBytes(8).toString("hex"),
    };
    const encoded = b64url(payload);
    const sig = crypto.createHmac("sha256", SIGNING_SECRET).update(encoded).digest("hex");
    return `${encoded}.${sig}`;
  }

  verify(token) {
    const parts = String(token).split(".");
    if (parts.length !== 2) throw new Error("Malformed embed token");
    const [encoded, sig] = parts;
    const expected = crypto.createHmac("sha256", SIGNING_SECRET).update(encoded).digest("hex");
    const a = Buffer.from(expected, "hex");
    const b = Buffer.from(sig, "hex");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error("Invalid embed token signature");
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (payload.exp * 1000 < Date.now()) throw new Error("Embed token expired");
    return payload;
  }
}