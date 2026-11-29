/**
 * Job Tracker extension: made-up jobs for trying out the table.
 *
 * Used by the "Add 50 dummy jobs" button, which the page shows only when it is
 * opened as app.html?dev. They are saved like any other job, so each carries the
 * note JT_DUMMY_NOTE: search for it to find them all again.
 */
var JT_DUMMY_NOTE = 'Dummy job';

function jtDummyJobs(count) {
  var companies = ['Acme', 'Contoso', 'Northwind', 'Fabrikam', 'Initech', 'Globex', 'Umbrella', 'Hooli', 'Vandelay', 'Wonka'];
  var kinds = ['Labs', 'Systems', 'Digital', 'Analytics', 'Solutions'];
  var titles = ['Frontend Developer', 'Backend Developer', 'Full Stack Developer', 'AI Engineer', 'Data Analyst', 'QA Engineer',
    'Mobile Developer', 'DevOps Engineer', 'Product Designer', 'Technical Support Specialist', 'Senior Software Engineer'];
  var sources = ['Jobstreet', 'Indeed', 'LinkedIn', 'Company website'];
  var salaries = ['₱30,000 – ₱40,000', '₱50,000 – ₱60,000', '', '₱80,000 – ₱100,000', '₱45,000', '$5 per hour', ''];
  var people = ['', '', 'Ms. Reyes', 'Mr. Santos', ''];
  var batch = Date.now().toString(36); /* new links every time, so no batch counts as a duplicate of another */
  var day = function (offset) {
    var d = new Date();
    d.setDate(d.getDate() + offset);
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(function (n) { return String(n).padStart(2, '0'); }).join('-');
  };
  var pick = function (list, i) { return list[i % list.length]; };

  return Array.from({ length: count }, function (_, i) {
    var status = pick(JT_STATUSES, i);
    var person = pick(people, i);
    return {
      company: pick(companies, i) + ' ' + pick(kinds, Math.floor(i / companies.length)),
      title: pick(titles, i),
      source: pick(sources, i),
      link: 'https://example.com/jobs/dummy-' + batch + '-' + (i + 1),
      salary: pick(salaries, i),
      dateApplied: day(-(i % 45)),
      status: status,
      contactPerson: person,
      contactEmail: person ? 'careers@example.com' : '',
      interviewDate: status === 'Interview scheduled' ? day(1 + (i % 14)) : '',
      notes: JT_DUMMY_NOTE,
      workSetup: pick(['On-site', 'Hybrid', 'Remote', ''], i),
    };
  });
}
