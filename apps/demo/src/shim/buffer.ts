/** browser-এর Buffer-এ base64url নেই; Prisma ও API দুটোই সেটি চায় */
import * as base from "real-buffer";
export const Buffer: any = (base as any).Buffer;
const from = Buffer.from, text = Buffer.prototype.toString, has = Buffer.isEncoding, url = "base64url";
if (!has(url)) {
  Buffer.from = (v: any, enc?: any, len?: any) => (enc === url ? from(v.replace(/-/g, "+").replace(/_/g, "/"), "base64") : from(v, enc, len));
  Buffer.prototype.toString = function (enc?: string, a?: number, b?: number) { return enc === url ? text.call(this, "base64", a, b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : text.call(this, enc, a, b); };
  Buffer.isEncoding = (e: string) => e === url || has(e);
}
export default { Buffer };
