/**
 * Pure helpers for speaking while the answer is still being written.
 *  - ReplyExtractor pulls the "reply" text (and the intent) out of a JSON answer that arrives in pieces.
 *  - SpeechChunker cuts that text into short phrases so the first words can be spoken immediately.
 */

const ESC: Record<string, string> = { n: " ", t: " ", r: " ", b: "", f: "", '"': '"', "\\": "\\", "/": "/" };

export class ReplyExtractor {
  private buf = "";
  private pos = -1; // where the reply text starts in buf
  private read = 0; // how much of the reply has been handed out
  private closed = false;
  intent: string | null = null;

  /** Feed the next piece of the JSON text. Returns newly readable reply text (may be empty). */
  push(piece: string): string {
    this.buf += piece;
    if (this.intent === null) {
      const m = /"intent"\s*:\s*"([a-z_]+)"/.exec(this.buf);
      if (m) this.intent = m[1];
    }
    if (this.pos < 0) {
      const m = /"reply"\s*:\s*"/.exec(this.buf);
      if (!m) return "";
      this.pos = m.index + m[0].length;
      this.read = this.pos;
    }
    if (this.closed) return "";
    let out = "";
    let i = this.read;
    while (i < this.buf.length) {
      const c = this.buf[i];
      if (c === '"') {
        this.closed = true;
        i++;
        break;
      }
      if (c === "\\") {
        if (i + 1 >= this.buf.length) break; // wait for the escaped character
        const n = this.buf[i + 1];
        if (n === "u") {
          if (i + 6 > this.buf.length) break;
          out += String.fromCharCode(parseInt(this.buf.slice(i + 2, i + 6), 16) || 32);
          i += 6;
          continue;
        }
        out += ESC[n] ?? n;
        i += 2;
        continue;
      }
      out += c;
      i++;
    }
    this.read = i;
    return out;
  }
}

const SENTENCE = /[.!?…]["')\]]?\s/;
const CLAUSE = /[,;:—–]\s/;

/** Cuts streaming text into speakable phrases. The first phrase is short so speech starts early. */
export class SpeechChunker {
  private buf = "";
  private sent = 0;

  /** Add text; returns phrases that are ready to speak now. */
  push(text: string): string[] {
    this.buf += text;
    const out: string[] = [];
    for (;;) {
      const cut = this.cutPoint();
      if (cut < 0) break;
      const part = this.buf.slice(0, cut).trim();
      this.buf = this.buf.slice(cut);
      if (part) {
        out.push(part);
        this.sent++;
      }
    }
    return out;
  }

  /** The end of the text: whatever is left. */
  flush(): string[] {
    const rest = this.buf.trim();
    this.buf = "";
    if (!rest) return [];
    this.sent++;
    return [rest];
  }

  private cutPoint(): number {
    const first = this.sent === 0;
    const minClause = first ? 14 : 40;
    const maxLen = first ? 34 : 90;
    const s = SENTENCE.exec(this.buf);
    if (s && s.index + s[0].length >= (first ? 8 : 20)) return s.index + s[0].length;
    const c = CLAUSE.exec(this.buf);
    if (c && c.index + 1 >= minClause) return c.index + c[0].length;
    if (this.buf.length >= maxLen) {
      const sp = this.buf.lastIndexOf(" ", maxLen);
      if (sp > 8) return sp + 1;
    }
    return -1;
  }
}
