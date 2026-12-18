import type { Metadata } from "next";
export const metadata: Metadata = { title: "People & Access" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
