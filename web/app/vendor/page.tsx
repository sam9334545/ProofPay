import type { Metadata } from "next";
import { VendorDashboard } from "@/components/vendor/vendor-dashboard";

export const metadata: Metadata = {
  title: "Vendor desk — ProofPay",
  description: "Receive requests from AI agents, deliver work and get paid. Testnet demo.",
};

export default function VendorPage() {
  return <VendorDashboard />;
}
