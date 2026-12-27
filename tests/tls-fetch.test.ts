import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { connect } from "node:net";
import type { Duplex } from "node:stream";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { createPinnedFetch } from "../src/fetch.js";

const openssl = process.platform === "win32" ? "C:\\Program Files\\Git\\usr\\bin\\openssl.exe" : "openssl";

async function makeCerts(dir: string, hostname: string): Promise<{ key: Buffer; cert: Buffer; ca: Buffer }> {
  const caKey = join(dir, "ca.key");
  const caCert = join(dir, "ca.crt");
  const serverKey = join(dir, "server.key");
  const serverCsr = join(dir, "server.csr");
  const serverCert = join(dir, "server.crt");
  const ext = join(dir, "san.cnf");
  await writeFile(ext, `subjectAltName=DNS:${hostname}\n`, "utf8");
  const run = (args: string[]) => {
    const result = spawnSync(openssl, args, { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr || result.stdout);
  };
  run(["req", "-x509", "-newkey", "rsa:2048", "-keyout", caKey, "-out", caCert, "-days", "1", "-nodes", "-subj", "/CN=TestCA"]);
  run(["req", "-newkey", "rsa:2048", "-keyout", serverKey, "-out", serverCsr, "-nodes", "-subj", `/CN=${hostname}`]);
  run([
    "x509",
    "-req",
    "-in",
    serverCsr,
    "-CA",
    caCert,
    "-CAkey",
    caKey,
    "-CAcreateserial",
    "-out",
    serverCert,
    "-days",
    "1",
    "-extfile",
    ext,
  ]);
  return {
    key: await readFile(serverKey),
    cert: await readFile(serverCert),
    ca: await readFile(caCert),
  };
}

describe("pinned TLS fetch", () => {
  it("connects to a pinned IP with the certificate hostname and rejects a wrong host", async () => {
    const dir = await mkdtemp(join(tmpdir(), "local-ai-check-tls-"));
    const certs = await makeCerts(dir, "pinned.test");
    const server = createHttpsServer({ key: certs.key, cert: certs.cert }, (_request, response) => {
      response.writeHead(200, { "content-type": "text/plain" });
      response.end("tls-ok");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const fetchPinned = createPinnedFetch({
      allowPrivate: true,
      ca: certs.ca,
      proxyUrl: null,
      lookupAll: async () => [{ address: "127.0.0.1", family: 4 }],
    });

    try {
      const ok = await fetchPinned(`https://pinned.test:${port}/`);
      assert.equal(ok.ok, true, ok.body);
      assert.equal(ok.body, "tls-ok");

      const wrong = await fetchPinned(`https://wrong.test:${port}/`);
      assert.equal(wrong.ok, false);
      assert.match(wrong.body, /ALTNAME|hostname|certificate|TLS|CERT/i);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    }
  });

  it("falls back from a refusing IPv6 address to IPv4", async () => {
    const server = createHttpServer((_request, response) => {
      response.writeHead(200, { "content-type": "text/plain" });
      response.end("ipv4-ok");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const fetchPinned = createPinnedFetch({
      allowPrivate: true,
      proxyUrl: null,
      lookupAll: async () => [
        { address: "::1", family: 6 },
        { address: "127.0.0.1", family: 4 },
      ],
    });

    try {
      const result = await fetchPinned(`http://fallback.test:${port}/`);
      assert.equal(result.ok, true, result.body);
      assert.equal(result.body, "ipv4-ok");
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    }
  });

  it("tunnels HTTPS through an HTTP CONNECT proxy to the pinned address", async () => {
    const dir = await mkdtemp(join(tmpdir(), "local-ai-check-proxy-"));
    const certs = await makeCerts(dir, "pinned.test");
    const target = createHttpsServer({ key: certs.key, cert: certs.cert }, (_request, response) => {
      response.writeHead(200, { "content-type": "text/plain" });
      response.end("proxy-ok");
    });
    await new Promise<void>((resolve) => target.listen(0, "127.0.0.1", resolve));
    const targetAddress = target.address();
    const targetPort = typeof targetAddress === "object" && targetAddress ? targetAddress.port : 0;

    const sockets = new Set<Duplex>();
    const track = (socket: Duplex) => {
      sockets.add(socket);
      socket.on("close", () => sockets.delete(socket));
    };
    const proxy = createHttpServer();
    proxy.on("connection", track);
    proxy.on("connect", (request, clientSocket, head) => {
      track(clientSocket);
      const targetUrl = request.url ?? "";
      const splitAt = targetUrl.lastIndexOf(":");
      const host = targetUrl.slice(0, splitAt).replace(/^\[|\]$/g, "");
      const port = Number(targetUrl.slice(splitAt + 1));
      const upstream = connect(port, host || "127.0.0.1", () => {
        clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head.length > 0) {
          upstream.write(head);
        }
        upstream.pipe(clientSocket);
        clientSocket.pipe(upstream);
      });
      track(upstream);
      upstream.on("error", () => clientSocket.destroy());
    });
    await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
    const proxyAddress = proxy.address();
    const proxyPort = typeof proxyAddress === "object" && proxyAddress ? proxyAddress.port : 0;

    const fetchPinned = createPinnedFetch({
      allowPrivate: true,
      ca: certs.ca,
      proxyUrl: `http://127.0.0.1:${proxyPort}`,
      lookupAll: async () => [{ address: "127.0.0.1", family: 4 }],
    });

    try {
      const result = await fetchPinned(`https://pinned.test:${targetPort}/`);
      assert.equal(result.ok, true, result.body);
      assert.equal(result.body, "proxy-ok");
    } finally {
      for (const socket of sockets) {
        socket.destroy();
      }
      target.closeAllConnections();
      proxy.closeAllConnections();
      await new Promise<void>((resolve, reject) => target.close((error) => (error ? reject(error) : resolve())));
      await new Promise<void>((resolve, reject) => proxy.close((error) => (error ? reject(error) : resolve())));
    }
  });
});
