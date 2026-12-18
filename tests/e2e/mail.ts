/** Reads emails from Mailpit's HTTP API (docker compose service `mailpit`, port 8025). */
const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";

export async function latestLink(to: string, path: string, timeoutMs = 10_000): Promise<string> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    const { messages } = (await r.json()) as { messages: { ID: string }[] };
    if (messages?.length) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${messages[0]!.ID}`)).json()) as { Text: string };
      const m = msg.Text.match(new RegExp(`https?://[^\\s]+${path}#token=[A-Za-z0-9_%-]+`));
      if (m) return m[0];
    }
    await new Promise((res) => setTimeout(res, 300));
  }
  throw new Error(`No email with ${path} link for ${to}`);
}
