// Discord sends every slash command, button click and form submit here as an HTTP POST.
// Set this URL as "Interactions Endpoint URL" in the Discord Developer Portal:
//   https://<your-project>.vercel.app/api/interactions
import crypto from "node:crypto";
import { waitUntil } from "@vercel/functions";
import { handle } from "../lib/tickets.js";
import { R } from "../lib/discord.js";

// Discord signs every request; anything without a valid signature is rejected.
// (Discord also sends deliberately bad signatures to check that we do this.)
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
let publicKey;
function verify(rawBody, signature, timestamp) {
  try {
    publicKey ??= crypto.createPublicKey({
      key: Buffer.concat([SPKI_PREFIX, Buffer.from(process.env.DISCORD_PUBLIC_KEY || "", "hex")]),
      format: "der",
      type: "spki",
    });
    return crypto.verify(null, Buffer.from(timestamp + rawBody), publicKey, Buffer.from(signature, "hex"));
  } catch {
    return false;
  }
}

export async function POST(request) {
  const raw = await request.text();
  const sig = request.headers.get("x-signature-ed25519");
  const ts = request.headers.get("x-signature-timestamp");
  if (!sig || !ts || !verify(raw, sig, ts)) return new Response("Invalid request signature", { status: 401 });

  const interaction = JSON.parse(raw);
  if (interaction.type === 1) return Response.json({ type: R.PONG }); // Discord's "are you there?" check

  try {
    const { response, later } = await handle(interaction);
    // Slow work (creating channels, transcripts) keeps running after we answer Discord.
    if (later) {
      waitUntil(
        later().catch(async (e) => {
          console.error(e);
          const { editReply } = await import("../lib/discord.js");
          await editReply(interaction, "❌ Something went wrong. Please try again.").catch(() => {});
        })
      );
    }
    return Response.json(response);
  } catch (e) {
    console.error(e);
    return Response.json({ type: R.MESSAGE, data: { content: "❌ Something went wrong. Please try again.", flags: 64 } });
  }
}

export function GET() {
  return new Response("Ticket bot is running. Discord sends interactions to this URL with POST.");
}
