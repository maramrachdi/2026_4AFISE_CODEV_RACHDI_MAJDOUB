/** @type {import('next').NextConfig} */
const nextConfig = {
  // Self-contained server bundle consumed by the Dockerfile runtime stage.
  output: "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
