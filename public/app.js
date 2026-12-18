let templates = {};
let savedScenarios = [];
let elasticityChart = null;
let breakEvenChart = null;

function showMsg(id, text) {
  document.getElementById('errorBox').style.display = 'none';
  document.getElementById('successBox').style.display = 'none';
  if (!text) return;
  const el = document.getElementById(id);
  el.innerHTML = text;
  el.style.display = 'block';
}

function showTab(name) {
  ['estimator', 'compare', 'rules'].forEach((t) => {
    document.getElementById('tab' + t[0].toUpperCase() + t.slice(1)).classList.toggle('hidden', t !== name);
    document.getElementById('tabBtn' + t[0].toUpperCase() + t.slice(1)).classList.toggle('active', t === name);
  });
  if (name === 'compare') loadSavedScenarios();
}

function buildTrafficInputs(values) {
  const box = document.getElementById('trafficInputs');
  box.innerHTML = '';
  for (let h = 0; h < 24; h++) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `<label style="font-size:0.72rem;text-align:center">${h}:00</label>
      <input type="number" min="0" id="hr_${h}" value="${values[h] ?? 10}" />`;
    box.appendChild(wrap);
  }
}

function applyTemplate(key) {
  const t = templates[key];
  if (!t) return;
  document.getElementById('users').value = t.users;
  document.getElementById('storageGb').value = t.storageGb;
  document.getElementById('dataOutGb').value = t.dataOutGb;
  document.getElementById('vmSize').value = t.vmSize;
  document.getElementById('osControl').checked = t.osControl;
  document.getElementById('dataOnCampus').checked = t.dataOnCampus;
  document.getElementById('sharedOrg').checked = t.sharedOrg;
  document.getElementById('scenarioName').value = t.label;
  buildTrafficInputs(t.traffic);
}

function readForm() {
  const traffic = [];
  for (let h = 0; h < 24; h++) traffic.push(Number(document.getElementById(`hr_${h}`).value));
  return {
    name: document.getElementById('scenarioName').value,
    users: Number(document.getElementById('users').value),
    storageGb: Number(document.getElementById('storageGb').value),
    dataOutGb: Number(document.getElementById('dataOutGb').value),
    vmSize: document.getElementById('vmSize').value,
    osControl: document.getElementById('osControl').checked,
    dataOnCampus: document.getElementById('dataOnCampus').checked,
    sharedOrg: document.getElementById('sharedOrg').checked,
    traffic
  };
}

function populateFormFromInput(inp, name) {
  if (name) document.getElementById('scenarioName').value = name;
  document.getElementById('users').value = inp.users;
  document.getElementById('storageGb').value = inp.storageGb;
  document.getElementById('dataOutGb').value = inp.dataOutGb;
  document.getElementById('vmSize').value = inp.vmSize || 'medium';
  document.getElementById('osControl').checked = !!inp.osControl;
  document.getElementById('dataOnCampus').checked = !!inp.dataOnCampus;
  document.getElementById('sharedOrg').checked = !!inp.sharedOrg;
  buildTrafficInputs(inp.traffic);
}

