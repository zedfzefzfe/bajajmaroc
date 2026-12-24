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
        id: lead.id || undefined,
        nom: lead.nom,
        telephone: lead.telephone,
        modele: lead.modele || null,
        paiement: lead.paiement || null,
        situation_pro: lead.situation_pro || null,
        ville: lead.ville || null,
        notes: lead.notes || null,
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
          if (/situation_pro|fb_fb|utm_|ville|notes/.test(t)) {
            if (/situation_pro/.test(t)) delete row.situation_pro;
            if (/ville/.test(t)) delete row.ville;
            if (/notes/.test(t)) delete row.notes;
            if (/fb_fb/.test(t)) { delete row.fb_fbc; delete row.fb_fbp; delete row.fb_fbclid; }
            if (/utm_/.test(t)) { delete row.utm_source; delete row.utm_campaign; delete row.utm_content; delete row.utm_term; }
            return send(row).then(function (r2) { if (!r2.ok) r2.text().then(function (t2) { console.warn('CRM', r2.status, t2); }); });
          }
          console.warn('CRM', r.status, t);
        });
      }).catch(function (err) { console.warn('CRM', err); });
    } catch (err) { console.warn('CRM', err); }
  };

  // Save the in-progress answers onto the lead created at step 1, matched by its
  // id. The public site cannot UPDATE leads directly (insert-only), so this calls
  // a SECURITY DEFINER function (set_form_answers) that writes the note + the
  // qualification columns while the form is still unfinished. Fire-and-forget.
  // Returns a promise: true if the answers were saved, false if not.
  window.bjFormProgress = function (lead) {
    try {
      if (SUPABASE_URL.indexOf('PASTE_') === 0 || !window.fetch) return;
      var id = ((lead && lead.id) || '').trim();
      if (!id) return false;
      var body = {
        p_id: id,
        p_notes: (lead.notes != null ? String(lead.notes) : ''),
        p_ville: (lead.ville || null),
        p_paiement: (lead.paiement || null),
        p_situation: (lead.situation_pro || null)
      };
      return fetch(SUPABASE_URL + '/rest/v1/rpc/set_form_answers', {
        method: 'POST',
        keepalive: true,
        headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (r) {
        if (!r.ok) r.text().then(function (t) { console.warn('CRM progress', r.status, t); });
        return r.ok;
      }).catch(function (err) { console.warn('CRM progress', err); return false; });
    } catch (err) { console.warn('CRM progress', err); return false; }
  };

  // Back-compat alias: older inline code may still call bjUpdateLead.
  window.bjUpdateLead = window.bjFormProgress;
})();
