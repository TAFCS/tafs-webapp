import type { Metadata } from "next";
export const metadata: Metadata = { title: "Extracurricular Financial Reports" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
