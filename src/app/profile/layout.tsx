import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Profile",
  description: "Your DeepPuts account.",
  path: "/profile",
  index: false,
});

export default function ProfileLayout({ children }: { children: React.ReactNode }) {
  return children;
}
