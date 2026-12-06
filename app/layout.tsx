import type { Metadata } from "next";
import { Cairo } from "next/font/google";
import "@/components/combobox/vendor/advanced-combobox.css";
import "./globals.css";

const cairo = Cairo({
  variable: "--font-cairo",
  subsets: ["latin", "arabic"],
});

export const metadata: Metadata = {
  title: { default: "ArabComputers Contracts", template: "%s · ArabComputers Contracts" },
  description: "Contract & project management platform",
};

/**
 * Applies the saved theme and direction before first paint (no flash).
 * Keys: `layout_version` = "dark-only" | "light", `dir` = "rtl" | "ltr".
 */
const prePaint = `(function(){try{var d=document.documentElement;var v=localStorage.getItem('layout_version');if(v==='dark-only'){d.classList.add('dark-only');}var r=localStorage.getItem('dir');if(r==='rtl'){d.dir='rtl';d.lang='ar';}}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" dir="ltr" className={`${cairo.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: prePaint }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
