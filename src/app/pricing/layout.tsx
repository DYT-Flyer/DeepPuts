import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Pricing",
  description: "Compare the free plan with DeepPuts Pro: full bear theses, key risks, bull cases and email alerts.",
  path: "/pricing",
});

export default function PricingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
