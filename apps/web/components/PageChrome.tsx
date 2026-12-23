/**
 * @file PageChrome.tsx
 * @author Rahul
 * @description Global page furniture mounted once in _app.tsx:
 *  1. Proper <title> for every route (the tab used to show the raw URL).
 *  2. An in-flow navigation row outside immersive workspaces.
 *  3. A progress bar for slower page loads.
 */

import Icon from './Icon';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { getPageMetadata } from '../lib/seo';

export function titleForRoute(route: string): string {
  const seoEnabled = process.env.NEXT_PUBLIC_ROUTE_SEO_ENABLED !== 'false';
  return getPageMetadata(
    seoEnabled ? route : '/',
    process.env.NEXT_PUBLIC_SITE_URL
  ).title;
}

// Full-screen "rooms" that already carry their own exit control (Abort / Back
// to Bookings). A floating back button there overlaps the app chrome AND
// invites accidental navigation mid-interview.
const IMMERSIVE_ROUTES = ['/recruiter/session', '/recruiter/call'];

export default function PageChrome() {
  const router = useRouter();
  const [navTarget, setNavTarget] = useState<string | null>(null);

  useEffect(() => {
    let timer:ReturnType<typeof setTimeout>;
    const done=()=>{clearTimeout(timer);setNavTarget(null);};
    const start=(url:string,{shallow}:{shallow?:boolean}={})=>{
      done();
      if(!shallow)timer=setTimeout(()=>setNavTarget(url),180);
    };
    router.events.on('routeChangeStart', start);
    router.events.on('routeChangeComplete', done);
    router.events.on('routeChangeError', done);
    return () => {
      clearTimeout(timer);
      router.events.off('routeChangeStart', start);
      router.events.off('routeChangeComplete', done);
      router.events.off('routeChangeError', done);
    };
  }, [router]);

  const isHome = router.pathname === '/';
  const isImmersive = IMMERSIVE_ROUTES.some(p => router.pathname.startsWith(p));
  const goBack = () => {
    if (window.history.length > 1) router.back();
    else router.push('/');
  };

  return (
    <>
      <Head>
        <title>{titleForRoute(router.asPath)}</title>
      </Head>

      {!isHome && !isImmersive && <nav aria-label="Quick navigation" className="dc-quick-nav">
        <button onClick={goBack} aria-label="Go back"><Icon name="back"/> Back</button>
        <Link href="/" className="dc-quick-link"><img src="/divinecode.svg" alt="" className="dc-quick-brand"/> Home</Link>
        <button onClick={()=>window.dispatchEvent(new Event('divinecode:search'))}>
          <Icon name="search"/> Find a page <kbd>Ctrl K</kbd>
        </button>
      </nav>}
      <AnimatePresence>
        {navTarget && <motion.div key="loading" role="progressbar" aria-label="Loading page"
          initial={{scaleX:0}} animate={{scaleX:.93}} exit={{scaleX:1,opacity:0,transition:{duration:.12}}}
          transition={{duration:1.4,ease:'easeOut'}}
          style={{position:'fixed',top:0,left:0,right:0,height:3,transformOrigin:'left',zIndex:1300,pointerEvents:'none',background:'var(--accent-primary)'}}/>}
      </AnimatePresence>
    </>
  );
}
