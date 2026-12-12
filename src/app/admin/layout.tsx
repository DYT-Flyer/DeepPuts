import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Admin",
  description: "DeepPuts admin.",
  path: "/admin",
  index: false,
});

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
