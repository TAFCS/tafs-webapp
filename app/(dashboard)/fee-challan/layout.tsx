import type { Metadata } from "next";
export const metadata: Metadata = { title: "Single Voucher Issuance" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
