import type { Metadata } from "next";
import { ProfilePage } from "@/components/profile-page";

export const metadata: Metadata = {
  title: "My profile — ProofPay",
  description: "Your details, wallet, both sides of your account and your data.",
};

export default function Profile() {
  return <ProfilePage />;
}
