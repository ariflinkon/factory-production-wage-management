/** ডেমোতে disk নেই: ফাইল মেমরিতে থাকে */
const disk = new Map<string, Uint8Array>(), none = () => { throw Object.assign(new Error("ENOENT"), { code: "ENOENT" }); };
export const mkdir = async () => undefined, rm = async (p: string) => { disk.delete(p); }, writeFile = async (p: string, b: Uint8Array) => { disk.set(p, b); }, appendFile = async () => undefined, stat = async () => none();
export const readFile = async (p: string): Promise<any> => disk.get(p) ?? none();
export const join = (...p: string[]) => p.join("/"), dirname = (p: string) => p.replace(/\/[^/]*$/, ""), resolve = (p: string) => p, normalize = (p: string) => p, extname = (p: string) => /\.[^./]+$/.exec(p)?.[0] ?? "";
export const sep = "/", existsSync = () => false, readFileSync = none, createRequire = () => none, fileURLToPath = (u: string | URL) => new URL(u).pathname, pathToFileURL = (p: string) => new URL("file://" + p);
/** Prisma শুধু tracing-এর জন্য এটি খোঁজে; await পেরিয়ে মান ধরে রাখে না */
export class AsyncLocalStorage<T> { private at?: T; getStore() { return this.at; } run<R>(v: T, f: (...a: any[]) => R, ...a: any[]): R { const was = this.at; this.at = v; try { return f(...a); } finally { this.at = was; } } }
export class AsyncResource { runInAsyncScope(f: (...a: any[]) => unknown, me?: unknown, ...a: any[]) { return f.apply(me, a); } }
export class EventEmitter { private l = new Map<string, ((...a: any[]) => void)[]>(); on(e: string, f: (...a: any[]) => void) { this.l.set(e, [...(this.l.get(e) ?? []), f]); return this; } off(e: string, f: (...a: any[]) => void) { this.l.set(e, (this.l.get(e) ?? []).filter((x) => x !== f)); return this; } emit(e: string, ...a: any[]) { const l = this.l.get(e) ?? []; l.forEach((f) => f(...a)); return l.length > 0; } }
export const platform = () => "browser", promises = { readFile, writeFile, mkdir, rm, stat }, env = { NODE_ENV: "production" }, posix = { sep: "/" }, versions = {}, argv: string[] = [], cwd = () => "/", pid = 1, hostname = () => "demo", mkdirSync = none, stdout = {}, version = "", nextTick = (f: (...a: any[]) => void, ...a: any[]) => queueMicrotask(() => f(...a));
export default { sep, posix, join, dirname, resolve, normalize, extname, existsSync, readFileSync, promises, platform, env, versions, argv, cwd, pid, hostname, fileURLToPath, stdout, stderr: {}, version, nextTick };
