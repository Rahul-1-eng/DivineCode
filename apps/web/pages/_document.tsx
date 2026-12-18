/**
 * @file _document.tsx
 * @author Rahul Kumar Sahoo
 * @description Page-level experience and view logic.
 */

import { Html, Head, Main, NextScript } from 'next/document';

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        {/* The icon is versioned so the browser reloads the latest asset. */}
        <link rel="icon" href="/favicon.ico?v=2" />
        <link rel="apple-touch-icon" href="/favicon.ico?v=2" />
        <link rel="icon" type="image/svg+xml" href="/divinecode.svg" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="google-site-verification" content="SIAV4zdzeV3LJURPDtOZNFORokqRy29lARhhZHulEhg" />
        <meta name="theme-color" content="#020617" />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}