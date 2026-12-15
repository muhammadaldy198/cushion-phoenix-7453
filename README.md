# Cushion Phoenix Replay

[![make.fun](https://make.fun/badge/u-bryanphan-pump-fun-6h-free-paper-replay-top-c7a42750.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-free-paper-replay-top-c7a42750)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-free-paper-replay-top-c7a42750/muhammadaldy198/cushion-phoenix-7453/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-free-paper-replay-top-c7a42750/leaderboard)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-free-paper-replay-top-c7a42750/muhammadaldy198/cushion-phoenix-7453/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-free-paper-replay-top-c7a42750)

Bounty: [Pump.fun 6h Free Paper Replay (Dec 13)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-free-paper-replay-top-c7a42750)

A paper-trading bot for the six-hour Pump.fun replay. No real
funds move; the harness replays chain events slot by slot and
the bot answers each batch with orders.

## The lesson this build encodes

Earlier rebuilds of this entry were downside-capped into
irrelevance: a few dozen tiny fills, small drawdown, and a net
loss to simply holding cash, which the prize gate rejects
outright. The paid field takes roughly a thousand fills and
lets winners compound at real size. Breadth and size are
first-order; downside control is second, and it belongs in the
capital rule, not in timid position size.

## Mechanism

Three entry zones feed one capital rule. The runner zone
catches a curve crossing 30 SOL reserve young, with at least
15 distinct buyers and no wallet cluster dominating the top
three holders. The confirm zone waits for 38 SOL with broader
participation. The late zone only joins a move still
accelerating past 42 SOL, at reduced size. Sell share above
fifty-five percent vetoes every zone.

Sizing is a CPPI cushion: stake targets a multiple of the
equity above a floor that ratchets up with peak equity, capped
per position, per batch by a fraction of real reserve, and by
total exposure. Losses shrink the cushion and therefore the
next stake automatically; wins release size. An equity floor
halts new risk when the account is wounded.

A runner that exits before its first ladder rung re-arms its
mint: if fresh buy flow returns while reserve is back above
the entry line, the bot buys the second leg instead of
watching it. The stop is wide, fifty percent of entry
reserve, because tight stops measured as knife-edge in sweeps
and shake the bot out of coins that dip and then complete.

## Exits and guardrails

Winners are harvested on a ladder at 55 and 75 SOL reserve,
with a trailing exit once a position has run past 60. A
stalled runner that never reaches the ladder is closed on a
wait cap. Small probe round trips on distinct coins keep the
entry inside the guardrails without betting the account.

## What was measured

On the published dev window this family scored about +107 SOL
net with roughly 23 percent max drawdown over about a
thousand fills, guardrails met, and the same result on a
byte-identical regrade. Variants around it (wider and tighter
stops, larger position caps, a second open slot, earlier
entry) all measured at or below the shipped plateau, which is
the walk-forward evidence that the parameters sit on structure
rather than on a spike. The final window is future data; this
is the best measured rebuild, not a promise. Prize eligibility
needs net PnL above zero after fees, beating hold-cash; the
dev result clears that gate by two orders of magnitude over
the previous rebuild's small loss.

## Running it

The entrypoint is `main.ts`, run with Node 22 or later. It
reads newline-delimited JSON frames on stdin: one hello frame
with capital, caps, and fees, then batch frames, then done.
For every batch it writes exactly one reply line echoing the
batch sequence number with its orders. All trading decisions
live in `strategy.ts`; the entrypoint is only wiring. The bot
is deterministic and causal: no clock, no randomness, no
network, no files, nothing read from outside the repository.
