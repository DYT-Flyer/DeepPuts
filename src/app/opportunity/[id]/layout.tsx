import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getThesisSummary } from "@/lib/seo-data";
import { excerpt } from "@/lib/html-text";
import { pageMetadata } from "@/lib/site";

interface Props { params: Promise<{ id: string }>; children: React.ReactNode }

export async function generateMetadata({ params }: Omit<Props, "children">): Promise<Metadata> {
  const { id } = await params;
  const thesis = await getThesisSummary(id);
  if (!thesis) return {};
  const stocks = thesis.tickers.slice(0, 3).join(", ");
  const name = stocks ? `${stocks} bear thesis` : "Bear thesis";
  return pageMetadata({
    title: `${name}: ${excerpt(thesis.headline, 70)}`,
    description: `${name} scored ${thesis.score}/10. ${excerpt(thesis.headline, 90).replace(/([^.!?…])$/, "$1.")} See how the price has moved since, and join the discussion.`,
    path: `/opportunity/${id}`,
  });
}

export default async function ThesisLayout({ params, children }: Props) {
  // A real 404, so search engines drop addresses that don't exist
  if (!(await getThesisSummary((await params).id))) notFound();
  return children;
}
