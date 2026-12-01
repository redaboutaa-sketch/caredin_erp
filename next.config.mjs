/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // Self-contained server bundle for the Docker image (deploy/).
  output: "standalone",
  // node:sqlite is a Node built-in; keep server code on the Node.js runtime.
  serverExternalPackages: [],
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
};
export default nextConfig;
