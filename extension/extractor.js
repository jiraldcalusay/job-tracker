/* Generated from src/Bookmarklet.js by `npm run build:extension`. Edit that file, not this one. */
/**
 * Bookmarklet.js: the page reader.
 *
 * Reads a job's details from the page you already have open (so JobStreet's and Indeed's
 * Cloudflare bot checks don't matter) and returns them as raw fields; Job.js cleans them.
 * The browser extension copies this file to extension/extractor.js (`npm run build:extension`)
 * and runs it in the page (content.js on an Apply click, chrome.scripting for the right-click
 * menu, popup button and shortcut).
 *
 * Rule for this function: it must be fully self-contained (it is run inside other sites' pages).
 *
 * Where it looks, best first, per site:
 *  - JobStreet / JobsDB / SEEK: data-automation attributes (job-detail-title,
 *    advertiser-name, job-detail-salary, ...) of the job being read: around the
 *    clicked Apply button (`clicked`), else in a pop-up over the page, else the
 *    open job; its number from its Apply or title link. Then
 *    window.SEEK_REDUX_DATA, then the page title "<title> Job in <place> - Jobstreet".
 *  - Indeed: the current layout (data-testid="vj-job-title", the employer's
 *    /cmp/ link, the text right after the title), then the older
 *    jobsearch-JobInfoHeader / inlineHeader-* markup, then the page title
 *    "<title> - <place> - Indeed.com".
 *  - LinkedIn: the job "top card", or the details around the open job's Apply
 *    button in search results, then the title "<title> | <company> | LinkedIn".
 *  - Upwork: on the proposal form, the job under its "Job details" heading; on a job's
 *    page or the panel over a list, the heading nearest its data-test="Description".
 *    The rate is the amount over its label ("Hourly range", "Fixed-price"), before
 *    "Terms" (the freelancer's own bid). The job's ID is from the address or its link.
 *  - Career platforms and smaller boards (Greenhouse, Lever, Ashby, Workable,
 *    SmartRecruiters, Workday, Kalibrr, OnlineJobs.ph, Bossjob, Glassdoor): the parts
 *    of the posting each one marks (its classes, data- attributes or labels). On a list,
 *    Kalibrr's card around the clicked Apply, and Bossjob's open job.
 *  - Any site: schema.org JobPosting data (JSON-LD, or itemprop in the page itself),
 *    which most company career pages and applicant-tracking systems publish. Data for
 *    another job than the one shown, or for several, doesn't count.
 * When none of these gives a salary, a labelled one in the job description is used
 * ("Salary:", "Salary range:", "Pay:", "Compensation:", ...; see payIn).
 */
