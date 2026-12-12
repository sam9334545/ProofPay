/** The plain logic behind the problem-solving tools. Pure, so it can be tested. */
import { money } from "@/lib/agents";
import { lateInterest, RBI_BANK_RATE } from "@/lib/msme";

export type Reminder = { seller: string; buyer: string; amount: number; daysLate: number };

export function reminderLetter(r: Reminder): string {
  const interest = lateInterest(r.amount, r.daysLate);
  return [
    `To: ${r.buyer || "[Buyer name]"}`,
    `From: ${r.seller || "[Your business name]"}`,
    "Subject: Overdue payment",
    "",
    `Our bill of Rs ${money(r.amount)} is ${r.daysLate} days past its due date.`,
    "Under section 16 of the MSMED Act, 2006, a buyer who pays a micro or small supplier late owes compound interest,",
    `with monthly rests, at three times the RBI bank rate (now ${RBI_BANK_RATE * 100}%). Interest so far is about Rs ${money(interest)}.`,
    `Total now due: Rs ${money(r.amount + interest)}.`,
    "",
    "Please pay within 7 days. If not, we will file an application on the MSME Samadhaan portal (samadhaan.msme.gov.in).",
    "",
    "Sincerely,",
    r.seller || "[Your business name]",
  ].join("\n");
}

export const WARNING_SIGNS = [
  { id: "advance", text: "They want the full money before sending anything", weight: 3 },
  { id: "cheap", text: "The price is far below what others ask", weight: 2 },
  { id: "account", text: "Payment is to a personal account or a different name", weight: 3 },
  { id: "fee", text: "They ask a registration or clearance fee first", weight: 3 },
  { id: "rush", text: "They push you to pay today", weight: 1 },
] as const;

export function dealRisk(picked: string[]): { level: "low" | "careful" | "stop"; advice: string } {
  const score = WARNING_SIGNS.filter((s) => picked.includes(s.id)).reduce((n, s) => n + s.weight, 0);
  if (score >= 4) return { level: "stop", advice: "Do not pay. Two serious signs together are how advance fraud usually looks. Buy only where the money is held until delivery." };
  if (score > 0) return { level: "careful", advice: "Do not send money directly. Check the seller's GSTIN, and keep the money held until the goods arrive." };
  return { level: "low", advice: "No warning sign picked. Still keep the money held until delivery." };
}

export type ComplaintOrder = { id: string; seller: string; buyer: string; task: string; amount: number; status: string; createdAt: number; headHash: string };

export function complaintDraft(o: ComplaintOrder): string {
  return [
    "Complaint about an order",
    "",
    `Buyer: ${o.buyer}`,
    `Seller: ${o.seller}`,
    `Order: ${o.id} dated ${new Date(o.createdAt).toLocaleDateString("en-IN")}`,
    `Item: ${o.task}`,
    `Amount: Rs ${money(o.amount)}`,
    `Current status: ${o.status.toLowerCase()}`,
    "",
    "What happened: [write here]",
    "What I want: [payment / refund / replacement]",
    "",
    `Proof: the order's record is a chain of hashes. Its latest hash is ${o.headHash}. The full proof file is attached.`,
  ].join("\n");
}
