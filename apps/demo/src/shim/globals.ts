import { Buffer } from "buffer";
const g = globalThis as any;
g.Buffer ??= Buffer;
g.process ??= { env: {}, argv: [], versions: {}, platform: "browser", nextTick: (f: any, ...a: any[]) => queueMicrotask(() => f(...a)), cwd: () => "/", on: () => undefined, emitWarning: () => undefined };
g.global ??= g; g.setImmediate ??= (f: any, ...a: any[]) => setTimeout(f, 0, ...a);
/** Prisma শুধু instanceof দিয়ে দেখে; এটি ছাড়া বিশেষ header লাগত */
g.SharedArrayBuffer ??= class SharedArrayBuffer {};
