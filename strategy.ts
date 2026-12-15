// SPDX-License-Identifier: MIT
// Cushion Phoenix Replay: breadth-and-size runner for the pump.fun
// six-hour paper replay. The measured lesson of the earlier rebuilds
// is blunt: a downside-capped bot taking a handful of tiny fills
// loses to holding cash, while the paid field takes roughly a
// thousand fills and lets winners compound. So this bot trades the
// runner family at real size, protected by a CPPI cushion instead
// of by smallness: stakes are a multiple of the equity above a
// ratcheting floor, capped per position and per batch by reserve.
// A runner that exits before its first ladder rung re-arms its mint
// for another cycle when flow returns; the stop is wide so a normal
// shakeout does not end a real move. Deterministic, causal only.

export interface P {
  entryR: number; ageMinR: number; ageMaxR: number; buyersR: number; top3R: number;
  confC: number; ageMaxC: number; buyersC: number; top3C: number; stopC: number; stallC: number;
  lvlL: number; hiL: number; ageMinL: number; ageMaxL: number; buyersL: number; top3L: number; flowL: number; capL: number;
  reR: number; reWin: number; reF30: number; reCycles: number; reCool: number;
  sellShare: number; stopFrac: number; ladder1: number; ladder2: number; ladderFrac: number;
  trailArm: number; trail: number; wait: number;
  floorFrac: number; ratchet: number; mult: number; posCap: number; expCap: number;
  maxOpen: number; eqFloor: number; probes: number; probeLamports: number; probeHold: number;
}
export const DEFAULTS: P = {
  entryR: 30, ageMinR: 16, ageMaxR: 60, buyersR: 15, top3R: 0.5,
  confC: 38, ageMaxC: 120, buyersC: 20, top3C: 0.3, stopC: 0.15, stallC: 150,
  lvlL: 42, hiL: 55, ageMinL: 61, ageMaxL: 600, buyersL: 15, top3L: 0.25, flowL: 8, capL: 0.4,
  reR: 30, reWin: 600, reF30: 3, reCycles: 99, reCool: 0,
  sellShare: 0.55, stopFrac: 0.5, ladder1: 55, ladder2: 75, ladderFrac: 0.33,
  trailArm: 60, trail: 0.35, wait: 300,
  floorFrac: 0.6, ratchet: 0.3, mult: 8, posCap: 0.8, expCap: 0.9,
  maxOpen: 1, eqFloor: 8, probes: 30, probeLamports: 10_200_000, probeHold: 3,
};
const SALE = 793_100_000_000_000, VT_DONE = 279_900_000_000_000, MIN_ORDER = 10_000_000;

interface Mint {
  create: number; rq: number; vt: number; creator: string;
  holders: Map<string, number>; buyers: Set<string>;
  buySol: number; sellSol: number;
  fs: number[]; fq: number[]; complete: boolean;
  seenR: boolean; seenC: boolean; seenL: boolean;
  reUntil: number; reFrom: number; cycles: number;
}
interface Pos {
  fam: 'R' | 'C' | 'L' | 'P'; entryRq: number; peak: number; peakSlot: number;
  openSlot: number; spent: number; step: number; exiting: boolean; busy: number;
}

