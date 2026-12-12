import { SHARE_IMAGE_SIZE, shareImage } from "@/lib/share-image";

export const size = SHARE_IMAGE_SIZE;
export const contentType = "image/png";
export const alt = "DeepPuts";

export default function Image() {
  return shareImage({ eyebrow: "Shorting intelligence", title: "AI bear theses from earnings, SEC filings and market news" });
}
