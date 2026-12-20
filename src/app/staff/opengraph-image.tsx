import { ImageResponse } from "next/og";

// Link preview picture for /staff and /staff/start (WhatsApp, Telegram, etc.).
export const alt = "WhatsOrder Staff: team management for UAE cafes and restaurants";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function StaffOpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        background: "#f6f7f5",
        color: "#17201b",
        display: "flex",
        flexDirection: "column",
        height: "100%",
        justifyContent: "space-between",
        padding: "64px 72px",
        width: "100%"
      }}
    >
      <div style={{ color: "#1f8a5b", display: "flex", fontSize: 34, fontWeight: 800 }}>WhatsOrder Staff</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
        <div style={{ display: "flex", fontSize: 76, fontWeight: 900, lineHeight: 1.05 }}>Who is on shift today?</div>
        <div style={{ color: "#59625d", display: "flex", fontSize: 36 }}>
          Shifts, attendance, leave, payroll and staff documents for UAE cafes and restaurants.
        </div>
      </div>
      <div style={{ alignItems: "center", display: "flex", justifyContent: "space-between" }}>
        <div style={{ display: "flex", fontSize: 30, fontWeight: 700 }}>From AED 49 a month</div>
        <div
          style={{
            background: "#1f8a5b",
            borderRadius: 999,
            color: "#ffffff",
            display: "flex",
            fontSize: 28,
            fontWeight: 800,
            padding: "18px 32px"
          }}
        >
          14-day free trial
        </div>
      </div>
    </div>,
    size
  );
}
