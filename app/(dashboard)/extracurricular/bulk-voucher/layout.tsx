import type { Metadata } from "next";
export const metadata: Metadata = { title: "EC Bulk Voucher Issuance" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
