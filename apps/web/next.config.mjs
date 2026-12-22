import { fileURLToPath, URL } from 'node:url';

/** @type {import('next').NextConfig} */
const config = {
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  poweredByHeader: false,
  devIndicators: false,
};

export default config;
