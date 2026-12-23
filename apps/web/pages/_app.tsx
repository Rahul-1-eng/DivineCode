/**
 * @file _app.tsx
 * @author Rahul Kumar Sahoo
 * @description Page-level experience and view logic.
 */

import type { AppProps } from 'next/app';
import '../styles/identity.css';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { SessionProvider } from 'next-auth/react';
import { useEffect, useState } from 'react';
import { ThemeProvider } from 'next-themes';
import { MotionConfig } from 'framer-motion';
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

  useEffect(()=>{
    // Private browsing and managed browsers may decline registration.
    if(process.env.NODE_ENV==='production' && 'serviceWorker' in navigator)
      navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(()=>{});
  },[]);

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
            --bg-main: #eef2f6;
            --scene-opacity: .125;
            --bg-panel: rgba(255,255,255,.91);
            --bg-panel-solid: #ffffff;
            --bg-card: #f2f6fa;
            --text-main: #142641;
            --text-muted: #465b73;
            --border-color: #ccd7e3;
            --accent-primary: #006487;
            --accent-glow: rgba(0,99,134,.08);
            --button-ghost-bg: #f7fafc;
            --button-ghost-border: #c6d4df;
            --table-hover: #e3f1f7;
            --on-accent: #fff;
            --tone-positive: #116642;
            --tone-danger: #ad263c;
            --tone-gold: #815007;
            --tone-violet: #584395;
            --tone-link: var(--accent-primary);
            --tone-label: var(--text-muted);
            --tone-ink: var(--text-main);
            --light-base: var(--bg-main);
            --light-panel: var(--bg-panel-solid);
            --light-border: var(--border-color);
            --light-shadow: 0 8px 30px rgba(32,64,94,.09), 0 2px 4px rgba(32,64,94,.04);
          }
          [data-theme='light'] input::placeholder,
          [data-theme='light'] textarea::placeholder { color:#526780; opacity:1; }
          [data-theme='light'] input:focus-visible,
          [data-theme='light'] select:focus-visible,
          [data-theme='light'] textarea:focus-visible { outline-offset:2px!important; }
          [data-theme='light'] a:not([style]) { color: var(--accent-primary); }
          [data-atmosphere='morning'] { --scene-a: 188, 137, 82; --scene-b: 44, 130, 145; }
          [data-atmosphere='day'] { --scene-a: 67, 124, 179; --scene-b: 32, 147, 135; }
          [data-atmosphere='evening'] { --scene-a: 148, 92, 156; --scene-b: 183, 112, 75; }
          [data-atmosphere='night'] { --scene-a: 71, 83, 150; --scene-b: 32, 100, 127; }
          [data-atmosphere='india'] { --scene-a: 220, 131, 50; --scene-b: 55, 145, 90; }
          [data-atmosphere='newyear'] { --scene-a: 171, 135, 57; --scene-b: 54, 121, 155; }
          [data-atmosphere='winter'] { --scene-a: 138, 53, 67; --scene-b: 40, 132, 102; }
          [data-atmosphere='rain'] { --scene-a: 75,111,145; --scene-b: 57,133,144; }
          [data-atmosphere='lamps'] { --scene-a: 188,91,24; --scene-b: 168,74,138; }
          [data-atmosphere='color'] { --scene-a: 186,59,130; --scene-b: 22,155,166; }
          [data-atmosphere='neutral'] { --scene-opacity: 0; }
          body {
            background: var(--bg-main-gradient) !important;
            background-color: var(--bg-main) !important;
            color: var(--text-main) !important;
            transition: background 0.3s ease, background-color 0.3s ease, color 0.3s ease;
            margin: 0;
            font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif;
            min-height: 100vh;
            color-scheme: dark;
          }
          [data-theme='light'] body { color-scheme: light; }
          button, input, select, textarea { max-width: 100%; font-family:inherit; }
          input, select, textarea { box-sizing:border-box; }
          button:disabled {cursor:not-allowed}
          .appearance-symbol { vertical-align: middle; }
          .appearance-label { margin-left: 6px; vertical-align: middle; }
          @media(max-width:1220px){ .appearance-label {display:none} }
          @media(prefers-reduced-motion:no-preference) {
            @keyframes dc-enter { from { transform: translateY(5px); } }
            .dc-route { animation: dc-enter .18s ease-out; }
          }
          [data-theme='light'] body :where(input,textarea,select) {accent-color:var(--accent-primary)}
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
        
        <a className="dc-skip" href="#dc-page-content">Skip to page content</a>
        <CommandPalette />
        <PageChrome />
        {!['/','/profile'].includes(router.pathname) && <AppearanceSettings/>}
        {/* Every navigation gets a soft rise-in so page changes feel alive */}
        <MotionConfig reducedMotion="user">
          <div key={router.route} className="dc-route" id="dc-page-content" tabIndex={-1}>
            {needsRecoveryBoundary ? (
              <PageErrorBoundary
                key={router.route}
                title={router.pathname.startsWith('/contests') ? 'The contest arena hit a problem' : router.pathname === '/duel' ? 'The duel arena hit a problem' : 'Practice hit a problem'}
                demoHref={guestDemosEnabled() && router.pathname !== '/duel' ? demoHref : undefined}
              >
                <Component {...pageProps} />
              </PageErrorBoundary>
            ) : <Component {...pageProps} />}
          </div>
        </MotionConfig>
      </ThemeProvider>
    </SessionProvider>
  );
}