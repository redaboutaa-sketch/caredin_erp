/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // node:sqlite is a Node built-in; keep server code on the Node.js runtime.
  serverExternalPackages: [],
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
};
export default nextConfig;