function trackJobBookmarklet_(clicked) {
  var d = document;
  var loc = window.location;
  var host = loc.hostname.toLowerCase().replace(/^www\./, '');
  var isBoard = /(^|\.)(jobstreet|jobsdb|seek|indeed|linkedin|glassdoor|upwork)\./.test(host);
  /* career platforms and smaller boards, and whether the address is one job's (or its form's) */
  var platform = (/(?:^|\.)(greenhouse|lever|ashbyhq|workable|smartrecruiters|myworkdayjobs|myworkdaysite|kalibrr|onlinejobs|bossjob|glassdoor)\.[a-z]{2,3}(?:\.[a-z]{2})?$/.exec(host) || [])[1] || '';
  var onJob = !platform || {
    greenhouse: /\/jobs\/\d|[?&]token=\d/, lever: /\/[0-9a-f]{8}-/i, ashbyhq: /\/[0-9a-f]{8}-/i, workable: /\/(j|view)\/./,
    smartrecruiters: /^\/[^\/]+\/\d{6}|\/oneclick-ui\//, myworkdayjobs: /\/(job|details)\/./, myworkdaysite: /\/(job|details)\/./,
    kalibrr: /\/jobs\/\d/, onlinejobs: /\/jobseekers\/job\/./, bossjob: /\/job\/./, glassdoor: /\/job-listing\/./,
  }[platform].test(loc.pathname + loc.search);
  var MONEY = /(₱|PHP|Php|\bP(?=\d{1,3},\d{3})|\$|USD|SGD|RM|MYR|Rp|IDR|HKD|฿|THB|AUD|NZD|€|EUR|£|GBP|₹|INR|¥)\s?\d/;
  /* ratings and page labels, as whole texts: "120 reviews", but not the title "Utilization Review Nurse" */
  var NOISE = /^([\d.,\s★☆()]+|.*out of 5.*|[\d.,\s★☆()·|-]*\b[\d.,]+k?\+? (?:\w+ )?(?:reviews?|ratings?)\)?|(?:(?:read|see|view|show|all|company) )*reviews?|-?\s*job post|new|hiring|urgently hiring|actively hiring|easy apply|apply( now)?( on company site)?|save|saved|share|report( job)?|follow|view all jobs|verified)$/i;

  var clean = function (s) { return String(s == null ? '' : s).replace(/[\s​]+/g, ' ').trim(); };
  /* an element's text as shown, but with its capitals as written when only the page's styles change them */
  var text = function (el) {
    var shown = el ? clean(el.innerText || el.textContent) : '';
    var written = el ? clean(el.textContent) : '';
    return written !== shown && written.toLowerCase() === shown.toLowerCase() ? written : shown;
  };
  var q = function (sel, root) { try { return (root || d).querySelector(sel); } catch (e) { return null; } };
  var first = function (sels, root) {
    for (var i = 0; i < sels.length; i++) {
      var el = q(sels[i], root);
      if (el && text(el)) return el;
    }
    return null;
  };
  var meta = function (n) {
    var m = q('meta[property="' + n + '"]') || q('meta[name="' + n + '"]');
    return m ? clean(m.getAttribute('content')) : '';
  };
  /* every element matching `sel` that has text, leaving out those inside another one */
  var all = function (sel, root) {
    var found = Array.prototype.filter.call((root || d).querySelectorAll(sel), function (el) { return !!text(el); });
    return found.filter(function (el) { return !found.some(function (x) { return x !== el && x.contains(el); }); });
  };
  /* what stands under or beside a label: "Cebu City" after "Location" */
  var labelled = function (re, root) {
    var labels = (root || d).querySelectorAll('h2, h3, h4, dt, label');
    for (var i = 0; i < labels.length; i++) if (re.test(text(labels[i]))) return text(labels[i].nextElementSibling);
    return '';
  };
  /* the tab's title without the job's: "Acme" in "Engineer @ Acme", "Acme - Engineer", "Job Application
     for Engineer at Acme" or "Engineer - Acme - Application" */
  var restOfTab = function (title) {
    var tab = clean(d.title);
    var at = title ? tab.indexOf(title) : -1;
    if (at < 0) return '';
    return clean((tab.slice(0, at) + ' ' + tab.slice(at + title.length)).replace(/^\s*job application for\b/i, '')
      .replace(/^\s*(?:at\b|[@|–—-])/i, '').replace(/\s[|–—-]\s*(?:application)?\s*$/i, ''));
  };
  /* whether two titles are one job's: the same letters and digits, or one with more after it */
  var sameTitle = function (a, b) {
    var plain = function (s) { return clean(s).toLowerCase().replace(/&(?:#\w+|[a-z]+);/g, '').replace(/[^\p{L}\p{N}]/gu, ''); };
    a = plain(a);
    b = plain(b);
    return !!a && !!b && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0);
  };
  var follows = function (a, b) { return a !== b && !a.contains(b) && !!(a.compareDocumentPosition(b) & 4); };
  /* first element matching one of `sels` that comes after `el`, searching outward from `el` */
  var after = function (el, sels, levels) {
    for (var box = el, i = 0; box && i < (levels || 6); box = box.parentElement, i++) {
      for (var s = 0; s < sels.length; s++) {
        var all;
        try { all = box.querySelectorAll(sels[s]); } catch (e) { continue; }
        for (var j = 0; j < all.length; j++) {
          var t = text(all[j]);
          if (t && !NOISE.test(t) && follows(el, all[j])) return all[j];
        }
      }
    }
    return null;
  };
  /* visible text pieces after `start` and before `stop`, in page order; `noButtons` skips buttons' text */
  var textsBetween = function (root, start, stop, max, noButtons) {
    var out = [];
    var walker = d.createTreeWalker(root, 4);
    var n;
    while ((n = walker.nextNode()) && out.length < max) {
      if (start && (start.contains(n) || !(start.compareDocumentPosition(n) & 4))) continue;
      if (stop && (stop.contains(n) || (stop.compareDocumentPosition(n) & 4))) break;
      if (noButtons && n.parentNode.closest('button, [role="button"]')) continue;
      var parent = n.parentNode ? n.parentNode.nodeName : '';
      var t = clean(n.nodeValue);
      if (t && !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(parent)) out.push(t);
    }
    return out;
  };
  /* smallest ancestor of `el` that also holds `other`, else `levels` steps up */
  var boxOf = function (el, other, levels) {
    var box = el;
    if (other) {
      while (box && !box.contains(other)) box = box.parentElement;
      if (box) return box;
      box = el;
    }
    for (var i = 0; i < levels && box.parentElement; i++) box = box.parentElement;
    return box;
  };
  var salaryIn = function (texts) {
    for (var i = 0; i < texts.length; i++) if (MONEY.test(texts[i]) && texts[i].length < 90) return texts[i];
    return '';
  };
  /* the job's own work setup badge ("Remote", "Hybrid work", "On-site") or "(Hybrid)" */
  var setupOf = function (texts) {
    var parts = texts.join(' · ').split(/\s*[·•|]\s*/);
    for (var i = 0; i < parts.length; i++) if (/^(remote|hybrid|on-?site)( work)?$|\((remote|hybrid|on-?site)\)/i.test(parts[i])) return parts[i];
    return '';
  };
  /* A labelled amount in written text, e.g. "Salary Range: 50,000 to 60,000 Php". It has to look
     like money, so "13th month pay" or "overtime pay 125%" never count. */
  var payIn = function (s) {
    /* `s` has single spaces (clean). Entities stay as they are: Job.js decodes them. */
    var amt = /(?:(?:PHP|USD|SGD|AUD|P(?=\d)|[₱$€£]|&#8369;) ?)?\d+(?:,\d{3})*(?:\.\d+)?(?: ?[km](?![a-z]))?(?: ?(?:PHP|USD))?/.source;
    var re = new RegExp(/(?:(?:salary|compensation)(?: (?:range|package|rate))?|(?:base|hourly|pay) (?:pay|rate|range)|(?<!time |day |th )pay(?=:))(?: ?\([^)]*\))?(?: |is\b|of\b|[:=–-])*/.source +
      '(' + /(?:(?:up to|from|starting at) )?/.source + amt + '(?:' + / ?(?:to |&ndash;|[–~-]) ?/.source + amt + ')?' +
      /(?: ?(?:per |an? |\/) ?(?:hour|hr|day|week|month|mo|year|yr)\b)?/.source + ')', 'gi');
    for (var m; (m = re.exec(s));) {
      if (/^ ?(?:%|(?:st|nd|rd|th|million)\b)/.test(s.slice(re.lastIndex))) continue;
      if (/[₱$€£&]|PHP|USD|SGD|AUD|\d,\d{3}|\dk|\d{4}/i.test(m[1])) return m[1];
    }
    return '';
  };

  var job = { v: 1, url: loc.href };
  var fb = {};
  var titleEl = null;
  var descEl = null;
  var descEls = []; /* a description in several parts */

  /* A schema.org JobPosting written into the page itself (itemprop), as Kalibrr and SmartRecruiters
     do: the one around the clicked button, else the page's only one. Only its own properties count:
     its company and its place have names of their own. */
  var ITEM = '[itemtype$="schema.org/JobPosting"]';
  var items = d.querySelectorAll(ITEM);
  var item = (clicked && clicked.closest && clicked.closest(ITEM)) || (items.length === 1 ? items[0] : null);
  var props = function (name) {
    return Array.prototype.filter.call(item ? item.querySelectorAll('[itemprop~="' + name + '"]') : [], function (el) {
      return el.parentElement.closest('[itemtype], [itemscope]') === item;
    });
  };
  var valueOf = function (el) { return el ? clean(el.getAttribute('content')) || text(el) : ''; };
  var within = function (el, name) { return valueOf(el && q('[itemprop~="' + name + '"]', el)); };

  var seek = /(^|\.)(jobstreet|jobsdb|seek)\./.test(host);
  if (seek) {
    var dialog = '[role="dialog"], [aria-modal="true"]';
    var root = null;
    for (var at = clicked; at && at !== d.body && !root; at = at.parentElement) {
      if (q('[data-automation="job-detail-title"]', at) || at.matches(dialog)) root = at;
    }
    if (!root) {
      var over = q('[role="dialog"] [data-automation="job-detail-title"], [aria-modal="true"] [data-automation="job-detail-title"]');
      root = over ? over.closest(dialog) : q('[data-automation="splitViewJobDetailsWrapper"]') || q('[data-automation="jobDetailsPage"]') || d;
    }
    var popup = root.closest && root.closest(dialog);
    var da = function (name) { return q('[data-automation="' + name + '"]', root); };
    titleEl = da('job-detail-title');
    /* Its job number: the address may name the job behind a pop-up, or no job (a home page) */
    var own = (clicked && clicked.closest && clicked.closest('a[href*="/job/"]')) || q('a[data-automation="job-detail-apply"][href*="/job/"]', root) ||
      (titleEl && (titleEl.closest('a[href*="/job/"]') || q('a[href*="/job/"]', titleEl)));
    var id = own && (/\/job\/(\d{5,})/.exec(own.getAttribute('href')) || [])[1];
    if (id) job.url = loc.protocol + '//' + loc.host + '/job/' + id;
    job.title = text(titleEl);
    job.company = text(da('advertiser-name'));
    job.location = text(da('job-detail-location'));
    job.workType = text(da('job-detail-work-type'));
    job.salary = text(da('job-detail-salary'));
    descEl = da('jobAdDetails');
    try {
      var r = window.SEEK_REDUX_DATA.jobdetails.result.job;
      if (id && r.id && String(r.id) !== id) r = {}; /* left over from another job */
      job.title = job.title || clean(r.title);
      job.company = job.company || clean(r.advertiser && r.advertiser.name);
      job.salary = job.salary || clean(r.salary && r.salary.label);
      job.location = job.location || clean(r.location && r.location.label);
      job.workType = job.workType || clean(r.workTypes && r.workTypes.label);
    } catch (e) { /* not on this page */ }
    /* behind a pop-up, the tab's title names another job */
    var m = !popup && /^(.*?)\s+Job in\s+(.*?)\s+-\s+[^-]+$/i.exec(meta('og:title') || d.title);
    if (m) { fb.title = m[1]; fb.location = m[2]; }
  } else if (/(^|\.)indeed\./.test(host)) {
    var onViewJob = /\/viewjob/.test(loc.pathname);
    titleEl = first(['[data-testid="vj-job-title"]', '[data-testid="jobsearch-JobInfoHeader-title"]', '.jobsearch-JobInfoHeader-title',
      '#jobsearch-ViewjobPaneWrapper h1', '#jobsearch-ViewjobPaneWrapper h2']);
    if (!titleEl && onViewJob) titleEl = first(['[data-testid*="job-title" i]', 'h1']);
    descEl = first(['#jobDetailsSection .simple-job-description-html', '.simple-job-description-html', '#jobDescriptionText']);
    if (titleEl) {
      job.title = text(titleEl);
      job.company = text(after(titleEl, ['[data-testid="inlineHeader-companyName"]', '[data-company-name="true"]',
        '[data-testid*="companyname" i]', '[data-testid*="company-name" i]', 'a[href*="/cmp/"]']));
      job.location = text(after(titleEl, ['[data-testid="inlineHeader-companyLocation"]', '[data-testid="job-location"]',
        '[data-testid*="companylocation" i]', '[data-testid*="job-location" i]']));
      var texts = textsBetween(boxOf(titleEl, descEl, 5), titleEl, descEl, 150);
      if (!job.company) {
        for (var i = 0; i < texts.length && !job.company; i++) if (texts[i].length > 1 && !NOISE.test(texts[i])) job.company = texts[i];
      }
      job.salary = salaryIn(texts);
      job.workSetup = setupOf(texts);
    }
    if (onViewJob) {
      var t = d.title.replace(/\s*[-|]\s*Indeed(\.com)?\s*$/i, '');
      var k = t.lastIndexOf(' - ');
      fb.title = k > 0 ? t.slice(0, k) : t;
      if (k > 0) fb.location = t.slice(k + 3);
    }
    /* An address without the job's ID (the home page's "Jobs for you") can't tell one job from
       another: take the ID from the clicked button, or the open job's own data-jk or link */
    if (!/[?&]v?jk=[0-9a-f]{16}/i.test(loc.search)) {
      var jkOf = function (el) {
        var holder = el && el.closest('[data-jk]');
        var link = el && (el.closest('a[href*="jk="]') || el.querySelector('a[href*="jk="]'));
        var found = (holder && holder.getAttribute('data-jk')) || (link && (/[?&]v?jk=([0-9a-f]{16})/i.exec(link.getAttribute('href')) || [])[1]);
        return /^[0-9a-f]{16}$/i.test(found || '') ? found : '';
      };
      var jk = jkOf(clicked) || jkOf(titleEl);
      /* between the open job's title and its description: other jobs' cards are never there */
      if (!jk && titleEl && descEl) {
        var own = boxOf(titleEl, descEl, 5).querySelectorAll('a[href*="jk="], [data-jk]');
        for (var o = 0; o < own.length && !jk; o++) if (follows(titleEl, own[o]) && follows(own[o], descEl)) jk = jkOf(own[o]);
      }
      if (jk) job.url = loc.protocol + '//' + loc.host + '/viewjob?jk=' + jk.toLowerCase();
    }
  } else if (/(^|\.)linkedin\.com$/.test(host)) {
    var visible = function (el) {
      for (var p = el; p && p.nodeType === 1; p = p.parentElement) {
        /* a box with the page's `main` in it is hidden only from screen readers, behind a pop-up */
        if (p.hidden || (p.getAttribute('aria-hidden') === 'true' && !q('main, [role="main"]', p))) return false;
        var style = window.getComputedStyle(p);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
      }
      return true;
    };
    var linkedinFirst = function (selectors) {
      for (var i = 0; i < selectors.length; i++) {
        var matches = d.querySelectorAll(selectors[i]);
        for (var j = 0; j < matches.length; j++) if (text(matches[j]) && visible(matches[j])) return matches[j];
      }
      return null;
    };
    titleEl = linkedinFirst(['.job-details-jobs-unified-top-card__job-title', '.jobs-unified-top-card__job-title', '.top-card-layout__title', '.topcard__title']);
    job.title = text(titleEl);
    job.company = text(linkedinFirst(['.job-details-jobs-unified-top-card__company-name', '.jobs-unified-top-card__company-name',
      '.topcard__org-name-link', '.top-card-layout__second-subline a']));
    /* the title's own link names the job even when the address doesn't: a list just opened */
    var linkedinOwn = titleEl && (titleEl.closest('a[href*="/jobs/view/"]') || q('a[href*="/jobs/view/"]', titleEl));
    if (linkedinOwn) job.url = linkedinOwn.href;
    /* a job's own page: its tab says "<title> | <company> | LinkedIn" */
    var parts = clean(d.title).replace(/^\(\d+\+?\) /, '').split(' | ');
    var tabbed = /\/jobs\/view\//.test(loc.pathname) && parts.length >= 3 ? [parts.slice(0, -2).join(' | '), parts[parts.length - 2]] : ['', ''];
    /* Anchor new layouts to Apply and its nearby title/company. */
    var linkedinPanel = null;
    var labelOf = function (el) {
      var copy = el.cloneNode(true);
      Array.prototype.forEach.call(copy.querySelectorAll('svg, img, [aria-hidden="true"]'), function (n) { n.remove(); });
      return text(copy);
    };
    /* "About the job" marks the open job when there is no Apply button (after applying, or closed) */
    var about = null;
    for (var walker = d.createTreeWalker(d.documentElement, 4), node; !about && (node = walker.nextNode());) {
      if (/^\s*about th(e|is) job\s*$/i.test(node.nodeValue) && visible(node.parentElement)) about = node.parentElement;
    }
    if (!job.title || !job.company) {
      var actions = Array.prototype.slice.call(d.querySelectorAll('button, a, [role="button"], input[type="submit"]')).concat(about || []);
      for (var a = 0; a < actions.length && !linkedinPanel; a++) {
        var action = actions[a];
        var atAbout = action === about; /* tried last: Apply is the closer anchor */
        if (!atAbout) {
          if (action.closest('[role="menu"], [role="listbox"], [role="dialog"], form[role="search"], li, [role="listitem"]') || !visible(action)) continue;
          var label = labelOf(action) || clean(action.value);
          if (!/^(easy\s+)?apply(?:\s+now|\s+on\s+(?:the\s+)?company\s+(?:site|website))?$/i.test(label) &&
              !/^(?:easy\s+)?apply\s+to\s+.+/i.test(action.getAttribute('aria-label') || '')) continue;
        }
        for (var box = action.parentElement, level = 0; box && box !== d.body && level < 20; box = box.parentElement, level++) {
          if (box.matches('li, [role="listitem"]')) break;
          var companies = Array.prototype.filter.call(box.querySelectorAll('a[href*="/company/"], a[href*="/showcase/"]'), function (el) {
            return text(el) && follows(el, action) && visible(el) && !/company (web)?site/i.test(text(el));
          });
          if (!companies.length) continue;
          var companyEl = companies[atAbout ? 0 : companies.length - 1];
          var company = text(companyEl);
          var otherCompany = companies.some(function (el) { return text(el) !== company; });
          /* the job's own link is the surest title, but on its own page the title is plain text and
             the labels under it ("Hybrid", "Full-time", the pay) are the links */
          var jobLinks = Array.prototype.filter.call(box.querySelectorAll('a[href*="/jobs/view/"]'), function (el) {
            return follows(companyEl, el) && follows(el, action) && visible(el) && labelOf(el);
          });
          var titleLink = jobLinks.filter(function (el) {
            return !/^(?:on-?site|remote|hybrid|full[- ]?time|part[- ]?time|contract|temporary|internship|volunteer)$/i.test(labelOf(el)) && !MONEY.test(labelOf(el));
          })[0];
          /* whatever else the labels say, the title is the text the tab names */
          var pieces = textsBetween(box, companyEl, action, 12, true);
          var tabTitle = tabbed[0] && !(titleLink && labelOf(titleLink) === tabbed[0]) && pieces.indexOf(tabbed[0]) >= 0;
          if (tabTitle) titleLink = null;
          /* Crossing into the result list brings in other companies: stop before a filter's Easy
             Apply label can be mistaken for a job's Apply action. From "About the job", which is
             further away, links to other jobs mean the same; another company alone doesn't, when
             the job's own link or the tab names the title. */
          if (atAbout ? jobLinks.some(function (el) { return el.pathname !== jobLinks[0].pathname; }) || (otherCompany && !titleLink && !tabTitle) : otherCompany) break;
          /* else a single heading near Apply; from "About the job", headings are other sections */
          var headings = titleLink ? [titleLink] : atAbout || tabTitle ? [] : Array.prototype.filter.call(box.querySelectorAll('h1, h2, h3, [role="heading"]'), function (el) {
            var value = text(el);
            return value && value !== company && !NOISE.test(value) &&
              !/^(jobs\b|about\b|your profile\b|similar\b|recommended\b|meet\b)/i.test(value) &&
              !el.closest('li, [role="listitem"], a[href*="/company/"]') && follows(el, action) && visible(el);
          });
          var heading = headings.length === 1 ? headings[0] : null;
          var title = heading ? labelOf(heading) : '';
          /* Some layouts render the title as plain text immediately after the company. */
          if (tabTitle) title = tabbed[0];
          if (!title && !headings.length) {
            pieces = pieces.filter(function (value) {
              return value !== company && !NOISE.test(value) && /\p{L}/u.test(value); /* not "…" or "·" */
            });
            /* not "5 days ago" or "42 applicants", but "3D Artist" is a title */
            if (pieces.length && pieces[0].length < 180 &&
              !/^(\d[\d,.]*\+?\s*(?:$|(?:applicants?|people|connections?|\w+ alumni|(?:minute|hour|day|week|month|year)s? ago)\b)|over \d|responses? managed|remote$|on-site$|hybrid$)/i.test(pieces[0])) title = pieces[0];
          }
          if (title) {
            linkedinPanel = box;
            titleEl = heading || (atAbout ? companyEl : null);
            job.title = title;
            job.company = company;
            /* the title's link, or for an address without a job number, any of the job's */
            if (titleLink || (jobLinks[0] && !/\/jobs\/view\/\d|currentJobId=\d/.test(loc.href))) job.url = (titleLink || jobLinks[0]).href;
            break;
          }
        }
      }
    }
    descEl = linkedinFirst(['#job-details', '.jobs-description__content', '.jobs-description-content__text', '.show-more-less-html__markup', '.description__text']);
    if (!descEl && about) {
      /* newer layouts: the section under "About the job" */
      for (var up = about.parentElement; up !== d.body && text(up) === text(about);) up = up.parentElement;
      if (up !== d.body) descEl = q('[data-testid="expandable-text-box"]', up) || up;
    }
    descEl = descEl || linkedinFirst(['[data-testid=expandable-text-box]']);
    var top = linkedinPanel || (titleEl && boxOf(titleEl, descEl, 4));
    /* the pay label; a title in plain text has no element to start from */
    if (top) job.salary = salaryIn(textsBetween(titleEl ? boxOf(titleEl, descEl, 4) : top, titleEl, descEl, 120));
    job.workSetup = text(linkedinFirst(['.job-details-jobs-unified-top-card__workplace-type', '.jobs-unified-top-card__workplace-type'])) ||
      (top ? setupOf(textsBetween(top, titleEl, descEl, 60)) : '');
    /* Description pay labels, including trailing currency. */
    if (!job.salary) {
      /* Find pay inside the open job even when its description has no known
         class or heading. Stop at the page boundary; reject result-card branches. */
      var anchor = linkedinPanel || titleEl;
      for (var area = anchor; area && area !== d.body && !job.salary; area = area.parentElement) {
        var blocks = area.querySelectorAll('li, p, div, span, dd, iframe');
        for (var b = 0; b < blocks.length && !job.salary; b++) {
          var block = blocks[b];
          if ((!anchor.contains(block) && !follows(anchor, block)) || block.closest('aside, nav, footer, [role="complementary"]')) continue;
          var content = text(block);
          if (block.tagName === 'IFRAME') {
            try { content = text(block.contentDocument && block.contentDocument.body); } catch (e) { /* cross-origin frame */ }
            if (!content && block.hasAttribute('srcdoc')) {
              var template = d.createElement('template');
              template.innerHTML = block.getAttribute('srcdoc');
              Array.prototype.forEach.call(template.content.querySelectorAll('script, style, noscript'), function (el) { el.remove(); });
              content = text(template.content);
            }
          }
          var pay = payIn(content);
          if (!pay || !visible(block)) continue;
          var related = false;
          for (var branch = block; branch && !branch.contains(anchor); branch = branch.parentElement) {
            if (q('a[href*="/jobs/view/"], a[href*="currentJobId="]', branch)) { related = true; break; }
          }
          if (!related) job.salary = pay;
        }
      }
    }
    /* a layout that has changed: the tab still names the job */
    if (!job.title && !job.company) {
      job.title = tabbed[0];
      job.company = tabbed[1];
    }
  } else if (/(^|\.)upwork\.com$/.test(host)) {
    /* Upwork: a job's own page (/jobs/~ID), its panel over a list (…/details/~ID) and the proposal
       form (/nx/proposals/job/~ID/apply), where the job is under "Job details", after the form's
       own headings ("Submit a proposal", "Proposal settings"). The rate is the job's ("$30.00 -
       $45.00" over "Hourly range"), read before "Terms", where the freelancer's own bid is. Upwork
       doesn't name its clients: Job.js takes a company the description gives with its website. */
    var UW_ID = /\/(?:jobs?|details|apply)\/(?:[^\/?#]*_)?(?:~|%7e)(0[0-9a-f]{11,30})(?![0-9a-z])/i;
    var UW_LABEL = /^(submit a proposal|proposal settings|job details|summary|skills and expertise|terms|additional details|cover letter|attachments?|about the client|activity on this job|preferred qualifications|view job posting|open job in a new window|apply(?: now)?|saved?(?: job)?|share|new|verified|featured(?: job)?|flag as inappropriate|this proposal requires .*|when you submit this proposal.*|(?:send (?:a proposal )?for:? )?\d+ connects|(?:available )?connects:?(?: ?\d+)?|buy connects|top \d+ skills.*|posted\b.*|.*\bago|worldwide|upwork|go back|(?:more|less)(?: about\b.*)?)$/i;
    var UW_STOP = /^(terms|your proposed terms|additional details|cover letter|about the client|activity on this job|client['’]s recent history.*|other open jobs by this client.*|similar jobs.*)$/i;
    var UW_RATE = /^(hourly(?: range)?|fixed[- ]price|(?:est(?:imated)?\.? )?budget)$/i;
    var UW_TERMS = /^(hourly(?: range)?|fixed[- ]price|(?:est(?:imated)?\.? )?budget|experience level|project length|duration)$/i;
    var uwAmount = /\$ ?\d[\d,]*(?:\.\d+)?/.source;
    var UW_MONEY = new RegExp('^(' + uwAmount + '(?: ?[-–] ?' + uwAmount + ')?)(?: ?/ ?hr)?$');
    var uwWords = function (t) { return !!t && !UW_LABEL.test(t) && /\p{L}/u.test(t); };
    var uwHeadings = function (box) {
      return Array.prototype.filter.call(box.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]'), function (el) {
        return uwWords(text(el)) && !(descEl && descEl.contains(el));
      });
    };
    /* the element whose own text matches `re` ("Terms", "About the client"), after `from` */
    var uwMarked = function (re, from) {
      for (var w = d.createTreeWalker(d.body, 4), n; (n = w.nextNode());) {
        if (re.test(clean(n.nodeValue)) && follows(from, n.parentElement)) return n.parentElement;
      }
      return null;
    };
    var uwRateOf = function (s) { var m = UW_MONEY.exec(clean(s)); return m ? m[1] : ''; };
    var uwId = (UW_ID.exec(loc.pathname) || [])[1] || '';
    /* The panel a list opens a job in, over the page and outside the list's `main`: by its class, else
       the dialog or the box with a job's description in it. The list's jobs have descriptions too, so
       without a panel only the card linking to the job in the address counts. */
    var UW_DESC = '[data-test~="Description"]';
    var uwInList = /\/details\//.test(loc.pathname);
    var uwPanel = q('[class*="slider-job-details"]') || Array.prototype.filter.call(d.querySelectorAll('[role="dialog"], [aria-modal="true"]'), function (el) {
      return q(UW_DESC, el) && !q('main', el);
    })[0] || null;
    if (!uwPanel && uwInList && q('main')) {
      var uwOutside = Array.prototype.filter.call(d.querySelectorAll(UW_DESC), function (el) { return !el.closest('main'); })[0];
      for (uwPanel = uwOutside || null; uwPanel && uwPanel.parentElement !== d.body && !q('main', uwPanel.parentElement);) uwPanel = uwPanel.parentElement;
    }
    if (!uwPanel && uwInList && uwId) {
      var uwIdOf = function (a) { return (UW_ID.exec(a.getAttribute('href')) || [])[1]; };
      var uwCard = Array.prototype.filter.call(d.querySelectorAll('a[href]'), function (a) { return uwIdOf(a) === uwId && uwWords(text(a)); })[0] || null;
      while (uwCard && uwCard.parentElement !== d.body && !Array.prototype.some.call(uwCard.parentElement.querySelectorAll('a[href]'), function (a) { return uwIdOf(a) && uwIdOf(a) !== uwId; })) {
        if (uwCard.matches('main, article, section, li')) break;
        uwCard = uwCard.parentElement;
      }
      uwPanel = uwCard;
    }
    /* the proposal form's "Job details", a heading's if there are more (a breadcrumb) */
    var uwForm = null;
    if (/\/proposals\//.test(loc.pathname)) {
      for (var uw = d.createTreeWalker(d.body, 4), uwNode; (uwNode = uw.nextNode());) {
        if (/^job details$/i.test(clean(uwNode.nodeValue)) && (!uwForm || uwNode.parentElement.closest('h1, h2, h3, h4, h5, h6, [role="heading"]'))) uwForm = uwNode.parentElement;
      }
    }
    var uwRoot = uwPanel || (uwForm ? d.body : q('main') || d.body);
    var uwStop = uwForm && uwMarked(UW_STOP, uwForm);
    if (uwForm || uwPanel || (uwId && !uwInList)) descEl = q(UW_DESC, uwRoot) || (uwPanel && q('[data-test~="JobDescription"]', uwPanel));
    if (uwForm) {
      /* the first heading after "Job details", unless words come before it: then those */
      var uwEnd = descEl || uwStop;
      var uwHead = uwHeadings(d.body).filter(function (el) { return follows(uwForm, el) && (!uwEnd || follows(el, uwEnd)); })[0];
      var uwFirst = textsBetween(d.body, uwForm, uwHead || uwEnd, 40, true).filter(uwWords);
      if (uwHead && !uwFirst.length) titleEl = uwHead;
      job.title = titleEl ? text(titleEl) : uwFirst.length && uwFirst[0].length < 300 ? uwFirst[0] : '';
    } else if (descEl) {
      /* the nearest heading before the description */
      for (var uwUp = descEl.parentElement, uwLevel = 0; uwUp && !titleEl && uwLevel < 10; uwUp = uwUp.parentElement, uwLevel++) {
        var uwBefore = uwHeadings(uwUp).filter(function (el) { return follows(el, descEl); });
        titleEl = uwBefore[uwBefore.length - 1] || null;
      }
      job.title = text(titleEl);
      /* a hidden heading adds the job's category, like the tab: "<title> - Web & Mobile Design" */
      var uwShown = titleEl ? textsBetween(uwRoot, titleEl, descEl, 1)[0] || '' : '';
      if (uwShown.length > 4 && job.title.indexOf(uwShown + ' - ') === 0) job.title = uwShown;
    } else if (uwPanel || (uwId && /^\/(?:jobs|freelance-jobs\/apply)\//.test(loc.pathname))) {
      titleEl = uwHeadings(uwRoot)[0] || null;
      job.title = text(titleEl);
    }
    /* the job's own link: the form's "View job posting", or the panel's */
    var uwLink = null;
    var uwAnchors = (uwPanel || d).querySelectorAll('a[href]');
    for (var ua = 0; ua < uwAnchors.length && !uwLink && (uwPanel || uwForm); ua++) {
      var uwA = uwAnchors[ua];
      if (UW_ID.test(uwA.getAttribute('href')) && (uwPanel || (follows(uwForm, uwA) && (!uwStop || follows(uwA, uwStop))))) uwLink = uwA;
    }
    if (!uwId && uwLink) uwId = UW_ID.exec(uwLink.getAttribute('href'))[1];
    if (uwId) job.url = 'https://www.upwork.com/jobs/~' + uwId.toLowerCase();
    if (!descEl && uwForm) {
      /* the longest text between the title and the job's link that isn't the list of its terms
         ("Hourly range", "Project length") or the line saying when it was posted */
      var uwFrom = titleEl || uwForm;
      var uwTo = uwLink && follows(uwFrom, uwLink) ? uwLink : uwStop;
      var uwLongest = 9;
      Array.prototype.forEach.call(boxOf(uwFrom, uwTo, 6).querySelectorAll('div, p, section, span'), function (el) {
        var all = clean(el.textContent);
        if (all.length <= uwLongest || !follows(uwFrom, el) || (uwTo && !follows(el, uwTo)) || (job.title && all.indexOf(job.title) === 0)) return;
        if (UW_LABEL.test(all) || /^.{0,60}\bPosted (?:[A-Z][a-z]{2,8} \d|\d|yesterday|last\b|just\b)/.test(all)) return;
        for (var w = d.createTreeWalker(el, 4), n; (n = w.nextNode());) if (UW_TERMS.test(clean(n.nodeValue))) return;
        descEl = el;
        uwLongest = all.length;
      });
    }
    /* the rate: an amount over its label ("Hourly range", "Fixed-price"), after it ("Est. budget:")
       or with it in one line; and "Remote Job" for the setup */
    var uwFrom2 = uwForm || titleEl;
    if (uwFrom2) {
      var uwBox = uwPanel || d.body;
      var uwLast = uwStop || uwMarked(UW_STOP, uwFrom2);
      /* not the description's own words, where a client may write about money */
      var uwPieces = descEl && follows(uwFrom2, descEl) ? textsBetween(uwBox, uwFrom2, descEl, 500).concat(textsBetween(uwBox, descEl, uwLast, 3000)) :
        textsBetween(uwBox, uwFrom2, uwLast, 3000);
      for (var ui = 0; ui < uwPieces.length && !job.salary; ui++) {
        var uwPiece = uwPieces[ui];
        var uwKind = '';
        var uwFound = '';
        var uwOver = /^(.+?)\s+(hourly(?: range)?|fixed[- ]price)$/i.exec(uwPiece);
        /* also a list's "Hourly: $25-$47 - Expert - …" and "Fixed-price - Expert - Est. Budget: $30" */
        var uwLabelled = /^(?:.*\s-\s)?(hourly|fixed[- ]price|(?:est(?:imated)?\.? )?budget)\s*:\s*(.*?)(?:\s+-\s+[^\d$].*)?$/i.exec(uwPiece);
        if (UW_RATE.test(uwPiece)) {
          uwKind = uwPiece;
          for (var back = Math.min(3, ui); back >= 1 && !uwFound; back--) uwFound = uwRateOf(uwPieces.slice(ui - back, ui).join(' '));
        } else if (uwOver && uwRateOf(uwOver[1])) {
          uwKind = uwOver[2];
          uwFound = uwRateOf(uwOver[1]);
        } else if (uwLabelled) {
          uwKind = uwLabelled[1];
          uwFound = uwRateOf(uwLabelled[2]);
          for (var ahead = 1; ahead <= 3 && !uwLabelled[2] && !uwFound; ahead++) uwFound = uwRateOf(uwPieces.slice(ui + 1, ui + 1 + ahead).join(' '));
        }
        if (uwFound) job.salary = uwFound.replace(/(\d)\.00(?!\d)/g, '$1') + (/^hourly/i.test(uwKind) ? ' /hr' : ' fixed price');
      }
      for (var uj = 0; uj < uwPieces.length && !job.workSetup; uj++) {
        if (/^(remote|on-?site|hybrid)(?: job| work)?$/i.test(uwPieces[uj])) job.workSetup = uwPieces[uj];
      }
    }
    /* a public job page's tab: "<title> - Freelance Job in <category> - … - Upwork"; signed in,
       "<title> - <category>" */
    var uwNamed = /^(.*?)\s+-\s+Freelance Job in\b/i.exec(meta('og:title') || d.title) ||
      (/^\/jobs\//.test(loc.pathname) && uwId ? /^(.+)\s+-\s+[^-]+$/.exec(clean(d.title)) : null);
    if (uwNamed && uwWords(uwNamed[1])) fb.title = uwNamed[1];
  } else if (platform === 'greenhouse') {
    /* the posting, with its form under it; older boards have #header and #content */
    titleEl = first(['.job__title h1', 'h1.app-title']);
    job.location = text(first(['.job__location', '#header .location']));
    job.company = text(first(['.company-name'])).replace(/^at\s+/i, '');
    descEls = all('.job__description, #content');
    /* "Annual Base Salary Range:", then "$125,000", "$165,000" and "USD" */
    var range = first(['.pay-range']);
    if (range) {
      var bdis = Array.prototype.map.call(range.querySelectorAll('bdi'), text);
      var isSum = function (s) { return /\d/.test(s); };
      var per = text(first(['.body--medium'], range) || first(['.title'], range.parentElement));
      job.salary = (bdis.some(isSum) ? bdis.filter(isSum).join(' - ') + ' ' + bdis.filter(function (s) { return !isSum(s); }).join(' ') : text(range)) +
        (/hour/i.test(per) ? ' /hr' : /annual|year/i.test(per) ? ' /yr' : '');
    }
  } else if (platform === 'lever') {
    /* the same heading over the posting and over its form (/apply) */
    titleEl = first(['.posting-headline h2', '.posting-header h2']);
    job.location = text(first(['.posting-categories .location']));
    job.workType = text(first(['.posting-categories .commitment'])).replace(/\s*\/$/, '');
    job.workSetup = text(first(['.posting-categories .workplaceTypes']));
    job.salary = payIn(text(first(['[data-qa="salary-range"]'])));
    descEls = all('[data-qa="job-description"], [data-qa="posting-requirements"], [data-qa="salary-range"], [data-qa="closing-description"]');
  } else if (platform === 'ashbyhq') {
    titleEl = first(['.ashby-job-posting-heading']);
    var pane = q('.ashby-job-posting-left-pane');
    job.location = labelled(/^locations?$/i, pane);
    job.workType = labelled(/^employment type$/i, pane);
    job.workSetup = labelled(/^location type$/i, pane);
    descEls = all('.ashby-job-posting-description');
  } else if (platform === 'workable') {
    titleEl = first(['[data-ui="job-title"]']);
    job.location = text(first(['[data-ui="job-location"]'])).replace(/,(?=\S)/g, ', ');
    job.workType = text(first(['[data-ui="job-type"]']));
    job.workSetup = text(first(['[data-ui="job-workplace"]']));
    descEls = all('[data-ui="job-description"], [data-ui="job-requirements"], [data-ui="job-benefits"]');
  } else if (platform === 'smartrecruiters') {
    titleEl = props('title')[0] || first(['h1.job-title']);
    var srPlace = q('spl-job-location');
    if (srPlace) {
      job.location = clean(srPlace.getAttribute('formattedaddress'));
      job.workSetup = clean(srPlace.getAttribute('workplacetype')).replace(/_/g, '-');
    }
  } else if (/^myworkday/.test(platform)) {
    var wd = function (name) { return first(['[data-automation-id="' + name + '"]']); };
    var wdField = function (name) { var el = wd(name); return text(el && (first(['dd'], el) || el)); };
    titleEl = wd('jobPostingHeader') || wd('jobTitleHeading'); /* the posting's; its form's */
    job.location = wdField('locations');
    job.workType = wdField('time');
    job.workSetup = wdField('remoteType');
    descEls = all('[data-automation-id="jobPostingDescription"]');
  } else if (platform === 'kalibrr') {
    titleEl = props('title')[0] || null;
    if (clicked && !(item && item.contains(clicked))) {
      /* a list, or similar jobs under a posting, where every card has an Apply: the clicked one's card
         is the largest box around the button whose links are all to one job */
      var jobIdOf = function (a) { return (/\/jobs\/(\d+)/.exec(a.getAttribute('href')) || [])[1]; };
      var card = null;
      for (var up2 = clicked; up2 && up2 !== d.body && !(item && up2.contains(item)); up2 = up2.parentElement) {
        var ids = Array.prototype.map.call(up2.querySelectorAll('a[href*="/jobs/"]'), jobIdOf).filter(Boolean);
        if (ids.some(function (x) { return x !== ids[0]; })) break;
        if (ids.length) card = up2;
      }
      var links = card ? Array.prototype.slice.call(card.querySelectorAll('a[href*="/c/"]')).filter(text) : [];
      var cardTitle = links.filter(function (a) { return jobIdOf(a) && !/^view\b/i.test(text(a)); })[0];
      if (cardTitle && jobIdOf(cardTitle) !== (/\/jobs\/(\d+)/.exec(loc.pathname) || [])[1]) {
        titleEl = cardTitle;
        item = null; /* not the posting's data */
        job.url = titleEl.href;
        var owner = links.filter(function (a) { return !jobIdOf(a) && follows(titleEl, a); })[0];
        job.company = text(owner);
        /* then the place and the pay, in pieces: "₱30,000.00", "- ₱80,000.00", "/ month" */
        var bits = textsBetween(card, owner || titleEl, clicked, 30);
        if (bits.length && !/\d|salary/i.test(bits[0])) job.location = bits[0];
        for (var pb = 0; pb < bits.length && !job.salary; pb++) {
          if (!MONEY.test(bits[pb])) continue;
          job.salary = bits[pb];
          while (/^(?:[-–]|\/)/.test(bits[++pb] || '')) job.salary += ' ' + bits[pb];
          job.salary = job.salary.replace(/\.00\b/g, '');
        }
      }
    }
  } else if (platform === 'onlinejobs') {
    /* it doesn't say who the employer is */
    titleEl = first(['.job__title']);
    job.salary = labelled(/^(?:wage|salary)\b/i);
    job.workType = labelled(/^type of work$/i);
    descEls = all('#job-description');
  } else if (platform === 'bossjob') {
    /* a job's page, or the job open beside a list, whose link there is the marked one */
    titleEl = first(['#job-title', '#job-pane-title']);
    if (titleEl) {
      var bjTexts = textsBetween(titleEl.closest('section') || titleEl.parentElement, titleEl, null, 40, true);
      job.company = bjTexts[0]; /* a hidden note about its badge follows in the same line */
      job.salary = salaryIn(bjTexts);
      var bjPer = bjTexts[bjTexts.indexOf(job.salary) + 1]; /* "Monthly" beside "₱40K" */
      if (job.salary && /^(?:hourly|daily|weekly|yearly|annually)$/i.test(bjPer)) job.salary += { h: ' /hr', d: ' a day', w: ' a week', y: ' /yr', a: ' /yr' }[bjPer.charAt(0).toLowerCase()];
      for (var bt = 0; bt < bjTexts.length && !job.workSetup; bt++) {
        var spot = /^(on-?site|hybrid|remote)(?: - (.+))?$/i.exec(bjTexts[bt]); /* "On-site - Makati" */
        if (spot) { job.workSetup = spot[1]; job.location = spot[2]; }
      }
      descEls = all('section[aria-labelledby="job-description"] > :not(:first-child)');
      var opened = !onJob && q('a[data-selected="true"][href*="/job/"]');
      if (opened) job.url = opened.href;
    }
  } else if (platform === 'glassdoor') {
    /* a job's page, or the job open beside a list: its ID is in its heading's */
    titleEl = first(['h1[id^="jd-job-title"]', '[class*="JobDetails_jobDetailsHeader"] h1']);
    for (var jd = titleEl; jd && !q('[class*="JobDetails_jobDescription"]', jd);) jd = jd.parentElement;
    if (titleEl) {
      job.company = text(first(['[data-test="employer-name"]', '[class*="EmployerProfile_employerNameHeading"]', '[class*="EmployerProfile_employerName"]'], jd || d)).replace(/\s+\d\.\d\s*★?$/, '');
      job.location = text(first(['[data-test="location"]'], jd || d));
      job.salary = text(first(['[data-test="detailSalary"]', '[class*="SalaryEstimate_salaryRange"]'], jd || d));
      if (/glassdoor est/i.test(job.salary)) job.salary = ''; /* its own guess, not the job's pay */
      descEls = all('[class*="JobDetails_jobDescription"]', jd || d);
      var gdId = (/(\d{6,})/.exec(titleEl.id) || [])[1];
      if (gdId) job.url = loc.protocol + '//' + loc.host + (onJob ? loc.pathname : '/job-listing/j') + '?jl=' + gdId;
    }
  }
  if (platform) {
    job.title = text(titleEl);
    /* a layout that has changed: a job's page still has the title as its heading */
    if (!job.title && onJob) {
      var h1 = text(first(['h1']));
      if (!/^(?:apply|application|submit|thank|sign |log ?in|create |my |personal |contact)/i.test(h1)) job.title = h1;
    }
    /* a list: what was read is some other job's on it */
    if (!job.title) {
      job.location = job.workType = job.workSetup = job.salary = '';
      descEls = [];
    }
    /* these name the company in the tab's title, others in their data */
    if (!job.company && /^(greenhouse|lever|ashbyhq|workable)$/.test(platform)) job.company = restOfTab(job.title);
    if (!job.company && onJob) {
      var mark = q('a.logo img[alt], .logo img[alt], .main-header-logo img[alt]');
      if (mark) job.company = clean(mark.getAttribute('alt')).replace(/\s*\blogo$/i, '');
    }
  }

  /* schema.org JobPosting (JSON-LD): most company career pages and ATSs have it */
  var postings = [];
  var collect = function (o, depth) {
    if (!o || typeof o !== 'object' || depth > 5) return;
    if (Array.isArray(o)) return o.forEach(function (x) { collect(x, depth + 1); });
    var type = o['@type'];
    if (type === 'JobPosting' || (Array.isArray(type) && type.indexOf('JobPosting') >= 0)) return postings.push(o);
    collect(o['@graph'], depth + 1);
    collect(o.mainEntity, depth + 1);
  };
  var scripts = d.querySelectorAll('script[type="application/ld+json"]');
  for (var s = 0; s < scripts.length; s++) {
    try { collect(JSON.parse(scripts[s].textContent), 0); } catch (e) { /* skip broken JSON */ }
  }
  /* several jobs' data: the one the page is about, if its heading or the tab says which */
  var ld = postings.length < 2 ? postings[0] || null : postings.filter(function (p) {
    return job.title ? sameTitle(p.title, job.title) : sameTitle(p.title, text(q('h1'))) || sameTitle(p.title, d.title);
  })[0] || null;
  /* on JobStreet it can be left over from the job opened before, as on the platforms with a list
     beside the open job (Bossjob's has the kind of job for a title) */
  if (seek && ld && job.title && ld.title && clean(ld.title).toLowerCase() !== job.title.toLowerCase()) ld = null;
  if (platform && platform !== 'bossjob' && ld && job.title && ld.title && !sameTitle(ld.title, job.title)) ld = null;
  if (!ld && item && (platform || !isBoard)) {
    /* the same data written into the page (itemprop) */
    var org0 = props('hiringOrganization')[0];
    var pay0 = props('baseSalary')[0];
    ld = {
      title: valueOf(props('title')[0] || props('name')[0]),
      hiringOrganization: { name: within(org0, 'name') || valueOf(org0).slice(0, 100) },
      jobLocation: { address: { addressLocality: within(props('jobLocation')[0], 'addressLocality'), addressRegion: within(props('jobLocation')[0], 'addressRegion') } },
      jobLocationType: valueOf(props('jobLocationType')[0]),
      employmentType: valueOf(props('employmentType')[0]),
    };
    if (pay0 && (within(pay0, 'minValue') || within(pay0, 'maxValue'))) {
      ld.baseSalary = { currency: within(pay0, 'currency') || valueOf(props('salaryCurrency')[0]),
        value: { minValue: within(pay0, 'minValue'), maxValue: within(pay0, 'maxValue'), unitText: within(pay0, 'unitText') } };
    } else if (pay0 && !job.salary) {
      job.salary = salaryIn([valueOf(pay0)]);
    }
    if (!descEl && !descEls.length) {
      descEls = props('description').concat(props('responsibilities'), props('qualifications')).filter(function (el, i, every) {
        return text(el) && !every.some(function (x, n) { return x !== el ? x.contains(el) : n < i; });
      });
    }
  }
  /* Ashby's data has the exact pay; its label has the zone too: "US Remote", "$240K – $320K • Offers Equity" */
  if (platform === 'ashbyhq' && job.title && !(ld && ld.baseSalary)) job.salary = salaryIn(all('.ashby-job-posting-left-pane li span, .ashby-job-posting-left-pane p').map(text));
  if (/^myworkday/.test(platform) && job.title) {
    /* it shows the company only as a logo: the name in its data, without the number before it ("2100
       Acme Corp"), else the employer's part of the address */
    var employer = host.split('.')[0];
    if (/^wd\d/.test(employer)) employer = (/\/recruiting\/([^\/]+)/.exec(loc.pathname) || [])[1] || '';
    job.company = clean(ld && ld.hiringOrganization && ld.hiringOrganization.name).replace(/^\d+\s+/, '') ||
      employer.replace(/[_-]+/g, ' ').replace(/(^| )[a-z]/g, function (c) { return c.toUpperCase(); });
  }
  if (ld) {
    var org = Array.isArray(ld.hiringOrganization) ? ld.hiringOrganization[0] : ld.hiringOrganization;
    var place = Array.isArray(ld.jobLocation) ? ld.jobLocation[0] : ld.jobLocation;
    job.posting = {
      title: ld.title || ld.name,
      hiringOrganization: org && typeof org === 'object' ? { name: org.name } : org,
      baseSalary: ld.baseSalary,
      estimatedSalary: ld.estimatedSalary,
      jobLocation: place && place.address ? { address: { addressLocality: place.address.addressLocality, addressRegion: place.address.addressRegion } } : undefined,
      jobLocationType: ld.jobLocationType,
      employmentType: ld.employmentType,
    };
  }

  /* last resort for career pages; job boards' generic titles are search pages, not jobs, and so are
     those of a platform's list */
  if (!isBoard && onJob) {
    fb.title = fb.title || meta('og:title') || text(q('h1')) || clean(d.title);
    fb.company = fb.company || meta('og:site_name');
  }
  job.fallback = fb;

  if (!descEls.length && descEl) descEls = [descEl];
  var desc = descEls.map(function (el, i) {
    /* a later part with the heading over it ("Minimum Qualifications") */
    var over = i && el.previousElementSibling && /^H[2-6]$/.test(el.previousElementSibling.nodeName) ? text(el.previousElementSibling) + '\n' : '';
    return over + (el.innerText || el.textContent || '');
  }).join('\n\n');
  if (!desc && ld && ld.description) {
    desc = String(ld.description);
    if (/&lt;\/?(?:p|div|li|ul|br|h\d|strong)\b/i.test(desc)) desc = desc.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); /* tags written as text */
    desc = desc.replace(/<\/(p|li|div|h\d)>|<br[^>]*>/gi, '\n').replace(/<[^>]+>|&nbsp;/g, ' ');
  }
  if (descEls.length) {
    /* not its "Summary" or "About the job" label, or the "more" button of a description cut short */
    var toggles = descEls[descEls.length - 1].querySelectorAll('button, [role="button"]');
    var toggle = toggles.length ? text(toggles[toggles.length - 1]) : '';
    desc = desc.replace(/^\s*(?:summary|about th(?:e|is) job)[^\S\n]*\n/i, '');
    /* what Upwork adds to that button for screen readers: "More/Less about <title>" */
    desc = desc.replace(/(?:\s+(?:more|less))?\s*\bMore\/Less about\b[^\n]*\s*$/i, '').replace(/\s+(?:more|less)\s*, about ["“][^\n]*\s*$/i, '');
    if (/^(?:… ?)?(?:show |see |read )?(?:more|less)$/i.test(toggle)) desc = desc.replace(/\s*(?:… ?)?\b(?:show |see |read )?(?:more|less)\s*$/i, '');
  }
  /* the posting's own text, kept with the job to read later (Job.js tidies and caps it) */
  if (desc) job.description = desc.slice(0, 40000);
  job.emails = (desc.match(/[A-Z0-9._%+-]+@[A-Z0-9-]+(\.[A-Z0-9-]+)*\.[A-Z]{2,24}/gi) || []).slice(0, 5);
  /* Neither the page's salary field nor its data states one (an estimate doesn't count): a labelled
     salary in this job's description */
  if (!/\d/.test(JSON.stringify([job.salary, ld && ld.baseSalary]))) job.salary = payIn(clean(desc)) || job.salary;
  /* and a labelled line such as "Work Set-up: Hybrid", read to the end of its line (Job.js turns it
     into On-site, Remote or Hybrid) */
  var setup = /\b(?:work(?:ing)?|job)[ -]?(?:set[ -]?up|arrangement|setting|mode|model|type)\s*(?:\([^)]*\))?\s*[:=–-]\s*([^.;|\n]{2,60})/i.exec(desc.replace(/[^\S\n]+/g, ' '));
  if (setup) job.setupNote = setup[1];
  /* and the lines that mention a setup, for one said outright such as "full onsite" (Job.js decides) */
  var said = desc.split(/[.;!?\n|•]+/).filter(function (s) { return /\b(?:on[ -]?site|remote(?:ly)?|hybrid|wfh|work[ -]from[ -]home)\b/i.test(s); });
  if (said.length) job.setupText = said.map(clean).join('\n').slice(0, 600);

  Object.keys(job).forEach(function (key) {
    var v = job[key];
    if (v === '' || v == null || (Array.isArray(v) && !v.length)) delete job[key];
  });
  return job;
}