function renderResult(data) {
  document.getElementById('resultsArea').classList.remove('hidden');
  document.getElementById('recService').textContent = data.recommendation.serviceModel;
  document.getElementById('recServiceReason').textContent = data.recommendation.serviceReason;
  document.getElementById('recDeploy').textContent = data.recommendation.deploymentModel;
  document.getElementById('recDeployReason').textContent = data.recommendation.deploymentReason;

  // Cost table
  const tbody = document.getElementById('costTableBody');
  const rows = Object.values(data.costs);
  const minTotal = Math.min(...rows.map((r) => r.total));
  tbody.innerHTML = rows.map((r) => `
    <tr style="${r.total === minTotal ? 'background:#ecfdf5;font-weight:700' : ''}">
      <td>${r.label} ${r.total === minTotal ? '★ Cheapest' : ''}</td>
      <td>₹${r.compute.toLocaleString('en-IN')}</td>
      <td>₹${r.storage.toLocaleString('en-IN')}</td>
      <td>₹${r.transfer.toLocaleString('en-IN')}</td>
      <td>₹${r.total.toLocaleString('en-IN')}</td>
    </tr>
  `).join('');

  const m = data.mixedPlan;
  document.getElementById('mixedNote').textContent =
    `Optimal Mixed Plan: ${m.reservedInstances} Reserved base instance(s) + up to ${m.maxOnDemandBurst} On-Demand burst instance(s) = ₹${m.total.toLocaleString('en-IN')}/month.`;

  // Elasticity KPIs
  const el = data.elasticity;
  document.getElementById('kpiFixed').textContent = `${el.fixedInstances} VMs`;
  document.getElementById('kpiWaste').textContent = `${el.overProvisionWastePct}%`;
  document.getElementById('kpiSaved').textContent = `₹${el.moneySavedByScaling.toLocaleString('en-IN')}`;
  document.getElementById('kpiBreach').textContent =
    el.slaBreachHours.length ? el.slaBreachHours.map((h) => `${h}:00`).join(', ') : 'None (0)';

  // Elasticity Chart
  if (elasticityChart) elasticityChart.destroy();
  elasticityChart = new Chart(document.getElementById('elasticityChart'), {
    type: 'line',
    data: {
      labels: el.hours.map((h) => `${h}:00`),
      datasets: [
        { label: 'Instances Needed', data: el.needed, borderColor: '#2563eb', backgroundColor: 'rgba(37,99,235,0.1)', fill: true, stepped: true },
        { label: 'Running (Scale-Up Delay)', data: el.running, borderColor: '#dc2626', borderDash: [5, 5], stepped: true },
        { label: 'Fixed Peak Provisioning', data: el.hours.map(() => el.fixedInstances), borderColor: '#64748b', borderWidth: 2 }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } } }
  });

  // Break-Even Chart
  const be = data.breakEven;
  document.getElementById('breakEvenSummary').textContent = be.breakEvenMonth
    ? `On-Premise breaks even against the cheapest cloud option (₹${be.cheapestCloudMonthly.toLocaleString('en-IN')}/mo) at Month ${be.breakEvenMonth}.`
    : `On-Premise does NOT break even within 48 months (cheapest cloud is ₹${be.cheapestCloudMonthly.toLocaleString('en-IN')}/mo).`;

  if (breakEvenChart) breakEvenChart.destroy();
  breakEvenChart = new Chart(document.getElementById('breakEvenChart'), {
    type: 'line',
    data: {
      labels: be.series.map((p) => `M${p.month}`),
      datasets: [
        { label: 'Cheapest Cloud Cumulative (₹)', data: be.series.map((p) => p.cloudCum), borderColor: '#2563eb', tension: 0.1 },
        { label: 'On-Premise Cumulative (₹)', data: be.series.map((p) => p.onPremCum), borderColor: '#ea580c', tension: 0.1 }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });
}

async function runEstimate() {
  showMsg('errorBox', '');
  try {
    const res = await fetch('/api/estimate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(readForm())
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Estimation failed');
    renderResult(data);
  } catch (err) {
    showMsg('errorBox', err.message);
  }
}

async function saveScenario() {
  showMsg('errorBox', '');
  try {
    const res = await fetch('/api/scenarios', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(readForm())
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Save failed');
    renderResult(data.result);
    const fullUrl = `${window.location.origin}${data.shareUrl}`;
    history.pushState({}, '', data.shareUrl);
    showMsg('successBox', `Scenario saved! Shareable URL: <a href="${data.shareUrl}">${fullUrl}</a>`);
  } catch (err) {
    showMsg('errorBox', err.message);
  }
}

async function loadSavedScenarios() {
  try {
    const res = await fetch('/api/scenarios');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load scenarios');
    savedScenarios = data;

    const opts = data.map((s) => `<option value="${s.id}">${s.name} (${s.id})</option>`).join('');
    document.getElementById('compareA').innerHTML = opts;
    document.getElementById('compareB').innerHTML = opts;
    if (data.length > 1) document.getElementById('compareB').selectedIndex = 1;

    document.getElementById('savedListBody').innerHTML = data.length
      ? data.map((s) => {
          const best = Math.min(...Object.values(s.result.costs).map((c) => c.total));
          return `<tr>
            <td>${s.name}</td>
            <td>${s.result.recommendation.serviceModel} / ${s.result.recommendation.deploymentModel}</td>
            <td>₹${best.toLocaleString('en-IN')}/mo</td>
            <td><a href="/scenario/${s.id}">/scenario/${s.id}</a></td>
          </tr>`;
        }).join('')
      : '<tr><td colspan="4">No saved scenarios yet. Save one from the Estimator tab!</td></tr>';

    renderComparison();
  } catch (err) {
    showMsg('errorBox', err.message);
  }
}

function renderComparison() {
  const idA = document.getElementById('compareA').value;
  const idB = document.getElementById('compareB').value;
  const a = savedScenarios.find((s) => s.id === idA);
  const b = savedScenarios.find((s) => s.id === idB);
  const box = document.getElementById('compareResult');
  if (!a || !b) {
    box.innerHTML = '<p>Save at least two scenarios to compare side-by-side.</p>';
    return;
  }
  const metrics = [
    ['Users', a.input.users, b.input.users],
    ['Peak RPS', `${a.result.summary.peakRps} req/s`, `${b.result.summary.peakRps} req/s`],
    ['Service Model', a.result.recommendation.serviceModel, b.result.recommendation.serviceModel],
    ['Deployment Model', a.result.recommendation.deploymentModel, b.result.recommendation.deploymentModel],
    ['On-Demand IaaS', `₹${a.result.costs.onDemandIaas.total}`, `₹${b.result.costs.onDemandIaas.total}`],
    ['Reserved IaaS', `₹${a.result.costs.reservedIaas.total}`, `₹${b.result.costs.reservedIaas.total}`],
    ['Mixed IaaS', `₹${a.result.costs.mixedIaas.total}`, `₹${b.result.costs.mixedIaas.total}`],
    ['PaaS', `₹${a.result.costs.paas.total}`, `₹${b.result.costs.paas.total}`],
    ['SaaS', `₹${a.result.costs.saas.total}`, `₹${b.result.costs.saas.total}`],
    ['On-Premise', `₹${a.result.costs.onPremise.total}`, `₹${b.result.costs.onPremise.total}`],
    ['Over-Provision Waste', `${a.result.elasticity.overProvisionWastePct}%`, `${b.result.elasticity.overProvisionWastePct}%`],
    ['SLA Breach Hours', a.result.elasticity.slaBreachHours.length, b.result.elasticity.slaBreachHours.length]
  ];
  box.innerHTML = `<table>
    <thead><tr><th>Metric</th><th>${a.name}</th><th>${b.name}</th></tr></thead>
    <tbody>${metrics.map(([k, va, vb]) => `<tr><td><strong>${k}</strong></td><td>${va}</td><td>${vb}</td></tr>`).join('')}</tbody>
  </table>`;
}

// Startup: load config & check if opened via /scenario/:id
(async function init() {
  const cfgRes = await fetch('/api/config');
  const cfg = await cfgRes.json();
  templates = cfg.TEMPLATES;
  applyTemplate('college_erp');

  const match = window.location.pathname.match(/^\/scenario\/([^/]+)$/);
  if (match) {
    try {
      const res = await fetch(`/api/scenarios/${match[1]}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      populateFormFromInput(data.input, data.name);
      renderResult(data.result);
      showMsg('successBox', `Loaded shared scenario: <strong>${data.name}</strong> (ID: ${data.id})`);
    } catch (err) {
      showMsg('errorBox', err.message);
    }
  } else {
    runEstimate();
  }
})();
