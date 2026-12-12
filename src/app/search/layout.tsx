import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Search",
  description: "Search bear theses by company, stock symbol or topic.",
  path: "/search",
  index: false,
});

export default function SearchLayout({ children }: { children: React.ReactNode }) {
  return children;
}
