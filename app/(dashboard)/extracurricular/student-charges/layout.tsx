import type { Metadata } from "next";
export const metadata: Metadata = { title: "Extracurricular Student Overrides" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
