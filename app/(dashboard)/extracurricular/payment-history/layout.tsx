import type { Metadata } from "next";
export const metadata: Metadata = { title: "EC Payment History" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
