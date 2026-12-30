import type { Metadata, Viewport } from "next";
import "@fontsource-variable/manrope";
import "@fontsource-variable/noto-sans-thai";
import "./styles.css";

export const viewport: Viewport = {
  themeColor: "#ffffff",
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  title: "สมุดชั้นเรียน",
  description: "จัดการการเข้าเรียน งาน และคะแนนตลอดภาคเรียน",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="th"><body>{children}</body></html>;
}
