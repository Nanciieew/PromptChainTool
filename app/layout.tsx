import type { Metadata } from "next";
import localFont from "next/font/local";
import { ThemeProvider, themeScript } from "@/components/theme";
import "./globals.css";
const inter = localFont({
  src: "./fonts/inter.ttf",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
});
const anton = localFont({
  src: "./fonts/anton.ttf",
  variable: "--font-anton",
  weight: "400",
  display: "swap",
});
export const metadata: Metadata = {
  title: { default: "Prompt chains · checked", template: "%s · checked" },
  description:
    "Build, visualize, and run prompt chains. A tool by The Humor Project.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={`${inter.variable} ${anton.variable}`}>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
