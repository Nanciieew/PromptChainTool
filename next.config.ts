import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  outputFileTracingIncludes: { "/api/inngest": ["./app/fonts/anton.ttf"] },
};
export default config;
