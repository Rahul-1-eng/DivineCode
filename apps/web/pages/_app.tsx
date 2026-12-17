/**
 * @file _app.tsx
 * @author Rahul Kumar Sahoo
 * @description Page-level experience and view logic.
 */

import type { AppProps } from 'next/app';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { SessionProvider } from 'next-auth/react';
import { useEffect, useState } from 'react';
import { ThemeProvider } from 'next-themes';
import { motion, MotionConfig } from 'framer-motion';
import CommandPalette from '../components/CommandPalette';
import PageChrome from '../components/PageChrome';
import AppearanceSettings from '../components/AppearanceSettings';
import PageErrorBoundary from '../components/PageErrorBoundary';
import { guestDemosEnabled, phase0RecoveryEnabled } from '../lib/api';
import { getPageMetadata } from '../lib/seo';

export default function App({ Component, pageProps }: AppProps) {
  const [isOffline, setIsOffline] = useState(false);
  const router = useRouter();
  const demoHref = router.pathname === '/practice' ? '/practice/demo' : '/contests/demo';
  const needsRecoveryBoundary = phase0RecoveryEnabled() && (
    router.pathname === '/practice' || router.pathname.startsWith('/contests') || router.pathname === '/duel'
  );
  const seoEnabled = process.env.NEXT_PUBLIC_ROUTE_SEO_ENABLED !== 'false';
  const pageMetadata = getPageMetadata(
    seoEnabled ? router.asPath : '/',
    process.env.NEXT_PUBLIC_SITE_URL
  );

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsOffline(!navigator.onLine);
      const handleOnline = () => setIsOffline(false);
      const handleOffline = () => setIsOffline(true);
      
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
      
      return () => {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      };
    }
  }, []);

  return (
    <SessionProvider session={pageProps.session}>
      {/* Without a viewport tag phones render at ~980px desktop width and
          zoom out — every page looks broken on mobile regardless of CSS. */}
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta key="route-description" name="description" content={pageMetadata.description} />
        <meta key="route-robots" name="robots" content={pageMetadata.indexable ? 'index, follow, max-image-preview:large' : 'noindex, nofollow'} />
        <link key="route-canonical" rel="canonical" href={pageMetadata.canonical} />
        <meta key="route-og-type" property="og:type" content="website" />
        <meta key="route-og-url" property="og:url" content={pageMetadata.canonical} />
        <meta key="route-og-title" property="og:title" content={pageMetadata.title} />
        <meta key="route-og-description" property="og:description" content={pageMetadata.description} />
        <meta key="route-og-image" property="og:image" content={pageMetadata.image} />
        <meta key="route-twitter-card" name="twitter:card" content="summary_large_image" />
        <meta key="route-twitter-url" name="twitter:url" content={pageMetadata.canonical} />
        <meta key="route-twitter-title" name="twitter:title" content={pageMetadata.title} />
        <meta key="route-twitter-description" name="twitter:description" content={pageMetadata.description} />
        <meta key="route-twitter-image" name="twitter:image" content={pageMetadata.image} />
      </Head>
      <ThemeProvider attribute="data-theme" defaultTheme="dark" enableSystem disableTransitionOnChange>
        {/* Global Style overrides to enforce absolute theme token syncing */}
        <style dangerouslySetInnerHTML={{ __html: `
          :root {
            --bg-main: #0b101a;
            --scene-a: 80, 95, 145;
            --scene-b: 25, 107, 126;
            --scene-opacity: .16;
            --bg-main-gradient: radial-gradient(ellipse at 8% 0%, rgba(var(--scene-a), var(--scene-opacity)), transparent 43rem), radial-gradient(ellipse at 100% 14%, rgba(var(--scene-b), var(--scene-opacity)), transparent 38rem), var(--bg-main);
            --bg-panel: rgba(18,26,40,.92);
            --bg-panel-solid: #151f2e;
            --bg-card: rgba(2,6,23,.55);
            --text-main: #eef2ff;
            --text-muted: #94a3b8;
            --border-color: rgba(148,163,184,0.22);
            --accent-primary: #22d3ee;
            --accent-glow: rgba(34, 211, 238, 0.4);
            --button-ghost-bg: rgba(2,6,23,.55);
            --button-ghost-border: rgba(148,163,184,.25);
            --table-hover: rgba(34, 211, 238, 0.05);
          }
          [data-theme='light'] {
            /* Softer Slate Background instead of blinding pure white */
            --bg-main: #f4f6fa; 
            --scene-opacity: .08;
            --bg-panel: rgba(255,255,255,0.7);
            --bg-panel-solid: #ffffff;
            --bg-card: rgba(255,255,255,0.9);
            
            /* Dark, high-contrast text so nothing is invisible */
            --text-main: #0f172a; 
            --text-muted: #475569; 
            
            --border-color: rgba(15,23,42,0.12);
            --accent-primary: #0284c7;
            --accent-glow: rgba(2, 132, 199, 0.15);
            --button-ghost-bg: rgba(255,255,255,.6);
            --button-ghost-border: rgba(15,23,42,.2);
            --table-hover: rgba(15,23,42,0.04);
          }
          [data-atmosphere='morning'] { --scene-a: 188, 137, 82; --scene-b: 44, 130, 145; }
          [data-atmosphere='day'] { --scene-a: 67, 124, 179; --scene-b: 32, 147, 135; }
          [data-atmosphere='evening'] { --scene-a: 148, 92, 156; --scene-b: 183, 112, 75; }
          [data-atmosphere='night'] { --scene-a: 71, 83, 150; --scene-b: 32, 100, 127; }
          [data-atmosphere='india'] { --scene-a: 220, 131, 50; --scene-b: 55, 145, 90; }
          [data-atmosphere='newyear'] { --scene-a: 171, 135, 57; --scene-b: 54, 121, 155; }
          [data-atmosphere='winter'] { --scene-a: 138, 53, 67; --scene-b: 40, 132, 102; }
          [data-atmosphere='neutral'] { --scene-opacity: 0; }
          body {
            background: var(--bg-main-gradient) !important;
            background-color: var(--bg-main) !important;
            color: var(--text-main) !important;
            transition: background 0.3s ease, background-color 0.3s ease, color 0.3s ease;
            margin: 0;
            min-height: 100vh;
            color-scheme: dark;
          }
          [data-theme='light'] body { color-scheme: light; }
          button, input, select, textarea { max-width: 100%; }
          :focus-visible {
            outline: 3px solid var(--accent-primary) !important;
            outline-offset: 3px !important;
          }
          main {
            background: transparent !important;
          }
          @media (prefers-reduced-motion: reduce) {
            *, *::before, *::after {
              scroll-behavior: auto !important;
              animation-duration: 0.01ms !important;
              animation-iteration-count: 1 !important;
              transition-duration: 0.01ms !important;
            }
          }
        `}} />

        {isOffline && (
          <div style={{ background: '#ef4444', color: '#fff', textAlign: 'center', padding: '10px', fontWeight: 'bold', zIndex: 9999, position: 'sticky', top: 0, fontSize: 14 }}>
            ⚠️ You are currently offline. Live features (Sockets, AI Workspace, and Judging) are disabled.
          </div>
        )}
        
        <CommandPalette />
        <PageChrome />
        {router.pathname !== "/" && <AppearanceSettings/>}
        {/* Every navigation gets a soft rise-in so page changes feel alive */}
        <MotionConfig reducedMotion="user">
          <motion.div
            key={router.route}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
          >
            {needsRecoveryBoundary ? (
              <PageErrorBoundary
                key={router.route}
                title={router.pathname.startsWith('/contests') ? 'The contest arena hit a problem' : router.pathname === '/duel' ? 'The duel arena hit a problem' : 'Practice hit a problem'}
                demoHref={guestDemosEnabled() && router.pathname !== '/duel' ? demoHref : undefined}
              >
                <Component {...pageProps} />
              </PageErrorBoundary>
            ) : <Component {...pageProps} />}
          </motion.div>
        </MotionConfig>
      </ThemeProvider>
    </SessionProvider>
  );
}