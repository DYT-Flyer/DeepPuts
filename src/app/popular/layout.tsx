import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Popular bear theses",
  description: "The bear theses DeepPuts members are voting on and discussing most.",
  path: "/popular",
});

export default function PopularLayout({ children }: { children: React.ReactNode }) {
  return children;
}
