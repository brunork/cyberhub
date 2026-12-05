/** @type {import('next').NextConfig} */
const isExport = process.env.STATIC_EXPORT === '1';
const nextConfig = {
  reactStrictMode: false,
  ...(isExport ? { output: 'export', images: { unoptimized: true }, assetPrefix: './', trailingSlash: true } : {}),
};
export default nextConfig;
