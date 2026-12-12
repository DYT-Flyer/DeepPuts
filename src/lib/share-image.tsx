import { ImageResponse } from "next/og";

export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 };

/** The picture shown when a link is shared on X, Reddit, iMessage and so on. */
export function shareImage({ eyebrow, title, badge }: { eyebrow: string; title: string; badge?: string }) {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#0a0a0a", color: "#fff" }}>
        <div style={{ display: "flex", fontSize: 44, fontWeight: 700 }}>
          Deep<span style={{ color: "#f43f5e" }}>Puts</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 32, color: "#f43f5e", marginBottom: 20 }}>{eyebrow}</div>
          <div style={{ display: "flex", fontSize: title.length > 70 ? 52 : 68, lineHeight: 1.15 }}>{title}</div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 28, color: "#a3a3a3" }}>
          <div style={{ display: "flex" }}>www.deepputs.com</div>
          {badge ? <div style={{ display: "flex", padding: "12px 28px", borderRadius: 14, border: "2px solid #f43f5e", color: "#fff" }}>{badge}</div> : null}
        </div>
      </div>
    ),
    SHARE_IMAGE_SIZE,
  );
}
