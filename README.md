# Cushion Phoenix Replay

[![make.fun](https://make.fun/badge/u-bryanphan-pump-fun-6h-free-paper-replay-top-c7a42750.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-free-paper-replay-top-c7a42750)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-free-paper-replay-top-c7a42750/muhammadaldy198/cushion-phoenix-7453/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-free-paper-replay-top-c7a42750/leaderboard)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-free-paper-replay-top-c7a42750/muhammadaldy198/cushion-phoenix-7453/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-free-paper-replay-top-c7a42750)

Bounty: https://make.fun/bounty/u-bryanphan-pump-fun-6h-free-paper-replay-top-c7a42750

A paper-trading bot for the six-hour Pump.fun replay window.
It never touches real funds; every fill is simulated by the
grader against the frozen market tape, fees included.

## Why this design

Earlier versions of this bot sized positions so small that,
after fees, they finished behind simply holding cash. A bot
that cannot beat cash takes no prize, however tidy its risk
numbers look. This rebuild therefore starts from breadth
and size, then layers downside control on top, instead of
starting from caution and hoping size follows.

## How it trades

- Coins become candidates once their bonding-curve reserve
  crosses the runner zone, with separate confirmation and
  late-entry thresholds above it.
- A holder-quality gate screens each candidate: enough
  distinct buyers, no single wallet dominating the top
  holders, and sell share kept under a fixed ceiling.
- Position size follows a CPPI-style cushion: equity above
  a ratcheting floor is the risk budget, multiplied up but
  capped per position, so winners can grow while a losing
  streak automatically shrinks the next bet.
- Entries unlock in chunks rather than all at once, which
  keeps average entry price honest on fast-moving coins.
- The stop is deliberately wide. Pump.fun runners routinely
  retrace hard before completing; a tight stop converts
  those retraces into realised losses and missed completions.
- If a position stops out before the first profit rung, the
  bot re-arms on the same coin when it re-qualifies — the
  phoenix rule — instead of writing the coin off.
- Profit is taken on a two-rung ladder, and after the
  higher rung a trailing exit protects the remainder.
- An equity floor halts new risk once the cushion is spent,
  and small probe trades keep the round-trip guardrail
  satisfied across enough distinct coins.

## Guardrails and grading

The competition requires a minimum number of coins traded
round trip above a minimum size, caps drawdown, and only
pays entries whose net profit after fees is positive — that
is, entries that beat holding cash. The final window is a
future six hours, frozen before grading, and the entry is
graded twice; both runs must agree byte for byte. This bot
is deterministic: no randomness, no wall-clock decisions,
no network calls, so repeated grading reproduces exactly.

## Local evidence

On the development tape the shipped configuration finished
well above zero net profit after fees, stayed inside the
drawdown cap, met every guardrail, remained profitable
with fees doubled, and stayed profitable even after
removing its three best coins — so the result is breadth,
not one lucky runner. Neighbouring parameter settings
landed in the same region, which suggests a plateau rather
than a spike fitted to one window. These are development
numbers only; the final window is unseen.

## Layout

- `main.ts` — entrypoint: reads the grader protocol
  (hello, batch, done) and replies with orders per slot.
- `strategy.ts` — the trading logic described above.
- `LICENSE` — MIT, OSI-approved.

## Running it

The grader runs the entrypoint under Node 22. Locally, the
same protocol can be exercised by feeding hello, batch and
done messages on stdin and reading the orders replies; the
bot answers every batch, including empty ones, and exits
cleanly when the tape ends.

## What would change my mind

If the final window contains almost no completing runners,
breadth stops paying and the wide stop becomes the cost
centre; the equity floor is what bounds that failure mode.
If instead runners complete early and often, the ladder
rungs, not the entry gate, decide the ranking. Either way
the entry does not adapt its parameters to the window it
is graded on — the configuration above is frozen.
