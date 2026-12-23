/**
 * La porte d'une démo, telle qu'elle est sur l'internet : son adresse publique, en https. Le navigateur du robot croit y être, et
 * la démo aussi ; en vrai, tout passe par ici, sur la même machine, sans la barrière du portail, qui ne garde que l'adresse
 * publique. Une démo qui vérifie d'où l'on vient n'y voit que du feu.
 */
import { execFileSync } from "node:child_process";
import http from "node:http";
import https from "node:https";
import net from "node:net";

/** Un certificat d'un jour : personne d'autre que notre navigateur ne le verra. */
const certificate = () => {
  const pem = execFileSync("openssl", "req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 1 -subj /CN=vitrine -keyout - -out -".split(" "), { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  return { key: pem, cert: pem };
};

/** Ouvre la porte de `host` vers la démo ; `port` : là où le navigateur doit frapper. */
export async function open(host, demo) {
  const came = { "x-forwarded-host": host, "x-forwarded-proto": "https", "x-forwarded-for": "127.0.0.1" };
  const server = https.createServer(certificate(), (request, answer) => {
    const inside = http.request({ host: demo.ip, port: demo.port, method: request.method, path: request.url, headers: { ...request.headers, ...came } }, (r) => {
      answer.writeHead(r.statusCode, r.statusMessage, r.rawHeaders);
      r.pipe(answer);
    });
    inside.on("error", () => answer.destroy());
    answer.on("close", () => inside.destroy());
    request.pipe(inside);
  });
  // Une liaison ouverte (websocket) : on relie les deux bouts.
  server.on("upgrade", (request, socket, head) => {
    const inside = net.connect(demo.port, demo.ip, () => {
      const headers = Object.entries({ ...request.headers, ...came }).map(([k, v]) => `${k}: ${v}`);
      inside.write([`${request.method} ${request.url} HTTP/1.1`, ...headers, "", ""].join("\r\n"));
      inside.write(head);
      socket.pipe(inside).pipe(socket);
    });
    for (const [a, b] of [[inside, socket], [socket, inside]]) a.on("error", () => b.destroy());
  });
  await new Promise((done, fail) => server.on("error", fail).listen(0, "127.0.0.1", done));
  return {
    port: server.address().port,
    close() {
      server.closeAllConnections();
      server.close();
    },
  };
}
