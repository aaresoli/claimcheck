/**
 * npx tsx e2e/fake-vllm.ts [port] — a stand-in for the vLLM server, for the browser tests and for trying the second
 * reader's screens without a GPU. It holds no model: it answers the second reader's prompt with the fixed opinions below
 * when their words are in the email, and every other prompt with "nothing found". GET /down makes it fail every question
 * until GET /up, to see the review without an answer.
 */
import { createServer } from "node:http";

const port = Number(process.argv[2] ?? 8217);
const key = process.env.CLAIMCHECK_VLLM_API_KEY?.trim();

/** One made-up opinion: the words it questions, and a pattern for the record(s) it names. Some are wrong on purpose. */
const OPINIONS: Array<{ quote: string; problem: string; record?: RegExp }> = [
  { quote: "every Saturday this November", problem: "not_valid", record: /Offer "Winter WET Deck Sessions"/ },
  { quote: "live DJ sets on the WET Deck", problem: "contradicts", record: /Live DJ sets:/ },
  { quote: "Cold drinks", problem: "no_record" },
  { quote: "your cabana is complimentary", problem: "no_record" },
  { quote: "free valet parking", problem: "contradicts", record: /Valet parking: offered|valet parking \$/ },
  { quote: "double points on every holiday stay", problem: "not_valid", record: /"Holiday Double Points"/ },
];

function readEmail(prompt: string) {
  const [records, email] = [prompt.slice(0, prompt.lastIndexOf("\n\nEmail:\n")), prompt.slice(prompt.lastIndexOf("\n\nEmail:\n"))];
  const lines = records.split("\n").map((l) => /^([FH]\d+)\. (.*)$/.exec(l));
  const sentences = email.split("\n").map((l) => /^(\d+)\. (.*)$/.exec(l));
  return OPINIONS.flatMap((o) => {
    const s = sentences.find((m) => m?.[2].includes(o.quote));
    if (!s) return [];
    return [{ n: Number(s[1]), quote: o.quote, problem: o.problem, keys: o.record ? lines.flatMap((m) => (m && o.record!.test(m[2]) ? [m[1]] : [])).slice(0, 2) : [] }];
  });
}

let down = false;

createServer((req, res) => {
  const send = (status: number, body: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  if (req.method === "GET") {
    if (req.url === "/down" || req.url === "/up") down = req.url === "/down";
    return void send(200, { data: [] });
  }
  if (down) return void send(500, { error: "down" });
  if (key && req.headers.authorization !== `Bearer ${key}`) return void send(401, { error: "bad key" });
  let raw = "";
  req.on("data", (d: Buffer) => (raw += d.toString("utf8")));
  req.on("end", () => {
    const { messages } = JSON.parse(raw) as { messages: Array<{ content: string }> };
    const [system, user] = messages.map((m) => m.content);
    const answer = system.startsWith("You check hotel marketing emails before they are sent.")
      ? { problems: readEmail(user) }
      : { claims: [], links: [], sentences: [...user.matchAll(/^(\d+)\. /gm)].map((m) => ({ n: Number(m[1]), checkable: false })) };
    send(200, { choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(answer) } }] });
  });
}).listen(port, "127.0.0.1", () => console.log(`fake vLLM server on http://127.0.0.1:${port}/v1`));
