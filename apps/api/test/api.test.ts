import assert from "node:assert/strict";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createDb } from "../src/db";
import { LocalEmbedder } from "../src/ingest/embed";
import { createApp } from "../src/index";

async function startServer() {
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "doclens-http-"));
  const db = createDb(":memory:");
  const app = createApp({
    db,
    embedder: new LocalEmbedder(),
    llm: null,
    storageDir,
    sessionSecret: "test-secret-value-0123456789",
  });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const { port } = server.address() as AddressInfo;
  return { base: `http://127.0.0.1:${port}`, server, db };
}

async function signup(base: string, email: string): Promise<string> {
  const response = await fetch(`${base}/api/auth/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "correct horse battery" }),
  });
  assert.equal(response.status, 201);
  const cookie = response.headers.get("set-cookie");
  assert.ok(cookie, "signup should set a session cookie");
  return cookie.split(";")[0];
}

async function upload(base: string, cookie: string, filename: string, text: string) {
  const form = new FormData();
  form.append("file", new Blob([text], { type: "text/markdown" }), filename);
  return fetch(`${base}/api/documents`, { method: "POST", headers: { cookie }, body: form });
}

test("end to end: sign up, upload, ask, cite, isolate, delete", async () => {
  const { base, server } = await startServer();
  try {
    const alice = await signup(base, "alice@example.com");

    const uploaded = await upload(
      base,
      alice,
      "acme-msa.md",
      "Section 9. Termination. Either party may terminate for convenience with thirty (30) days written notice.",
    );
    assert.equal(uploaded.status, 201);
    const { document } = (await uploaded.json()) as { document: { id: string; chunks: number; version: number } };
    assert.ok(document.chunks > 0);
    assert.equal(document.version, 1);

    const chat = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: alice },
      body: JSON.stringify({ question: "how much notice do I need to terminate?" }),
    });
    assert.equal(chat.status, 200);
    const answer = (await chat.json()) as {
      message: { citations: Array<{ title: string; page: number }>; abstained: boolean; mode: string };
    };
    assert.equal(answer.message.abstained, false);
    assert.ok(answer.message.citations.length >= 1, "an answer must carry a citation");
    assert.equal(answer.message.citations[0].page, 1);

    const bob = await signup(base, "bob@example.com");
    const bobDocs = (await (
      await fetch(`${base}/api/documents`, { headers: { cookie: bob } })
    ).json()) as { documents: unknown[] };
    assert.equal(bobDocs.documents.length, 0, "bob sees none of alice's documents");

    const bobDelete = await fetch(`${base}/api/documents/${document.id}`, {
      method: "DELETE",
      headers: { cookie: bob },
    });
    assert.equal(bobDelete.status, 404, "bob cannot delete alice's document");

    const anonymous = await fetch(`${base}/api/documents`);
    assert.equal(anonymous.status, 401);

    const deleted = await fetch(`${base}/api/documents/${document.id}`, {
      method: "DELETE",
      headers: { cookie: alice },
    });
    assert.equal(deleted.status, 200);

    const afterDelete = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: alice },
      body: JSON.stringify({ question: "how much notice do I need to terminate?" }),
    });
    const after = (await afterDelete.json()) as { message: { abstained: boolean; citations: unknown[] } };
    assert.equal(after.message.abstained, true, "nothing left to retrieve after the delete");
    assert.equal(after.message.citations.length, 0);
  } finally {
    server.close();
  }
});
