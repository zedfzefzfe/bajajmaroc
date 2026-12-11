/* Bajaj Maroc — send test-ride requests to the CRM (Supabase).
   Fire-and-forget: any error is only logged in the console, so it never
   affects EmailJS, the Meta Pixel or the "Merci !" screen. */
(function () {
  'use strict';
  // Supabase project URL + publishable ("anon") key. Never the secret / service_role key.
  var SUPABASE_URL = 'https://atmhogszqcskjedmvhdm.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_Ractp8htLqSb0ESxsCs2Og_KTEi7PKz';

  // Meta identifiers for the CRM (Conversions API matching). Read-only: nothing here
  // sets cookies or talks to the pixel. Anything missing becomes '' and never throws.
  function readCookie(name) {
    try {
      var m = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
      return m ? decodeURIComponent(m[1]) : '';
    } catch (e) { return ''; }
  }
  function metaIds() {
    var fbc = readCookie('_fbc'), fbp = readCookie('_fbp'), fbclid = '';
    try { fbclid = new URLSearchParams(window.location.search).get('fbclid') || ''; } catch (e) { fbclid = ''; }
    // Ad click without the _fbc cookie yet: build it the way Meta does.
    if (!fbc && fbclid) fbc = 'fb.1.' + Date.now() + '.' + fbclid;
    return { fb_fbc: fbc, fb_fbp: fbp, fb_fbclid: fbclid };
  }

  // UTM / ad attribution. Read-only: captured from the URL, kept for this session
  // (first touch), and sent with the lead so we know which campaign/ad it came from.
  // Nothing here touches the pixel, EmailJS or cookies. Missing values become '' and never throw.
  var UTM_KEYS = ['utm_source', 'utm_campaign', 'utm_content', 'utm_term'];
  function captureUtm() {
    try {
      var q = new URLSearchParams(window.location.search);
      UTM_KEYS.forEach(function (k) {
        var v = q.get(k);
        if (v) { try { if (!sessionStorage.getItem('bj_' + k)) sessionStorage.setItem('bj_' + k, v); } catch (e) {} }
      });
    } catch (e) { /* ignore */ }
  }
  function utmParams() {
    var out = {};
    UTM_KEYS.forEach(function (k) {
      var v = '';
      try { v = new URLSearchParams(window.location.search).get(k) || ''; } catch (e) { v = ''; }
      if (!v) { try { v = sessionStorage.getItem('bj_' + k) || ''; } catch (e) { v = ''; } }
      out[k] = v;
    });
    return out;
  }
  try { captureUtm(); } catch (e) { /* ignore */ }

  window.bjSaveLead = function (lead) {
    try {
      if (SUPABASE_URL.indexOf('PASTE_') === 0 || !window.fetch) return;
      var ids = { fb_fbc: '', fb_fbp: '', fb_fbclid: '' };
      try { ids = metaIds(); } catch (e) { /* keep empty strings */ }
      var utm = { utm_source: '', utm_campaign: '', utm_content: '', utm_term: '' };
      try { utm = utmParams(); } catch (e) { /* keep empty strings */ }
      var row = {
        nom: lead.nom,
        telephone: lead.telephone,
        modele: lead.modele || null,
        paiement: lead.paiement || null,
        situation_pro: lead.situation_pro || null,
        ville: lead.ville || null,
        note: lead.note || null,
        source: 'landing',
        fb_fbc: ids.fb_fbc,
        fb_fbp: ids.fb_fbp,
        fb_fbclid: ids.fb_fbclid,
        utm_source: utm.utm_source,
        utm_campaign: utm.utm_campaign,
        utm_content: utm.utm_content,
        utm_term: utm.utm_term
      };
      var send = function (body) {
        return fetch(SUPABASE_URL + '/rest/v1/leads', {
          method: 'POST',
          keepalive: true,
          headers: {
            apikey: SUPABASE_KEY,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal'
          },
          body: JSON.stringify(body)
        });
      };
      send(row).then(function (r) {
        if (r.ok) return;
        return r.text().then(function (t) {
          // Database without one of the newer columns yet: save the lead anyway, without them.
          if (/situation_pro|fb_fb|utm_|ville|note/.test(t)) {
            if (/situation_pro/.test(t)) delete row.situation_pro;
            if (/ville/.test(t)) delete row.ville;
            if (/note/.test(t)) delete row.note;
            if (/fb_fb/.test(t)) { delete row.fb_fbc; delete row.fb_fbp; delete row.fb_fbclid; }
            if (/utm_/.test(t)) { delete row.utm_source; delete row.utm_campaign; delete row.utm_content; delete row.utm_term; }
            return send(row).then(function (r2) { if (!r2.ok) r2.text().then(function (t2) { console.warn('CRM', r2.status, t2); }); });
          }
          console.warn('CRM', r.status, t);
        });
      }).catch(function (err) { console.warn('CRM', err); });
    } catch (err) { console.warn('CRM', err); }
  };

  // Enrich an existing lead (saved at step 1) with the qualification answers
  // collected in the later steps. Matches the row by telephone, so no duplicate
  // row is created. Fire-and-forget; missing columns are dropped and retried.
  window.bjUpdateLead = function (lead) {
    try {
      if (SUPABASE_URL.indexOf('PASTE_') === 0 || !window.fetch) return;
      var phone = ((lead && lead.telephone) || '').trim();
      if (!phone) return;
      var row = {};
      ['modele', 'paiement', 'situation_pro', 'ville', 'contact_pref', 'note'].forEach(function (k) {
        if (lead[k] != null && lead[k] !== '') row[k] = lead[k];
      });
      if (!Object.keys(row).length) return;
      var url = SUPABASE_URL + '/rest/v1/leads?telephone=eq.' + encodeURIComponent(phone);
      var send = function (body) {
        return fetch(url, {
          method: 'PATCH',
          keepalive: true,
          headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify(body)
        });
      };
      send(row).then(function (r) {
        if (r.ok) return;
        return r.text().then(function (t) {
          var changed = false;
          ['situation_pro', 'ville', 'contact_pref', 'note', 'modele', 'paiement'].forEach(function (k) {
            if (row[k] !== undefined && new RegExp(k).test(t)) { delete row[k]; changed = true; }
          });
          if (changed && Object.keys(row).length) {
            return send(row).then(function (r2) { if (!r2.ok) r2.text().then(function (t2) { console.warn('CRM upd', r2.status, t2); }); });
          }
          console.warn('CRM upd', r.status, t);
        });
      }).catch(function (err) { console.warn('CRM upd', err); });
    } catch (err) { console.warn('CRM upd', err); }
  };
})();
