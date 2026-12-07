import type { Metadata } from "next";
export const metadata: Metadata = { title: "EC UBL Payment Order" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