export class Strategy {
  p: P; tx: number; start: number; peakEq: number; seq = 0;
  mints = new Map<string, Mint>(); pos = new Map<string, Pos>(); probed = new Set<string>();
  constructor(hello: any, params: Partial<P> = {}) {
    this.p = { ...DEFAULTS, ...params };
    this.tx = Number(hello.fees.base_fee_lamports) + Number(hello.fees.priority_fee_lamports);
    this.start = Number(hello.capital.lamports); this.peakEq = this.start;
  }
  private id(t: string): string { return t + (this.seq++).toString(36); }
  private ingest(batch: any): void {
    for (const e of batch.events) {
      if (e.event === 'CreateEvent') {
        this.mints.set(e.mint, { create: e.slot, rq: 0, vt: Number(e.virtual_token_reserves), creator: e.creator ?? e.user,
          holders: new Map(), buyers: new Set(), buySol: 0, sellSol: 0,
          fs: [], fq: [], complete: false, seenR: false, seenC: false, seenL: false,
          reUntil: -1, reFrom: 0, cycles: 0 });
        continue;
      }
      const m = this.mints.get(e.mint); if (!m) continue;
      if (e.event === 'CompleteEvent') { m.complete = true; continue; }
      const tok = Number(e.token_amount), sol = Number(e.sol_amount) / 1e9;
      if (e.is_buy) { m.buyers.add(e.user); m.buySol += sol; } else m.sellSol += sol;
      m.holders.set(e.user, (m.holders.get(e.user) ?? 0) + (e.is_buy ? tok : -tok));
      const prev = m.rq; m.rq = Number(e.real_quote_reserves); m.vt = Number(e.virtual_token_reserves);
      m.fs.push(e.slot); m.fq.push((m.rq - prev) / 1e9);
    }
  }
  private top3(m: Mint): number {
    const sold = SALE - (m.vt - VT_DONE); if (sold <= 0) return 1;
    let a = 0, b = 0, c = 0;
    for (const v of m.holders.values()) {
      if (v > a) { c = b; b = a; a = v; } else if (v > b) { c = b; b = v; } else if (v > c) c = v;
    }
    return (a + b + c) / sold;
  }
  private flow(m: Mint, slot: number, w: number): number {
    let s = 0;
    for (let i = m.fs.length - 1; i >= 0 && m.fs[i] > slot - w; i--) s += m.fq[i];
    return s;
  }
  private unlock(rq: number): number {
    if (rq >= 44) return 1; if (rq >= 36) return 0.9;
    return 0.75;
  }
  onBatch(batch: any): any[] {
    this.ingest(batch);
    const p = this.p, slot: number = batch.slot;
    let cash = Number(batch.account.cash_lamports) - 4 * this.tx;
    const held = new Map<string, number>();
    for (const x of batch.account.positions) held.set(x.mint, Number(x.token_amount));
    const marks = new Map<string, any>();
    for (const k of batch.marks) marks.set(k.mint, k);
    for (const [mint, ps] of this.pos)
      if (!held.has(mint) && (ps.exiting || slot > ps.openSlot + 4)) this.pos.delete(mint);
    let equity = cash;
    for (const [mint, t] of held) {
      const k = marks.get(mint); if (!k) continue;
      equity += ((t * Number(k.virtual_quote_reserves)) / (Number(k.virtual_token_reserves) + t)) * 0.9875;
    }
    if (equity > this.peakEq) this.peakEq = equity;
    const floor = p.floorFrac * this.start + p.ratchet * Math.max(0, this.peakEq - this.start);
    const cushion = Math.max(0, equity - floor);
    const halted = equity < p.eqFloor * 1e9;
    const orders: any[] = [];
    const sell = (mint: string, tokens: number, tag: string) =>
      orders.push({ side: 'sell', client_id: this.id(tag), mint, token_amount: String(Math.floor(tokens)), max_slippage_bps: 10_000 });
    const capOf = (mint: string, m: Mint) => {
      const k = marks.get(mint);
      return Math.floor((k ? Number(k.real_quote_reserves) : m.rq) * 0.0099);
    };
    const buy = (mint: string, amt: number, tag: string) => {
      orders.push({ side: 'buy', client_id: this.id(tag), mint, quote_lamports: String(Math.floor(amt)), max_slippage_bps: 2_000 });
      cash -= Math.floor(amt) + this.tx;
    };
    for (const [mint, t] of held) if (!this.pos.has(mint) && t > 0) sell(mint, t, 'o');
    const targetOf = (fam: string, rq: number) => Math.floor(
      Math.min((p.mult * cushion) / p.maxOpen, p.posCap * equity, fam === 'L' ? p.capL * equity : Infinity)
      * (fam === 'C' ? 1 : this.unlock(rq)));

    let mains = 0, openCost = 0;
    for (const [mint, ps] of this.pos) {
      const m = this.mints.get(mint)!; const t = held.get(mint) ?? 0;
      if (ps.fam !== 'P') { mains++; openCost += ps.spent; }
      if (ps.exiting) { if (t > 0) sell(mint, t, 'x'); continue; }
      const rq = m.rq / 1e9;
      if (rq > ps.peak) { ps.peak = rq; ps.peakSlot = slot; }
      if (ps.fam === 'P') {
        if (t > 0 && slot - ps.openSlot >= p.probeHold) { ps.exiting = true; sell(mint, t, 'q'); }
        continue;
      }
      if (ps.fam === 'C') {
        if (rq < ps.entryRq * (1 - p.stopC) || slot - ps.peakSlot > p.stallC) {
          ps.exiting = true; if (t > 0) sell(mint, t, 'x'); continue;
        }
        const target = targetOf('C', rq);
        if (ps.spent < target && rq <= 75 && !halted) {
          const amt = Math.min(capOf(mint, m), target - ps.spent, cash, p.expCap * equity - openCost);
          if (amt >= MIN_ORDER) { buy(mint, amt, 'a'); ps.spent += amt; openCost += amt; }
        }
        continue;
      }
      let exit = rq < ps.entryRq * (1 - p.stopFrac);
      if (ps.peak >= p.trailArm && rq < ps.peak * (1 - p.trail)) exit = true;
      if (ps.step === 0 && slot - ps.openSlot > p.wait && ps.peak < p.ladder1) exit = true;
      if (exit) {
        ps.exiting = true;
        if (ps.fam === 'R' && ps.step === 0) this.rearm(m, slot);
        if (t > 0) sell(mint, t, 'x');
        continue;
      }
      const lv = ps.step === 0 ? p.ladder1 : ps.step === 1 ? p.ladder2 : Infinity;
      if (rq >= lv && slot >= ps.busy && t > 0) {
        sell(mint, t * p.ladderFrac, 'r'); ps.step++; ps.busy = slot + 3; continue;
      }
      if (ps.step === 0 && !halted && rq < p.ladder1) {
        const target = targetOf(ps.fam, rq);
        if (ps.spent < target) {
          const amt = Math.min(capOf(mint, m), target - ps.spent, cash, p.expCap * equity - openCost);
          if (amt >= MIN_ORDER) { buy(mint, amt, 'a'); ps.spent += amt; openCost += amt; }
        }
      }
    }

    const touched: string[] = [];
    for (const e of batch.events) if (e.event === 'TradeEvent' && touched[touched.length - 1] !== e.mint) touched.push(e.mint);
    for (const mint of touched) {
      if (halted || mains >= p.maxOpen || this.pos.size >= 5) break;
      const m = this.mints.get(mint);
      if (!m || m.complete || this.pos.has(mint)) continue;
      const rq = m.rq / 1e9, age = slot - m.create;
      let fam: 'R' | 'C' | 'L' | null = null;
      if (!m.seenC && rq >= p.confC) {
        m.seenC = true;
        if (age <= p.ageMaxC && rq <= 75 && m.buyers.size >= p.buyersC && this.top3(m) <= p.top3C) fam = 'C';
      }
      if (!fam && !m.seenR && rq >= p.entryR) {
        m.seenR = true;
        if (age >= p.ageMinR && age <= p.ageMaxR && m.buyers.size >= p.buyersR && this.top3(m) <= p.top3R) fam = 'R';
      }
      if (!fam && m.reUntil > 0 && slot >= m.reFrom && slot <= m.reUntil && rq >= p.reR && rq <= p.ladder1
        && this.flow(m, slot, 30) >= p.reF30 && this.top3(m) <= p.top3R) { m.reUntil = 0; fam = 'R'; }
      if (!m.seenL && rq >= p.lvlL) {
        m.seenL = true;
        if (!fam && age >= p.ageMinL && age <= p.ageMaxL && rq <= p.hiL && m.buyers.size >= p.buyersL
          && this.top3(m) <= p.top3L && this.flow(m, slot, 30) >= p.flowL) fam = 'L';
      }
      const ss = m.sellSol / Math.max(1e-9, m.buySol + m.sellSol);
      if (!fam || ss > p.sellShare) continue;
      const amt = Math.min(capOf(mint, m), targetOf(fam, rq), cash, p.expCap * equity - openCost);
      if (amt < MIN_ORDER) continue;
      buy(mint, amt, 'e');
      this.pos.set(mint, { fam, entryRq: rq, peak: rq, peakSlot: slot, openSlot: slot, spent: amt, step: 0, exiting: false, busy: 0 });
      openCost += amt; mains++;
    }

    if (this.probed.size < p.probes) {
      let open = 0;
      for (const ps of this.pos.values()) if (ps.fam === 'P') open++;
      for (const mint of touched) {
        if (open >= 1 || this.pos.size >= 5 - Math.max(0, p.maxOpen - mains)) break;
        const m = this.mints.get(mint);
        if (!m || m.complete || this.probed.has(mint) || this.pos.has(mint)) continue;
        if (m.rq * 0.0099 < p.probeLamports || m.rq > 20e9 || cash < p.probeLamports) continue;
        this.probed.add(mint); buy(mint, p.probeLamports, 'p');
        this.pos.set(mint, { fam: 'P', entryRq: m.rq / 1e9, peak: 0, peakSlot: slot, openSlot: slot, spent: p.probeLamports, step: 0, exiting: false, busy: 0 });
        open++;
      }
    }
    return orders.slice(0, 16);
  }
  // Re-arm: a runner exit before the first ladder rung earns the mint
  // another cycle when fresh flow returns, without a cycle limit.
  // Confirm and late exits do not re-arm: their thesis was follow-
  // through, and a failed follow-through is a dead coin, not a dip.
  private rearm(m: Mint, slot: number): void {
    if (m.cycles >= this.p.reCycles) return;
    m.cycles++;
    m.reFrom = slot + this.p.reCool;
    m.reUntil = slot + this.p.reWin;
  }
}
