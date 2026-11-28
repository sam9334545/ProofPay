import type { Metadata } from "next";
import { Dashboard } from "@/components/dashboard/dashboard";

export const metadata: Metadata = {
  title: "Dashboard — ProofPay",
  description: "Create agents with a spending limit, by voice or by hand. Testnet demo.",
};

export default function DashboardPage() {
  return <Dashboard />;
}
