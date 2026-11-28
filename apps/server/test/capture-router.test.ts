import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { CaptureRouter, downloadKind, headerKind } from "../src/application/capture-router.js";

test("classifies video pages, documents and ambiguous social posts", () => {
  const kind = (url: string, manual = false) => downloadKind(new URL(url), manual);
  assert.equal(kind("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "video");
  assert.equal(kind("https://www.bilibili.com/video/BVabcdefghij"), "video");
  assert.equal(kind("https://www.youtube.com/playlist?list=PLabc"), undefined);
  assert.equal(kind("https://other.example/?file=report.pdf"), undefined);
  assert.equal(kind("https://other.example/REPORT.XLSX?download=1"), "document");
  assert.equal(kind("https://other.example/video.webm"), "video-file");
  assert.equal(kind("https://x.com/example/status/123"), undefined);
  assert.equal(kind("https://x.com/example/status/123", true), "video");
  assert.equal(headerKind("text/html", 'attachment; filename="report.pdf"'), undefined);
  assert.equal(headerKind("application/pdf; charset=binary", ""), "document");
  assert.equal(headerKind("application/octet-stream", 'attachment; filename="report.pdf"'), "document");
});

test("forwards only detected downloads with a dedicated bearer and rejects private destinations", async () => {
  const id = "1".repeat(32);
  const token = "integration-token-".repeat(3);
  const submitted: unknown[] = [];
  const server = createServer(async (request, response) => {
    const buffers: Buffer[] = [];
    for await (const chunk of request) buffers.push(chunk as Buffer);
    submitted.push([request.url, request.headers.authorization, JSON.parse(Buffer.concat(buffers).toString())]);
    response.writeHead(201, { "Content-Type": "application/json" }).end(JSON.stringify({ id }));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const router = new CaptureRouter({ apiUrl: `http://127.0.0.1:${address.port}`, token });
  try {
    const url = "https://93.184.216.34/report.pdf?name=a";
    assert.deepEqual(await router.submit(`分享 ${url}`, "auto"), { id, kind: "document", dashboard: undefined });
    assert.equal(await router.submit(url, "note"), undefined);
    await assert.rejects(router.submit("http://127.0.0.1/report.pdf", "auto"), /公网/);
    assert.deepEqual(submitted, [["/api/integrations/link2obsidian/tasks", `Bearer ${token}`, { url, kind: "document" }]]);
  } finally {
    await router.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
