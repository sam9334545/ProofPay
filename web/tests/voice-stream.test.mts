import assert from "node:assert/strict";
import { test } from "node:test";
import { ReplyExtractor, SpeechChunker } from "../lib/voice-stream.ts";

const json = '{"intent":"chat","reply":"Sure, I can help. Tell me the \\"job\\" and the budget.\\nThanks!","task":null,"budget":null}';

test("the reply is read out of a JSON answer that arrives in tiny pieces", () => {
  for (const size of [1, 2, 3, 7, 50]) {
    const ex = new ReplyExtractor();
    let got = "";
    for (let i = 0; i < json.length; i += size) got += ex.push(json.slice(i, i + size));
    assert.equal(got, 'Sure, I can help. Tell me the "job" and the budget. Thanks!');
    assert.equal(ex.intent, "chat");
  }
});

test("the intent is known before the reply has started", () => {
  const ex = new ReplyExtractor();
  ex.push('{"intent":"need_info",');
  assert.equal(ex.intent, "need_info");
  assert.equal(ex.push('"reply":"Wh'), "Wh");
});

test("nothing after the closing quote of the reply is spoken", () => {
  const ex = new ReplyExtractor();
  const out = ex.push('{"intent":"chat","reply":"Hi.","task":"say this too"}');
  assert.equal(out, "Hi.");
});

test("the first phrase is short so speech starts early, later ones are longer", () => {
  const c = new SpeechChunker();
  const said: string[] = [];
  const text = "Sure, I can set that up for you right now. Which category should the agent buy in, and what budget should it get?";
  for (const w of text.split(/(?<= )/)) said.push(...c.push(w));
  said.push(...c.flush());
  assert.ok(said[0].length <= 45, `first phrase was ${said[0].length} long: ${said[0]}`);
  assert.equal(said.join(" ").replace(/\s+/g, " "), text);
  assert.ok(said.length >= 2);
});

test("no text is lost or repeated however it is split", () => {
  const text = "Okay. I found three vendors, compared their prices, and the best one will do it for 700 DemoUSD by Friday. Shall I go ahead?";
  for (const size of [1, 4, 9, 200]) {
    const c = new SpeechChunker();
    const out: string[] = [];
    for (let i = 0; i < text.length; i += size) out.push(...c.push(text.slice(i, i + size)));
    out.push(...c.flush());
    assert.equal(out.join(" ").replace(/\s+/g, " "), text);
  }
});
