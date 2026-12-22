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
 *  - Any site: schema.org JobPosting data (JSON-LD), which most company career
 *    pages and applicant-tracking systems publish.
 * When none of these gives a salary, a labelled one in the job description is used
 * ("Salary:", "Salary range:", "Pay:", "Compensation:", ...; see payIn).
 */
function trackJobBookmarklet_(clicked) {
  var d = document;
  var loc = window.location;
  var host = loc.hostname.toLowerCase().replace(/^www\./, '');
  var isBoard = /(^|\.)(jobstreet|jobsdb|seek|indeed|linkedin|glassdoor|upwork)\./.test(host);
  var MONEY = /(₱|PHP|Php|\bP(?=\d{1,3},\d{3})|\$|USD|SGD|RM|MYR|Rp|IDR|HKD|฿|THB|AUD|NZD|€|EUR|£|GBP|₹|INR|¥)\s?\d/;
  var NOISE = /^([\d.,\s★☆()]+|.*out of 5.*|.*\breviews?\b.*|-?\s*job post|new|hiring|urgently hiring|actively hiring|easy apply|apply( now)?( on company site)?|save|saved|share|report( job)?|follow|view all jobs|verified)$/i;

  var clean = function (s) { return String(s == null ? '' : s).replace(/[\s​]+/g, ' ').trim(); };
  var text = function (el) { return el ? clean(el.innerText || el.textContent) : ''; };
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
        if (p.hidden || p.getAttribute('aria-hidden') === 'true') return false;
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
          /* the job's own link is the surest title */
          var jobLinks = Array.prototype.filter.call(box.querySelectorAll('a[href*="/jobs/view/"]'), function (el) {
            return follows(companyEl, el) && follows(el, action) && visible(el) && labelOf(el);
          });
          var titleLink = jobLinks[0];
          /* Crossing into the result list brings in other companies: stop before a filter's Easy
             Apply label can be mistaken for a job's Apply action. From "About the job", which is
             further away, links to other jobs mean the same; another company alone doesn't, when
             the job's own link names the title. */
          if (atAbout ? jobLinks.some(function (el) { return el.pathname !== titleLink.pathname; }) || (otherCompany && !titleLink) : otherCompany) break;
          /* else a single heading near Apply; from "About the job", headings are other sections */
          var headings = titleLink ? [titleLink] : atAbout ? [] : Array.prototype.filter.call(box.querySelectorAll('h1, h2, h3, [role="heading"]'), function (el) {
            var value = text(el);
            return value && value !== company && !NOISE.test(value) &&
              !/^(jobs\b|about\b|your profile\b|similar\b|recommended\b|meet\b)/i.test(value) &&
              !el.closest('li, [role="listitem"], a[href*="/company/"]') && follows(el, action) && visible(el);
          });
          var heading = headings.length === 1 ? headings[0] : null;
          var title = heading ? labelOf(heading) : '';
          /* Some layouts render the title as plain text immediately after the company. */
          if (!title && !headings.length) {
            var pieces = textsBetween(box, companyEl, action, 12, true).filter(function (value) {
              return value !== company && !NOISE.test(value) && /\p{L}/u.test(value); /* not "…" or "·" */
            });
            if (pieces.length && pieces[0].length < 180 && !/^(\d|responses? managed|remote$|on-site$|hybrid$)/i.test(pieces[0])) title = pieces[0];
          }
          if (title) {
            linkedinPanel = box;
            titleEl = heading || (atAbout ? companyEl : null);
            job.title = title;
            job.company = company;
            /* a page address without a job number: use the title's link */
            if (titleLink && !/\/jobs\/view\/\d|currentJobId=\d/.test(loc.href)) job.url = titleLink.href;
            break;
          }
        }
      }
    }
    descEl = linkedinFirst(['#job-details', '.jobs-description__content', '.jobs-description-content__text', '.show-more-less-html__markup', '.description__text']);
    if (!descEl && about) {
      /* newer layouts: the section under "About the job" */
      for (var up = about.parentElement; up !== d.body && text(up) === text(about);) up = up.parentElement;
      if (up !== d.body) descEl = up;
    }
    descEl = descEl || linkedinFirst(['[data-testid=expandable-text-box]']);
    if (titleEl) job.salary = salaryIn(textsBetween(boxOf(titleEl, descEl, 4), titleEl, descEl, 120));
    var top = linkedinPanel || (titleEl && boxOf(titleEl, descEl, 4));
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
    var parts = d.title.replace(/^\(\d+\+?\)\s*/, '').split(' | ');
    if (/\/jobs\/view\//.test(loc.pathname) && parts.length >= 3) { fb.title = parts[0]; fb.company = parts[1]; }
  } else if (/(^|\.)upwork\.com$/.test(host)) {
    /* Upwork: a job's own page (/jobs/~ID), its panel over a list (…/details/~ID) and the proposal
       form (/nx/proposals/job/~ID/apply), where the job is under "Job details", after the form's
       own headings ("Submit a proposal", "Proposal settings"). The rate is the job's ("$30.00 -
       $45.00" over "Hourly range"), read before "Terms", where the freelancer's own bid is. Upwork
       doesn't name its clients: Job.js takes a company the description gives with its website. */
    var UW_ID = /\/(?:jobs?|details|apply)\/(?:[^\/?#]*_)?(?:~|%7e)(0[0-9a-f]{11,30})(?![0-9a-z])/i;
    var UW_LABEL = /^(submit a proposal|proposal settings|job details|summary|skills and expertise|terms|additional details|cover letter|attachments?|about the client|activity on this job|preferred qualifications|view job posting|open job in a new window|apply now|save job|flag as inappropriate|.*\bconnects\b.*|top \d+ skills.*|posted\b.*|.*\bago|worldwide|upwork|more|less)$/i;
    var UW_STOP = /^(terms|your proposed terms|additional details|cover letter|about the client|activity on this job|client['’]s recent history.*|other open jobs by this client.*|similar jobs.*)$/i;
    var UW_RATE = /^(hourly(?: range)?|fixed[- ]price|(?:est(?:imated)?\.? )?budget)$/i;
    var UW_TERMS = /^(hourly(?: range)?|fixed[- ]price|(?:est(?:imated)?\.? )?budget|experience level|project length|duration)$/i;
    var uwAmount = /\$ ?\d[\d,]*(?:\.\d+)?/.source;
    var UW_MONEY = new RegExp('^(' + uwAmount + '(?: ?[-–] ?' + uwAmount + ')?)(?: ?/ ?hr)?$');
    var uwWords = function (t) { return !!t && !UW_LABEL.test(t) && !NOISE.test(t) && /\p{L}/u.test(t); };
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
    var uwPanel = q('[class*="slider-job-details"]');
    /* the proposal form's "Job details", a heading's if there are more (a breadcrumb) */
    var uwForm = null;
    if (/\/proposals\//.test(loc.pathname)) {
      for (var uw = d.createTreeWalker(d.body, 4), uwNode; (uwNode = uw.nextNode());) {
        if (/^job details$/i.test(clean(uwNode.nodeValue)) && (!uwForm || uwNode.parentElement.closest('h1, h2, h3, h4, h5, h6, [role="heading"]'))) uwForm = uwNode.parentElement;
      }
    }
    var uwRoot = uwPanel || (uwForm ? d.body : q('main') || d.body);
    var uwStop = uwForm && uwMarked(UW_STOP, uwForm);
    if (uwForm || uwPanel || uwId) descEl = q('[data-test~="Description"]', uwRoot);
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
         ("Hourly range", "Project length") */
      var uwFrom = titleEl || uwForm;
      var uwTo = uwLink && follows(uwFrom, uwLink) ? uwLink : uwStop;
      var uwLongest = 80;
      Array.prototype.forEach.call(boxOf(uwFrom, uwTo, 6).querySelectorAll('div, p, section, span'), function (el) {
        var all = clean(el.textContent);
        if (all.length <= uwLongest || !follows(uwFrom, el) || (uwTo && !follows(el, uwTo)) || (job.title && all.indexOf(job.title) === 0)) return;
        for (var w = d.createTreeWalker(el, 4), n; (n = w.nextNode());) if (UW_TERMS.test(clean(n.nodeValue))) return;
        descEl = el;
        uwLongest = all.length;
      });
    }
    /* the rate: an amount over its label ("Hourly range", "Fixed-price"), after it ("Est. budget:")
       or with it in one line; and "Remote Job" for the setup */
    var uwFrom2 = uwForm || titleEl;
    if (uwFrom2) {
      var uwPieces = textsBetween(uwPanel || d.body, uwFrom2, uwStop || uwMarked(UW_STOP, uwFrom2), 3000);
      for (var ui = 0; ui < uwPieces.length && !job.salary; ui++) {
        var uwPiece = uwPieces[ui];
        var uwKind = '';
        var uwFound = '';
        var uwOver = /^(.+?)\s+(hourly(?: range)?|fixed[- ]price)$/i.exec(uwPiece);
        var uwLabelled = /^(hourly|fixed[- ]price|(?:est(?:imated)?\.? )?budget)\s*:\s*(.*)$/i.exec(uwPiece);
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
    /* a public job page's tab: "<title> - Freelance Job in <category> - … - Upwork" */
    var uwNamed = /^(.*?)\s+-\s+Freelance Job in\b/i.exec(meta('og:title') || d.title);
    if (uwNamed) fb.title = uwNamed[1];
  }

  /* schema.org JobPosting (JSON-LD): most company career pages and ATSs have it */
  var find = function (o, depth) {
    if (!o || typeof o !== 'object' || depth > 5) return null;
    if (Array.isArray(o)) {
      for (var i = 0; i < o.length; i++) { var hit = find(o[i], depth + 1); if (hit) return hit; }
      return null;
    }
    var type = o['@type'];
    if (type === 'JobPosting' || (Array.isArray(type) && type.indexOf('JobPosting') >= 0)) return o;
    return find(o['@graph'], depth + 1) || find(o.mainEntity, depth + 1);
  };
  var ld = null;
  var scripts = d.querySelectorAll('script[type="application/ld+json"]');
  for (var s = 0; s < scripts.length && !ld; s++) {
    try { ld = find(JSON.parse(scripts[s].textContent), 0); } catch (e) { /* skip broken JSON */ }
  }
  /* on JobStreet it can be left over from the job opened before */
  if (seek && ld && job.title && ld.title && clean(ld.title).toLowerCase() !== job.title.toLowerCase()) ld = null;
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

  /* last resort for career pages; job boards' generic titles are search pages, not jobs */
  if (!isBoard) {
    fb.title = fb.title || meta('og:title') || text(q('h1')) || clean(d.title);
    fb.company = fb.company || meta('og:site_name');
  }
  job.fallback = fb;

  var desc = descEl ? (descEl.innerText || descEl.textContent || '') :
    (ld && ld.description ? String(ld.description).replace(/<\/(p|li|div|h\d)>|<br[^>]*>/gi, '\n').replace(/<[^>]+>|&nbsp;/g, ' ') : '');
  if (descEl) {
    /* not its "Summary" label, or the "more" button of a description cut short */
    var toggles = descEl.querySelectorAll('button, [role="button"]');
    var toggle = toggles.length ? text(toggles[toggles.length - 1]) : '';
    desc = desc.replace(/^\s*summary[^\S\n]*\n/i, '');
    if (/^(?:show |see |read )?(?:more|less)$/i.test(toggle)) desc = desc.replace(/\s*\b(?:show |see |read )?(?:more|less)\s*$/i, '');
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
