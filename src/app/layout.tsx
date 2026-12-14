import type { Metadata } from "next";
import "./studio.css";

export const metadata: Metadata = {
  title: { default: "Studio APEX | Photography, Film & Personalised Gifts", template: "%s | Studio APEX" },
  description: "Photography, videography and personalised gifts from Studio APEX in Veeramunai, Sammanthurai, Sri Lanka.",
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
