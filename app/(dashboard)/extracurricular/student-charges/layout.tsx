import type { Metadata } from "next";
export const metadata: Metadata = { title: "EC Student Overrides" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
