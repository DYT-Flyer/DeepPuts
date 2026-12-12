import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";

async function isAdmin() {
  const session = await auth();
  return (session?.user as { role?: string } | undefined)?.role === "admin";
}

export async function generateMetadata(): Promise<Metadata> {
  return (await isAdmin()) ? { title: "Admin", robots: { index: false } } : {};
}

/** Everyone else gets the normal "not found" page, so nothing shows this exists. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!(await isAdmin())) notFound();
  return children;
}
