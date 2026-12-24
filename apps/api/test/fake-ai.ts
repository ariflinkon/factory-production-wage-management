import { createServer } from "node:http";
/** AI সেবার নকল: একই streaming ধরনে উত্তর দেয়, পাঠানো অনুরোধ রাখে। answer null হলে সেবা অচল। */
export class FakeAi {
  sent: any[] = []; answer: ((q: any) => { body: unknown; stop?: string }) | null = null;
  private s = createServer((q, r) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => {
    const req = JSON.parse(b), a = this.answer?.(req); this.sent.push(req);
    if (!a) { r.writeHead(500, { "content-type": "application/json" }); return r.end('{"type":"error","error":{"type":"api_error","message":"x"}}'); }
    const ev = (type: string, d: object) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`); r.writeHead(200, { "content-type": "text/event-stream" });
    ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } }); ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }); ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: JSON.stringify(a.body) } }); ev("content_block_stop", { index: 0 }); ev("message_delta", { delta: { stop_reason: a.stop ?? "end_turn" }, usage: { output_tokens: 2 } }); ev("message_stop", {}); r.end(); }); });
  start(port: number) { return new Promise<void>((done) => this.s.listen(port, () => done())); }
  stop() { this.s.close(); }
}
