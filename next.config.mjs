/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // Self-contained server bundle for the Docker image (deploy/).
  output: "standalone",
  // Database drivers stay outside the bundle and run on the Node.js runtime.
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
  // Sent with every answer. The proxy adds nothing: the app is safe on its own.
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ],
    }];
  },
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
};
export default nextConfig;
