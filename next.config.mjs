/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // Self-contained server bundle for the Docker image (deploy/).
  output: "standalone",
  // Database drivers stay outside the bundle and run on the Node.js runtime.
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
};
export default nextConfig;
