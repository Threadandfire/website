(() => {
  'use strict';
  const ID = 'G-G3P2VDPKQ6', KEY = 'se-analytics-choice-v1';
  let choice = null, started = false, lastLocation = '';
  let page = { location: location.href, title: document.title, article: null };
  const meta = document.querySelector('meta[name="se-article-slug"]');
  if (meta) page.article = { article_slug: meta.content, article_title: document.querySelector('h1')?.textContent || document.title, article_category: document.querySelector('meta[name="se-article-category"]')?.content || '' };
  try { choice = localStorage.getItem(KEY); } catch {}
  if (!['allow', 'deny'].includes(choice)) choice = null;
  window['ga-disable-' + ID] = choice !== 'allow';
  function track() {
    if (choice !== 'allow' || !started || lastLocation === page.location) return;
    const prior = lastLocation;
    lastLocation = page.location;
    const params = {page_location: page.location, page_title: page.title};
    if (prior) params.page_referrer = prior;
    window.gtag('event', 'page_view', params);
    if (page.article) window.gtag('event', 'article_view', page.article);
  }
  function start() {
    if (started || choice !== 'allow') return;
    started = true;
    window['ga-disable-' + ID] = false;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function(){window.dataLayer.push(arguments);};
    window.gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
    window.gtag('consent','update',{analytics_storage:'granted'});
    window.gtag('js', new Date());
    window.gtag('config', ID, {send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false});
    const script = document.createElement('script');
    script.async = true; script.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
    document.head.append(script);
    track();
  }
  function deleteCookies() {
    for (const cookie of document.cookie.split(';')) {
      const name = cookie.split('=')[0].trim();
      if (!/^(_ga(?:_|$)|_gid$|_gat(?:_|$))/.test(name)) continue;
      for (const domain of ['', '; Domain='+location.hostname, '; Domain=.spoolandember.com'])
        document.cookie = name + '=; Max-Age=0; Path=/; SameSite=Lax; Secure' + domain;
    }
  }
  function setChoice(value) {
    choice = value;
    try { localStorage.setItem(KEY, value); } catch {}
    if (value === 'deny') {
      window['ga-disable-' + ID] = true;
      deleteCookies();
      // Reload to unload any already-started Google tag; the saved choice prevents reloading it.
      if (started) { location.reload(); return; }
    } else {
      window['ga-disable-' + ID] = false;
      start();
    }
    const banner = document.getElementById('consent-banner');
    if (banner) banner.hidden = true;
  }
  window.SETrack = (newPage) => { page = newPage; track(); };
  document.addEventListener('click', e => {
    const preference = e.target.closest('[data-cookie-settings]');
    if (preference) {
      const banner = document.getElementById('consent-banner');
      if (banner) { banner.hidden = false; banner.querySelector('button')?.focus(); }
      return;
    }
    const button = e.target.closest('[data-analytics-choice]');
    if (button) { setChoice(button.dataset.analyticsChoice); return; }
    const video = e.target.closest('[data-tiktok-video]');
    if (video) {
      const id = video.dataset.tiktokVideo;
      if (!/^\d{10,25}$/.test(id)) return;
      const iframe = document.createElement('iframe');
      iframe.src = 'https://www.tiktok.com/player/v1/' + id + '?autoplay=0';
      iframe.title = 'Original TikTok video'; iframe.allow = 'fullscreen'; iframe.allowFullscreen = true;
      video.replaceWith(iframe);
    }
  });
  const banner = document.getElementById('consent-banner');
  if (banner) banner.hidden = choice !== null;
  if (choice === 'allow') start();
})();
