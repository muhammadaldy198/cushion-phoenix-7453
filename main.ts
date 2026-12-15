// Cushion Phoenix Replay entrypoint: newline JSON in, one reply
// per batch out. The harness opens with a hello frame carrying
// capital, caps and fees; the strategy is built from that frame
// and fed every batch in arrival order. A done frame ends the
// run with no reply owed. Blank lines are ignored so a trailing
// newline never crashes the bot mid-replay, and a malformed
// frame answers empty instead of stalling the session.
import { createInterface } from "node:readline";
import { Strategy as ReplayBot } from "./strategy.ts";

type Frame = {
  type?: string;
  seq?: number;
  [key: string]: unknown;
};

let bot: InstanceType<typeof ReplayBot> | null = null;

function emitReply(seq: number, orders: unknown): void {
  const safeOrders = Array.isArray(orders) ? orders : [];
  const line = JSON.stringify({ type: "reply", seq, orders: safeOrders });
  process.stdout.write(line + "\n");
}

function handleFrame(frame: Frame): void {
  if (frame.type === "hello") {
    bot = new ReplayBot(frame as never);
    return;
  }
  if (frame.type === "batch") {
    const seq = typeof frame.seq === "number" ? frame.seq : 0;
    if (bot === null) {
      emitReply(seq, []);
      return;
    }
    let orders: unknown[] = [];
    try {
      orders = bot.onBatch(frame as never);
    } catch {
      orders = [];
    }
    emitReply(seq, orders);
    return;
  }
  // done (and anything unknown) needs no answer.
}

// crlfDelay keeps a stray carriage return from splitting a frame.
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on("line", (raw: string) => {
  const text = raw.trim();
  if (text.length === 0) return;
  try {
    handleFrame(JSON.parse(text) as Frame);
  } catch {
    // A malformed line must not kill the replay session.
  }
});
